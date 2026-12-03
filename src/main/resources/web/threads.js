'use strict';
/* Section 6: threads and CPU: real threads, their states, per-core load, race condition, volatile. */

(() => {
  const page = $('[data-page="threads"]');
  const STATE = {
    RUNNABLE: { c: '--eden', d: L("ishlayapti yoki CPU navbatida", 'running or ready for a CPU') },
    BLOCKED: { c: '--bad', d: L("synchronized qulfni kutyapti", 'waiting to enter a synchronized lock') },
    WAITING: { c: '--surv', d: L("muddatsiz kutish: wait(), join(), park()", 'waiting indefinitely: wait(), join(), park()') },
    TIMED_WAITING: { c: '--meta', d: L("vaqtli kutish: sleep(ms), wait(ms)", 'timed wait: sleep(ms), wait(ms)') },
    NEW: { c: '--dead', d: L("yaratilgan, start() chaqirilmagan", 'created, start() not called yet') },
    TERMINATED: { c: '--dead', d: L("run() tugagan", 'run() has finished') },
  };
  const KIND = {
    cpu: { c: '--eden', l: L('CPU hisoblash', 'CPU-bound') },
    io: { c: '--meta', l: L('IO kutish', 'IO wait') },
    lock: { c: '--bad', l: L('Bitta qulf', 'One lock') },
    pool: { c: '--surv', l: 'Thread pool' },
    deadlock: { c: '--old', l: 'Deadlock' },
    race: { c: '--live', l: 'Race' },
    volatile: { c: '--pool', l: 'volatile' },
    jvm: { c: '--code', l: L("JVM'ning o'z thread'lari", "JVM's own threads") },
  };
  const HIST = 120; // 60 s, one sample every 0.5 s
  let hist = [], snap = null, cores = 0, timer = null, showJvm = false;

  /* ---------- static texts ---------- */
  $('#thH1').textContent = L('Kompyuter qanday band?', 'How busy is the computer?');
  $('#thH1s').textContent = L("OperatingSystemMXBean va har bir thread'ning CPU vaqti (ThreadMXBean), har 0.5 s", 'OperatingSystemMXBean and per-thread CPU time (ThreadMXBean), every 0.5 s');
  $('#coreH').textContent = L('Yadrolar', 'Cores');
  $('#coreNote').textContent = L("Taxminiy ko'rinish: umumiy yuklama yadrolarga ketma-ket taqsimlab chizilgan. Qaysi thread qaysi yadroda ishlashini OS hal qiladi va Java buni ko'rmaydi. Yashil — shu JVM, kulrang — boshqa dasturlar.",
    'Approximate view: total load is spread across cores in order. The OS decides which thread runs on which core, and Java cannot see that. Green — this JVM, grey — other programs.');
  $('#thH2').textContent = L("Thread'larni ishga tushiring", 'Start some threads');
  $('#thH2s').textContent = L("Har bir slayder server ichida haqiqiy Java thread'larni yaratadi", 'Each slider creates real Java threads inside the server');
  $('#thStop').textContent = L("■ Hammasini to'xtatish", '■ Stop all');
  $('#laneH').textContent = L("Thread'lar vaqt bo'yicha", 'Threads over time');
  $('#laneS').textContent = L("Har qator — bitta thread, har katak — 0.5 s. Rang — holati, to'q yashil — haqiqatan CPU ishlatgan. Oxirgi 60 soniya.",
    'Each row is a thread, each cell 0.5 s. Colour is the state; solid green means it really used the CPU. Last 60 seconds.');
  $('#showJvmL').textContent = L("JVM'ning o'z thread'larini ham ko'rsatish", "Also show the JVM's own threads");
  $('#fsmH').textContent = L("Thread holatlari (Thread.State)", 'Thread states (Thread.State)');
  $('#fsmS').textContent = L("Raqamlar — hozir shu holatdagi thread'lar soni (barcha JVM thread'lari)", 'Numbers — how many threads are in each state right now (all JVM threads)');
  $('#raceS').textContent = L("Bir nechta thread bitta o'zgaruvchini oshiradi — natija haqiqiy JVM'dan", 'Several threads increment one variable — results from the real JVM');
  $('#volH').textContent = L('volatile qanday ishlaydi?', 'How does volatile work?');
  $('#volS').textContent = L("Bir thread bayroqni o'zgartiradi, ikkinchisi uni kutadi. volatile bo'lmasa — hech qachon ko'rmasligi mumkin.", "One thread flips a flag, another waits for it. Without volatile it may never see the change.");
  $('#thFaqH').textContent = L("Thread'lar bo'yicha savollar", 'Questions about threads');
  $('#stateLegend').innerHTML = Object.entries(STATE).slice(0, 4).map(([k, s]) => `<span><i style="background:var(${s.c})"></i>${k}</span>`).join('')
    + `<span><i style="background:color-mix(in srgb, var(--eden) 25%, transparent)"></i>${L('RUNNABLE, lekin CPU ishlatmayapti (native kutish)', 'RUNNABLE but not using CPU (native wait)')}</span>`
    + `<span><i style="background:var(--old)"></i>deadlock</span>`;

  /* ---------- data ---------- */
  async function poll() {
    try {
      const r = await fetch('/api/threads');
      if (r.status === 200) push(await r.json());
    } catch (e) { /* server is restarting */ }
  }
  function push(s) {
    if (snap && s.ts === snap.ts) return;
    s.byId = new Map(s.threads.map(t => [t.id, t]));
    hist.push(s);
    while (hist.length > HIST) hist.shift();
    snap = s;
    if (!cores) { cores = s.cores; buildControls(); }
    render();
  }
  Tabs.onShow('threads', async () => {
    if (!hist.length) {
      try { (await api('GET', '/threads/history')).forEach(push); } catch (e) { console.error(e); }
    }
    clearInterval(timer);
    timer = setInterval(() => { if (page.hidden) { clearInterval(timer); timer = null; } else poll(); }, 500);
    poll();
  });
  const post = path => api('POST', '/threads' + path).catch(console.error);

  /* ---------- controls ---------- */
  const FIELDS = () => [
    { k: 'cpu', max: cores * 3, label: L("CPU hisoblash thread'lari", 'CPU-bound threads'),
      help: L(`Har biri to'xtovsiz hisoblaydi va bitta yadroni 100% band qiladi. Sizda ${cores} ta yadro — undan ko'p qo'yib ko'ring.`, `Each one computes non-stop and keeps one core 100% busy. You have ${cores} cores — try going above that.`) },
    { k: 'io', max: 64, label: L("IO kutadigan thread'lar", 'IO-waiting threads'),
      help: L("300 ms uxlaydi (tarmoq/disk kutish), keyin 2 ms ishlaydi. Ko'p bo'lsa ham CPU deyarli bo'sh.", 'Sleep 300 ms (waiting for network/disk), then work 2 ms. Even many of them leave the CPU almost idle.') },
    { k: 'lock', max: 16, label: L("Bitta qulf uchun kurashuvchilar", 'Threads fighting for one lock'),
      help: L("Hammasi synchronized(lock) ichida ishlaydi. Bir vaqtda faqat bittasi kiradi, qolganlari BLOCKED.", 'All of them work inside synchronized(lock). Only one can be inside at a time; the rest are BLOCKED.') },
    { k: 'pool', max: cores * 2, label: L('Thread pool hajmi', 'Thread pool size'),
      help: L("ThreadPoolExecutor: shuncha thread navbatdagi vazifalarni oladi. Bo'sh thread'lar WAITING holatida vazifa kutadi.", 'ThreadPoolExecutor: this many threads take tasks from the queue. Idle threads wait for work in WAITING.') },
  ];
  const touched = {};
  function buildControls() {
    $('#thFields').innerHTML = FIELDS().map(f => `<div class="field"><div class="f-top"><label for="th-${f.k}">${f.label}</label><output id="tho-${f.k}">0</output></div>
      <input type="range" id="th-${f.k}" min="0" max="${f.max}" step="1" value="0">
      <div class="f-help">${f.help}</div></div>`).join('');
    FIELDS().forEach(f => {
      const inp = $('#th-' + f.k);
      paintRange(inp);
      let t;
      inp.addEventListener('input', () => {
        touched[f.k] = Date.now();
        $('#tho-' + f.k).textContent = inp.value;
        paintRange(inp);
        clearTimeout(t);
        t = setTimeout(() => post(f.k === 'pool' ? `/pool?size=${inp.value}` : `/set?kind=${f.k}&n=${inp.value}`), 200);
      });
    });
    // Task buttons under the pool slider.
    $('#th-pool').closest('.field').after($('.th-pool'));
    $('#poolBtns').innerHTML = `<button class="btn" type="button" data-sub="20">${L('+20 vazifa', '+20 tasks')}</button>
      <button class="btn" type="button" data-sub="100">${L('+100 vazifa', '+100 tasks')}</button>
      <button class="btn ghost" type="button" id="poolClear">${L('Navbatni tozalash', 'Clear queue')}</button>
      <span class="mono" id="poolStat"></span>`;
    $$('[data-sub]').forEach(b => b.addEventListener('click', () => {
      if (!+$('#th-pool').value) { const i = $('#th-pool'); i.value = Math.min(4, cores); i.dispatchEvent(new Event('input')); setTimeout(() => post(`/pool/submit?n=${b.dataset.sub}`), 450); }
      else post(`/pool/submit?n=${b.dataset.sub}`);
    }));
    $('#poolClear').addEventListener('click', () => post('/pool/clear'));
    $('#deadBox').innerHTML = `<button class="btn" type="button" id="dlStart">${L('Deadlock yaratish', 'Create a deadlock')}</button>
      <button class="btn ghost" type="button" id="dlFix">${L('interrupt() bilan ochish', 'Break it with interrupt()')}</button><span id="dlState"></span>`;
    $('#dlStart').addEventListener('click', () => post('/deadlock'));
    $('#dlFix').addEventListener('click', () => post('/deadlock/resolve'));
    $('#thStop').addEventListener('click', () => post('/stop'));
    $('#showJvm').addEventListener('change', e => { showJvm = e.target.checked; drawLanes(); });
  }

  /* ---------- rendering ---------- */
  function render() {
    if (page.hidden) return;
    const s = snap;
    const busyCores = s.systemCpu / 100 * s.cores, jvmCores = s.processCpu / 100 * s.cores;
    const labCpu = s.threads.filter(t => t.kind !== 'jvm').reduce((a, t) => a + t.cpu, 0);
    $('#thStats').innerHTML = [
      [L('Yadrolar', 'Cores'), s.cores],
      [L('Shu JVM', 'This JVM'), `${s.processCpu.toFixed(0)}%`],
      [L('Butun kompyuter', 'Whole machine'), `${s.systemCpu.toFixed(0)}%`],
      [L("Thread'lar (JVM)", 'Threads (JVM)'), `${s.threads.length}`],
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');

    // Cores: the JVM first, then other programs.
    let jvmLeft = jvmCores, otherLeft = Math.max(0, busyCores - jvmCores);
    const grid = $('#coreGrid');
    if (grid.children.length !== s.cores) grid.innerHTML = Array.from({ length: s.cores }, (_, i) => `<div class="core"><span>#${i + 1}</span><i class="other"></i><i class="jvm"></i><b></b></div>`).join('');
    [...grid.children].forEach(c => {
      const j = Math.min(1, Math.max(0, jvmLeft)); jvmLeft -= j;
      const o = Math.min(1 - j, Math.max(0, otherLeft)); otherLeft -= o;
      c.querySelector('.jvm').style.height = `${j * 100}%`;
      c.querySelector('.other').style.height = `${(j + o) * 100}%`;
      c.querySelector('b').textContent = j + o > 0.02 ? `${Math.round((j + o) * 100)}%` : '';
    });

    // Capacity bar: cores × 100%.
    const cap = s.cores * 100;
    const byKind = {};
    s.threads.forEach(t => { byKind[t.kind] = (byKind[t.kind] || 0) + t.cpu; });
    const other = Math.max(0, busyCores * 100 - Object.values(byKind).reduce((a, b) => a + b, 0));
    const segs = Object.keys(KIND).filter(k => byKind[k] > 0.5).map(k => [KIND[k].l, byKind[k], KIND[k].c]);
    if (other > 1) segs.push([L('Boshqa dasturlar', 'Other programs'), other, '--dead']);
    $('#capH').textContent = L(`CPU sig'imi: ${s.cores} yadro × 100% = ${cap}%`, `CPU capacity: ${s.cores} cores × 100% = ${cap}%`);
    $('#capBar').innerHTML = segs.map(([l, v, c]) => `<i style="width:${Math.min(100, v / cap * 100)}%;background:var(${c})" title="${esc(l)}: ${v.toFixed(0)}%"></i>`).join('')
      + Array.from({ length: s.cores - 1 }, (_, i) => `<span class="tick" style="left:${(i + 1) / s.cores * 100}%"></span>`).join('');
    $('#capLegend').innerHTML = segs.map(([l, v, c]) => `<span><i style="background:var(${c})"></i>${esc(l)} ${v.toFixed(0)}%</span>`).join('')
      || `<span>${L("Deyarli bo'sh — thread qo'shing", 'Almost idle — add some threads')}</span>`;

    // Pool and deadlock state; keep the sliders in sync with the server.
    FIELDS().forEach(f => {
      const v = s.config[f.k] ?? 0, inp = $('#th-' + f.k);
      if (inp && Date.now() - (touched[f.k] || 0) > 1500 && +inp.value !== v) { inp.value = v; paintRange(inp); $('#tho-' + f.k).textContent = v; }
    });
    const p = s.pool;
    $('#poolStat').textContent = p ? L(`ishlayapti ${p.active}/${p.size} · navbat ${p.queued} · bajarildi ${p.completed}`, `running ${p.active}/${p.size} · queued ${p.queued} · done ${p.completed}`) : L("pool o'chiq", 'pool off');
    $('#poolQueue').innerHTML = p ? '<i class="run"></i>'.repeat(p.active) + '<i></i>'.repeat(Math.min(p.queued, 200)) : '';
    const dl = s.threads.filter(t => t.deadlocked);
    $('#dlState').innerHTML = dl.length ? `<span class="alarm">⚠ ${L('Deadlock aniqlandi', 'Deadlock detected')}: ${dl.map(t => esc(t.name)).join(' ⇄ ')}</span>` : '';

    // Throughput.
    const W = s.work, fmt = v => (v ?? 0).toFixed(0);
    const cards = [];
    const n = k => s.config[k] ?? 0;
    if (n('cpu')) cards.push(['cpu', fmt(W.cpu), L(`${n('cpu')} thread → ≈ ${((W.cpu || 0) / 100).toFixed(1)} yadro ishi`, `${n('cpu')} threads → ≈ ${((W.cpu || 0) / 100).toFixed(1)} cores of work`)]);
    if (n('io')) cards.push(['io', fmt(W.io), L(`${n('io')} thread, CPU ≈ ${(byKind.io || 0).toFixed(0)}%`, `${n('io')} threads, CPU ≈ ${(byKind.io || 0).toFixed(0)}%`)]);
    if (n('lock')) cards.push(['lock', fmt(W.lock), L(`${n('lock')} thread → ≈ ${((W.lock || 0) / 100).toFixed(1)} yadro ishi`, `${n('lock')} threads → ≈ ${((W.lock || 0) / 100).toFixed(1)} cores of work`)]);
    if (p) cards.push(['pool', fmt(W.pool), L(`${p.size} thread → ≈ ${((W.pool || 0) / 100).toFixed(1)} yadro ishi`, `${p.size} threads → ≈ ${((W.pool || 0) / 100).toFixed(1)} cores of work`)]);
    $('#thWork').innerHTML = cards.map(([k, v, e]) => `<div style="--c:var(${KIND[k].c})"><span>${KIND[k].l} · ${L('birlik/s', 'units/s')}</span><b>${v}</b><br><em>${e}</em></div>`).join('');

    insight(s, byKind, labCpu);
    drawLanes();
    drawFsm();
    drawChart();
  }

  function insight(s, byKind, labCpu) {
    const n = k => s.config[k] ?? 0, out = [];
    if (n('cpu') > s.cores) out.push(L(
      `<b>${n('cpu')} thread &gt; ${s.cores} yadro.</b> Ish unumi ≈ ${s.cores} yadroda to'xtadi. OS thread'larni navbatma-navbat yadroga qo'yib-oladi (context switch), shuning uchun har biri ≈ ${Math.round(s.cores / n('cpu') * 100)}% oladi. CPU-bound ishga yadrolardan ko'p thread foyda bermaydi.`,
      `<b>${n('cpu')} threads &gt; ${s.cores} cores.</b> Throughput stopped at ≈ ${s.cores} cores. The OS takes turns putting threads on cores (context switching), so each gets ≈ ${Math.round(s.cores / n('cpu') * 100)}%. For CPU-bound work more threads than cores doesn't help.`));
    else if (n('cpu')) out.push(L(
      `<b>${n('cpu')} ta CPU thread</b> — har biri o'z yadrosini ≈ 100% band qildi. Bitta thread bitta yadrodan ko'pini hech qachon ishlata olmaydi.`,
      `<b>${n('cpu')} CPU threads</b> — each one keeps its own core ≈ 100% busy. A single thread can never use more than one core.`));
    if (n('lock') > 1) out.push(L(
      `<b>${n('lock')} ta thread, lekin ish ≈ 1 yadro.</b> synchronized bir vaqtda faqat bittasini ichkariga kiritadi, qolganlari BLOCKED — ular CPU ishlatmaydi, shunchaki kutadi. Qulf ichidagi kod ketma-ket ishlaydi.`,
      `<b>${n('lock')} threads, but only ≈ 1 core of work.</b> synchronized lets only one in at a time; the rest are BLOCKED — not using CPU, just waiting. The code inside the lock runs sequentially.`));
    if (n('io')) out.push(L(
      `<b>${n('io')} ta IO thread, CPU ≈ ${(byKind.io || 0).toFixed(0)}%.</b> Ular vaqtining ko'pini uxlab (TIMED_WAITING) o'tkazadi. Kutish ko'p bo'lgan ishga ko'p thread mos, lekin har biri ≈ 1 MB stack oladi — Java 21 virtual thread'lari shu muammoni hal qiladi.`,
      `<b>${n('io')} IO threads, CPU ≈ ${(byKind.io || 0).toFixed(0)}%.</b> They spend most of the time asleep (TIMED_WAITING). Wait-heavy work suits many threads, but each costs ≈ 1 MB of stack — Java 21 virtual threads solve exactly that.`));
    if (s.pool?.queued) out.push(L(
      `<b>Pool navbatida ${s.pool.queued} ta vazifa.</b> Faqat ${s.pool.size} ta thread ishlaydi, qolgan vazifalar kutadi. Pool hajmini oshirsangiz navbat tezroq tugaydi — lekin yadrolar sonidan oshganda tezlik o'smaydi.`,
      `<b>${s.pool.queued} tasks queued in the pool.</b> Only ${s.pool.size} threads work, the rest of the tasks wait. A bigger pool drains the queue faster — but not beyond the number of cores.`));
    if (s.threads.some(t => t.deadlocked)) out.push(L(
      "<b>Deadlock:</b> A thread birinchi qulfni ushlab ikkinchisini kutyapti, B esa aksincha. Hech biri bo'shatmaydi — abadiy kutishadi, CPU esa 0%. JVM buni findDeadlockedThreads() bilan aniqlay oladi, lekin o'zi hal qilmaydi. Oldini olish: qulflarni doim bir xil tartibda oling yoki tryLock(timeout) ishlating.",
      "<b>Deadlock:</b> thread A holds the first lock and waits for the second; B does the opposite. Neither lets go — they wait forever with 0% CPU. The JVM can detect it with findDeadlockedThreads() but won't fix it. Prevention: always acquire locks in the same order, or use tryLock(timeout)."));
    if (!out.length) out.push(L(
      `Hozir server deyarli bo'sh: ${s.threads.length} ta thread bor, lekin ular asosan kutyapti. <b>CPU hisoblash</b> slayderini ${s.cores} ga, keyin ${s.cores * 2} ga suring va yadrolar qanday to'lishini kuzating.`,
      `The server is almost idle: ${s.threads.length} threads exist, but they are mostly waiting. Move the <b>CPU-bound</b> slider to ${s.cores}, then to ${s.cores * 2}, and watch the cores fill up.`));
    $('#thInsight').innerHTML = out.join('<br><br>');
  }

  /* ---------- swimlanes ---------- */
  function drawLanes() {
    const cv = $('#lanes');
    if (!snap || page.hidden) return;
    const order = new Map();
    for (const s of hist) for (const t of s.threads) if ((showJvm || t.kind !== 'jvm') && !order.has(t.id)) order.set(t.id, t);
    const rows = [...order.values()].sort((a, b) => (a.kind === 'jvm') - (b.kind === 'jvm') || Object.keys(KIND).indexOf(a.kind) - Object.keys(KIND).indexOf(b.kind) || a.id - b.id);
    const dpr = window.devicePixelRatio || 1, rh = 20, top = 20;
    const w = Math.max(640, cv.parentElement.clientWidth), nameW = 170, stW = 112, cpuW = 86, x0 = nameW + stW + cpuW;
    const h = top + Math.max(1, rows.length) * rh + 6;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = `11.5px ${getComputedStyle(document.body).fontFamily}`;
    g.fillStyle = css('--muted'); g.textBaseline = 'middle';
    g.fillText(L('Thread', 'Thread'), 4, 9); g.fillText(L('Holat', 'State'), nameW, 9); g.fillText('CPU', nameW + stW, 9);
    g.textAlign = 'right'; g.fillText(L('hozir', 'now'), w - 2, 9); g.textAlign = 'left'; g.fillText('−60 s', x0, 9);
    if (!rows.length) { g.fillStyle = css('--text-2'); g.fillText(L("Hali lab thread'lari yo'q — yuqoridagi slayderlardan birini suring.", 'No lab threads yet — move one of the sliders above.'), 4, top + 10); return; }
    const cw = (w - x0 - 2) / HIST, col = {};
    Object.entries(STATE).forEach(([k, v]) => col[k] = css(v.c));
    const eden = css('--eden'), oldC = css('--old');
    rows.forEach((r, i) => {
      const y = top + i * rh, cur = snap.byId.get(r.id);
      if (i % 2) { g.fillStyle = css('--surface-2'); g.fillRect(0, y, w, rh); }
      g.fillStyle = css(KIND[r.kind].c); g.fillRect(0, y + 4, 3, rh - 8);
      g.fillStyle = cur ? css('--text') : css('--muted');
      g.font = `12px ${getComputedStyle(document.body).fontFamily}`;
      g.fillText(r.name.length > 24 ? r.name.slice(0, 23) + '…' : r.name, 8, y + rh / 2);
      const st = cur ? (cur.deadlocked ? 'DEADLOCK' : cur.state) : 'TERMINATED';
      g.font = `600 10.5px ${getComputedStyle(document.body).fontFamily}`;
      g.fillStyle = st === 'DEADLOCK' ? oldC : col[st] || col.NEW;
      g.fillText(st, nameW, y + rh / 2);
      if (cur) {
        g.fillStyle = css('--grid'); g.fillRect(nameW + stW, y + 6, cpuW - 34, rh - 12);
        g.fillStyle = eden; g.fillRect(nameW + stW, y + 6, (cpuW - 34) * Math.min(1, cur.cpu / 100), rh - 12);
        g.fillStyle = css('--text-2'); g.fillText(`${Math.round(cur.cpu)}%`, nameW + stW + cpuW - 30, y + rh / 2);
      }
      const off = HIST - hist.length;
      hist.forEach((s, j) => {
        const t = s.byId.get(r.id);
        if (!t) return;
        const x = x0 + (off + j) * cw;
        if (t.deadlocked) g.fillStyle = oldC;
        else if (t.state === 'RUNNABLE') { g.fillStyle = eden; g.globalAlpha = 0.25 + 0.75 * Math.min(1, t.cpu / 60); }
        else g.fillStyle = col[t.state] || col.NEW;
        g.fillRect(x, y + 3, Math.max(1, cw - 1), rh - 6);
        g.globalAlpha = 1;
      });
    });
    // Lock info: who is waiting for whom.
    const waits = snap.threads.filter(t => t.lockOwner && (showJvm || t.kind !== 'jvm'));
    $('#lockInfo').innerHTML = waits.slice(0, 12).map(t => `<li class="${t.deadlocked ? 'dl' : ''}"><span class="st-chip" style="background:var(${t.deadlocked ? '--old' : STATE[t.state]?.c || '--dead'})">${t.state}</span>
      <code>${esc(t.name)}</code> ${L('kutyapti', 'is waiting for')} <code>${esc(t.lock)}</code> — ${L('egasi', 'held by')} <code>${esc(t.lockOwner)}</code></li>`).join('')
      + (waits.length > 12 ? `<li>… +${waits.length - 12}</li>` : '');
  }

  /* ---------- state diagram ---------- */
  const fsmBox = $('#fsmBox');
  fsmBox.innerHTML = `<svg class="fsm-svg" viewBox="0 0 560 300" xmlns="${SVGNS}">
    <defs><marker id="fsmA" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(--muted)"/></marker></defs>
    <path class="e" d="M92 150 L176 150" marker-end="url(#fsmA)"/>
    <path class="e" d="M346 150 L462 150" marker-end="url(#fsmA)"/>
    <path class="e" d="M240 128 L240 76" marker-end="url(#fsmA)"/><path class="e" d="M282 76 L282 128" marker-end="url(#fsmA)"/>
    <path class="e" d="M210 172 Q 150 230 150 252" marker-end="url(#fsmA)"/><path class="e" d="M176 262 Q 230 230 236 172" marker-end="url(#fsmA)"/>
    <path class="e" d="M310 172 Q 330 230 360 252" marker-end="url(#fsmA)"/><path class="e" d="M400 252 Q 380 210 336 172" marker-end="url(#fsmA)"/>
    <text class="el" x="134" y="142" text-anchor="middle">start()</text>
    <text class="el" x="404" y="142" text-anchor="middle">${L('run() tugadi', 'run() returns')}</text>
    <text class="el" x="232" y="104" text-anchor="end">synchronized</text><text class="el" x="290" y="104">${L('qulf olindi', 'lock acquired')}</text>
    <text class="el" x="110" y="212" text-anchor="end">wait(), join(), park()</text><text class="el" x="236" y="232">notify / unpark</text>
    <text class="el" x="420" y="214">sleep(ms), wait(ms)</text><text class="el" x="342" y="238">${L('vaqt tugadi', 'time out')}</text>
    ${[['NEW', 20, 132, 72], ['RUNNABLE', 176, 128, 170], ['TERMINATED', 462, 132, 92], ['BLOCKED', 196, 34, 130], ['WAITING', 92, 252, 110], ['TIMED_WAITING', 326, 252, 150]]
      .map(([k, x, y, w]) => `<g class="n" style="--c:var(${STATE[k].c})"><rect x="${x}" y="${y}" width="${w}" height="${k === 'RUNNABLE' ? 44 : 36}" rx="9"/><text x="${x + 10}" y="${y + 22}">${k}</text><text class="cnt" id="fc-${k}" x="${x + w - 10}" y="${y + 22}" text-anchor="end">0</text></g>`).join('')}
  </svg>
  <div class="fsm-desc">${Object.entries(STATE).map(([k, s]) => `<div style="--c:var(${s.c})"><b>${k}</b> — ${s.d}</div>`).join('')}</div>`;
  function drawFsm() {
    const cnt = {};
    snap.threads.forEach(t => cnt[t.state] = (cnt[t.state] || 0) + 1);
    Object.keys(STATE).forEach(k => { const el = $('#fc-' + k); if (el) el.textContent = cnt[k] || 0; });
  }

  /* ---------- CPU chart ---------- */
  function drawChart() {
    const cv = $('#cpuChart'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = 150;
    if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pl = 38, pt = 8, pb = 20, ch = h - pt - pb, cw = w - pl - 4;
    g.font = `11px ${getComputedStyle(document.body).fontFamily}`;
    g.strokeStyle = css('--grid'); g.fillStyle = css('--muted'); g.textAlign = 'right';
    [0, 50, 100].forEach(v => { const y = pt + ch - v / 100 * ch + .5; g.beginPath(); g.moveTo(pl, y); g.lineTo(w, y); g.stroke(); g.fillText(v + '%', pl - 6, y + 4); });
    g.textAlign = 'left'; g.fillText('−60 s', pl, h - 4); g.textAlign = 'right'; g.fillText(L('hozir', 'now'), w - 2, h - 4);
    const X = j => pl + (HIST - hist.length + j) / (HIST - 1) * cw, Y = v => pt + ch - v / 100 * ch;
    const area = (key, c) => {
      g.beginPath(); g.moveTo(X(0), Y(0));
      hist.forEach((s, j) => g.lineTo(X(j), Y(s[key])));
      g.lineTo(X(hist.length - 1), Y(0)); g.closePath();
      g.fillStyle = css(c); g.globalAlpha = .75; g.fill(); g.globalAlpha = 1;
    };
    area('systemCpu', '--dead'); area('processCpu', '--eden');
    g.textAlign = 'left'; g.fillStyle = css('--text-2');
    g.fillText(`■ ${L('shu JVM', 'this JVM')}   `, pl + 4, pt + 10);
    g.fillStyle = css('--eden'); g.fillText('■', pl + 4, pt + 10);
    g.fillStyle = css('--text-2'); g.fillText(`■ ${L('butun kompyuter', 'whole machine')}`, pl + 90, pt + 10);
    g.fillStyle = css('--dead'); g.fillText('■', pl + 90, pt + 10);
  }
  window.addEventListener('resize', () => snap && !page.hidden && render());

  /* ---------- race condition ---------- */
  $('#raceExplain').innerHTML = `<p class="f-help" style="margin-bottom:8px">${L("count++ bitta amal emas, uchta: o'qish → +1 → yozish. Ikki thread bir vaqtda o'qisa, bittasining natijasi yo'qoladi:", "count++ is not one step but three: read → +1 → write. If two threads read at the same time, one result is lost:")}</p>
    <div class="race-steps"><span class="h">${L('vaqt', 'time')}</span><span class="h">Thread 1</span><span class="h">Thread 2</span><span class="h">count</span>
      <span>1</span><span>${L("o'qidi: 5", 'read: 5')}</span><span></span><span>5</span>
      <span>2</span><span></span><span>${L("o'qidi: 5", 'read: 5')}</span><span>5</span>
      <span>3</span><span>${L('yozdi: 6', 'write: 6')}</span><span></span><span>6</span>
      <span>4</span><span></span><span>${L('yozdi: 6', 'write: 6')}</span><span class="bad">6 ${L("(7 bo'lishi kerak edi)", '(should be 7)')}</span></div>`;
  function raceCtrl() {
    $('#raceCtrl').innerHTML = `<div class="field"><div class="f-top"><label for="raceT">${L("Thread'lar", 'Threads')}</label><output id="raceTo">4</output></div><input type="range" id="raceT" min="1" max="${cores * 2 || 16}" value="4"></div>
      <label class="f-help">${L('Har biri', 'Each does')}<br><select id="raceN"><option value="100000">100 000</option><option value="1000000" selected>1 000 000</option><option value="5000000">5 000 000</option></select></label>
      <button class="btn primary" type="button" id="raceRun">${L('▶ Ishga tushirish', '▶ Run')}</button>`;
    const t = $('#raceT'); paintRange(t);
    t.addEventListener('input', () => { $('#raceTo').textContent = t.value; paintRange(t); });
    $('#raceRun').addEventListener('click', runRace);
  }
  const RACE_NOTE = {
    plain: L("Atomar emas — yangilanishlar yo'qoladi.", 'Not atomic — updates get lost.'),
    volatile: L("volatile ko'rinuvchanlikni beradi, lekin atomarlikni EMAS — baribir yo'qoladi.", 'volatile gives visibility, NOT atomicity — still lost.'),
    synchronized: L("To'g'ri, lekin thread'lar qulf uchun navbatda turadi.", 'Correct, but threads queue up for the lock.'),
    atomic: L("To'g'ri: protsessorning CAS (compare-and-set) buyrug'i, qulfsiz.", 'Correct: a CPU compare-and-set (CAS) instruction, lock-free.'),
    adder: L("To'g'ri va tez: har thread o'z hujayrasini oshiradi, oxirida qo'shiladi.", 'Correct and fast: each thread bumps its own cell, summed at the end.'),
  };
  async function runRace() {
    const b = $('#raceRun');
    b.disabled = true;
    $('#raceOut').innerHTML = `<p class="f-help"><span class="spinner"></span>${L('Bajarilmoqda…', 'Running…')}</p>`;
    try {
      const r = await fetch(`/api/threads/race?threads=${$('#raceT').value}&n=${$('#raceN').value}`, { method: 'POST' });
      if (r.status === 409) throw new Error(L('boshqa tajriba ketyapti', 'another experiment is running'));
      const rows = await r.json();
      $('#raceOut').innerHTML = rows.map(x => {
        const ok = x.actual === x.expected, lost = x.expected - x.actual;
        return `<div class="race-row" style="--c:var(${ok ? '--eden' : '--bad'})">
          <span><code>${esc(x.code)}</code><br><span class="f-help">${RACE_NOTE[x.variant] || ''}</span></span>
          <span class="num">${x.actual.toLocaleString(TIME_LOCALE)}<br>${ok ? `<span class="okk">✓ ${L('aniq', 'exact')}</span>` : `<span class="lost">−${lost.toLocaleString(TIME_LOCALE)} (${(lost / x.expected * 100).toFixed(0)}%)</span>`}</span>
          <span class="num">${x.ms} ms</span>
          <div class="bar"><i style="width:${x.actual / x.expected * 100}%"></i></div></div>`;
      }).join('') + `<p class="f-help" style="margin-top:8px">${L('Kutilgan', 'Expected')}: ${rows[0].expected.toLocaleString(TIME_LOCALE)}. ${L("Natija har safar boshqacha — qayta bosib ko'ring.", 'The result differs every run — press again.')}</p>`;
    } catch (e) {
      $('#raceOut').innerHTML = `<p class="f-help">${esc(e.message)}</p>`;
    } finally { b.disabled = false; }
  }

  /* ---------- volatile ---------- */
  let volMode = 'plain', volStep = 0;
  const STEPS = {
    plain: [
      { cells: { ram: 'false', c2reg: 'false', c2cache: 'false' }, hot: ['ram', 'c2cache', 'c2reg'], arrows: ['ramC2'],
        note: L("<b>1.</b> Reader thread (2-yadro) siklni boshlaydi: <code>stop</code> qiymatini xotiradan o'qiydi — <code>false</code>. Qiymat 2-yadroning keshiga va registriga tushadi.",
          '<b>1.</b> The reader thread (core 2) starts its loop: it reads <code>stop</code> from memory — <code>false</code>. The value lands in core 2\'s cache and register.') },
      { cells: { ram: 'false', c2reg: 'false', c2cache: 'false' }, hot: ['c2reg'], arrows: [],
        note: L("<b>2.</b> Sikl tez-tez aylangani uchun JIT uni kompilyatsiya qiladi. <code>stop</code> volatile emas va sikl ichida o'zgarmaydi — JIT o'qishni sikldan tashqariga chiqaradi: <code>if (!stop) while (true) n++;</code>. Endi qiymat faqat <b>registrda</b> va boshqa hech qachon o'qilmaydi.",
          '<b>2.</b> The loop is hot, so the JIT compiles it. <code>stop</code> is not volatile and never changes inside the loop — so the JIT hoists the read out: <code>if (!stop) while (true) n++;</code>. The value now lives only <b>in a register</b> and is never read again.') },
      { cells: { ram: 'true', c1reg: 'true', c1cache: 'true', c2reg: 'false', c2cache: 'false' }, hot: ['c1reg', 'c1cache', 'ram'], arrows: ['c1Ram'],
        note: L("<b>3.</b> Writer thread (1-yadro) <code>stop = true</code> yozadi. Qiymat 1-yadro keshiga, keyinroq xotiraga tushadi. Kesh'lar bir-biri bilan izchil (MESI protokoli), lekin bu reader'ning <b>registriga</b> ta'sir qilmaydi.",
          '<b>3.</b> The writer thread (core 1) writes <code>stop = true</code>. The value goes into core 1\'s cache and later to memory. Caches stay coherent (the MESI protocol), but that does nothing to the reader\'s <b>register</b>.') },
      { cells: { ram: 'true', c1reg: 'true', c1cache: 'true', c2reg: 'false', c2cache: 'true' }, bad: ['c2reg'], arrows: [],
        note: L("<b>4.</b> Reader registrdagi eski <code>false</code> bilan abadiy aylanadi — o'zgarishni <b>hech qachon ko'rmaydi</b>. Muammo ko'pincha keshda emas, kompilyator optimizatsiyasida. Pastdagi tajribada aynan shu bo'ladi.",
          '<b>4.</b> The reader spins forever on the stale <code>false</code> in its register — it <b>never sees</b> the change. The problem is usually not the cache but compiler optimisation. The experiment below shows exactly this.') },
    ],
    volatile: [
      { cells: { ram: 'false', c2reg: 'false', c2cache: 'false' }, hot: ['ram', 'c2cache', 'c2reg'], arrows: ['ramC2'],
        note: L("<b>1.</b> Xuddi shunday: reader <code>stop</code> ni o'qiydi — <code>false</code>.", '<b>1.</b> Same start: the reader reads <code>stop</code> — <code>false</code>.') },
      { cells: { ram: 'false', c2reg: '—', c2cache: 'false' }, hot: ['c2cache'], arrows: ['ramC2'],
        note: L("<b>2.</b> <code>volatile</code> JIT'ga taqiqlaydi: o'qishni sikldan chiqarib, registrda saqlab bo'lmaydi. Har aylanishda xotiradan (kesh orqali) <b>qaytadan o'qiladi</b>.",
          '<b>2.</b> <code>volatile</code> forbids the JIT from hoisting the read or keeping it in a register. Every iteration <b>re-reads</b> it from memory (through the cache).') },
      { cells: { ram: 'true', c1reg: 'true', c1cache: 'true', c2reg: '—', c2cache: '✕' }, hot: ['c1reg', 'c1cache', 'ram'], inv: ['c2cache'], arrows: ['c1Ram'],
        note: L("<b>3.</b> Writer <code>stop = true</code> yozadi. volatile yozuvdan keyin <b>xotira to'sig'i</b> (memory barrier) qo'yiladi: store buffer bo'shatiladi va boshqa yadrolardagi eski nusxa yaroqsiz deb belgilanadi.",
          '<b>3.</b> The writer writes <code>stop = true</code>. A volatile write is followed by a <b>memory barrier</b>: the store buffer is flushed and stale copies on other cores are invalidated.') },
      { cells: { ram: 'true', c1reg: 'true', c1cache: 'true', c2reg: 'true', c2cache: 'true' }, ok: ['c2cache', 'c2reg'], arrows: ['ramC2'],
        note: L("<b>4.</b> Reader keyingi aylanishda yangi <code>true</code> ni o'qiydi va sikldan chiqadi — mikrosekundlarda. Bundan tashqari, <code>stop = true</code> dan <b>oldin</b> yozilgan hamma narsa ham reader'ga ko'rinadi (happens-before).",
          '<b>4.</b> On the next iteration the reader reads the new <code>true</code> and exits — within microseconds. On top of that, everything written <b>before</b> <code>stop = true</code> is visible to the reader too (happens-before).') },
    ],
  };
  function volDiagram() {
    const st = STEPS[volMode][volStep], v = k => st.cells[k] ?? '';
    const cls = k => ['cell', st.hot?.includes(k) ? 'hot' : '', st.bad?.includes(k) ? 'bad' : '', st.ok?.includes(k) ? 'ok' : '', st.inv?.includes(k) ? 'inv' : ''].join(' ');
    const val = (k, x, y) => `<text class="t-v ${v(k)}" x="${x}" y="${y}" text-anchor="middle">${v(k)}</text>`;
    const on = a => st.arrows.includes(a) ? 'on' : '';
    $('#volDiagram').innerHTML = `<svg class="vol-svg" viewBox="0 0 560 300" xmlns="${SVGNS}">
      <defs>${['--live', '--eden'].map(c => `<marker id="va${c.slice(2)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(${c})"/></marker>`).join('')}</defs>
      <rect class="core-box" x="20" y="16" width="230" height="150" rx="12"/>
      <text class="t-h" x="34" y="38">${L('1-yadro', 'Core 1')} · writer thread</text>
      <text class="t-s" x="34" y="56">stop = true;</text>
      <rect class="${cls('c1reg')}" x="34" y="70" width="90" height="40" rx="8"/><text class="t-s" x="79" y="86" text-anchor="middle">${L('registr', 'register')}</text>${val('c1reg', 79, 102)}
      <rect class="${cls('c1cache')}" x="34" y="116" width="200" height="40" rx="8"/><text class="t-s" x="44" y="140">L1 ${L('kesh', 'cache')}: stop =</text>${val('c1cache', 200, 141)}
      <rect class="core-box" x="310" y="16" width="230" height="150" rx="12"/>
      <text class="t-h" x="324" y="38">${L('2-yadro', 'Core 2')} · reader thread</text>
      <text class="t-s" x="324" y="56">while (!stop) n++;</text>
      <rect class="${cls('c2reg')}" x="324" y="70" width="200" height="40" rx="8"/><text class="t-s" x="334" y="94">${L('registr', 'register')}: stop =</text>${val('c2reg', 490, 95)}
      <rect class="${cls('c2cache')}" x="324" y="116" width="200" height="40" rx="8"/><text class="t-s" x="334" y="140">L1 ${L('kesh', 'cache')}: stop =</text>${val('c2cache', 490, 141)}
      <rect class="ram-box" x="140" y="220" width="280" height="62" rx="12"/>
      <text class="t-h" x="154" y="244">${L('Asosiy xotira (RAM)', 'Main memory (RAM)')}</text>
      <rect class="${cls('ram')}" x="154" y="252" width="252" height="24" rx="6"/><text class="t-s" x="164" y="268">stop =</text>${val('ram', 380, 269)}
      <path class="arr ${on('c1Ram')}" d="M134 158 Q 140 200 200 220" style="stroke:var(--live)" marker-end="url(#valive)"/>
      <path class="arr ${on('ramC2')}" d="M360 220 Q 420 200 424 160" style="stroke:var(--eden)" marker-end="url(#vaeden)"/>
    </svg>`;
    $('#volNote').innerHTML = st.note;
    $('#volNo').textContent = `${volStep + 1} / ${STEPS[volMode].length}`;
    $('#volPrev').disabled = volStep === 0;
    $('#volNext').disabled = volStep === STEPS[volMode].length - 1;
  }
  $('#volMode').innerHTML = `<button type="button" data-vm="plain" class="active">${L("volatile'siz", 'without volatile')}</button><button type="button" data-vm="volatile">${L('volatile bilan', 'with volatile')}</button>`;
  $$('[data-vm]').forEach(b => b.addEventListener('click', () => {
    volMode = b.dataset.vm; volStep = 0;
    $$('[data-vm]').forEach(x => x.classList.toggle('active', x === b));
    volDiagram();
  }));
  $('#volPrev').textContent = L('← Orqaga', '← Back');
  $('#volNext').textContent = L('Keyingi qadam →', 'Next step →');
  $('#volPrev').addEventListener('click', () => { volStep--; volDiagram(); });
  $('#volNext').addEventListener('click', () => { volStep++; volDiagram(); });
  renderCode($('#volCode'), `class Flag {
    boolean plain;          // ${L('oddiy maydon', 'plain field')}
    volatile boolean vol;   // ${L('volatile maydon', 'volatile field')}
}

// reader thread:
while (!flag.plain) n++;    // ${L('yoki', 'or')} while (!flag.vol)

// main thread, 0.7 s ${L('keyin', 'later')}:
flag.plain = true;          // ${L('yoki', 'or')} flag.vol = true`);
  $('#volRun').textContent = L('▶ Haqiqiy JVM\'da tekshirish', '▶ Test it on the real JVM');
  $('#volRun').addEventListener('click', async () => {
    const b = $('#volRun');
    b.disabled = true;
    $('#volOut').innerHTML = `<p class="f-help" style="margin-top:10px"><span class="spinner"></span>${L("Ikki thread ishga tushdi, ~5 s kuting… (Thread'lar bo'limida lab-plain-reader / lab-volatile-reader ni ko'rasiz)", 'Two threads started, wait ~5 s… (you can see lab-plain-reader / lab-volatile-reader in the thread timeline)')}</p>`;
    try {
      const r = await fetch('/api/threads/volatile', { method: 'POST' });
      if (r.status === 409) throw new Error(L('boshqa tajriba ketyapti', 'another experiment is running'));
      const [plain, vol] = await r.json();
      const bn = x => (x / 1e9).toFixed(1);
      $('#volOut').innerHTML = `<div class="vol-res">
        <div style="--c:var(${plain.saw ? '--eden' : '--bad'})"><code>boolean plain</code><b>${plain.saw ? L(`Ko'rdi: ${plain.reactMicros} µs`, `Saw it: ${plain.reactMicros} µs`) : L("✕ Hech qachon ko'rmadi", '✕ Never saw it')}</b>
          ${plain.saw ? L("Bu safar JIT o'qishni chiqarmagan bo'lishi mumkin — kafolat yo'q.", "This time the JIT may not have hoisted the read — there's no guarantee.") : L(`1.5 s kutdik, thread ${bn(plain.iterations)} mlrd marta aylandi va eski qiymatda qoldi. ${plain.stopped ? "Thread.stop() bilan majburan to'xtatildi." : "To'xtatib bo'lmadi — u bitta yadroni band qilib qoladi."}`, `We waited 1.5 s; the thread spun ${bn(plain.iterations)} billion times on the stale value. ${plain.stopped ? 'It was force-stopped with Thread.stop().' : 'It could not be stopped — it keeps one core busy.'}`)}</div>
        <div style="--c:var(${vol.saw ? '--eden' : '--bad'})"><code>volatile boolean vol</code><b>${vol.saw ? L(`✓ Ko'rdi: ${vol.reactMicros} µs`, `✓ Saw it: ${vol.reactMicros} µs`) : L("Ko'rmadi", 'Did not see it')}</b>
          ${L(`Qiymat o'zgargach ${vol.reactMicros} mikrosekundda sikldan chiqdi.`, `Exited the loop ${vol.reactMicros} microseconds after the write.`)}</div></div>`;
    } catch (e) {
      $('#volOut').innerHTML = `<p class="f-help">${esc(e.message)}</p>`;
    } finally { b.disabled = false; }
  });
  $('#volPoints').innerHTML = [
    L("<b>Ko'rinuvchanlik:</b> volatile yozuv boshqa thread'larga darhol ko'rinadi, o'qish esa doim eng yangi qiymatni oladi.", '<b>Visibility:</b> a volatile write is visible to other threads right away, and a volatile read always gets the latest value.'),
    L("<b>Tartib (happens-before):</b> volatile yozishdan oldingi barcha yozuvlar, shu o'zgaruvchini o'qigan thread'ga ko'rinadi. Masalan: <code>data = 42; ready = true;</code> → <code>if (ready) data</code> doim 42.", '<b>Ordering (happens-before):</b> everything written before a volatile write is visible to a thread that reads that variable. E.g. <code>data = 42; ready = true;</code> → <code>if (ready) data</code> is always 42.'),
    L("<b>Atomarlik YO'Q:</b> <code>volatile count++</code> baribir yo'qotadi (yuqoridagi race tajribasi). Hisoblagich uchun AtomicInteger / LongAdder.", '<b>NOT atomic:</b> <code>volatile count++</code> still loses updates (see the race experiment above). Use AtomicInteger / LongAdder for counters.'),
    L("<b>Qachon ishlatiladi:</b> to'xtatish bayroqlari, bir marta yoziladigan konfiguratsiya, double-checked locking. Bir nechta o'zgaruvchini birga o'zgartirish kerak bo'lsa — synchronized yoki Lock.", '<b>When to use it:</b> stop flags, write-once configuration, double-checked locking. When several variables must change together — synchronized or a Lock.'),
  ].map(x => `<div>${x}</div>`).join('');
  volDiagram();

  /* ---------- FAQ ---------- */
  const FAQ = [
    [L('Process va thread farqi nima?', 'Process vs thread?'), L("Process — OS'dagi alohida dastur, o'z xotirasi bilan (bitta JVM = bitta process). Thread — process ichidagi bajarilish oqimi: barcha thread'lar <b>heap'ni bo'lishadi</b>, lekin har birining o'z stack'i bor. Shuning uchun thread'lar o'rtasida ma'lumot almashish oson, lekin sinxronizatsiya kerak.", "A process is a separate program in the OS with its own memory (one JVM = one process). A thread is a flow of execution inside a process: all threads <b>share the heap</b>, but each has its own stack. That makes sharing data easy — and synchronisation necessary.")],
    [L('Yadro va thread farqi? Hyper-threading nima?', 'Cores vs threads? What is hyper-threading?'), L("Yadro — jismoniy hisoblash bloki: bir vaqtda bitta thread'ni bajaradi. Hyper-threading (SMT) bitta yadroni OS'ga ikkita mantiqiy yadro qilib ko'rsatadi, lekin tezlik 2× emas (~20–30%). Java'dagi availableProcessors() mantiqiy yadrolar sonini beradi.", "A core is a physical execution unit: it runs one thread at a time. Hyper-threading (SMT) makes one core look like two logical cores to the OS, but it's not 2× faster (~20–30%). Java's availableProcessors() returns the number of logical cores.")],
    [L("Nima uchun ko'proq thread har doim tezroq emas?", "Why aren't more threads always faster?"), L("CPU-bound ishda tezlik yadrolar soni bilan cheklangan: undan ortiq thread'lar navbat kutadi, context switch, kesh yo'qotish va xotira sarfi qo'shiladi. Qulf bo'lsa — ish ketma-ket bo'lib qoladi (Amdahl qonuni). Yuqorida <b>CPU</b> va <b>Bitta qulf</b> slayderlari buni ko'rsatadi.", "For CPU-bound work speed is capped by the number of cores: extra threads just queue, adding context switches, cache misses and memory. With a lock the work becomes sequential (Amdahl's law). The <b>CPU-bound</b> and <b>One lock</b> sliders above show this.")],
    [L('Context switch nima?', 'What is a context switch?'), L("OS bitta yadroda ishlayotgan thread'ni to'xtatib, uning registrlarini saqlaydi va boshqasini yuklaydi. Bu bir necha mikrosekund oladi va kesh'ni sovutadi. Thread'lar yadrolardan ko'p bo'lsa, bu juda tez-tez sodir bo'ladi.", "The OS pauses the thread running on a core, saves its registers and loads another one. It costs a few microseconds and cools the caches. With more threads than cores it happens very often.")],
    [L('RUNNABLE har doim CPU ishlatyapti degani emasmi?', "Doesn't RUNNABLE always mean using the CPU?"), L("Yo'q. RUNNABLE — \"ishlashga tayyor\" degani: thread hozir yadroda bo'lishi yoki navbatda turishi mumkin. Native kodda tarmoqni kutayotgan thread ham (masalan, server socket accept/epoll) Java uchun RUNNABLE, lekin CPU 0%. Vaqt chizig'ida u och rangda ko'rinadi.", "No. RUNNABLE means \"ready to run\": the thread may be on a core or waiting in the run queue. A thread waiting for the network in native code (e.g. server socket accept/epoll) is also RUNNABLE to Java, yet uses 0% CPU. It shows up pale in the timeline.")],
    [L('synchronized va ReentrantLock farqi?', 'synchronized vs ReentrantLock?'), L("Ikkalasi ham bir vaqtda bitta thread'ni ichkariga kiritadi va happens-before beradi. synchronized sodda, blokdan chiqqanda o'zi bo'shaydi; kutayotgan thread BLOCKED bo'ladi. ReentrantLock — tryLock(timeout), lockInterruptibly(), adolatli navbat, bir nechta Condition; kutayotgan thread WAITING bo'ladi. Deadlock'ni interrupt bilan ochish faqat lockInterruptibly bilan mumkin.", "Both let one thread in at a time and give happens-before. synchronized is simpler and releases automatically; a waiting thread is BLOCKED. ReentrantLock adds tryLock(timeout), lockInterruptibly(), fair ordering and multiple Conditions; a waiting thread is WAITING. Breaking a deadlock with interrupt only works with lockInterruptibly.")],
    [L("Thread pool hajmini qanday tanlash kerak?", 'How do I size a thread pool?'), L("CPU-bound: ≈ yadrolar soni (yoki +1). IO-bound: ko'proq — taxminan yadrolar × (1 + kutish vaqti / ishlash vaqti). Haddan tashqari katta pool xotira va context switch'ga sarflanadi, kichigi esa navbat hosil qiladi.", 'CPU-bound: ≈ number of cores (or +1). IO-bound: more — roughly cores × (1 + wait time / compute time). An oversized pool wastes memory and context switches; an undersized one builds a queue.')],
    [L('Virtual thread (Java 21) nima?', 'What are virtual threads (Java 21)?'), L("Platform thread = bitta OS thread (~1 MB stack, yaratish qimmat). Virtual thread — JVM boshqaradigan yengil thread: millionlab yaratish mumkin, bloklovchi IO paytida OS thread'ni bo'shatib beradi. CPU-bound ishni tezlashtirmaydi, lekin IO-bound serverlarda ko'p thread muammosini yo'qotadi. Bu laboratoriya Java 17 da ishlaydi, shuning uchun virtual thread'lar ko'rsatilmagan.", "A platform thread = one OS thread (~1 MB stack, costly to create). A virtual thread is a lightweight thread managed by the JVM: you can create millions, and it releases its OS thread during blocking IO. It doesn't speed up CPU-bound work, but removes the too-many-threads problem in IO-bound servers. This lab runs on Java 17, so virtual threads aren't shown.")],
  ];
  $('#thFaq').innerHTML = FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="ans"><p>${a}</p></div></details>`).join('');

  // The core count is needed before the race/volatile parts render.
  api('GET', '/jvm').then(i => { cores = cores || i.cpus; raceCtrl(); if (!$('#thFields').children.length) buildControls(); });
})();

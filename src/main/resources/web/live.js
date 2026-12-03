'use strict';
/* Section 5: this server's real JVM: memory pools, chart over time, GC events, load generators. */

(() => {
  const KINDS = [
    { k: 'eden', label: 'Eden', c: '--eden' },
    { k: 'survivor', label: 'Survivor', c: '--surv' },
    { k: 'old', label: 'Old Gen', c: '--old' },
  ];
  const NONHEAP = [
    { k: 'metaspace', label: 'Metaspace', c: '--meta' },
    { k: 'codecache', label: 'Code cache', c: '--code' },
  ];
  const WINDOW = 120_000;
  const hist = []; // {ts, eden, survivor, old, committed}
  const gcMarks = []; // {ts, major}

  $('#liveLegend').innerHTML = KINDS.map(k => `<span><i style="background:var(${k.c})"></i>${k.label}</span>`).join('') + '<span><i style="background:transparent;border:1.5px dashed var(--text-2)"></i>heap committed</span>';

  /* ---------- pool bars ---------- */
  function bars(s) {
    const used = k => poolsOf(s, k).reduce((a, p) => a + p.used, 0);
    const comm = k => poolsOf(s, k).reduce((a, p) => a + p.committed, 0);
    const names = k => poolsOf(s, k).map(p => p.name).join(', ');
    const scale = s.heapMax;
    let html = KINDS.map(({ k, label, c }) => `
      <div class="pbar" style="--c:var(${c})">
        <div class="pbar-top"><b><i></i>${label}</b><span>${fmtMB(used(k))} / ${fmtMB(comm(k))} committed</span></div>
        <div class="pbar-track"><div class="pbar-commit" style="width:${(comm(k) / scale * 100).toFixed(2)}%"></div><div class="pbar-used" style="width:${(used(k) / scale * 100).toFixed(2)}%"></div></div>
        <div class="pbar-sub">${esc(names(k))} · ${L('shkala', 'scale')}: heap max ${fmtMB(scale)}</div>
      </div>`).join('');
    const nh = Math.max(...NONHEAP.map(n => comm(n.k)), 1);
    html += `<div class="col-h" style="margin-top:16px">${L("Heap'dan tashqari (non-heap)", 'Outside the heap (non-heap)')}</div>` + NONHEAP.map(({ k, label, c }) => `
      <div class="pbar" style="--c:var(${c})">
        <div class="pbar-top"><b><i></i>${label}</b><span>${fmtMB(used(k))} / ${fmtMB(comm(k))}</span></div>
        <div class="pbar-track"><div class="pbar-commit" style="width:${(comm(k) / nh * 100).toFixed(2)}%"></div><div class="pbar-used" style="width:${(used(k) / nh * 100).toFixed(2)}%"></div></div>
      </div>`).join('');
    $('#poolBars').innerHTML = html;
    const young = s.gcs.filter(g => /Young|Scavenge|Copy|ParNew/.test(g.name));
    const major = s.gcs.filter(g => !/Young|Scavenge|Copy|ParNew|Concurrent/.test(g.name));
    const cnt = xs => xs.reduce((a, g) => a + g.count, 0), tm = xs => xs.reduce((a, g) => a + g.timeMs, 0);
    $('#jvmKv').innerHTML = [
      [L('Heap ishlatilgan', 'Heap used'), `${fmtMB(s.heapUsed)} / ${fmtMB(s.heapMax)}`],
      ['Young GC', L(`${cnt(young)} marta · ${tm(young)} ms`, `${cnt(young)} times · ${tm(young)} ms`)],
      ['Old / Full GC', L(`${cnt(major)} marta · ${tm(major)} ms`, `${cnt(major)} times · ${tm(major)} ms`)],
      [L("Thread'lar", 'Threads'), s.threads],
      [L("Yuklangan class'lar", 'Loaded classes'), s.loadedClasses],
      [L('Jami ajratildi', 'Total allocated'), `${s.allocatedMb} MB`],
    ].map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
    $('#retainInfo').textContent = L(`Ushlab turilgan: ${s.retainedMb} MB (statik ro'yxatda — GC uni yig'a olmaydi, chunki u root'dan yetib boriladi). Chegara: heap max'ning 60%.`, `Retained: ${s.retainedMb} MB (in a static list — the GC can't collect it because it is reachable from a root). Limit: 60% of heap max.`);
  }

  /* ---------- chart ---------- */
  const cv = $('#liveChart');
  function draw() {
    if ($('[data-page="live"]').hidden) return;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = 260;
    if (!w) return;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = h * dpr; cv.style.height = h + 'px'; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const now = Date.now(), pl = 54, pr = 8, pt = 10, pb = 24, cw = w - pl - pr, ch = h - pt - pb;
    while (hist.length && hist[0].ts < now - WINDOW - 2000) hist.shift();
    while (gcMarks.length && gcMarks[0].ts < now - WINDOW) gcMarks.shift();
    let max = 32 * MB;
    for (const p of hist) max = Math.max(max, p.committed, p.eden + p.survivor + p.old);
    const step = max > 256 * MB ? 64 * MB : max > 96 * MB ? 32 * MB : 16 * MB;
    max = Math.ceil(max * 1.08 / step) * step;
    const X = ts => pl + cw - ((now - ts) / WINDOW) * cw, Y = v => pt + ch - (v / max) * ch;
    const font = getComputedStyle(document.body).fontFamily;
    g.font = `11px ${font}`;
    g.strokeStyle = css('--grid'); g.fillStyle = css('--muted'); g.lineWidth = 1; g.textAlign = 'right';
    for (let v = 0; v <= max; v += step) {
      const y = Math.round(Y(v)) + .5;
      g.beginPath(); g.moveTo(pl, y); g.lineTo(w - pr, y); g.stroke();
      g.fillText(`${v / MB} MB`, pl - 6, y + 4);
    }
    g.textAlign = 'center';
    for (let s = 0; s <= 120; s += 30) { g.textAlign = s === 0 ? 'right' : s === 120 ? 'left' : 'center'; g.fillText(s === 0 ? L('hozir', 'now') : `−${s} s`, X(now - s * 1000), h - 6); }
    if (hist.length > 1) {
      // Bottom to top: Old, Survivor, Eden.
      const layers = [['old', '--old'], ['survivor', '--surv'], ['eden', '--eden']];
      const base = hist.map(() => 0);
      for (const [k, c] of layers) {
        g.beginPath();
        hist.forEach((p, i) => { const x = X(p.ts), y = Y(base[i] + p[k]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        for (let i = hist.length - 1; i >= 0; i--) g.lineTo(X(hist[i].ts), Y(base[i]));
        g.closePath();
        g.fillStyle = css(c); g.globalAlpha = .85; g.fill(); g.globalAlpha = 1;
        hist.forEach((p, i) => base[i] += p[k]);
      }
      g.setLineDash([5, 4]); g.strokeStyle = css('--text-2'); g.lineWidth = 1.2;
      g.beginPath();
      hist.forEach((p, i) => { const x = X(p.ts), y = Y(p.committed); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke(); g.setLineDash([]);
    }
    for (const m of gcMarks) {
      const x = Math.round(X(m.ts)) + .5;
      if (x < pl) continue;
      g.strokeStyle = css(m.major ? '--old' : '--text'); g.globalAlpha = m.major ? .9 : .35; g.lineWidth = m.major ? 2.5 : 1;
      g.beginPath(); g.moveTo(x, pt); g.lineTo(x, pt + ch); g.stroke(); g.globalAlpha = 1;
      if (m.major) { g.fillStyle = css('--old'); g.textAlign = 'left'; g.fillText(m.label, Math.min(x + 4, w - 60), pt + 12); }
    }
  }
  setInterval(draw, 400);
  Tabs.onShow('live', draw);

  /* ---------- GC events ---------- */
  const isMajor = ev => /Old|Full|MarkSweep|Tenured/.test(ev.name) || /major/i.test(ev.action);
  function delta(ev, k) {
    const b = ev.before[k] ?? 0, a = ev.after[k] ?? 0, d = a - b;
    return `<span class="delta">${fmtMB(b)} → ${fmtMB(a)} <span class="${d < 0 ? 'dn' : 'up'}">${d === 0 ? '' : (d < 0 ? '▼' : '▲') + fmtMB(Math.abs(d))}</span></span>`;
  }
  let gcCount = 0;
  Live.on('gc', ev => {
    const major = isMajor(ev);
    gcMarks.push({ ts: ev.ts, major, label: ev.cause === 'System.gc()' ? 'System.gc()' : 'Full GC' });
    const tb = $('#gcRows');
    $('.empty', tb)?.remove();
    const t = new Date(ev.ts).toLocaleTimeString(TIME_LOCALE, { hour12: false });
    tb.insertAdjacentHTML('afterbegin', `<tr class="fresh"><td class="mono">${t}</td><td><span class="gc-kind${major ? ' major' : ''}">${esc(ev.name)}</span></td><td>${esc(ev.cause)}</td><td class="num mono">${ev.durationMs} ms</td><td>${delta(ev, 'eden')}</td><td>${delta(ev, 'survivor')}</td><td>${delta(ev, 'old')}</td></tr>`);
    while (tb.children.length > 100) tb.lastChild.remove();
    gcCount++;
    insight(ev, major);
  });
  function insight(ev, major) {
    const d = k => (ev.after[k] ?? 0) - (ev.before[k] ?? 0);
    let txt;
    if (ev.cause === 'System.gc()') {
      txt = L(`<b>System.gc()</b> → ${esc(ev.name)}, ${ev.durationMs} ms. HotSpot buni odatda <b>Full GC</b> sifatida bajaradi: butun heap tekshiriladi. Old ${d('old') < 0 ? `${fmtMB(-d('old'))} ga kamaydi` : "kamaymadi — u yerdagi obyektlar tirik"}.`, `<b>System.gc()</b> → ${esc(ev.name)}, ${ev.durationMs} ms. HotSpot usually runs it as a <b>Full GC</b>: the whole heap is examined. Old ${d('old') < 0 ? `shrank by ${fmtMB(-d('old'))}` : "didn't shrink — the objects there are alive"}.`);
    } else if (/Concurrent/.test(ev.name)) {
      txt = L(`<b>${esc(ev.name)}</b> — G1 ilova bilan <b>parallel</b> (concurrent) ravishda Old'ni belgilab chiqmoqda. Ilova to'xtamaydi.`, `<b>${esc(ev.name)}</b> — G1 is marking Old <b>concurrently</b> with the application. The app keeps running.`);
    } else if (major) {
      txt = L(`<b>${esc(ev.name)}</b> (${esc(ev.cause)}) — ${ev.durationMs} ms. Old ham tekshirildi.`, `<b>${esc(ev.name)}</b> (${esc(ev.cause)}) — ${ev.durationMs} ms. Old was examined too.`);
    } else {
      txt = `<b>Young GC</b> (${esc(ev.cause)}), ${ev.durationMs} ms: Eden ${fmtMB(ev.before.eden ?? 0)} → ${fmtMB(ev.after.eden ?? 0)}. `
        + L(`Tirik obyektlar Survivor'ga ko'chdi${d('old') > MB / 10 ? `, ${fmtMB(d('old'))} Old'ga o'tdi (promotion)` : ''}. `, `Live objects were copied to Survivor${d('old') > MB / 10 ? `, ${fmtMB(d('old'))} promoted to Old` : ''}. `)
        + (Live.snap?.retainedMb ? L("Ushlab turilgan massivlar har safar omon qolib, oxiri Old'ga o'tadi.", 'The retained arrays survive every time and eventually move to Old.') : L("Axlat oqimi deyarli butunlay o'ldi — generational hipoteza amalda.", 'The garbage stream died almost entirely — the generational hypothesis in action.'));
    }
    $('#liveInsight').innerHTML = txt;
  }

  /* ---------- controls ---------- */
  const churn = $('#churn');
  paintRange(churn);
  let churnTimer, churnTouched = 0;
  churn.addEventListener('input', () => {
    churnTouched = Date.now();
    $('#churnOut').textContent = `${churn.value} MB/s`;
    paintRange(churn);
    clearTimeout(churnTimer);
    churnTimer = setTimeout(() => api('POST', `/live/churn?mb=${churn.value}`), 150);
  });
  $$('[data-live]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.live;
    const path = { retain10: '/live/retain?mb=10', retain50: '/live/retain?mb=50', release: '/live/release', garbage: '/live/garbage?mb=50', gc: '/live/gc', humongous: '/live/humongous?mb=8' }[a];
    api('POST', path).then(bars).catch(console.error);
    if (a === 'release') $('#liveInsight').innerHTML = L("Ro'yxat tozalandi — massivlarga endi havola yo'q. Lekin Old darhol kamaymaydi: u faqat Old'ni ham yig'adigan GC'da (Mixed / Full) bo'shaydi. <b>System.gc()</b> ni bosib ko'ring.", "The list was cleared — nothing references the arrays any more. But Old doesn't shrink right away: it is only freed by a GC that also collects Old (Mixed / Full). Try <b>System.gc()</b>.");
    if (a === 'humongous') $('#liveInsight').innerHTML = L("<b>Humongous obyekt.</b> G1 heap'ni teng region'larga bo'ladi (bu yerda 1 MB). Region'ning yarmidan katta massiv Eden'ga sig'maydi va to'g'ridan-to'g'ri Old'dagi ketma-ket region'larga joylanadi — Old darhol o'sganini ko'ring. Katta vaqtinchalik massivlar shuning uchun qimmat.", "<b>Humongous object.</b> G1 splits the heap into equal regions (1 MB here). An array larger than half a region skips Eden and goes straight into contiguous regions in Old — watch Old jump immediately. That's why large temporary arrays are expensive.");
    if (a.startsWith('retain')) $('#liveInsight').innerHTML = L("Massivlar statik ro'yxatga qo'shildi — bu <b>memory leak</b>'ning modeli. Ular GC root'dan yetib boriladi, shuning uchun hech qachon yig'ilmaydi va bir necha Young GC'dan keyin Old'ga o'tadi.", 'The arrays were added to a static list — a model of a <b>memory leak</b>. They are reachable from a GC root, so they are never collected and move to Old after a few Young GCs.');
  }));

  Live.on('live', s => {
    hist.push({ ts: s.ts, eden: sumUsed(s, 'eden'), survivor: sumUsed(s, 'survivor'), old: sumUsed(s, 'old'), committed: s.heapCommitted });
    if (Date.now() - churnTouched > 2000 && +churn.value !== s.churnMbPerSec) { churn.value = s.churnMbPerSec; paintRange(churn); $('#churnOut').textContent = `${s.churnMbPerSec} MB/s`; }
    if (!$('[data-page="live"]').hidden) bars(s);
  });
  Tabs.onShow('live', () => Live.snap && bars(Live.snap));
})();

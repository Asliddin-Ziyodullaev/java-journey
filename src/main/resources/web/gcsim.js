'use strict';
/* Section 4: generational GC simulator (teaching model: Eden + S0/S1 + Old, copying minor GC, mark-compact full GC). */

const Gc = (() => {
  const sim = $('#gcSim'), layer = $('#gcObjs'), svg = $('#gcArrows');
  const cfg = { eden: 12, surv: 4, old: 14, tenure: 3, speed: 1 };
  const SLOTS = { eden: 'slotsEden', s0: 'slotsS0', s1: 'slotsS1', old: 'slotsOld' };
  const NAME = { eden: 'Eden', s0: 'S0', s1: 'S1', old: 'Old' };
  const MAX_VARS = 6;
  let objs, vars, from, to, nextId, varN, selected, busy = false;

  const S = ms => sleep(ms / cfg.speed);
  const size = r => r === 'eden' ? cfg.eden : r === 'old' ? cfg.old : cfg.surv;
  const inRegion = r => [...objs.values()].filter(o => o.region === r).sort((a, b) => a.slot - b.slot);

  /* ---------- state ---------- */
  function resetState() {
    layer.innerHTML = '';
    objs = new Map(); vars = []; from = 's0'; to = 's1'; nextId = 1; varN = 1; selected = null;
    $('#gcLog').innerHTML = '';
    buildSlots();
  }
  function buildSlots() {
    for (const [r, id] of Object.entries(SLOTS)) $('#' + id).innerHTML = '<div class="slot"></div>'.repeat(size(r));
  }
  function freeSlot(r) {
    const used = new Set(inRegion(r).map(o => o.slot));
    for (let i = 0; i < size(r); i++) if (!used.has(i)) return i;
    return -1;
  }
  function create(region, slot) {
    const o = { id: nextId++, region, slot, age: 0, refs: new Set(), live: false, dead: false, el: document.createElement('div') };
    o.el.addEventListener('click', () => { if (busy) return; selected = selected === o ? null : o; render(); });
    layer.appendChild(o.el);
    objs.set(o.id, o);
    place(o, false);
    paint(o);
    o.el.classList.add('new');
    return o;
  }
  function place(o, animate = true) {
    const slot = $('#' + SLOTS[o.region]).children[o.slot];
    if (!slot) return;
    const p = relRect(slot, sim);
    if (!animate) o.el.style.transition = 'none';
    o.el.style.left = p.x + 'px';
    o.el.style.top = p.y + 'px';
    if (!animate) { void o.el.offsetWidth; o.el.style.transition = ''; }
  }
  function paint(o) {
    o.el.className = `gobj in-${o.region}${o === selected ? ' sel' : ''}${o.live ? ' live' : ''}${o.dead ? ' dead' : ''}`;
    o.el.innerHTML = `#${o.id}<span class="age" title="${L('yoshi', 'age')}">${o.age}</span>`;
    o.el.title = `#${o.id} · ${NAME[o.region]} · ${L('yoshi', 'age')} ${o.age}${o.refs.size ? ' · → ' + [...o.refs].map(r => '#' + r).join(', ') : ''}`;
  }
  function log(kind, html) {
    const ul = $('#gcLog');
    ul.insertAdjacentHTML('afterbegin', `<li class="${kind}">${html}</li>`);
    while (ul.children.length > 80) ul.lastChild.remove();
  }
  function setPhase(stw, text) {
    const ph = $('#gcPhase');
    ph.classList.toggle('stw', stw);
    sim.classList.toggle('stw', stw);
    ph.lastChild.textContent = text || (stw ? 'Stop-the-world' : L('Ilova ishlayapti', 'Application running'));
  }

  /* ---------- rendering ---------- */
  function render() {
    $('#gcVars').innerHTML = vars.map((v, i) => `<div class="gvar${v.target == null ? ' null' : ''}" data-i="${i}" title="${v.target == null ? (selected ? `${L('Bosing', 'Click')}: ${v.name} = #${selected.id}` : 'null') : `${L('Bosing', 'Click')}: ${v.name} = null`}"><span>${v.name}</span><span class="vv">${v.target == null ? 'null' : '→ #' + v.target}</span></div>`).join('')
      || `<p class="muted">${L("Hali o'zgaruvchi yo'q", 'No variables yet')}</p>`;
    $$('#gcVars .gvar').forEach(el => el.addEventListener('click', () => toggleVar(+el.dataset.i)));
    $('#cntEden').textContent = `${inRegion('eden').length}/${cfg.eden}`;
    $('#cntOld').textContent = `${inRegion('old').length}/${cfg.old}`;
    $('#ftS0').textContent = from === 's0' ? 'from' : 'to';
    $('#ftS1').textContent = from === 's1' ? 'from' : 'to';
    $('#btnChild').disabled = busy || !selected;
    $('#btnChild').textContent = selected ? L(`+ #${selected.id} ga bog'lash`, `+ link to #${selected.id}`) : L("+ tanlanganga bog'lash", '+ link to selected');
    $$('[data-gc]').forEach(b => { if (b.id !== 'btnChild') b.disabled = busy; });
    objs.forEach(paint);
    arrows();
  }
  function arrows() {
    const list = [];
    vars.forEach((v, i) => {
      const o = objs.get(v.target);
      if (o) list.push({ from: $(`#gcVars .gvar[data-i="${i}"]`), to: o.el, color: '--stack' });
    });
    objs.forEach(o => o.refs.forEach(r => {
      const t = objs.get(r);
      if (t) list.push({ from: o.el, to: t.el, color: o.dead ? '--dead' : '--text-2', side: 'bottom', dashed: o.dead });
    }));
    drawArrows(svg, sim, list);
  }
  let animUntil = 0;
  function redrawFor(ms) {
    const start = !animUntil || animUntil < performance.now();
    animUntil = Math.max(animUntil, performance.now() + ms);
    if (!start) return;
    const loop = () => { arrows(); if (performance.now() < animUntil) requestAnimationFrame(loop); else animUntil = 0; };
    requestAnimationFrame(loop);
  }
  function relayout() { objs.forEach(o => place(o, false)); arrows(); }

  /* ---------- reachability ---------- */
  function reach(youngOnly) {
    const live = new Set(), order = [], q = [];
    const push = id => {
      const o = objs.get(id);
      if (!o || live.has(id) || (youngOnly && o.region === 'old')) return;
      live.add(id); order.push(o); q.push(o);
    };
    vars.forEach(v => push(v.target));
    let cardRoots = 0;
    if (youngOnly) objs.forEach(o => { if (o.region === 'old') o.refs.forEach(r => { if (objs.get(r)?.region !== 'old') { cardRoots++; push(r); } }); });
    while (q.length) q.shift().refs.forEach(push);
    return { live, order, cardRoots };
  }

  /* ---------- allocation ---------- */
  async function alloc() {
    let s = freeSlot('eden');
    if (s < 0) {
      log('stw', L("<b>Eden to'ldi</b> — yangi obyektga joy yo'q, shuning uchun Minor GC avtomatik ishga tushdi.", '<b>Eden is full</b> — no room for the new object, so a Minor GC starts automatically.'));
      await minorGC();
      s = freeSlot('eden');
      if (s < 0) {
        await fullGC();
        s = freeSlot('eden');
        if (s < 0) { log('oom', L("<b>java.lang.OutOfMemoryError: Java heap space</b> — GC'dan keyin ham joy yo'q: barcha obyektlar tirik. O'zgaruvchilarni null qiling yoki ↺ Tozalash.", '<b>java.lang.OutOfMemoryError: Java heap space</b> — still no room after GC: every object is alive. Set some variables to null or press ↺ Reset.')); return null; }
      }
    }
    const o = create('eden', s);
    render();
    return o;
  }

  /* ---------- Minor GC ---------- */
  async function minorGC() {
    setPhase(true, 'Stop-the-world · Minor GC');
    log('stw', L("<b>Minor GC</b> boshlandi. Ilova thread'lari to'xtatildi (stop-the-world). Faqat <b>Young generation</b> tekshiriladi — Old'ga tegilmaydi.", '<b>Minor GC</b> started. Application threads are paused (stop-the-world). Only the <b>Young generation</b> is examined — Old is left alone.'));
    await S(600);
    const young = [...objs.values()].filter(o => o.region !== 'old');
    const { live, order, cardRoots } = reach(true);
    log('mark', L(`<b>1. Mark.</b> GC roots'dan (stack o'zgaruvchilari${cardRoots ? ", hamda Old'dan Young'ga havolalar — card table" : ''}) boshlab havolalar bo'ylab yuramiz. Yo'lda uchragan har obyekt — tirik.`, `<b>1. Mark.</b> Starting from the GC roots (stack variables${cardRoots ? ', plus Old→Young references — the card table' : ''}) we follow references. Every object reached is alive.`));
    for (const o of order) { o.live = true; paint(o); await S(280); }
    const dead = young.filter(o => !live.has(o.id));
    dead.forEach(o => { o.dead = true; paint(o); });
    redrawFor(50);
    log('sweep', L(`Natija: <b>${order.length} ta tirik</b>, <b>${dead.length} ta axlat</b> (ularga hech qaysi root'dan yo'l yo'q).`, `Result: <b>${order.length} live</b>, <b>${dead.length} garbage</b> (no root leads to them).`));
    await S(900);

    // Copy plan: if it doesn't fit into Old, that's a promotion failure → Full GC.
    let freeTo = size(to) - inRegion(to).length, freeOld = size('old') - inRegion('old').length;
    const plan = order.map(o => {
      const age = o.age + 1;
      if (age >= cfg.tenure) return { o, dest: 'old', why: 'age' };
      if (freeTo > 0) { freeTo--; return { o, dest: to }; }
      return { o, dest: 'old', why: 'overflow' };
    });
    const needOld = plan.filter(p => p.dest === 'old').length;
    if (needOld > freeOld) {
      log('oom', L(`<b>Promotion failed:</b> ${needOld} ta obyektni Old'ga o'tkazish kerak, lekin u yerda ${freeOld} ta joy bor. Minor GC davom eta olmaydi → <b>Full GC</b>.`, `<b>Promotion failed:</b> ${needOld} objects must move to Old but there are only ${freeOld} free slots. The Minor GC can't continue → <b>Full GC</b>.`));
      objs.forEach(o => { o.live = false; o.dead = false; });
      render();
      await S(700);
      await fullGC(true);
      return;
    }

    log('copy', L(`<b>2. Copy.</b> Tirik obyektlar Eden va ${NAME[from]} (from) dan <b>${NAME[to]}</b> (to) ga ko'chiriladi, har birining yoshi +1.`, `<b>2. Copy.</b> Live objects are copied from Eden and ${NAME[from]} (from) into <b>${NAME[to]}</b> (to), each one's age +1.`));
    for (const { o, dest, why } of plan) {
      o.age++;
      o.region = dest;
      o.slot = freeSlot(dest);
      o.live = false;
      place(o); paint(o); redrawFor(750);
      if (why === 'age') log('promo', L(`#${o.id} yoshi <b>${o.age}</b> ga yetdi (chegara ${cfg.tenure}) → <b>Old generation</b>'ga o'tkazildi (promotion / tenuring).`, `#${o.id} reached age <b>${o.age}</b> (threshold ${cfg.tenure}) → promoted to the <b>Old generation</b> (tenuring).`));
      if (why === 'overflow') log('promo', L(`${NAME[to]} to'la — #${o.id} muddatidan oldin Old'ga o'tdi (<b>premature promotion</b>). Bu Old'ni tezroq to'ldiradi.`, `${NAME[to]} is full — #${o.id} moved to Old early (<b>premature promotion</b>). This fills Old faster.`));
      await S(380);
    }
    await S(300);
    dead.forEach(o => o.el.classList.add('gone'));
    await S(450);
    dead.forEach(o => { o.el.remove(); objs.delete(o.id); if (selected === o) selected = null; });
    log('sweep', L(`<b>3. Tozalash.</b> Eden va ${NAME[from]} butunlay bo'sh deb belgilandi. Axlat bittalab o'chirilmaydi — tirik obyektlar chiqib ketgach, hudud bir zarbada bo'shaydi. Shuning uchun obyektlarning ko'pi o'lganda Minor GC juda arzon.`, `<b>3. Clear.</b> Eden and ${NAME[from]} are marked completely empty. Garbage isn't freed one by one — once live objects have moved out, the whole area is reclaimed at once. That's why a Minor GC is cheap when most objects are dead.`));
    [from, to] = [to, from];
    setPhase(false);
    log('ok', L(`Minor GC tugadi. Survivor'lar rollarini almashtirdi: endi from = <b>${NAME[from]}</b>, to = <b>${NAME[to]}</b>. Ilova davom etadi.`, `Minor GC finished. The survivors swapped roles: now from = <b>${NAME[from]}</b>, to = <b>${NAME[to]}</b>. The application resumes.`));
    render();
  }

  /* ---------- Full GC ---------- */
  async function fullGC(nested = false) {
    setPhase(true, 'Stop-the-world · Full GC');
    log('stw', L("<b>Full GC</b> — butun heap (Young + Old) tekshiriladi. Eng uzun stop-the-world pauza.", '<b>Full GC</b> — the whole heap (Young + Old) is examined. The longest stop-the-world pause.'));
    await S(600);
    const { live, order } = reach(false);
    log('mark', L("<b>1. Mark.</b> Root'lardan boshlab barcha hududlardagi obyektlar bo'ylab yuramiz.", '<b>1. Mark.</b> Starting from the roots we walk objects in every region.'));
    for (const o of order) { o.live = true; paint(o); await S(220); }
    const dead = [...objs.values()].filter(o => !live.has(o.id));
    dead.forEach(o => { o.dead = true; paint(o); });
    redrawFor(50);
    log('sweep', L(`<b>2. Sweep.</b> ${order.length} ta tirik, ${dead.length} ta axlat${dead.some(o => o.region === 'old') ? " — shu jumladan Old'dagi obyektlar ham (Minor GC ularni hech qachon yig'maydi)" : ''}.`, `<b>2. Sweep.</b> ${order.length} live, ${dead.length} garbage${dead.some(o => o.region === 'old') ? ' — including objects in Old (a Minor GC never collects those)' : ''}.`));
    await S(900);
    dead.forEach(o => o.el.classList.add('gone'));
    await S(450);
    dead.forEach(o => { o.el.remove(); objs.delete(o.id); if (selected === o) selected = null; });
    objs.forEach(o => { o.live = false; paint(o); });
    log('copy', L("<b>3. Compact.</b> Tirik obyektlar hudud boshiga suriladi: bo'sh joylar bitta yaxlit blokka yig'iladi, fragmentatsiya yo'qoladi. Ko'chgan obyektlarga barcha havolalar yangilanadi — shuning uchun bu sekin.", '<b>3. Compact.</b> Live objects slide to the start of each region: free space becomes one contiguous block, fragmentation disappears. Every reference to a moved object is updated — which is why this is slow.'));
    for (const r of ['old', 'eden', 's0', 's1']) {
      inRegion(r).forEach((o, i) => { if (o.slot !== i) { o.slot = i; place(o); } });
      redrawFor(750);
      await S(250);
    }
    await S(400);
    setPhase(false);
    log('ok', L('Full GC tugadi. Ilova davom etadi.', 'Full GC finished. The application resumes.'));
    render();
  }

  /* ---------- user actions ---------- */
  async function act(fn) {
    if (busy) return;
    busy = true; render();
    try { await fn(); } finally { busy = false; objs.forEach(o => { o.live = false; o.dead = false; }); render(); }
  }
  async function newVar() {
    let v = vars.find(x => x.target == null);
    if (!v && vars.length >= MAX_VARS) { log('oom', L(`Ko'pi bilan ${MAX_VARS} ta o'zgaruvchi. Birini bosib null qiling — keyin u qayta ishlatiladi.`, `At most ${MAX_VARS} variables. Click one to set it to null — it will then be reused.`)); return; }
    const o = await alloc();
    if (!o) return;
    if (!v) { v = { name: `o${varN++}`, target: null }; vars.push(v); }
    v.target = o.id;
    log('', L(`<b>Obj ${v.name} = new Obj();</b> — #${o.id} Eden'ga joylandi, ${v.name} (stack) unga ishora qiladi.`, `<b>Obj ${v.name} = new Obj();</b> — #${o.id} was placed in Eden, ${v.name} (on the stack) points to it.`));
  }
  async function newTemp(quiet) {
    const o = await alloc();
    if (o && !quiet) log('', L(`<b>new Obj();</b> — #${o.id} yaratildi, lekin hech qayerga saqlanmadi (masalan, sikl ichidagi vaqtinchalik obyekt). U darhol axlatga aylanadi.`, `<b>new Obj();</b> — #${o.id} was created but not stored anywhere (e.g. a temporary inside a loop). It is garbage right away.`));
    return o;
  }
  async function newChild() {
    const pid = selected?.id;
    if (pid == null) return;
    const o = await alloc();
    if (!o) return;
    const parent = objs.get(pid);
    if (!parent) { log('sweep', L(`#${pid} GC paytida yig'ildi (unga yo'l yo'q edi), shuning uchun #${o.id} ga bog'lanmadi.`, `#${pid} was collected during the GC (nothing reached it), so #${o.id} was not linked.`)); return; }
    parent.refs.add(o.id);
    log('', L(`<b>#${pid}.field = new Obj();</b> — #${o.id} ga faqat #${pid} orqali yetib boriladi. #${pid} o'lsa, #${o.id} ham o'ladi.`, `<b>#${pid}.field = new Obj();</b> — #${o.id} is reachable only through #${pid}. If #${pid} dies, #${o.id} dies too.`));
  }
  function toggleVar(i) {
    if (busy) return;
    const v = vars[i];
    if (v.target != null) {
      log('mark', L(`<b>${v.name} = null;</b> — havola uzildi. #${v.target} o'chirilmaydi! U faqat boshqa yo'l qolmasa, keyingi GC'da yig'iladi.`, `<b>${v.name} = null;</b> — reference dropped. #${v.target} is NOT deleted! It is collected by the next GC only if nothing else reaches it.`));
      v.target = null;
    } else if (selected) {
      v.target = selected.id;
      log('', L(`<b>${v.name} = #${selected.id};</b> — o'zgaruvchi tanlangan obyektga yo'naltirildi.`, `<b>${v.name} = #${selected.id};</b> — the variable now points to the selected object.`));
    } else {
      log('', L(`${v.name} null. Uni obyektga ulash uchun avval obyektni bosib tanlang.`, `${v.name} is null. Click an object first to select it, then click the variable to point it there.`));
    }
    render();
  }

  async function scenario(name) {
    if (busy) return;
    if (name === 'reset') { resetState(); intro(); render(); return; }
    await act(async () => {
      if (name === 'cycle') {
        resetState(); render();
        log('', L("<b>Ssenariy: sikl.</b> Reference counting ishlatadigan tizimlarda (masalan, eski COM, Python'ning bir qismi) bir-biriga ishora qiluvchi obyektlar hech qachon o'chmaydi. Java'da-chi?", '<b>Scenario: cycle.</b> In reference-counting systems (e.g. classic COM, part of Python) objects that point at each other are never freed. What about Java?'));
        await S(900);
        await newVar();
        const a = objs.get(vars[0].target);
        selected = a; render();
        await S(500);
        await newChild();
        const b = objs.get([...a.refs][0]);
        b.refs.add(a.id); selected = null; render();
        log('', L(`#${a.id} → #${b.id} va #${b.id} → #${a.id}: <b>sikl</b>. o1 #${a.id} ga ishora qiladi.`, `#${a.id} → #${b.id} and #${b.id} → #${a.id}: a <b>cycle</b>. o1 points to #${a.id}.`));
        await S(1800);
        vars[0].target = null; render();
        log('mark', L(`<b>o1 = null;</b> Endi #${a.id} va #${b.id} faqat bir-biriga ishora qiladi. Havolalar soni 1 dan, lekin <b>root'dan ularga yo'l yo'q</b>.`, `<b>o1 = null;</b> Now #${a.id} and #${b.id} only point at each other. Each has a reference count of 1, but <b>no root leads to them</b>.`));
        await S(1800);
        await minorGC();
        log('ok', L("Ikkalasi ham yig'ildi. Java GC havolalarni sanamaydi — <b>root'dan yetib borish mumkinmi</b> (reachability), faqat shu muhim.", "Both were collected. The Java GC doesn't count references — only <b>reachability from a root</b> matters."));
      }
      if (name === 'promote') {
        resetState(); render();
        log('', L(`<b>Ssenariy: Old'ga o'tish.</b> o1 doim tirik, atrofida esa axlat yaratiladi. Har Minor GC'da o1 omon qoladi va yoshi +1. Yoshi ${cfg.tenure} ga yetganda (MaxTenuringThreshold) Old'ga o'tadi.`, `<b>Scenario: promotion to Old.</b> o1 stays alive while garbage is created around it. o1 survives every Minor GC and its age grows by 1. At age ${cfg.tenure} (MaxTenuringThreshold) it moves to Old.`));
        await S(900);
        await newVar();
        const keeper = objs.get(vars[0].target);
        for (let i = 0; i < 300 && keeper.region !== 'old'; i++) { await newTemp(true); await S(110); }
        log('ok', L(`#${keeper.id} endi Old generation'da. U yerda faqat Full (yoki G1'da Mixed) GC uni tekshiradi — Minor GC'lar unga vaqt sarflamaydi.`, `#${keeper.id} is now in the Old generation. Only a Full (or, in G1, Mixed) GC looks at it there — Minor GCs no longer spend time on it.`));
      }
    });
  }

  function intro() {
    log('', L("Boshlash: <b>+ new Obj() → o'zgaruvchi</b> va <b>+ vaqtinchalik obyekt</b> ni bir necha marta bosing. Eden to'lganda Minor GC o'zi ishga tushadi. Obyektni bosib tanlang, keyin unga bola obyekt bog'lang. O'zgaruvchini bosib null qiling.", 'Get started: press <b>+ new Obj() → variable</b> and <b>+ temporary object</b> a few times. When Eden fills up a Minor GC runs by itself. Click an object to select it, then link a child object to it. Click a variable to set it to null.'));
  }

  /* ---------- buttons ---------- */
  $$('[data-gc]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.gc;
    if (a === 'newVar') act(newVar);
    if (a === 'newTemp') act(() => newTemp(false));
    if (a === 'newChild') act(newChild);
    if (a === 'burst') act(async () => { for (let i = 0; i < 5; i++) { await newTemp(true); await S(90); } log('', L("5 ta vaqtinchalik obyekt yaratildi — hech biriga havola yo'q.", '5 temporary objects created — nothing references them.')); });
    if (a === 'minor') act(minorGC);
    if (a === 'full') act(() => fullGC());
    if (['cycle', 'promote', 'reset'].includes(a)) scenario(a);
  }));

  /* ---------- settings ---------- */
  const FIELDS = [
    { k: 'tenure', label: 'MaxTenuringThreshold', min: 1, max: 8, step: 1, fmt: v => `${v}`, help: L("Nechta Minor GC'dan omon qolgan obyekt Old'ga o'tadi (JVM'da standart 15)", 'After surviving this many Minor GCs an object moves to Old (JVM default 15)'), reset: false },
    { k: 'eden', label: L('Eden hajmi', 'Eden size'), min: 6, max: 20, step: 1, fmt: v => L(`${v} joy`, `${v} slots`), help: L('Kichik Eden → Minor GC tez-tez', 'Small Eden → frequent Minor GCs'), reset: true },
    { k: 'surv', label: L('Har Survivor hajmi', 'Each Survivor size'), min: 1, max: 6, step: 1, fmt: v => L(`${v} joy`, `${v} slots`), help: L("Kichik bo'lsa — premature promotion", 'Too small → premature promotion'), reset: true },
    { k: 'old', label: L('Old hajmi', 'Old size'), min: 6, max: 24, step: 1, fmt: v => L(`${v} joy`, `${v} slots`), help: L("To'lsa — Full GC, keyin OutOfMemoryError", 'When full — Full GC, then OutOfMemoryError'), reset: true },
    { k: 'speed', label: L('Animatsiya tezligi', 'Animation speed'), min: 0.5, max: 3, step: 0.5, fmt: v => `${v}×`, help: '', reset: false },
  ];
  $('#gcFields').innerHTML = FIELDS.map(f => `<div class="field"><div class="f-top"><label for="g-${f.k}">${f.label}</label><output id="go-${f.k}">${f.fmt(cfg[f.k])}</output></div><input type="range" id="g-${f.k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${cfg[f.k]}">${f.help ? `<div class="f-help">${f.help}${f.reset ? L(" · o'zgartirish simulyatsiyani qayta boshlaydi", ' · changing it restarts the simulation') : ''}</div>` : ''}</div>`).join('');
  FIELDS.forEach(f => {
    const inp = $('#g-' + f.k);
    paintRange(inp);
    inp.addEventListener('input', () => { $('#go-' + f.k).textContent = f.fmt(+inp.value); paintRange(inp); });
    inp.addEventListener('change', () => {
      if (busy && f.reset) { inp.value = cfg[f.k]; paintRange(inp); $('#go-' + f.k).textContent = f.fmt(cfg[f.k]); return; }
      cfg[f.k] = +inp.value;
      if (f.reset) { resetState(); requestAnimationFrame(() => { log('', L(`${f.label} = ${f.fmt(cfg[f.k])}. Simulyatsiya qayta boshlandi.`, `${f.label} = ${f.fmt(cfg[f.k])}. Simulation restarted.`)); render(); }); }
    });
  });

  Tabs.onShow('gc', relayout);
  window.addEventListener('resize', relayout);
  resetState();
  intro();
  render();
  return { scenario };
})();

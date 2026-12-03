'use strict';
/* Section 2: steps through code and draws stack frames and heap objects. */

const R = id => ({ ref: id });
const PROGRAMS = [
  {
    name: L('Obyektlar va havolalar', 'Objects & references'),
    code: `public static void main(String[] args) {
    int age = 25;
    double pi = 3.14;
    String name = "Ali";
    Person p = new Person(name, age);
    Person q = p;
    q.age = 30;
    p = null;
    q = new Person("Vali", 20);
    greet(q);
}

static void greet(Person x) {
    String msg = "Salom, " + x.name;
    System.out.println(msg);
}`,
    steps: [
      { line: 1, ops: [['push', 'main']], note: L("<b>main()</b> chaqirildi — stack'da yangi <b>kadr (frame)</b> ochildi. Unda shu metodning lokal o'zgaruvchilari saqlanadi. (args soddalik uchun ko'rsatilmagan.)", "<b>main()</b> was called — a new <b>frame</b> was pushed onto the stack. It holds this method's local variables. (args is omitted for simplicity.)") },
      { line: 2, ops: [['var', 'age', 'int', '25']], note: L("<b>int — primitiv.</b> Qiymatning o'zi (25) to'g'ridan-to'g'ri stack kadrida saqlanadi. Heap'ga hech narsa yozilmaydi, GC'ning bunga aloqasi yo'q.", "<b>int is a primitive.</b> The value itself (25) is stored right in the stack frame. Nothing is written to the heap; the GC has nothing to do with it.") },
      { line: 3, ops: [['var', 'pi', 'double', '3.14']], note: L("double ham primitiv: 8 bayt, yana stack'da.", 'double is a primitive too: 8 bytes, again on the stack.') },
      { line: 4, ops: [['obj', 's1', { kind: 'str', value: 'Ali', pool: true }], ['var', 'name', 'String', R('s1')]], note: L("<b>\"Ali\" — literal.</b> String obyekti heap ichidagi <b>String pool</b>'da joylashadi. name o'zgaruvchisida obyektning o'zi emas, unga <b>havola</b> (manzil) turadi.", "<b>\"Ali\" is a literal.</b> The String object lives in the <b>String pool</b> inside the heap. The variable name holds a <b>reference</b> (address), not the object itself.") },
      { line: 5, ops: [['obj', 'p1', { kind: 'obj', type: 'Person', fields: [['name', R('s1')], ['age', '25']] }], ['var', 'p', 'Person', R('p1')]], note: L("<b>new Person(...)</b> heap'da obyekt yaratadi, p — uning manzili. E'tibor bering: obyektning name maydoni o'sha \"Ali\" ga ishora qiladi (string nusxalanmadi), age esa qiymat sifatida nusxalandi.", "<b>new Person(...)</b> creates an object on the heap; p is its address. Notice: the object's name field points to the same \"Ali\" (the string wasn't copied), while age was copied as a value.") },
      { line: 6, ops: [['var', 'q', 'Person', R('p1')]], note: L("<b>Person q = p;</b> — yangi obyekt YARATILMAYDI. Faqat havola nusxalanadi: endi p va q bitta obyektga ishora qiladi.", "<b>Person q = p;</b> — NO new object is created. Only the reference is copied: now p and q point to the same object.") },
      { line: 7, ops: [['field', 'p1', 'age', '30']], note: L("q orqali age o'zgartirildi. p ham o'zgarishni \"ko'radi\", chunki obyekt bitta — ikkita havola bor, xolos.", 'age was changed through q. p "sees" the change too, because there is one object and just two references to it.') },
      { line: 8, ops: [['var', 'p', 'Person', null]], note: L("<b>p = null;</b> — obyekt o'chirilmaydi! Faqat p havolasi uziladi. Obyektga hali q ishora qilyapti, demak u tirik (reachable).", "<b>p = null;</b> — the object is NOT deleted! Only the p reference is dropped. q still points to it, so it is alive (reachable).") },
      { line: 9, ops: [['obj', 's2', { kind: 'str', value: 'Vali', pool: true }], ['obj', 'p2', { kind: 'obj', type: 'Person', fields: [['name', R('s2')], ['age', '20']] }], ['var', 'q', 'Person', R('p2')]], note: L("q endi yangi obyektga ishora qiladi. Birinchi Person'ga <b>hech qaysi o'zgaruvchidan yo'l qolmadi</b> → u axlat (unreachable). Uni keyingi GC yig'adi. \"Ali\" esa pool'da qoladi.", "q now points to a new object. <b>No variable leads to the first Person any more</b> → it is garbage (unreachable). The next GC will collect it. \"Ali\" stays in the pool.") },
      { line: 10, ops: [['push', 'greet'], ['var', 'x', 'Person', R('p2')]], note: L("<b>greet(q)</b> chaqirildi: stack'ning tepasiga yangi kadr qo'shildi. Parametr x — q dagi havolaning <b>nusxasi</b> (Java doim pass-by-value). Ikkalasi bitta obyektga ishora qiladi.", "<b>greet(q)</b> was called: a new frame on top of the stack. Parameter x is a <b>copy</b> of the reference in q (Java is always pass-by-value). Both point to the same object.") },
      { line: 14, ops: [['obj', 's3', { kind: 'str', value: 'Salom, Vali', pool: false }], ['var', 'msg', 'String', R('s3')]], note: L("Runtime'da birlashtirilgan satr heap'da <b>yangi</b> String bo'ladi — pool'ga tushmaydi (\"String pool\" bo'limidagi 5-tajriba).", 'A string concatenated at runtime is a <b>new</b> String on the heap — it does not go into the pool (experiment 5 in "String pool").') },
      { line: 15, ops: [], note: L('msg ekranga chiqarildi.', 'msg is printed.') },
      { line: 16, ops: [['pop']], note: L("<b>greet tugadi:</b> uning kadri stack'dan butunlay olib tashlandi. Bu juda tez va GC'siz bo'ladi. x va msg yo'qoldi, \"Salom, Vali\" endi axlat.", "<b>greet returned:</b> its frame was popped off the stack entirely. That's very fast and needs no GC. x and msg are gone; \"Salom, Vali\" is now garbage.") },
      { line: 11, ops: [['pop']], note: L("main ham tugadi. Stack bo'sh — heap'dagi pool'dan tashqari barcha obyektlar axlat. Dastur tugagach JVM butun xotirani OS'ga qaytaradi.", 'main returned too. The stack is empty — every heap object except the pooled ones is garbage. When the program exits the JVM gives all memory back to the OS.') },
    ],
  },
  {
    name: 'Pass-by-value',
    code: `public static void main(String[] args) {
    int a = 1;
    int[] b = {1, 2, 3};
    change(a, b);
    System.out.println(a + " " + b[0]);
}

static void change(int n, int[] arr) {
    n = 99;
    arr[0] = 99;
    arr = new int[]{7, 7, 7};
}`,
    steps: [
      { line: 1, ops: [['push', 'main']], note: L('main() kadri ochildi.', 'main() frame pushed.') },
      { line: 2, ops: [['var', 'a', 'int', '1']], note: L("a = 1 — primitiv, stack'da.", 'a = 1 — a primitive, on the stack.') },
      { line: 3, ops: [['obj', 'arr1', { kind: 'arr', type: 'int[]', items: ['1', '2', '3'] }], ['var', 'b', 'int[]', R('arr1')]], note: L("<b>Massiv — obyekt</b>, hatto elementlari primitiv bo'lsa ham. U heap'da, b esa havola.", '<b>An array is an object</b>, even if its elements are primitives. It lives on the heap; b is a reference.') },
      { line: 4, ops: [['push', 'change'], ['var', 'n', 'int', '1'], ['var', 'arr', 'int[]', R('arr1')]], note: L("change(a, b) chaqirildi. <b>Ikkala argument ham nusxalanadi:</b> n — a ning qiymati (1), arr — b dagi havola (manzil). arr va b bitta massivga ishora qiladi.", 'change(a, b) is called. <b>Both arguments are copied:</b> n gets the value of a (1), arr gets the reference (address) in b. arr and b point to the same array.') },
      { line: 9, ops: [['var', 'n', 'int', '99']], note: L("n = 99 faqat change kadridagi nusxani o'zgartiradi. main'dagi <b>a hali ham 1</b>.", "n = 99 changes only the copy in change's frame. <b>a in main is still 1</b>.") },
      { line: 10, ops: [['item', 'arr1', 0, '99']], note: L("arr[0] = 99 — havola orqali <b>umumiy obyekt</b> o'zgardi. main'dagi b ham buni ko'radi!", 'arr[0] = 99 — the <b>shared object</b> was changed through the reference. b in main sees it too!') },
      { line: 11, ops: [['obj', 'arr2', { kind: 'arr', type: 'int[]', items: ['7', '7', '7'] }], ['var', 'arr', 'int[]', R('arr2')]], note: L("arr = new int[]... — faqat <b>lokal nusxa</b> boshqa massivga yo'naltirildi. main'dagi b eski massivda qoladi. Mana shuning uchun Java pass-by-reference emas.", "arr = new int[]... — only the <b>local copy</b> now points to another array. b in main stays on the old one. That's exactly why Java is not pass-by-reference.") },
      { line: 12, ops: [['pop']], note: L("change tugadi: kadri o'chdi, yangi massiv {7,7,7} ga hech kim ishora qilmaydi — axlat.", 'change returned: its frame is gone, nothing points to the new array {7,7,7} — garbage.') },
      { line: 5, ops: [], note: L("Natija: <b>\"1 99\"</b>. Primitiv o'zgarmadi, massiv ichi o'zgardi, lekin b boshqa massivga almashmadi.", "Output: <b>\"1 99\"</b>. The primitive didn't change, the array's contents did, but b was not swapped for another array.") },
      { line: 6, ops: [['pop']], note: L('Dastur tugadi.', 'Program finished.') },
    ],
  },
  {
    name: L('Rekursiya va stack', 'Recursion & the stack'),
    code: `public static void main(String[] args) {
    int r = fact(3);
}

static int fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}`,
    steps: [
      { line: 1, ops: [['push', 'main']], note: L('main() kadri.', 'main() frame.') },
      { line: 2, ops: [['push', 'fact(3)'], ['var', 'n', 'int', '3']], note: L("fact(3) chaqirildi — yangi kadr, unda o'zining n = 3.", 'fact(3) is called — a new frame with its own n = 3.') },
      { line: 7, ops: [['push', 'fact(2)'], ['var', 'n', 'int', '2']], note: L("3 * fact(2) hisoblash uchun yana chaqiruv. <b>Har kadrning o'z n'i bor</b> — ular bir-biriga xalal bermaydi.", "Another call to compute 3 * fact(2). <b>Each frame has its own n</b> — they don't interfere.") },
      { line: 7, ops: [['push', 'fact(1)'], ['var', 'n', 'int', '1']], note: L("Uchinchi kadr. Stack chuqurligi 4. Cheksiz rekursiyada kadrlar <b>-Xss</b> chegarasigacha (odatda ~1 MB, bir necha ming kadr) to'planib, <b>StackOverflowError</b> beradi.", 'Third frame; stack depth 4. With infinite recursion frames pile up to the <b>-Xss</b> limit (usually ~1 MB, a few thousand frames) and you get a <b>StackOverflowError</b>.') },
      { line: 6, ops: [['pop']], note: L("n <= 1 → 1 qaytdi, fact(1) kadri o'chdi.", "n <= 1 → returns 1, fact(1)'s frame is popped.") },
      { line: 7, ops: [['pop']], note: L("fact(2) = 2 * 1 = 2 qaytdi, kadri o'chdi.", 'fact(2) = 2 * 1 = 2 returned, frame popped.') },
      { line: 7, ops: [['pop'], ['var', 'r', 'int', '6']], note: L("fact(3) = 3 * 2 = 6. main'dagi r = 6. Heap'ga umuman tegilmadi: hammasi stack'da bo'ldi.", "fact(3) = 3 * 2 = 6. r = 6 in main. The heap was never touched: everything happened on the stack.") },
      { line: 3, ops: [['pop']], note: L('Dastur tugadi.', 'Program finished.') },
    ],
  },
];

const Stepper = (() => {
  let prog = 0, step = 0, timer = null, lastArrows = [];
  const view = $('#memView');
  const AUTO = L('▶ Avto', '▶ Auto'), PAUSE = L('⏸ Pauza', '⏸ Pause'), EMPTY = L("bo'sh", 'empty');

  $('#programPick').innerHTML = PROGRAMS.map((p, i) => `<button type="button" data-p="${i}">${esc(p.name)}</button>`).join('');
  $$('#programPick button').forEach(b => b.addEventListener('click', () => pick(+b.dataset.p)));

  /** Applies steps 0..k in order and computes the memory state. */
  function stateAt(k) {
    const frames = [], objs = new Map(), order = [];
    const changed = new Set();
    PROGRAMS[prog].steps.slice(0, k + 1).forEach((s, i) => {
      const mark = key => { if (i === k) changed.add(key); };
      for (const op of s.ops) {
        const top = frames[frames.length - 1];
        switch (op[0]) {
          case 'push': frames.push({ name: op[1], vars: [] }); break;
          case 'pop': frames.pop(); break;
          case 'var': {
            const [, n, t, v] = op;
            const ex = top.vars.find(x => x.n === n);
            if (ex) ex.v = v; else top.vars.push({ n, t, v });
            mark(`v:${frames.length - 1}:${n}`);
            break;
          }
          case 'obj': objs.set(op[1], structuredClone(op[2])); order.push(op[1]); mark(`o:${op[1]}`); break;
          case 'field': objs.get(op[1]).fields.find(f => f[0] === op[2])[1] = op[3]; mark(`f:${op[1]}:${op[2]}`); break;
          case 'item': objs.get(op[1]).items[op[2]] = op[3]; mark(`i:${op[1]}:${op[2]}`); break;
        }
      }
    });
    // Unreachable objects (outside the pool) are garbage.
    const live = new Set(), stack = [];
    frames.forEach(f => f.vars.forEach(v => v.v?.ref && stack.push(v.v.ref)));
    while (stack.length) {
      const id = stack.pop();
      if (live.has(id)) continue;
      live.add(id);
      objs.get(id)?.fields?.forEach(([, v]) => v?.ref && stack.push(v.ref));
    }
    for (const [id, o] of objs) o.garbage = !o.pool && !live.has(id);
    return { frames, objs, order, changed };
  }

  const val = v => v == null ? '<span class="v null">null</span>' : v.ref ? `<span class="v ref">→</span>` : `<span class="v">${esc(v)}</span>`;

  function render() {
    const P = PROGRAMS[prog], s = P.steps[step];
    const st = stateAt(step);
    $$('#stepCode .ln').forEach(ln => ln.classList.toggle('hl', +ln.dataset.n === s.line));
    $('#stepNo').textContent = `${step + 1} / ${P.steps.length}`;
    $('#stepPrev').disabled = step === 0;
    $('#stepNext').disabled = step === P.steps.length - 1;
    $('#stepNote').innerHTML = s.note;

    $('#memFrames').innerHTML = st.frames.map((f, fi) => `
      <div class="frame${fi === st.frames.length - 1 ? ' top' : ''}">
        <div class="frame-h">${esc(f.name)}()</div>
        ${f.vars.map(v => `<div class="var${st.changed.has(`v:${fi}:${v.n}`) ? ' changed' : ''}" id="sv-${fi}-${v.n}"><span>${esc(v.n)}</span><span class="t">${esc(v.t)}</span>${val(v.v)}</div>`).join('')}
        ${f.vars.length ? '' : `<div class="var"><span class="t">${L("(hali o'zgaruvchi yo'q)", '(no variables yet)')}</span></div>`}
      </div>`).join('') || `<p class="muted">${L("Stack bo'sh", 'Stack is empty')}</p>`;

    const objHtml = id => {
      const o = st.objs.get(id), cls = `hobj${o.kind === 'str' ? ' str' : ''}${o.garbage ? ' garbage' : ''}${st.changed.has('o:' + id) ? ' changed' : ''}`;
      if (o.kind === 'str') return `<div class="${cls}" id="ho-${id}"><div class="hobj-h">String<span>${o.pool ? 'pool' : 'heap'}</span></div><div class="sval">"${esc(o.value)}"</div></div>`;
      if (o.kind === 'arr') return `<div class="${cls}" id="ho-${id}"><div class="hobj-h">${esc(o.type)}<span>length ${o.items.length}</span></div><div class="arr-cells">${o.items.map((x, i) => `<span class="${st.changed.has(`i:${id}:${i}`) ? 'changed' : ''}">${esc(x)}</span>`).join('')}</div></div>`;
      return `<div class="${cls}" id="ho-${id}"><div class="hobj-h">${esc(o.type)}</div>${o.fields.map(([n, v]) => `<div class="fld${st.changed.has(`f:${id}:${n}`) ? ' changed' : ''}" id="hf-${id}-${n}"><span>${esc(n)}</span>${v?.ref ? '<span class="ref">→</span>' : `<span>${esc(v)}</span>`}</div>`).join('')}</div>`;
    };
    $('#memHeap').innerHTML = st.order.filter(id => !st.objs.get(id).pool).map(objHtml).join('') || `<p class="muted">${EMPTY}</p>`;
    $('#memPool').innerHTML = st.order.filter(id => st.objs.get(id).pool).map(objHtml).join('') || `<p class="muted">${EMPTY}</p>`;

    const arrows = [];
    st.frames.forEach((f, fi) => f.vars.forEach(v => {
      if (!v.v?.ref) return;
      const o = st.objs.get(v.v.ref);
      arrows.push({ from: $(`#sv-${fi}-${v.n} .v`), to: $('#ho-' + v.v.ref), color: o.kind === 'str' ? '--pool' : '--stack' });
    }));
    for (const id of st.order) {
      st.objs.get(id).fields?.forEach(([n, v]) => {
        if (v?.ref) arrows.push({ from: $(`#hf-${id}-${n} .ref`), to: $('#ho-' + v.ref), color: st.objs.get(v.ref).kind === 'str' ? '--pool' : '--text-2', opacity: st.objs.get(id).garbage ? .35 : 1 });
      });
    }
    lastArrows = arrows;
    requestAnimationFrame(() => drawArrows($('#memArrows'), view, arrows));
  }

  function pick(i) {
    stop();
    prog = i; step = 0;
    $$('#programPick button').forEach(b => b.classList.toggle('active', +b.dataset.p === i));
    renderCode($('#stepCode'), PROGRAMS[i].code);
    render();
  }
  function go(d) { step = Math.max(0, Math.min(PROGRAMS[prog].steps.length - 1, step + d)); render(); }
  function stop() { clearInterval(timer); timer = null; $('#stepPlay').textContent = AUTO; }
  $('#stepPrev').addEventListener('click', () => { stop(); go(-1); });
  $('#stepNext').addEventListener('click', () => { stop(); go(1); });
  $('#stepPlay').addEventListener('click', () => {
    if (timer) return stop();
    if (step === PROGRAMS[prog].steps.length - 1) { step = -1; go(1); }
    $('#stepPlay').textContent = PAUSE;
    timer = setInterval(() => { if (step >= PROGRAMS[prog].steps.length - 1) return stop(); go(1); }, 2600);
  });
  document.addEventListener('keydown', e => {
    if ($('[data-page="stack"]').hidden || e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowRight') { stop(); go(1); }
    if (e.key === 'ArrowLeft') { stop(); go(-1); }
  });
  Tabs.onShow('stack', () => drawArrows($('#memArrows'), view, lastArrows));
  window.addEventListener('resize', () => drawArrows($('#memArrows'), view, lastArrows));
  pick(0);
  return { pick };
})();

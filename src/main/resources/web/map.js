'use strict';
/* Section 1: JVM memory map + frequently asked questions. */

const poolsOf = (s, kind) => s?.pools.filter(p => p.kind === kind) ?? [];
const sumUsed = (s, kind) => poolsOf(s, kind).reduce((a, p) => a + p.used, 0);
const sumCommitted = (s, kind) => poolsOf(s, kind).reduce((a, p) => a + p.committed, 0);

const AREAS = {
  process: {
    title: L('JVM jarayoni', 'JVM process'), c: '--text-2',
    lead: L("Operatsion tizim uchun JVM — oddiy bitta jarayon. Uning xotirasi faqat heap'dan iborat emas: metaspace, JIT kodi, har bir thread'ning stack'i, GC'ning ichki tuzilmalari va direct buffer'lar ham bor.",
      "To the operating system the JVM is just one process. Its memory is more than the heap: metaspace, JIT code, every thread's stack, GC's internal structures and direct buffers too."),
    stores: L(['Heap (obyektlar)', "Metaspace (class ma'lumotlari)", 'Code cache (JIT kodi)', "Thread stack'lari", "GC tuzilmalari, direct ByteBuffer'lar"],
      ['Heap (objects)', 'Metaspace (class metadata)', 'Code cache (JIT code)', 'Thread stacks', 'GC structures, direct ByteBuffers']),
    when: L(["Shuning uchun -Xmx512m bergan Java jarayoni OS'da 700+ MB ko'rinishi normal holat."],
      ['That is why a Java process started with -Xmx512m showing 700+ MB in the OS is normal.']),
    errors: [], flags: ['-Xmx', '-XX:MaxMetaspaceSize', '-Xss', '-XX:MaxDirectMemorySize'],
    live: s => [['Heap committed', fmtMB(s.heapCommitted)], ['Non-heap', fmtMB(s.nonHeapUsed)], [L("Thread'lar", 'Threads'), s.threads]],
  },
  heap: {
    title: 'Heap', c: '--eden',
    lead: L("new bilan yaratilgan barcha obyektlar va massivlar shu yerda yashaydi. Heap barcha thread'lar uchun umumiy, uni Garbage Collector boshqaradi: obyektni qo'lda o'chirib bo'lmaydi.",
      'Every object and array created with new lives here. The heap is shared by all threads and managed by the Garbage Collector: you cannot free an object by hand.'),
    stores: L(['Barcha obyektlar va massivlar', "Obyekt maydonlari (primitiv maydonlar ham — obyekt ichida)", 'String pool (Java 7+)', "Static maydonlar qiymati (Java 8+: Class obyekti ichida)"],
      ['All objects and arrays', 'Object fields (primitive fields too — inside the object)', 'String pool (Java 7+)', 'Static field values (Java 8+: inside the Class object)']),
    when: L(["Eden to'lsa — Minor GC", "Old to'lsa — Major / Full GC", "GC joy bo'shata olmasa — OutOfMemoryError"],
      ['Eden full — Minor GC', 'Old full — Major / Full GC', "GC can't free space — OutOfMemoryError"]),
    errors: ['OutOfMemoryError: Java heap space', 'OutOfMemoryError: GC overhead limit exceeded'],
    flags: L(["-Xms (boshlang'ich)", '-Xmx (maksimal)', '-XX:+UseG1GC', '-XX:+HeapDumpOnOutOfMemoryError'], ['-Xms (initial)', '-Xmx (maximum)', '-XX:+UseG1GC', '-XX:+HeapDumpOnOutOfMemoryError']),
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(s.heapUsed)], ['Committed', fmtMB(s.heapCommitted)], ['Max', fmtMB(s.heapMax)]],
  },
  young: {
    title: 'Young generation', c: '--eden',
    lead: L("Yangi obyektlar hududi. Generational GC'ning asosiy g'oyasi (weak generational hypothesis): ko'p obyekt juda yosh o'ladi. Shuning uchun yosh obyektlarni tez-tez va arzon yig'ish foydali.",
      'Where new objects live. The core idea of generational GC (the weak generational hypothesis): most objects die very young, so collecting young objects often and cheaply pays off.'),
    stores: L(["Eden — yangi yaratilgan obyektlar", "S0 / S1 — bir-ikki GC'dan omon qolganlar"], ['Eden — freshly created objects', 'S0 / S1 — survivors of one or more GCs']),
    when: L(["Eden to'lganda Minor GC: tirik obyektlar Survivor'ga ko'chiriladi, qolgani bir zarbada tozalanadi"], ['When Eden fills up — Minor GC: live objects are copied to a Survivor space, the rest is wiped in one go']),
    errors: [], flags: L(['-Xmn (young hajmi)', '-XX:NewRatio', '-XX:SurvivorRatio'], ['-Xmn (young size)', '-XX:NewRatio', '-XX:SurvivorRatio']),
    live: s => [['Eden', fmtMB(sumUsed(s, 'eden'))], ['Survivor', fmtMB(sumUsed(s, 'survivor'))], [L('Young GC soni', 'Young GC count'), s.gcs.find(g => /Young|Scavenge|Copy|ParNew/.test(g.name))?.count ?? '—']],
    go: ['gc', null, L("Simulyatorda ko'rish", 'See it in the simulator')],
  },
  eden: {
    title: 'Eden', c: '--eden',
    lead: L("new Obj() deyilganda obyekt deyarli har doim shu yerga tushadi. Ajratish juda tez: har thread'ga Eden'dan alohida bo'lak (TLAB) beriladi va obyekt shunchaki ko'rsatkichni surish (pointer bump) bilan joylashadi.",
      'new Obj() almost always lands here. Allocation is very fast: each thread gets its own chunk of Eden (a TLAB) and an object is placed by simply bumping a pointer.'),
    stores: L(['Yangi obyektlar', 'TLAB — Thread Local Allocation Buffer'], ['New objects', 'TLAB — Thread Local Allocation Buffer']),
    when: L(["To'lganda Minor GC ishga tushadi", "GC'dan keyin Eden butunlay bo'sh bo'ladi"], ['When full, a Minor GC runs', 'After the GC Eden is completely empty']),
    errors: [], flags: ['-XX:+UseTLAB', '-XX:TLABSize'],
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(sumUsed(s, 'eden'))], ['Committed', fmtMB(sumCommitted(s, 'eden'))], [L('Ajratilgan (yuklama)', 'Allocated (load)'), `${s.allocatedMb} MB`]],
    go: ['live', null, L("Jonli JVM'da ko'rish", 'See it in the live JVM')],
  },
  survivor: {
    title: 'Survivor (S0 / S1)', c: '--surv',
    lead: L("Ikkita teng hudud, ulardan biri doim bo'sh. Minor GC'da Eden va \"from\" survivor'dagi tirik obyektlar \"to\" survivor'ga ko'chiriladi va yoshi +1 oshadi, keyin ikkalasi rollarini almashtiradi.",
      'Two equal spaces, one of them always empty. On a Minor GC live objects from Eden and the "from" survivor are copied into the "to" survivor with age +1, then the two swap roles.'),
    stores: L(["1 yoki bir necha GC'dan omon qolgan obyektlar", "Har obyektning yoshi (obyekt sarlavhasida, 4 bit → maks 15)"], ['Objects that survived one or more GCs', "Each object's age (in the object header, 4 bits → max 15)"]),
    when: L(["Yosh MaxTenuringThreshold'ga yetsa → Old'ga o'tadi", "Survivor sig'masa → muddatidan oldin Old'ga (premature promotion)"], ['Age reaches MaxTenuringThreshold → moves to Old', "Survivor doesn't fit → early move to Old (premature promotion)"]),
    errors: [], flags: ['-XX:MaxTenuringThreshold=15', '-XX:SurvivorRatio=8'],
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(sumUsed(s, 'survivor'))], ['Committed', fmtMB(sumCommitted(s, 'survivor'))], ['', '']],
    go: ['gc', 'promote', L("Old'ga o'tishni ko'rish", 'Watch promotion to Old')],
  },
  old: {
    title: 'Old generation', c: '--old',
    lead: L("Uzoq yashovchi obyektlar: keshlar, singleton'lar, connection pool'lar. Bu yerda GC kamroq, lekin qimmatroq ishlaydi. G1'da juda katta obyektlar (humongous) ham to'g'ridan-to'g'ri shu yerga tushadi.",
      'Long-lived objects: caches, singletons, connection pools. GC runs here less often but costs more. In G1 very large (humongous) objects also land here directly.'),
    stores: L(["Ko'p GC'dan omon qolgan obyektlar", "Katta massivlar (G1: region'ning yarmidan katta)"], ['Objects that survived many GCs', 'Large arrays (G1: bigger than half a region)']),
    when: L(["To'la boshlasa — Major / Mixed GC (G1)", 'Promotion uchun joy qolmasa — Full GC (eng uzun pauza)'], ['As it fills — Major / Mixed GC (G1)', 'No room left for promotion — Full GC (the longest pause)']),
    errors: ['OutOfMemoryError: Java heap space'],
    flags: ['-XX:InitiatingHeapOccupancyPercent (G1)'],
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(sumUsed(s, 'old'))], ['Committed', fmtMB(sumCommitted(s, 'old'))], [L('Ushlab turilgan', 'Retained'), `${s.retainedMb} MB`]],
    go: ['live', null, L("Old o'sishini ko'rish", 'Watch Old grow')],
  },
  pool: {
    title: 'String pool (StringTable)', c: '--pool',
    lead: L("Intern qilingan String'larning hash jadvali. Bir xil literal kodda necha marta yozilmasin, xotirada bitta obyekt bo'ladi. Java 6 gacha PermGen'da edi (kichik va qat'iy hajm), Java 7 dan heap'ga ko'chirildi — endi GC ishlatilmayotgan intern string'larni ham yig'a oladi.",
      'A hash table of interned Strings. However many times the same literal appears in code, there is one object in memory. Up to Java 6 it lived in PermGen (small and fixed); since Java 7 it is on the heap — so the GC can collect unused interned strings too.'),
    stores: L(['Barcha String literal\'lar ("abc")', "intern() qilingan string'lar", 'Compile-time konstanta ifodalar ("a" + "b")'], ['All String literals ("abc")', 'Strings passed to intern()', 'Compile-time constant expressions ("a" + "b")']),
    when: L(["Literal birinchi marta bajarilganda (ldc) pool'ga qo'shiladi", "new String(...) va runtime birlashtirish pool'ga TUSHMAYDI"], ['A literal is added to the pool when first executed (ldc)', 'new String(...) and runtime concatenation do NOT go into the pool']),
    errors: ['Java 6: OutOfMemoryError: PermGen space'],
    flags: ['-XX:StringTableSize', '-XX:+PrintStringTableStatistics'],
    live: () => [],
    go: ['strings', null, L('String tajribalari', 'String experiments')],
  },
  metaspace: {
    title: 'Metaspace', c: '--meta',
    lead: L("Class'lar haqidagi ma'lumot: maydon va metodlar ro'yxati, bytecode, runtime constant pool. Java 8 da PermGen o'rniga keldi va heap'dan tashqarida, native xotirada joylashadi. Standart holatda hajmi cheklanmagan.",
      'Information about classes: fields and methods, bytecode, the runtime constant pool. It replaced PermGen in Java 8 and lives outside the heap, in native memory. Unbounded by default.'),
    stores: L(["Class metadata, metodlar bytecode'i", 'Runtime constant pool', "E'tibor: static maydon QIYMATLARI heap'da (Java 8+)"], ['Class metadata, method bytecode', 'Runtime constant pool', 'Note: static field VALUES are on the heap (Java 8+)']),
    when: L(["Har yuklangan class bilan o'sadi", "ClassLoader yig'ilganda bo'shaydi"], ['Grows with every loaded class', 'Freed when a ClassLoader is collected']),
    errors: [L("OutOfMemoryError: Metaspace (ko'pincha classloader leak)", 'OutOfMemoryError: Metaspace (often a classloader leak)')],
    flags: ['-XX:MaxMetaspaceSize', '-XX:MetaspaceSize'],
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(sumUsed(s, 'metaspace'))], ['Class space', fmtMB(sumUsed(s, 'classspace'))], [L("Yuklangan class'lar", 'Loaded classes'), s.loadedClasses]],
  },
  codecache: {
    title: 'Code cache', c: '--code',
    lead: L("JIT kompilyator (C1/C2) tez-tez bajariladigan metodlarni native mashina kodiga aylantiradi va shu yerda saqlaydi.",
      'The JIT compilers (C1/C2) turn hot methods into native machine code and keep it here.'),
    stores: L(['JIT kompilyatsiya qilingan kod', "Interpretator va stub'lar"], ['JIT-compiled code', 'Interpreter and stubs']),
    when: L(['To\'lsa: "CodeCache is full. Compiler has been disabled" — ilova keskin sekinlashadi'], ['When full: "CodeCache is full. Compiler has been disabled" — the app slows down sharply']),
    errors: [], flags: ['-XX:ReservedCodeCacheSize', '-XX:+SegmentedCodeCache'],
    live: s => [[L('Ishlatilgan', 'Used'), fmtMB(sumUsed(s, 'codecache'))], ['', ''], ['', '']],
  },
  thread: {
    title: L("Thread'ga tegishli xotira", 'Per-thread memory'), c: '--stack',
    lead: L("Har bir thread yaratilganda unga alohida stack, PC register va native stack beriladi. Bu xotira boshqa thread'lar bilan bo'lishilmaydi — shuning uchun lokal o'zgaruvchilar thread-safe.",
      "Each thread gets its own stack, PC register and native stack. This memory isn't shared with other threads — which is why local variables are thread-safe."),
    stores: ['Java stack', 'PC register', 'Native method stack'],
    when: L(["Thread tugashi bilan bo'shaydi"], ['Freed when the thread ends']),
    errors: ['OutOfMemoryError: unable to create native thread'],
    flags: ['-Xss'],
    live: s => [[L("Thread'lar", 'Threads'), s.threads], ['', ''], ['', '']],
  },
  stack: {
    title: 'Java stack', c: '--stack',
    lead: L("Har bir metod chaqiruvi stack'ga yangi kadr (frame) qo'shadi: lokal o'zgaruvchilar, operand stack, qaytish manzili. Metod tugashi bilan kadr darhol o'chadi — buning uchun GC kerak emas.",
      'Every method call pushes a new frame: local variables, operand stack, return address. When the method returns the frame is gone immediately — no GC needed.'),
    stores: L(["Lokal primitivlarning qiymati (int x = 5 → 5 shu yerda)", "Obyektlarga havolalar (obyektning o'zi emas!)", 'Metod parametrlari'], ['Values of local primitives (int x = 5 → 5 is right here)', 'References to objects (not the objects themselves!)', 'Method parameters']),
    when: L(["Cheksiz rekursiya kadrlarni -Xss chegarasigacha to'playdi"], ['Infinite recursion piles up frames until the -Xss limit']),
    errors: ['StackOverflowError'],
    flags: L(['-Xss1m (thread stack hajmi)'], ['-Xss1m (thread stack size)']),
    live: () => [],
    go: ['stack', 2, L("Rekursiyani ko'rish", 'See recursion')],
  },
  pc: {
    title: 'PC register', c: '--stack',
    lead: L("Program Counter: thread hozir qaysi bytecode instruksiyani bajarayotganini ko'rsatadi. Native metod bajarilayotganda qiymati aniqlanmagan. Hech qachon OutOfMemoryError bermaydigan yagona hudud.",
      'Program Counter: which bytecode instruction the thread is executing. Undefined while running a native method. The only area that can never throw OutOfMemoryError.'),
    stores: L(['Joriy instruksiya manzili'], ['Address of the current instruction']), when: [], errors: [], flags: [], live: () => [],
  },
  native: {
    title: 'Native method stack', c: '--stack',
    lead: L("JNI orqali C/C++ kodi chaqirilganda ishlatiladigan stack. HotSpot'da Java stack bilan birlashtirilgan.",
      'The stack used when C/C++ code is called through JNI. In HotSpot it is merged with the Java stack.'),
    stores: L(['Native (C/C++) metodlar kadrlari'], ['Frames of native (C/C++) methods']), when: [], errors: ['StackOverflowError'], flags: [], live: () => [],
  },
};

const MapView = (() => {
  let current = 'heap';
  const detail = $('#areaDetail');
  function select(key) {
    current = key;
    $$('#jvmMap .area').forEach(a => a.classList.toggle('sel', a.dataset.area === key));
    paint();
  }
  function paint() {
    const a = AREAS[current], s = Live.snap;
    const live = s ? a.live(s).filter(([k]) => k) : [];
    const list = xs => xs.length ? `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    detail.style.setProperty('--c', `var(${a.c})`);
    detail.innerHTML = `
      <h2><i></i>${esc(a.title)}</h2>
      <p class="lead">${esc(a.lead)}</p>
      ${live.length ? `<div class="ad-live">${live.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      ${a.stores.length ? `<div class="ad-sec"><h3>${L('Nima saqlanadi', 'What is stored')}</h3>${list(a.stores)}</div>` : ''}
      ${a.when.length ? `<div class="ad-sec"><h3>${L("Qachon nima bo'ladi", 'What happens when')}</h3>${list(a.when)}</div>` : ''}
      ${a.errors.length ? `<div class="ad-sec"><h3>${L('Xatolar', 'Errors')}</h3>${a.errors.map(e => `<span class="err">${esc(e)}</span>`).join('')}</div>` : ''}
      ${a.flags.length ? `<div class="ad-sec"><h3>${L("JVM flag'lari", 'JVM flags')}</h3>${a.flags.map(e => `<span class="flag">${esc(e)}</span>`).join('')}</div>` : ''}
      ${a.go ? `<button class="btn" type="button" id="areaGo">${esc(a.go[2])} →</button>` : ''}`;
    $('#areaGo')?.addEventListener('click', () => goTo(a.go[0], a.go[1]));
  }
  $$('#jvmMap .area').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); select(el.dataset.area); }));
  Live.on('live', s => {
    $('#mHeap').textContent = `${fmtMB(s.heapUsed)} / ${fmtMB(s.heapMax)}`;
    $('#mEden').textContent = fmtMB(sumUsed(s, 'eden'));
    $('#mOld').textContent = fmtMB(sumUsed(s, 'old'));
    $('#mMeta').textContent = fmtMB(sumUsed(s, 'metaspace'));
    $('#mCode').textContent = fmtMB(sumUsed(s, 'codecache'));
    $('#mThreads').textContent = L(`${s.threads} ta thread`, `${s.threads} threads`);
    $('#mProcess').textContent = `≈ ${fmtMB(s.heapCommitted + s.nonHeapUsed)} (heap + non-heap)`;
    if (!$('[data-page="map"]').hidden && AREAS[current].live(s).length) paint();
  });
  select('heap');
  return { select };
})();

/* ---------- FAQ ---------- */
const FAQ = [
  { q: L('String pool qayerda joylashgan?', 'Where does the String pool live?'),
    a: L("<p>Java 7 dan beri — <b>heap ichida</b>. Undan oldin PermGen'da edi: hajmi kichik va qat'iy bo'lgani uchun ko'p intern() <code>OutOfMemoryError: PermGen space</code> berardi.</p><p>Heap'ga ko'chgach, ishlatilmayotgan intern string'larni GC yig'a oladi.</p>",
      "<p>Since Java 7 — <b>inside the heap</b>. Before that it was in PermGen: small and fixed, so heavy intern() use caused <code>OutOfMemoryError: PermGen space</code>.</p><p>Now that it is on the heap, the GC can collect unused interned strings.</p>"), go: ['map', 'pool'] },
  { q: L('new String("abc") nechta obyekt yaratadi?', 'How many objects does new String("abc") create?'),
    a: L("<p>Odatda <b>2 ta</b>: pool'dagi \"abc\" literali (agar oldin bo'lmasa) va heap'dagi yangi String. Literal pool'da bo'lsa — 1 ta yangi obyekt.</p><p>Qiziq tafsilot: ikkalasi ichki <code>byte[]</code> massivini ulashadi.</p>",
      "<p>Usually <b>2</b>: the \"abc\" literal in the pool (if it wasn't there yet) and a new String on the heap. If the literal is already pooled — just 1 new object.</p><p>Fun detail: both share the same internal <code>byte[]</code>.</p>"), go: ['strings', 'count'] },
  { q: L('== va equals() farqi nima?', 'What is the difference between == and equals()?'),
    a: L("<p><code>==</code> — havolalarni solishtiradi: ikkalasi <b>aynan bitta obyekt</b>mi? <code>equals()</code> — mazmunni solishtiradi.</p><p>String'larni doim equals() bilan solishtiring: == faqat ikkalasi pool'dan kelganda tasodifan true bo'ladi.</p>",
      "<p><code>==</code> compares references: are both <b>the very same object</b>? <code>equals()</code> compares content.</p><p>Always compare Strings with equals(): == is only true by accident when both come from the pool.</p>"), go: ['strings', 'new'] },
  { q: L('Primitiv va obyekt qayerda saqlanadi?', 'Where are primitives and objects stored?'),
    a: L("<p>Lokal primitiv (<code>int x = 5</code>) — qiymati to'g'ridan-to'g'ri <b>stack kadrida</b>. Obyekt — doim <b>heap'da</b>, stack'da faqat unga havola turadi.</p><p>Obyekt maydonidagi primitiv (<code>person.age</code>) esa obyekt ichida, ya'ni heap'da.</p>",
      "<p>A local primitive (<code>int x = 5</code>) — its value sits right in the <b>stack frame</b>. An object is always <b>on the heap</b>; the stack only holds a reference to it.</p><p>A primitive field (<code>person.age</code>) lives inside the object, i.e. on the heap.</p>"), go: ['stack', 0] },
  { q: L('Java pass-by-value mi yoki pass-by-reference?', 'Is Java pass-by-value or pass-by-reference?'),
    a: L("<p>Doim <b>pass-by-value</b>. Obyekt uzatilganda havolaning <i>qiymati</i> (manzil) nusxalanadi. Shuning uchun metod obyekt ichini o'zgartira oladi, lekin chaqiruvchidagi o'zgaruvchini boshqa obyektga yo'naltira olmaydi.</p>",
      "<p>Always <b>pass-by-value</b>. Passing an object copies the <i>value</i> of the reference (the address). So a method can change the object's contents, but cannot make the caller's variable point to another object.</p>"), go: ['stack', 1] },
  { q: L('Minor GC va Full GC farqi?', 'Minor GC vs Full GC?'),
    a: L("<p><b>Minor (Young) GC</b> — faqat Young generation: tez, tez-tez, tirik obyektlarni ko'chiradi (copying).</p><p><b>Full GC</b> — butun heap (Young + Old, ba'zan Metaspace): sekin, uzun stop-the-world pauza, Old'ni zichlashtiradi (compaction).</p>",
      "<p><b>Minor (Young) GC</b> — only the Young generation: fast, frequent, copies live objects.</p><p><b>Full GC</b> — the whole heap (Young + Old, sometimes Metaspace): slow, a long stop-the-world pause, compacts Old.</p>"), go: ['gc', null] },
  { q: L("Obyekt qachon Old generation'ga o'tadi?", 'When does an object move to the Old generation?'),
    a: L("<p>1) Yoshi <code>MaxTenuringThreshold</code>'ga (standart 15) yetganda; 2) Survivor'ga sig'masa (premature promotion); 3) Juda katta bo'lsa (G1: humongous) — darhol.</p>",
      "<p>1) When its age reaches <code>MaxTenuringThreshold</code> (15 by default); 2) when it doesn't fit in Survivor (premature promotion); 3) when it is huge (G1: humongous) — immediately.</p>"), go: ['gc', 'promote'] },
  { q: L("A → B → A sikli xotira oqishiga olib keladimi?", 'Does an A → B → A cycle leak memory?'),
    a: L("<p><b>Yo'q.</b> Java GC reference counting ishlatmaydi — u GC roots'dan (stack o'zgaruvchilari, static maydonlar, faol thread'lar) <i>yetib borish mumkinmi</i> deb tekshiradi. Root'dan yo'l bo'lmasa, sikl ham yig'iladi.</p>",
      "<p><b>No.</b> The Java GC doesn't use reference counting — it checks whether an object is <i>reachable</i> from GC roots (stack variables, static fields, live threads). With no path from a root, a cycle is collected too.</p>"), go: ['gc', 'cycle'] },
  { q: L('Stop-the-world nima?', 'What is stop-the-world?'),
    a: L("<p>GC'ning ma'lum fazalarida barcha ilova thread'lari to'xtatiladi (safepoint), aks holda GC obyektlarni ko'chirayotganda ilova ularni o'zgartirib qo'yishi mumkin. G1, ZGC, Shenandoah bu pauzalarni qisqartirish uchun ishning ko'p qismini concurrent bajaradi.</p>",
      "<p>During certain GC phases all application threads are paused (at a safepoint), otherwise the app could modify objects while the GC is moving them. G1, ZGC and Shenandoah do most of the work concurrently to keep these pauses short.</p>"), go: ['gc', null] },
  { q: L('PermGen va Metaspace farqi?', 'PermGen vs Metaspace?'),
    a: L("<p>PermGen (Java 7 gacha) heap'ning qat'iy hajmli qismi edi. Metaspace (Java 8+) — native xotirada, standart holatda cheklanmagan va avtomatik o'sadi. String pool va static maydonlar esa heap'ga ko'chirildi.</p>",
      "<p>PermGen (up to Java 7) was a fixed-size part of the heap. Metaspace (Java 8+) lives in native memory, is unbounded by default and grows automatically. The String pool and static fields moved to the heap.</p>"), go: ['map', 'metaspace'] },
  { q: L('StackOverflowError va OutOfMemoryError farqi?', 'StackOverflowError vs OutOfMemoryError?'),
    a: L("<p><code>StackOverflowError</code> — bitta thread'ning stack'i to'ldi (ko'pincha cheksiz rekursiya). <code>OutOfMemoryError</code> — heap, metaspace yoki native xotira tugadi.</p>",
      "<p><code>StackOverflowError</code> — one thread's stack is full (usually infinite recursion). <code>OutOfMemoryError</code> — the heap, metaspace or native memory ran out.</p>"), go: ['map', 'stack'] },
  { q: L('System.gc() chaqirsam GC albatta ishlaydimi?', 'Does calling System.gc() always run the GC?'),
    a: L("<p>Bu faqat <b>iltimos</b>. JVM uni e'tiborsiz qoldirishi mumkin (<code>-XX:+DisableExplicitGC</code>). HotSpot odatda Full GC qiladi — shuning uchun production kodda chaqirmang. \"Jonli JVM\" bo'limida sababi <code>System.gc()</code> bo'lgan hodisani ko'rasiz.</p>",
      "<p>It is only a <b>request</b>. The JVM may ignore it (<code>-XX:+DisableExplicitGC</code>). HotSpot usually runs a Full GC — so don't call it in production code. In \"Live JVM\" you'll see an event whose cause is <code>System.gc()</code>.</p>"), go: ['live', null] },
  { q: L("Static o'zgaruvchilar qayerda saqlanadi?", 'Where are static variables stored?'),
    a: L("<p>Java 8+: static maydon <b>qiymatlari heap'da</b> (class'ning <code>java.lang.Class</code> obyekti ichida). Class tuzilishi (metadata) esa Metaspace'da. Static maydon — GC root, shuning uchun u ushlab turgan obyektlar hech qachon yig'ilmaydi.</p>",
      "<p>Java 8+: static field <b>values are on the heap</b> (inside the class's <code>java.lang.Class</code> object). The class structure (metadata) is in Metaspace. A static field is a GC root, so objects it holds are never collected.</p>"), go: ['map', 'metaspace'] },
  { q: L("Java'da memory leak qanday bo'ladi?", 'How does a memory leak happen in Java?'),
    a: L("<p>Keraksiz obyektga havola qolib ketsa: static kolleksiya, o'chirilmagan listener, cheksiz kesh, ThreadLocal. GC uni \"tirik\" deb biladi. \"Jonli JVM\"da <b>ushlab turish</b> tugmasi aynan shuni simulyatsiya qiladi — Old o'sib boradi, GC yordam bera olmaydi.</p>",
      "<p>When a reference to an object you no longer need sticks around: a static collection, an unregistered listener, an unbounded cache, a ThreadLocal. The GC considers it \"alive\". The <b>retain</b> buttons in \"Live JVM\" simulate exactly this — Old keeps growing and the GC can't help.</p>"), go: ['live', null] },
];
$('#faq').innerHTML = FAQ.map((f, i) => `<details><summary>${esc(f.q)}</summary><div class="ans">${f.a}</div><div class="go"><button class="btn ghost" type="button" data-faq="${i}">${L("Ko'rsat", 'Show')} →</button></div></details>`).join('');
$$('[data-faq]').forEach(b => b.addEventListener('click', () => { const g = FAQ[b.dataset.faq].go; goTo(g[0], g[1]); }));

/** Switches to another section and opens the relevant spot. */
function goTo(tab, arg) {
  Tabs.show(tab);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => {
    if (tab === 'map' && arg) MapView.select(arg);
    if (tab === 'strings' && arg) Strings.select(arg);
    if (tab === 'stack' && arg != null) Stepper.pick(arg);
    if (tab === 'gc' && arg) Gc.scenario(arg);
  }, 60);
}

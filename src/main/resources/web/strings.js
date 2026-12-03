'use strict';
/* Section 3: String experiments. Results and object identities come from the server's real JVM. */

const Strings = (() => {
  let exps = [], cur = 0;
  const answers = {}; // id -> chosen answer
  const LEVEL = { easy: L('oson', 'easy'), medium: L("o'rta", 'medium'), hard: L('qiyin', 'hard') };

  api('GET', `/strings?lang=${LANG}`).then(xs => { exps = xs; list(); show(0); }).catch(e => {
    $('#strMain').innerHTML = `<p class="muted">${L("Tajribalarni yuklab bo'lmadi", 'Could not load experiments')}: ${esc(e.message)}</p>`;
  });

  function list() {
    $('#strList').innerHTML = exps.map((e, i) => {
      const a = answers[e.id], cls = a == null ? '' : a === e.answer ? 'ok' : 'no';
      return `<li class="${cls}"><button type="button" data-i="${i}" class="${i === cur ? 'active' : ''}"><span class="n">${i + 1}</span><span class="t">${esc(e.title)}</span><span class="lvl ${e.level}">${LEVEL[e.level]}</span></button></li>`;
    }).join('');
    $$('#strList button').forEach(b => b.addEventListener('click', () => show(+b.dataset.i)));
    const done = Object.keys(answers).length, ok = exps.filter(e => answers[e.id] === e.answer).length;
    $('#strScore').textContent = done ? L(`${ok} / ${done} to'g'ri · jami ${exps.length}`, `${ok} / ${done} correct · ${exps.length} total`) : L('Avval javobni taxmin qiling, keyin JVM tekshiradi', 'Guess the answer first, then the JVM checks it');
  }

  function show(i) {
    cur = i;
    const e = exps[i], a = answers[e.id], revealed = a != null;
    $('#strMain').innerHTML = `
      <div class="card-h"><div><span class="lvl ${e.level}">${LEVEL[e.level]}</span><h2 style="margin-top:6px">${i + 1}. ${esc(e.title)}</h2></div></div>
      <div class="str-cols">
        <div>
          <pre class="code" id="strCode"></pre>
          <p class="str-q">${esc(e.question)}</p>
          <div class="opts">${e.options.map(o => `<button type="button" class="opt ${revealed ? (o === e.answer ? 'right' : o === a ? 'wrong' : '') : ''}" data-o="${esc(o)}" ${revealed ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>
          ${revealed ? `
          <div class="reveal">
            <p class="verdict ${a === e.answer ? 'ok' : 'no'}">${a === e.answer ? L("✓ To'g'ri!", '✓ Correct!') : L(`✕ Yo'q — to'g'ri javob: ${esc(e.answer)}`, `✕ No — the correct answer is: ${esc(e.answer)}`)}</p>
            <div class="results"><div class="p">${L("// shu JVM'da bajarilgan natija:", '// actual output from this JVM:')}</div>${e.results.map(r => esc(r)).join('<br>')}</div>
            <p class="explain">${esc(e.explain)}</p>
          </div>` : ''}
        </div>
        <div>
          <div class="col-h">${L('Xotirada', 'In memory')} <span>— ${L('obyekt manzillari haqiqiy', 'real object identities')} (System.identityHashCode)</span></div>
          <div class="str-diagram" id="strDiagram">${revealed ? '' : `<div class="hidden-note">${L('Javob bergandan keyin xotira diagrammasi ochiladi', 'The memory diagram appears after you answer')}</div>`}</div>
        </div>
      </div>
      <div class="str-nav">
        <button class="btn" type="button" id="strPrev" ${i === 0 ? 'disabled' : ''}>${L('← Oldingi', '← Previous')}</button>
        <button class="btn primary" type="button" id="strNext" ${i === exps.length - 1 ? 'disabled' : ''}>${L('Keyingi tajriba →', 'Next experiment →')}</button>
      </div>`;
    renderCode($('#strCode'), e.code);
    $$('.opt').forEach(b => b.addEventListener('click', () => { answers[e.id] = b.dataset.o; show(i); }));
    $('#strPrev').addEventListener('click', () => show(i - 1));
    $('#strNext').addEventListener('click', () => show(i + 1));
    if (revealed) diagram(e);
    list();
  }

  /** Stack variables → pool / heap objects → byte[] arrays. */
  function diagram(e) {
    const arrays = [...new Set(e.objects.map(o => o.arrayId).filter(Boolean))];
    const VX = 14, VW = 112, VH = 34, OX = 196, OW = 168, OH = 54, AW = 104;
    const W = arrays.length ? 712 : 590;
    const regions = [
      { key: e.objects.some(o => o.type === 'Integer') ? 'cache' : 'pool', title: e.objects.some(o => o.type === 'Integer') ? 'INTEGERCACHE (−128..127)' : 'STRING POOL', color: '--pool' },
      { key: 'heap', title: L('ODDIY HEAP OBYEKTLARI', 'REGULAR HEAP OBJECTS'), color: '--text-2' },
    ];
    const perRow = 2;
    const pos = {};
    let y = 34;
    const regionBoxes = [];
    for (const rg of regions) {
      const objs = e.objects.filter(o => o.region === rg.key);
      if (!objs.length) continue;
      const rows = Math.ceil(objs.length / perRow);
      const h = 30 + rows * (OH + 14);
      regionBoxes.push({ ...rg, y, h });
      objs.forEach((o, k) => { pos[o.id] = { x: OX + 14 + (k % perRow) * (OW + 14), y: y + 26 + Math.floor(k / perRow) * (OH + 14), w: OW, h: OH }; });
      y += h + 14;
    }
    const heapBottom = y;
    const varPos = {};
    e.vars.forEach((v, k) => { varPos[v.name] = { x: VX, y: 40 + k * (VH + 12), w: VW, h: VH }; });
    const arrPos = {};
    arrays.forEach((a, k) => { arrPos[a] = { x: W - AW - 14, y: 40 + k * 70, w: AW, h: 52 }; });
    const H = Math.max(heapBottom + 6, 40 + e.vars.length * (VH + 12) + 10, 40 + arrays.length * 70 + 10);

    const T = (x, y, s, cls = 'd-text', anchor = 'start', extra = '') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
    let svg = `<svg viewBox="0 0 ${W} ${H}" id="strSvg" xmlns="${SVGNS}">`;
    svg += T(VX, 20, L('STACK (main kadri)', 'STACK (main frame)'), 'd-label', 'start', 'style="fill:var(--stack)"');
    svg += `<rect x="${OX - 4}" y="26" width="${W - OX - (arrays.length ? AW + 22 : 10)}" height="${heapBottom - 26}" rx="12" class="d-region" style="stroke:var(--eden)"/>`;
    svg += T(OX + 6, 20, 'HEAP', 'd-label', 'start', 'style="fill:var(--eden)"');
    if (arrays.length) svg += T(W - 6, 20, L('byte[] (String ichi)', 'byte[] (inside String)'), 'd-label', 'end', 'style="fill:var(--muted)"');
    for (const rb of regionBoxes) {
      svg += `<rect x="${OX + 4}" y="${rb.y}" width="${2 * OW + 34}" height="${rb.h}" rx="10" class="d-region" style="stroke:var(${rb.color});fill:color-mix(in srgb, var(${rb.color}) 6%, transparent)"/>`;
      svg += T(OX + 14, rb.y + 17, rb.title, 'd-label', 'start', `style="fill:var(${rb.color})"`);
    }
    const paths = [];
    // arrows to the byte[] arrays (drawn underneath)
    for (const o of e.objects) {
      if (!o.arrayId || !pos[o.id]) continue;
      paths.push(`<path d="${connector(pos[o.id], arrPos[o.arrayId])}" class="d-arrow" stroke-dasharray="4 4" style="stroke:var(--muted)" marker-end="url(#mk-strSvg-muted)"/>`);
    }
    for (const v of e.vars) {
      const o = e.objects.find(x => x.id === v.objectId);
      paths.push(`<path d="${connector(varPos[v.name], pos[v.objectId])}" class="d-arrow" style="stroke:var(${o.region === 'heap' ? '--stack' : '--pool'})" marker-end="url(#mk-strSvg-${o.region === 'heap' ? 'stack' : 'pool'})"/>`);
    }
    svg += `<defs>${['muted', 'stack', 'pool'].map(c => `<marker id="mk-strSvg-${c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(--${c})"/></marker>`).join('')}</defs>`;
    svg += paths.join('');
    for (const v of e.vars) {
      const p = varPos[v.name];
      svg += `<g class="d-var"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="8"/>${T(p.x + 10, p.y + 21, v.name)}${T(p.x + p.w - 10, p.y + 21, '●', 'd-sub', 'end', 'style="fill:var(--stack)"')}</g>`;
    }
    for (const o of e.objects) {
      const p = pos[o.id]; if (!p) continue;
      const stroke = o.region === 'heap' ? '--text-2' : '--pool';
      const val = o.type === 'String' ? `"${o.value}"` : o.value;
      const meta = o.bytes != null ? `${o.bytes} ${L('bayt', 'bytes')} · ${o.coder}` : o.type === 'Integer' ? (o.region === 'cache' ? L('keshdan', 'from cache') : L('yangi obyekt', 'new object')) : '';
      svg += `<g class="d-obj"><rect class="b" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="9" style="stroke:var(${stroke})"/>`;
      svg += `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="19" rx="9" style="fill:color-mix(in srgb, var(${stroke}) 14%, transparent)"/>`;
      svg += T(p.x + 9, p.y + 14, o.type, 'd-sub', 'start', 'style="font-weight:700;fill:var(--text-2)"') + T(p.x + p.w - 9, p.y + 14, o.id, 'd-sub', 'end');
      svg += T(p.x + 9, p.y + 37, val.length > 18 ? val.slice(0, 17) + '…' : val, 'd-text', 'start', `style="fill:var(${o.type === 'String' ? '--pool' : '--text'})"`);
      if (meta) svg += T(p.x + p.w - 9, p.y + 49, meta, 'd-sub', 'end');
      svg += `</g>`;
    }
    for (const a of arrays) {
      const p = arrPos[a], owner = e.objects.find(o => o.arrayId === a), shared = e.objects.filter(o => o.arrayId === a).length > 1;
      svg += `<g><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="8" style="fill:var(--surface);stroke:var(${shared ? '--live' : '--grid'});stroke-width:${shared ? 2 : 1.5}"/>`;
      svg += T(p.x + 8, p.y + 17, 'byte[]', 'd-sub', 'start', 'style="font-weight:700"') + T(p.x + p.w - 8, p.y + 17, a, 'd-sub', 'end');
      svg += T(p.x + 8, p.y + 36, `${owner.bytes} ${L('bayt', 'bytes')}`, 'd-text');
      if (shared) svg += T(p.x + 8, p.y + 48, L('ulashilgan!', 'shared!'), 'd-sub', 'start', 'style="fill:var(--live);font-weight:700"');
      svg += `</g>`;
    }
    svg += '</svg>';
    $('#strDiagram').innerHTML = svg;
  }

  function select(id) { const i = exps.findIndex(e => e.id === id); if (i >= 0) show(i); }
  return { select };
})();

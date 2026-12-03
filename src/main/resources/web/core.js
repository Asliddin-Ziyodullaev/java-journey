'use strict';
/* Shared helpers: DOM, API, WebSocket, tabs, Java syntax highlighting, arrows. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SVGNS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MB = 1024 * 1024;
/* ---------- Language (uz / en) ---------- */
const LANG = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'uz' || q === 'en') localStorage.setItem('sj-lang', q);
  return localStorage.getItem('sj-lang') === 'en' ? 'en' : 'uz';
})();
const L = (uz, en) => LANG === 'en' ? en : uz;
const TIME_LOCALE = L('uz-UZ', 'en-GB');
document.documentElement.lang = LANG;
document.title = L('JVM xotira laboratoriyasi', 'JVM Memory Lab');
if (LANG === 'en') $$('[data-en]').forEach(el => { el.innerHTML = el.dataset.en; });
$$('[data-lang]').forEach(b => {
  b.classList.toggle('active', b.dataset.lang === LANG);
  b.addEventListener('click', () => {
    if (b.dataset.lang === LANG) return;
    localStorage.setItem('sj-lang', b.dataset.lang);
    location.reload();
  });
});

const fmtMB = b => (b == null || b < 0) ? '—' : `${(b / MB).toFixed(b < 10 * MB ? 1 : 0)} MB`;

async function api(method, path) {
  const r = await fetch('/api' + path, { method });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}

/* ---------- Live JVM events (WebSocket) ---------- */
const Live = {
  snap: null, info: null, subs: { live: [], gc: [] },
  on(type, fn) { this.subs[type].push(fn); if (type === 'live' && this.snap) fn(this.snap); },
  emit(ev) {
    if (ev.type === 'live') this.snap = ev;
    for (const fn of this.subs[ev.type] || []) { try { fn(ev); } catch (e) { console.error(e); } }
  },
};
(function connect() {
  const conn = $('#conn');
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { conn.className = 'conn on'; conn.lastChild.textContent = L('jonli', 'live'); };
  ws.onclose = () => { conn.className = 'conn off'; conn.lastChild.textContent = L('uzildi…', 'disconnected…'); setTimeout(connect, 1500); };
  ws.onmessage = m => Live.emit(JSON.parse(m.data));
})();
api('GET', '/jvm').then(info => {
  Live.info = info;
  const gc = info.gcNames.some(n => n.startsWith('G1')) ? 'G1' : info.gcNames.join(', ');
  $('#jvmBadge').textContent = `Java ${info.javaVersion} · ${gc} · Xmx ${fmtMB(info.heapMax)}`;
});

/* ---------- Tabs (driven by the URL hash) ---------- */
const Tabs = {
  hooks: {},
  onShow(name, fn) { (this.hooks[name] ||= []).push(fn); },
  show(name) {
    if (!$(`.page[data-page="${name}"]`)) name = 'map';
    $$('.tabs-main button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    $$('.page').forEach(p => p.hidden = p.dataset.page !== name);
    if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    requestAnimationFrame(() => (this.hooks[name] || []).forEach(fn => fn()));
  },
};
$$('.tabs-main button').forEach(b => b.addEventListener('click', () => Tabs.show(b.dataset.tab)));
window.addEventListener('DOMContentLoaded', () => Tabs.show(location.hash.slice(1) || 'map'));
window.addEventListener('hashchange', () => Tabs.show(location.hash.slice(1) || 'map'));

/* ---------- Java syntax highlighting ---------- */
const JAVA_KW = new Set('public private static final void int double long boolean byte char new return if else for while class null true false this'.split(' '));
function highlightJava(line) {
  const re = /("(?:[^"\\]|\\.)*")|(\/\/.*$)|\b([A-Za-z_][A-Za-z0-9_]*)\b|\b(\d+(?:\.\d+)?)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(line))) {
    out += esc(line.slice(last, m.index));
    if (m[1]) out += `<span class="s">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="cm">${esc(m[2])}</span>`;
    else if (m[3]) out += JAVA_KW.has(m[3]) ? `<span class="kw">${m[3]}</span>` : /^[A-Z]/.test(m[3]) ? `<span class="ty">${m[3]}</span>` : m[3];
    else if (m[4]) out += `<span class="nu">${m[4]}</span>`;
    last = re.lastIndex;
  }
  return out + esc(line.slice(last));
}
function renderCode(el, src, numbered = true) {
  el.classList.toggle('plain', !numbered);
  el.innerHTML = src.split('\n').map((l, i) => `<span class="ln" data-n="${i + 1}">${highlightJava(l) || ' '}</span>`).join('');
}

/* ---------- Arrows ---------- */
/** A curve from a to b, ending on the side of b nearest to a. Rect: {x,y,w,h}. */
function connector(a, b, fromSide = 'right') {
  const s = fromSide === 'right' ? { x: a.x + a.w, y: a.y + a.h / 2, nx: 1, ny: 0 }
    : fromSide === 'bottom' ? { x: a.x + a.w / 2, y: a.y + a.h, nx: 0, ny: 1 }
    : { x: a.x, y: a.y + a.h / 2, nx: -1, ny: 0 };
  const cands = [
    { x: b.x, y: b.y + b.h / 2, nx: -1, ny: 0 },
    { x: b.x + b.w, y: b.y + b.h / 2, nx: 1, ny: 0 },
    { x: b.x + b.w / 2, y: b.y, nx: 0, ny: -1 },
    { x: b.x + b.w / 2, y: b.y + b.h, nx: 0, ny: 1 },
  ];
  // Penalize sides that face away, so the arrow doesn't cut through the object.
  let best = cands[0], bd = Infinity;
  for (const c of cands) {
    const dx = c.x - s.x, dy = c.y - s.y;
    let d = Math.hypot(dx, dy);
    if (c.nx * dx + c.ny * dy > 0) d += 60;
    if (d < bd) { bd = d; best = c; }
  }
  const k = Math.max(30, Math.min(110, bd * 0.45));
  return `M${s.x.toFixed(1)} ${s.y.toFixed(1)} C${(s.x + s.nx * k).toFixed(1)} ${(s.y + s.ny * k).toFixed(1)} ${(best.x + best.nx * k).toFixed(1)} ${(best.y + best.ny * k).toFixed(1)} ${best.x.toFixed(1)} ${best.y.toFixed(1)}`;
}
function relRect(el, box) {
  const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height };
}
/** Creates an arrowhead marker for a color inside the SVG and returns its id. */
function marker(svg, colorVar) {
  const id = 'mk-' + svg.id + '-' + colorVar.replace(/[^a-z0-9]/gi, '');
  if (!svg.querySelector('#' + id)) {
    let defs = svg.querySelector('defs');
    if (!defs) { defs = document.createElementNS(SVGNS, 'defs'); svg.prepend(defs); }
    defs.insertAdjacentHTML('beforeend', `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(${colorVar})"/></marker>`);
  }
  return id;
}
/** list: [{from, to, color, dashed, side}]: arrows between DOM elements. */
function drawArrows(svg, box, list) {
  const defs = svg.querySelector('defs');
  svg.innerHTML = '';
  if (defs) svg.appendChild(defs);
  for (const a of list) {
    if (!a.from || !a.to || !a.from.isConnected || !a.to.isConnected) continue;
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', connector(relRect(a.from, box), relRect(a.to, box), a.side || 'right'));
    p.style.stroke = `var(${a.color})`;
    if (a.dashed) p.setAttribute('stroke-dasharray', '5 4');
    if (a.opacity) p.style.opacity = a.opacity;
    p.setAttribute('marker-end', `url(#${marker(svg, a.color)})`);
    svg.appendChild(p);
  }
}

/* ---------- Range slider helper ---------- */
function paintRange(inp) {
  inp.style.setProperty('--p', `${((inp.value - inp.min) / (inp.max - inp.min)) * 100}%`);
}

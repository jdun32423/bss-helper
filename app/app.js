import { sign, valid, pub, sha, hex, unhex, utf } from './sign.js';
import { SERVER, SERVER_KEY, OWNER, LIVE } from './where.js';

const $ = s => document.querySelector(s), page = $('#page'), tabs = $('#tabs'), sheet = $('#sheet');
/* усе, що не з нашого коду, потрапляє на сторінку лише як текст */
const el = (tag, a = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
};
const btn = (text, onclick, cls = '', a = {}) => el('button', { type: 'button', class: cls, onclick, ...a }, text);
let hush; const toast = t => { const b = $('#toast'); b.textContent = t; b.className = 'on'; clearTimeout(hush); hush = setTimeout(() => b.className = '', 2600); };
const show = (...kids) => { sheet.replaceChildren(el('div', {}, kids, btn('Close', () => sheet.close(), 'wide'))); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });

// --- дані
let files = {}, pics = {}, items = {}, notes = {}, stamp = 0, seed, tab = 'trade';
const sides = [[], []]; let shots = [], more = [false, false], busy = '', problem = '';
const num = v => v == null || v === '' || isNaN(+v) ? null : +v;
const SERVICE = /\(.*(waxes|minutes|hours|vials|\dx|planter).*\)|^(Debug Wax|Turpentine)$/i;
const MARK = { easy: ['EASY', 'green'], medium: ['MEDIUM', 'amber'], hard: ['HARD', 'red'] };
const fmt = v => String(+v.toFixed(v < 1 ? 3 : 2));
const mid = i => (i.min + i.max) / 2;
const text = f => new TextDecoder().decode(files[f]);
const fname = n => n.replace(/[^\p{L}\p{N}_-]/gu, '_') + '.png';

function convert(d) {                                    // те саме, що prices.convert
  const out = {};
  for (const [n, o] of Object.entries(d.Beequip)) {
    const g = []; for (const [a, x] of Object.entries(o.stat_groups || {})) for (const [k, v] of Object.entries(x)) g.push([a, k, v.value_min ?? null, v.value_max ?? null, v.demand ?? null]);
    out[n] = { min: null, max: null, demand: null, beequip: true, groups: g, icon: 'beequips/' + fname(n) };
  }
  for (const g of Object.values(d.Sticker.groups)) for (const [n, o] of Object.entries(g.items)) {
    if (SERVICE.test(n)) continue;
    const lo = num(o.value_min), hi = num(o.value_max);
    out[n] = { min: lo, max: hi ?? lo, demand: o.demand ?? null, hist: (o.history || []).map(h => [h.date, num(h.value_min), num(h.value_max)]), icon: 'stickers/' + fname(n) };
  }
  for (const i of Object.values(out)) if (!files['data/' + i.icon]) i.icon = null;
  return out;
}
const pic = n => { const f = items[n]?.icon; return f ? pics[f] ||= URL.createObjectURL(new Blob([files['data/' + f]], { type: 'image/png' })) : 'icon.png'; };
async function live() {                                  // свіжі ціни й мітки; без інтернету лишаються останні
  const get = async f => { const r = await fetch(LIVE + f, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error(r.status); return r.json(); };
  const [p, n] = await Promise.allSettled([get('values.json'), get('notes.json')]);
  if (p.status === 'fulfilled' && Object.keys(p.value.data?.Beequip || {}).length > 20 && p.value.t > stamp) { items = convert(p.value.data); stamp = p.value.t; if (worker) call('items', { items: JSON.stringify(items) }).catch(() => {}); }
  if (n.status === 'fulfilled' && await valid(unhex(OWNER), utf('notes\n' + n.value.body), unhex(n.value.sign))) notes = JSON.parse(n.value.body).notes;
}

// --- розпізнавання
let worker, ready, id = 0; const wait = {};
const call = (fn, d = {}) => new Promise((ok, no) => { wait[++id] = [ok, no]; worker.postMessage({ id, fn, ...d }); });
const engine = () => ready ||= (() => {
  worker = new Worker('worker.js');
  worker.onmessage = e => { const [ok, no] = wait[e.data.id]; delete wait[e.data.id]; e.data.error ? no(Error(e.data.error)) : ok(e.data.ok); };
  const die = () => { for (const k in wait) { wait[k][1](Error('stopped')); delete wait[k]; } ready = worker = null; };
  worker.onerror = die;
  return call('start', { files: Object.entries(files).filter(([f]) => !f.startsWith('data/') || f.endsWith('.png')), items: JSON.stringify(items) }).catch(e => { worker?.terminate(); die(); throw e; });
})();

async function read(list) {
  if (!list.length || busy) return;
  problem = ''; busy = 'Getting ready. The first time takes up to a minute.'; draw();
  try {
    await engine(); busy = list.length > 1 ? `Reading ${list.length} screenshots` : 'Reading the screenshot'; draw();
    // галерея віддає знімки в довільному порядку, а картку треба читати згори донизу; старі знімки цього трейду теж потрібні
    const add = [...list].sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'en', { numeric: true })), all = [...shots, ...add].slice(-12);
    const r = await call('read', { files: await Promise.all(all.map(f => f.arrayBuffer())) }), mine = sides.map(l => l.filter(x => x.own));
    if (r.found) { shots = all; r.sides.forEach((l, s) => mine[s].forEach(o => { const x = l.find(x => x.name === o.name && !x.own && !x.quip); if (x) x.own = o.own; })); }
    if (!r.found) problem = 'I can not see a trade window here. Take the screenshot while the trade is open, with both sides visible.';
    else { r.sides.forEach((l, s) => sides[s] = l); more = r.more; }
  } catch (e) { console.error(e); problem = 'Something went wrong. Check the internet and try once more.'; }
  busy = ''; if (tab === 'trade') draw();
}

// --- ціна предмета у трейді
function cost(x) {
  const i = items[x.name]; if (!i) return { min: null };
  if (x.own) return { min: x.own[1], max: x.own[2], low: x.own[3], text: x.own[0] };
  if (i.beequip) {
    if (x.quip) return x.quip;
    const v = i.groups.filter(g => !g[1].startsWith('Note')), zero = v.length && v.every(g => num(g[2]) === 0 && !num(g[3]));
    return zero ? { min: 0, max: 0, text: 'worth nothing with any stats' } : { min: null, text: 'tap to choose its stats' };
  }
  return i;
}
const price = c => c.min == null ? '?' : c.below != null ? '<' + fmt(c.below) : (c.low ? '≥' : '') + (c.min === c.max ? fmt(c.min) : fmt(c.min) + '–' + fmt(c.max));
function verdict() {                                     // те саме, що prices.verdict разом із поправками програми
  const c = sides.map(l => l.map(cost)), t = c.map(l => l.reduce((n, i) => n + (i.min == null ? 0 : mid(i)), 0)), u = c.map(l => l.filter(i => i.min == null).length);
  const [a, b] = t, pct = a ? (b / a - 1) * 100 : null, rough = c.flat().reduce((n, i) => n + (i.below != null ? i.below / 2 : 0), 0);
  let code = !sides[0].length && !sides[1].length ? 'empty' : !sides[0].length ? 'gift' : !sides[1].length ? (u[1] ? 'unknown' : 'nothing')
    : u[0] && u[1] || (!a && !b) ? 'unknown' : u[0] ? (pct != null && pct < -7 ? 'bad' : 'unknown') : u[1] ? (pct != null && pct > 10 ? 'good' : 'unknown')
    : pct == null ? 'good' : pct > 10 ? 'good' : pct < -7 ? 'bad' : 'fair';
  if (['good', 'fair', 'bad'].includes(code) && rough && Math.abs(b - a) <= rough) code = 'unknown';
  if ((u[0] || u[1]) && Math.abs(b - a) < .005 && code !== 'nothing') code = 'unknown';
  return { code, pct, t, u };
}
const WORD = { good: ['WIN', '--green'], bad: ['LOSE', '--red'], fair: ['FAIR', '--amber'], unknown: ['NOT SURE', '--amber'], gift: ['GIFT', '--green'], nothing: ['THEY GIVE NOTHING', '--red'] };

// --- сторінки
const DRAW = {
  trade() {
    const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => read([...e.target.files]) }), v = verdict();
    const out = [pick];
    if (v.code !== 'empty') {
      const [w, c] = WORD[v.code], d = v.t[1] - v.t[0], none = v.u[0] + v.u[1];
      out.push(el('div', { class: 'hero', style: `--c:var(${c})` }, el('b', {}, w), !(none && v.code === 'unknown') && el('span', {}, (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d)) + (v.pct != null ? `  (${v.pct > 0 ? '+' : ''}${Math.round(v.pct)}%)` : '')),
        none > 0 && el('div', { class: 'dim' }, `${none} ${none > 1 ? 'items have' : 'item has'} no price yet. Tap ${none > 1 ? 'them' : 'it'} below.`)));
      out.push(el('div', { class: 'sides' }, ['You give', 'You get'].map((name, s) => el('section', { class: 'side' },
        el('header', {}, el('h2', {}, name), el('b', {}, v.u[s] && v.t[s] < .005 ? '?' : fmt(v.t[s]) + (v.u[s] ? '+?' : ''))),
        sides[s].map(x => { const c = cost(x), m = MARK[notes[x.name]?.[0]], i = items[x.name] || {};
          return el('button', { class: 'row', type: 'button', onclick: () => fix(s, x) }, el('img', { src: x.name ? pic(x.name) : x.pic, alt: '' }),
            el('span', { class: 'n' }, (x.name || 'Not recognized') + (x.name && !x.sure ? ' ?' : ''), (m || i.beequip) && el('small', {}, m && el('span', { class: m[1] }, m[0]), i.beequip && (m ? '  ' : '') + (c.text || ''))), el('b', { class: c.min == null ? 'amber' : '' }, price(c))); }),
        more[s] && el('p', { class: 'small amber' }, 'There is more below. Scroll the list in the game and add that screenshot too.'),
        btn('+ Add item', () => choose(n => { sides[s].push({ name: n, sure: true, cand: [] }); draw(); }), 'link wide')))));
    } else if (!busy) out.push(el('h1', {}, 'Is it a good trade?'), el('p', { class: 'dim' }, 'Take a screenshot of the trade in Roblox and add it here. For a long list or a beequip card, scroll it in the game and add all screenshots together.'));
    if (problem) out.push(el('p', { class: 'amber' }, problem));
    if (busy) out.push(el('p', { class: 'center' }, busy), el('div', { class: 'bar' }, el('i')));
    else { out.push(el('p'), btn('Add screenshots', () => pick.click(), 'main'));
      if (v.code !== 'empty') out.push(btn('Clear', () => { sides[0] = []; sides[1] = []; shots = []; more = [false, false]; problem = ''; draw(); }, 'link wide'));
      else out.push(btn('Pick items by hand', () => choose(n => { sides[1].push({ name: n, sure: true, cand: [] }); draw(); }), 'link wide')); }
    return out;
  },
  catalog() {
    const grid = el('div', { class: 'grid' }), find = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search items', oninput: () => fill() });
    const fill = () => grid.replaceChildren(...search(find.value).map(n => tile(n, () => about(n))));
    fill();
    return [el('h1', {}, 'Items'), find, grid, el('p', { class: 'small dim center' }, 'Prices by BSS Values, ' + new Date(stamp * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))];
  },
  keys() {
    const list = el('div', {}, el('div', { class: 'bar' }, el('i')));
    fillKeys(list);
    return [el('h1', {}, 'Keys'), btn('New key', newKey, 'main'), el('p'), list, btn('Forget the admin key on this phone', forget, 'link wide')];
  },
};
const search = q => { q = q.trim().toLowerCase(); return Object.keys(items).filter(n => n.toLowerCase().includes(q)).sort((a, b) => (items[b].min == null ? -1 : mid(items[b])) - (items[a].min == null ? -1 : mid(items[a])) || a.localeCompare(b)); };
const tile = (n, f) => el('button', { class: 'tile', type: 'button', onclick: f }, el('img', { src: pic(n), alt: '', loading: 'lazy' }), el('span', {}, n), el('b', { class: items[n].beequip ? 'dim' : 'amber' }, items[n].beequip ? 'by stats' : price(items[n])));
function choose(done) {
  const grid = el('div', { class: 'grid' }), fill = q => grid.replaceChildren(...search(q).slice(0, 60).map(n => tile(n, () => { sheet.close(); done(n); })));
  fill(''); show(el('h1', {}, 'Choose an item'), el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search items', oninput: e => fill(e.target.value) }), grid);
}
function facts(n) {
  const i = items[n], [m, t] = notes[n] || [], h = (i.hist || []).filter(x => x[1] != null).sort((a, b) => a[0] < b[0] ? -1 : 1), day = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), out = [];
  if (!i.beequip) out.push(el('p', {}, 'Price: ', el('b', { class: 'amber' }, price(i)), i.demand ? `, demand ${i.demand}` : ''));
  const old = h.filter(x => x[0] <= day).pop() || h[0];
  if (old && i.min != null) { const o = (old[1] + (old[2] ?? old[1])) / 2, c = mid(i); if (o && Math.abs(c - o) >= .1 && Math.abs(c / o - 1) >= .07) out.push(el('p', { class: c > o ? 'green' : 'red' }, `${c > o ? '▲ +' : '▼ '}${Math.round((c / o - 1) * 100)}% in a month`)); }
  if (MARK[m]) out.push(el('p', { class: MARK[m][1] }, MARK[m][0] + ' to trade'));
  if (t) out.push(el('p', { class: 'dim' }, t));
  return out;
}
const title = n => el('h1', {}, el('img', { src: pic(n), alt: '', width: 44, height: 44, style: 'object-fit:contain;vertical-align:middle;margin-right:10px' }), n);
async function kinds(box, n, pickOne) {                   // варіанти біквіпа з цінами
  try { await engine(); const l = await call('variants', { name: n });
    box.replaceChildren(...l.map(v => { const k = [el('span', { class: 'n' }, v[0]), el('b', {}, price({ min: v[1], max: v[2], low: v[3] }))]; return pickOne ? el('button', { class: 'row', type: 'button', onclick: () => pickOne(v) }, k) : el('div', { class: 'row' }, k); }));
    if (!l.length) box.replaceChildren(el('p', { class: 'dim' }, 'No prices on BSS Values.'));
  } catch (e) { console.error(e); box.replaceChildren(el('p', { class: 'amber' }, 'Could not load. Check the internet and try again.')); }
}
function about(n) { const box = el('div', {}, el('div', { class: 'bar' }, el('i'))); show(title(n), facts(n), items[n].beequip && box); if (items[n].beequip) kinds(box, n); }
function fix(s, x) {
  const i = items[x.name] || {}, box = el('div', {}, el('div', { class: 'bar' }, el('i'))), done = () => { sheet.close(); draw(); }, set = n => { x.name = n; x.sure = true; x.own = x.quip = null; done(); };
  const near = [...new Set(x.cand)].filter(n => n !== x.name && items[n]).slice(0, 4), q = x.quip;
  show(x.name ? title(x.name) : el('h1', {}, 'Not recognized'), x.name && facts(x.name),
    q?.read && el('p', { class: 'small dim' }, `What I read: ${q.wax}/5 waxes, ${q.pot}★ potential. `, q.read.map(([h, k, n, v]) => (h ? '[Hive] ' : '') + (k === 'ability' ? '+Ability: ' + n : `${v > 0 ? '+' : ''}${v} ${n}`)).join(', ')),
    i.beequip && [el('h2', {}, 'Choose its stats'), box],
    (!x.sure || !x.name) && near.length > 0 && [el('h2', {}, 'Maybe it is'), el('div', { class: 'grid' }, near.map(n => tile(n, () => set(n))))],
    btn('It is another item', () => choose(set), 'wide'), btn('Remove', () => { sides[s].splice(sides[s].indexOf(x), 1); done(); }, 'wide red'));
  if (i.beequip) kinds(box, x.name, v => { x.own = v; done(); });
}

// --- ключі
const ROLES = { user: 'User', tester: 'Tester', admin: 'Admin' }, TIMES = [['1 day', 1440], ['1 week', 10080], ['1 month', 43200], ['Forever', 0]];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', fresh = () => 'BSS-' + [0, 1, 2].map(() => [...crypto.getRandomValues(new Uint8Array(4))].map(b => ABC[b & 31]).join('')).join('-');
let skew = 0;
async function own(act, b = {}, again = true) {
  const body = JSON.stringify({ do: act, t: Math.floor(Date.now() / 1000) + skew, ...b }), nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const r = await fetch(SERVER, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ do: 'owner', body, sign: hex(await sign(seed, utf('owner\n' + body))), nonce }), signal: AbortSignal.timeout(30000) });
  const d = await r.json(); if (!await valid(unhex(SERVER_KEY), utf('server\n' + d.body), unhex(d.sign))) throw Error('strange answer');
  const a = JSON.parse(d.body); if (a.nonce !== nonce) throw Error('old answer');
  if (a.state === 'clock' && again) { skew = a.t - Math.floor(Date.now() / 1000); return own(act, b, false); }      // годинник телефону не точний
  if (a.state !== 'ok') throw Error(a.state);
  skew = a.t - Math.floor(Date.now() / 1000); return a;
}
const now = () => Date.now() / 1000 + skew, span = s => { s = Math.max(0, Math.floor(s)); const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
const state = r => { const end = r.start && r.min ? r.start + r.min * 60 : 0; return r.off ? ['Turned off', 'red'] : end && end <= now() ? ['Ended', 'dim'] : !r.pc ? ['Not used yet' + (r.min ? ', ' + span(r.min * 60) : ', forever'), 'amber'] : [end ? span(end - now()) + ' left' : 'Forever', 'green']; };
const NET = 'No connection with the key server. Try again in a minute.';
async function fillKeys(box) {
  try {
    const { keys } = await own('list'), l = Object.entries(keys).sort((a, b) => b[1].made - a[1].made);
    box.replaceChildren(...l.map(([k, r]) => { const [t, c] = state(r); return el('button', { class: 'key', type: 'button', onclick: () => oneKey(k, r) }, el('div', {}, el('span', {}, r.who || 'No name'), el('span', { class: c }, t)), el('div', { class: 'small dim' }, el('span', {}, k), el('span', {}, ROLES[r.role]))); }));
    if (!l.length) box.replaceChildren(el('p', { class: 'dim center' }, 'No keys yet.'));
  } catch (e) { console.error(e); box.replaceChildren(el('p', { class: 'amber' }, NET), btn('Try again', () => draw(), 'wide')); }
}
const chips = (list, cur, set) => { const box = el('div', { class: 'chips' }); const put = () => box.replaceChildren(...list.map(([t, v]) => btn(t, () => { cur = v; set(v); put(); }, '', { 'aria-pressed': String(v === cur) }))); put(); return box; };
async function act(b, fn) { b.disabled = true; try { await fn(); return true; } catch (e) { console.error(e); toast(NET); b.disabled = false; return false; } }
const copy = async k => { try { await navigator.clipboard.writeText(k); toast('Copied'); } catch (e) { toast('Hold the key to copy it'); } };
function newKey() {
  let min = 10080, role = 'user'; const who = el('input', { placeholder: 'Name (not needed)', maxlength: 40, 'aria-label': 'Name' }), key = fresh();
  const go = btn('Create', () => act(go, async () => { await own('set', { key, fresh: true, set: { who: who.value.trim(), role, min, plus: [], minus: [] } }); draw();
    show(el('h1', {}, 'The key is ready'), el('div', { class: 'code' }, key), el('p', { class: 'dim' }, 'Send it to one person. The time starts when they enter it.'), btn('Copy', () => copy(key), 'main')); }), 'main');
  show(el('h1', {}, 'New key'), el('h2', {}, 'For how long'), chips(TIMES, min, v => min = v), el('h2', {}, 'Role'), chips(Object.entries(ROLES).map(([a, b]) => [b, a]), role, v => role = v), who, el('p'), go);
}
function oneKey(k, r) {
  const save = async set => { await own('set', { key: k, set }); sheet.close(); draw(); };
  const [t, c] = state(r), end = r.start && r.min ? r.start + r.min * 60 : 0;
  const later = m => m ? Math.max(1, Math.ceil(((r.start ? Math.max(now(), end) - r.start : r.min * 60) + m * 60) / 60)) : 0;       // відлік іде від першого входу
  const off = btn(r.off ? 'Turn on' : 'Turn off', () => act(off, () => save({ off: !r.off })), 'wide' + (r.off ? '' : ' red'));
  let sure = false; const drop = btn('Delete', async () => { if (!sure) { sure = true; drop.textContent = 'Delete for good? Tap again'; return; } act(drop, async () => { await own('drop', { key: k }); sheet.close(); draw(); }); }, 'link wide');
  const free = r.pc && btn('Let them use it on another PC', () => act(free, () => save({ free: true })), 'wide');
  show(el('h1', {}, r.who || 'No name'), el('div', { class: 'code' }, k), el('p', { class: c }, t + ', ' + ROLES[r.role]), btn('Copy', () => copy(k), 'main'),
    (r.min > 0) && [el('p'), el('h2', {}, 'Add time'), el('div', { class: 'chips' }, TIMES.map(([t, m]) => { const b = btn(m ? '+ ' + t : t, () => act(b, () => save({ min: later(m) }))); return b; }))], off, free, drop);
}

// --- вхід
const NAMES = [['trade', 'Trade'], ['catalog', 'Items'], ['keys', 'Keys']];
function draw() {
  tabs.hidden = false; tabs.replaceChildren(...NAMES.map(([k, t]) => btn(t, () => { tab = k; draw(); scrollTo(0, 0); }, '', { 'aria-current': k === tab ? 'page' : null })));
  page.replaceChildren(...DRAW[tab]().flat().filter(Boolean));
}
async function unlock(s) {                                // s: {seed, open} у hex; відкриває файли програми
  const raw = new Uint8Array(await (await fetch('data.bin')).arrayBuffer());
  const key = await crypto.subtle.importKey('raw', unhex(s.open), 'AES-GCM', false, ['decrypt']);
  const b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12)));
  const n = new DataView(b.buffer).getUint32(0), list = JSON.parse(new TextDecoder().decode(b.slice(4, 4 + n)));
  let k = 4 + n; files = {}; for (const [f, size] of list) { files[f] = b.slice(k, k + size); k += size; }
  seed = unhex(s.seed);
  const v = JSON.parse(text('data/values.json')); items = convert(v.data); stamp = v.t; notes = JSON.parse(text('data/notes.json'));
}
const derive = async k => { k = k.trim().toUpperCase(); const h = async p => hex((await sha(utf(p + k))).slice(0, 32)); return { seed: await h('bss-helper sign '), open: await h('bss-helper phone ') }; };
const forget = () => show(el('h1', {}, 'Forget the admin key?'), el('p', { class: 'dim' }, 'You will need to enter it again to use this page.'), btn('Forget', () => { localStorage.removeItem('bss'); location.reload(); }, 'main'));
function enter(why = '') {
  tabs.hidden = true;
  const inp = el('input', { type: 'password', placeholder: 'Admin key', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Admin key' });
  const go = btn('Open', async () => { go.disabled = true; go.textContent = 'Opening'; const s = await derive(inp.value);
    try { await unlock(s); localStorage.setItem('bss', JSON.stringify(s)); start(); } catch (e) { enter(e.name === 'OperationError' ? 'This is not the right key.' : 'No connection. Try again.'); } }, 'main');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
  page.replaceChildren(el('h1', {}, 'BSS Helper'), el('p', { class: 'dim' }, 'Enter your admin key once. It stays only on this phone.'), inp, el('p', { class: 'amber' }, why), go);
}
function start() { draw(); live().then(() => { if (!sheet.open && tab !== 'keys' && !busy) draw(); }); navigator.storage?.persist?.(); }
(async () => {
  navigator.serviceWorker?.register('sw.js').catch(console.error);
  const s = JSON.parse(localStorage.getItem('bss') || 'null'); if (!s) return enter();
  try { await unlock(s); } catch (e) { return enter(e.name === 'OperationError' ? 'Enter the admin key again.' : 'No connection. Try again.'); }
  start();
})();

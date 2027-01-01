/* Тримає сторінку в пам'яті телефону, щоб вона відкривалась без інтернету. */
const V = '5ab9216083df', SHELL = ['./', 'app.js', 'style.css', 'sign.js', 'where.js', 'worker.js', 'manifest.webmanifest', 'icon.png', 'data.bin'];
const PY = ['py/pyodide.js', 'py/pyodide.asm.js', 'py/pyodide.asm.wasm', 'py/python_stdlib.zip', 'py/pyodide-lock.json', 'py/numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl', 'py/opencv_python-4.11.0.86-cp313-cp313-pyodide_2025_0_wasm32.whl'];
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open('bss-' + V)).addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
  const c = await caches.open('bss-py-1');
  for (const u of PY) if (!await c.match(u)) await c.add(u);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('bss-') && !['bss-' + V, 'bss-py-1', 'bss-live'].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
  else if (u.hostname === 'raw.githubusercontent.com') e.respondWith((async () => {       // ціни й мітки: спершу свіжі, без мережі останні
    const c = await caches.open('bss-live');
    try { const r = await fetch(e.request); if (r.ok) await c.put(e.request, r.clone()); return r; }
    catch (x) { const r = await c.match(e.request); if (r) return r; throw x; }
  })());
});

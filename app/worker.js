/* Розпізнавання у фоні, щоб сторінка не зависала. */
importScripts('py/pyodide.js');
let py, mod;
const DO = {
  async start({ files, items }) {
    py = await loadPyodide({ indexURL: new URL('py/', self.location).href });
    await py.loadPackage(['numpy', 'opencv-python'], { checkIntegrity: true });
    py.FS.mkdirTree('/app'); py.FS.chdir('/app');
    for (const [f, b] of files) { if (f.includes('/')) py.FS.mkdirTree('/app/' + f.slice(0, f.lastIndexOf('/'))); py.FS.writeFile('/app/' + f, b); }
    py.runPython("import sys; sys.path.insert(0, '/app')");
    mod = py.pyimport('phone');
    return mod.setup(items);
  },
  async items({ items }) { return mod.setup(items); },
  async read({ files }) {
    const l = py.toPy([]); for (const f of files) l.append(py.toPy(new Uint8Array(f)));
    try { return JSON.parse(mod.read(l)); } finally { l.destroy(); }
  },
  async variants({ name }) { return JSON.parse(mod.variants(name)); },
};
let line = Promise.resolve();
onmessage = e => { line = line.then(async () => {
  try { postMessage({ id: e.data.id, ok: await DO[e.data.fn](e.data) }); }
  catch (x) { postMessage({ id: e.data.id, error: String(x).slice(-400) }); }
}); };

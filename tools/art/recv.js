// Local receiver for images saved out of the Gemini browser tab. Usage: node tools/art/recv.js [port]
// GET / serves a relay page that takes {name, blob} by postMessage and POSTs it back; POST /<path> writes under art/raw.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..', 'art', 'raw');
const PAGE = `<!doctype html><title>relay</title><script>
addEventListener('message', async e => { const d = e.data; if (!d || !d.name) return;
  try { const r = await fetch('/' + d.name, { method: 'POST', body: d.blob }); e.source.postMessage({ relay: d.name, ok: r.ok, size: d.blob.size }, '*'); }
  catch (x) { e.source.postMessage({ relay: d.name, ok: false, err: x.message }, '*'); } });
if (opener) opener.postMessage({ relayReady: true }, '*');
</script>relay ready`;
http.createServer((q, s) => {
  if (q.method !== 'POST') { s.setHeader('Content-Type', 'text/html'); s.end(PAGE); return; }
  const rel = decodeURIComponent(q.url.slice(1)).replace(/[^\w\-./]/g, ''); if (rel.includes('..')) { s.statusCode = 400; s.end(); return; }
  const f = path.join(root, rel), b = [];
  q.on('data', d => b.push(d)).on('end', () => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat(b)); s.end('saved'); });
}).listen(+process.argv[2] || 8791, '127.0.0.1');

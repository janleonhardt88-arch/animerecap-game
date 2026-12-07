// Builds a test copy of index.html for tools/shot.sh: absolute file URLs, error capture, auto-pick and a tap() helper.
// Usage: node tools/shot-page.js <repoRoot> <tab> <extraJs> <outFile>
const fs = require('fs');
const [root, tab, extra, out] = process.argv.slice(2);
let h = fs.readFileSync(root + '/index.html', 'utf8');
h = h.replace(/href="css\//g, 'href="file:///' + root + '/css/').replace(/src="js\//g, 'src="file:///' + root + '/js/');
const pre = `<base href="file:///${root}/"><style>#overlay,#overlay *{animation:none!important}</style><script>
window.__errs = [];
function __note(m) { __errs.push(m); document.documentElement.setAttribute('data-err', __errs.join(' | ').replace(/"/g, "'")); }
window.onerror = (m, s, l) => __note(m + ' @' + String(s).split('/').pop() + ':' + l);
const __ce = console.error;
console.error = (...a) => { __note(a.map(x => String((x && x.stack) || x).replace(/\\s+/g, ' ').slice(0, 300)).join(' ')); __ce(...a); };
try { localStorage.clear(); } catch (e) {}
function tap(sel) { const b = document.querySelector(sel); if (!b) return false; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return true; }
</script>`;
const after = `<script>
setTimeout(() => { tap('[data-act="pick:heavy"]'); tap('#t-${tab}'); ${extra || ''}; }, 300);
</script>`;
h = h.replace('<head>', '<head>' + pre).replace('</body>', after + '</body>');
fs.writeFileSync(out, h);

// Paste into a gemini.google.com tab via preview_evaluate, with window.__JOBS set to the parsed tools/art/jobs.json
// (only the entries still missing). Needs tools/art/recv.js running on 127.0.0.1:8791.
// Progress: window.__ok (saved), window.__log (failures), window.__done2 (finished or gave up after 60 min).
(async () => {
  const J = window.__JOBS, sl = ms => new Promise(r => setTimeout(r, ms)), Q = 'generated-image img, single-image img, img.image';
  window.__relayMsgs = []; addEventListener('message', e => { if (e.data && (e.data.relay || e.data.relayReady)) window.__relayMsgs.push(e.data); });
  window.__w = window.open('http://127.0.0.1:8791/', 'relay', 'width=200,height=200');
  const save = async name => {
    const imgs = [...document.querySelectorAll(Q)], i = imgs[imgs.length - 1], c = document.createElement('canvas');
    c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)), n0 = window.__relayMsgs.length;
    window.__w.postMessage({ name, blob: b }, '*');
    for (let k = 0; k < 40 && window.__relayMsgs.length === n0; k++) await sl(250);
    return JSON.stringify(window.__relayMsgs.slice(n0));
  };
  const gen = async (prompt, name) => {
    // a fresh chat per image: long chats fail far more often
    const nc = document.querySelector('a[href="/app"]'); if (nc) { nc.click(); await sl(3000); }
    const n0 = document.querySelectorAll(Q).length, r0 = document.querySelectorAll('model-response').length;
    const ed = document.querySelector('div.ql-editor[contenteditable="true"]'); ed.focus();
    document.execCommand('selectAll'); document.execCommand('insertText', false, prompt); await sl(900);
    const send = document.querySelector('button[aria-label*="senden" i], button[aria-label*="send" i], button.send-button'); if (!send) return 'NO SEND BUTTON';
    send.click();
    for (let k = 0; k < 100; k++) {
      await sl(1000);
      const imgs = [...document.querySelectorAll(Q)];
      if (imgs.length > n0 && imgs[imgs.length - 1].complete && imgs[imgs.length - 1].naturalWidth > 0) { await sl(1500); return save(name); }
      const rs = document.querySelectorAll('model-response');
      if (k > 6 && rs.length > r0 && /(not|n.t) able to generate/i.test(rs[rs.length - 1].innerText)) return 'REFUSED ' + rs[rs.length - 1].innerText.slice(40, 160);
    }
    return 'TIMEOUT';
  };
  await sl(2500);
  window.__ok = []; window.__log = []; window.__done2 = false;
  const pend = J.jobs.map(([n, d]) => [n, J.kinds[n[0]].replace('{style}', J.style).replace('{d}', d)]);
  const t0 = Date.now(); let fails = 0;
  while (pend.length && Date.now() - t0 < 60 * 60000 && fails < 12) {
    const [n, p] = pend[0]; let r; try { r = await gen(p, n + '.jpg'); } catch (e) { r = 'ERR ' + e.message; }
    if (/"ok":true/.test(r)) { window.__ok.push(n); pend.shift(); fails = 0; await sl(4000); }
    else { window.__log.push(n + ': ' + r.slice(0, 90)); fails++; pend.push(pend.shift()); await sl(45000); }
  }
  window.__left = pend.map(j => j[0]); window.__done2 = true;
})();
'started';

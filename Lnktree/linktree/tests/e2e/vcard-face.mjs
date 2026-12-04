// #2048 the vCard pages draw their card face at a phone viewport, with the conditions of Cloud Me's WebView (Android WebView user agent, service
// workers blocked as the app blocks them, dark scheme), and never stay empty: with the card script refused the page names it, with qrcodes.json
// refused it says why. Cloud Me's Prof > Contact > VCard Professional drew only its Back link when the script never ran.
//
//   node tests/e2e/vcard-face.mjs [base]   (default https://linktree.diegonmarcos.com/)
//   Also run by sections-visible.mjs (the post-deploy E2E job).

const WEBVIEW_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36; wv';

export async function checkVcards(browser, base = 'https://linktree.diegonmarcos.com/') {
  const errors = [];
  const pages = [['vcard-professional.html', 'VCARD PRO'], ['vcard-personal.html', 'VCARD']];
  const cases = [['live', null], ['script refused', '**/vcard-card.js'], ['data refused', '**/qrcodes.json']];
  for (const [file, label] of pages) for (const [name, block] of cases) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
      userAgent: WEBVIEW_UA, colorScheme: 'dark', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    // VCARD_LOCAL_SRC=<dir>: the shells, script and stylesheet come from a local source tree (a check before the deploy); the rest is live
    if (process.env.VCARD_LOCAL_SRC) {
      const { readFileSync } = await import('node:fs');
      const types = { 'vcard-professional.html': 'text/html', 'vcard-personal.html': 'text/html', 'vcard-card.js': 'application/javascript', 'vcard-card.css': 'text/css' };
      for (const [f, t] of Object.entries(types)) await page.route('**/' + f, (r) => r.fulfill({ status: 200, contentType: t, body: readFileSync(process.env.VCARD_LOCAL_SRC + '/' + f) }));
    }
    if (block) await page.route(block, (r) => r.fulfill({ status: 404, body: 'not found' }));
    await page.goto(new URL(file, base).toString(), { waitUntil: 'load' });
    let got;
    if (!block) {
      got = await page.waitForFunction(() => { const i = document.querySelector('#vcard .vc-face .vc-qr img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 20000 }).then(async () => page.evaluate(() => {
        const f = document.querySelector('#vcard .vc-face'); const r = f.getBoundingClientRect();
        return { name: f.querySelector('.vc-name').textContent, label: f.querySelector('.vc-label').textContent, w: Math.round(r.width), h: Math.round(r.height),
          qr: f.querySelector('.vc-qr img')?.naturalWidth || 0, state: window.__vcardCard };
      })).catch((e) => ({ error: String(e).slice(0, 160) }));
      if (got.error || got.label !== label || got.w < 300 || got.h < 120 || got.qr === 0 || got.state !== 'drawn') errors.push(`${file} ${name}: no card face ${JSON.stringify(got)}`);
    } else {
      await page.waitForTimeout(9000);
      got = await page.evaluate(() => ({ text: (document.getElementById('vcard').innerText || '').trim(), face: !!document.querySelector('#vcard .vc-face') }));
      const want = block.includes('vcard-card.js') ? 'vcard-card.js) did not load' : 'qrcodes.json answered 404';
      if (got.face || !got.text.includes(want)) errors.push(`${file} ${name}: the page does not say why (${JSON.stringify(got)})`);
    }
    console.log(`vcard ${file} ${name}`, JSON.stringify(got));
    await ctx.close();
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  const errors = await checkVcards(browser, process.argv[2] || 'https://linktree.diegonmarcos.com/');
  await browser.close();
  for (const e of errors) console.error('FAIL ' + e);
  process.exit(errors.length ? 1 : 0);
}

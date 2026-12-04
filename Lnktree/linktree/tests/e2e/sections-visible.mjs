// Playwright smoke test: every linktree section-box must show >=1 VISIBLE card
// with non-empty content after swiping through its slides. Counting DOM nodes
// is not enough - slides can exist but be empty, collapsed or transparent.
//
//   node tests/e2e/sections-visible.mjs [url]     (default https://linktree.diegonmarcos.com/)
//
// Title cards (.link-section--title-card) are decorative and do not count.

export async function checkSections(page, { settleMs = 4000 } = {}) {
  // The service worker may reload the page once (controllerchange) and destroy the
  // evaluate context. Re-run the whole check (same assertion) after such a navigation.
  for (let attempt = 0; ; attempt++) {
    try { return await runCheck(page, { settleMs }); }
    catch (e) {
      if (attempt >= 3 || !/Execution context was destroyed|navigation/i.test(String(e))) throw e;
      await page.waitForLoadState('load').catch(() => undefined);
    }
  }
}

async function runCheck(page, { settleMs }) {
  await page.waitForSelector('.section-box', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.section-box .swiper-initialized').length >= document.querySelectorAll('.section-box .swiper').length, null, { timeout: 30000 }).catch(() => undefined);
  await page.waitForTimeout(settleMs);
  const report = await page.evaluate(async () => {
    const out = [];
    for (const box of document.querySelectorAll('.section-box')) {
      const name = (box.className.match(/(\S+)-section|(\S+)-profiles/) || [box.className])[0];
      box.scrollIntoView();
      await new Promise(r => setTimeout(r, 500)); // swiper only advances once the box is in view
      const swiperEl = box.querySelector('.swiper');
      const sw = swiperEl && swiperEl.swiper;
      const slides = [...box.querySelectorAll('.swiper-slide')];
      const total = sw ? sw.slides.length : slides.length;
      let good = 0;
      const n = sw ? total : 1;
      for (let i = 0; i < n; i++) {
        if (sw) { sw.slideTo(i, 0); await new Promise(r => setTimeout(r, 450)); }
        const active = box.querySelector('.swiper-slide-active') || box;
        // The former VCards box (#1995) had .vcards-tile links; since #2040 it is the Contact box with ordinary .link-section cards.
        const card = active.querySelector('.link-section:not(.link-section--title-card), .vcards-tile') ||
                     (active.matches('.link-section:not(.link-section--title-card)') ? active : null);
        if (!card) continue;
        const r = card.getBoundingClientRect();
        const cs = getComputedStyle(active);
        const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && +cs.opacity > 0.5;
        const hasContent = (card.innerText || '').trim().length > 0 && card.querySelector('a, img, svg, button');
        if (visible && hasContent) good++;
      }
      out.push({ name, slides: total, goodCards: good });
    }
    return out;
  });
  const bad = report.filter(s => s.goodCards < 1);
  return { report, ok: report.length > 0 && bad.length === 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const url = process.argv[2] || 'https://linktree.diegonmarcos.com/';
  const browser = await chromium.launch();
  let failed = false;
  for (const viewport of [{ width: 412, height: 915 }, { width: 1280, height: 800 }]) {
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const { report, ok } = await checkSections(page);
    console.log(`${viewport.width}x${viewport.height}`, JSON.stringify(report));
    if (!ok) { console.error('FAIL: a section has no visible card with content'); failed = true; }
    await ctx.close();
  }
  // #2048 the vCard pages draw their card face at 412x915 under the app's WebView conditions, and never stay empty
  const { checkVcards } = await import('./vcard-face.mjs');
  for (const e of await checkVcards(browser, url)) { console.error('FAIL ' + e); failed = true; }
  await browser.close();
  process.exit(failed ? 1 : 0);
}

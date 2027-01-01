// #1995 VCards parity + vCard validity. Rule 16: adding VCards must not remove any linktree section or page.
// The vCard/QR half reads the artefacts qrcode_gen emits (build.json runs it before the npm test step).
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');
const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf8');
const html = read('src/index.html');
const manifest = JSON.parse(read('src/typescript/qrcode/qrcodes.json'));

// Every section box index.html had before #1995, in order. #2005 moved Personal after VCards; #2040 renamed VCards to
// Contact and moved it right AFTER Personal: Prof, Areas, Proj, Pers, Contact. Nothing was removed.
const PRIOR = ['professional-profiles-section', 'areas-section', 'projects-section', 'personal-profiles-section'];
const contactDeck = JSON.parse(read('src/data/contact.json'));
// #2040 the Contact pages, in their pinned order: Professional, Personal, QR Codes.
const CONTACT_PAGES = ['vcard-professional.html', 'vcard-personal.html', 'qrcode.html'];
const sectionAt = (src: string, c: string): number => src.indexOf(`class="section-box ${c}"`);
const contactMounts = (src: string): string[] => {
  const start = sectionAt(src, 'contact-section');
  const box = src.slice(start, src.indexOf('</section>', start));
  return [...box.matchAll(/data-portal-mount="([\w-]+)"/g)].map((m) => m[1]);
};
const contactOrderOk = (src: string): boolean => {
  const pos = [...PRIOR, 'contact-section'].map((c) => sectionAt(src, c));
  if (!pos.every((p) => p >= 0) || pos.join() !== [...pos].sort((a, b) => a - b).join()) return false;
  // nothing between the end of Personal and Contact but its separator
  const between = src.slice(src.indexOf('</section>', sectionAt(src, 'personal-profiles-section')), sectionAt(src, 'contact-section'));
  return (between.match(/<section/g) || []).length === 1;
};
type MenuItemT = { id: string; href?: string; label: string };
const menuGroups = (src: string): Array<{ label: string; items: MenuItemT[] }> => {
  const out: Array<{ label: string; items: MenuItemT[] }> = [];
  for (const g of src.split(/\n {4}label: '/).slice(1)) {
    const label = g.slice(0, g.indexOf("'"));
    const items = [...g.matchAll(/\{ id: '([\w-]+)', icon: '[^']+', label: '([^']+)'(?:, href: '([^']+)')?/g)].map((m) => ({ id: m[1], label: m[2], href: m[3] }));
    out.push({ label, items });
  }
  return out;
};
const contactGroupHrefs = (src: string): Array<string | undefined> =>
  (menuGroups(src).find((g) => g.label === 'Contact')?.items || []).map((i) => i.href);

describe('Contact section (#2040, was VCards #1995): position, order, one page card per item (rule 16)', () => {
  it('all prior sections remain, in order, and Contact sits right after Personal', () => {
    expect(contactOrderOk(html)).toBe(true);
    expect(html).toContain('<h2 class="box-title">CONTACT</h2>');
    expect(html).not.toContain('vcards-section');
  });
  it('the old pages are still linked: qrcode, gh, xPROJECTS', () => {
    expect(html).toContain('href="qrcode.html"'); // footer Contact button
    expect(html).toContain('href="gh"');
    expect(html).toContain('<h2 class="box-title">xPROJECTS</h2>');
  });
  it('Contact holds exactly three page cards, Professional, Personal, QR Codes, on the shared carousel', () => {
    expect(contactMounts(html)).toEqual(['contact-professional', 'contact-personal', 'contact-qrcodes']);
    expect(contactDeck.slides.map((s: { id: string }) => s.id)).toEqual(contactMounts(html));
    expect(contactDeck.slides.map((s: { primary_link: { url: string } }) => s.primary_link.url)).toEqual(CONTACT_PAGES);
    for (const s of contactDeck.slides) {
      expect(s.kind, s.id).toBe('venture-card'); // the same card component as the other sections
      expect(s.primary_link.target, s.id).toBe('_self');
      expect(existsSync(resolve(root, 'src', s.image.src)), s.image.src).toBe(true);
    }
    for (const h of CONTACT_PAGES) expect(existsSync(resolve(root, 'src', h)), h).toBe(true);
    const start = sectionAt(html, 'contact-section');
    expect(html.slice(start, html.indexOf('</section>', start))).toContain('data-carousel="contact"');
  });
  it('every icon the Contact cards and menu group use exists; downloads use the download glyph', () => {
    const icons = [...read('src/data/contact.json').matchAll(/"icon": "([^"]+)"/g)].map((m) => m[1]);
    const menu = read('src/typescript/modules/menuData.ts');
    icons.push(...[...menu.matchAll(/id: 'vcards-[\w-]+', icon: '([^']+)'/g)].map((m) => m[1]));
    expect(icons.length).toBeGreaterThanOrEqual(12);
    for (const i of icons) expect(existsSync(resolve(root, 'src/public/icons', i)), i).toBe(true);
    const dl = contactDeck.slides.flatMap((s: { sections: Array<{ links: Array<{ label: string; icon: string }> }> }) => s.sections.flatMap((x) => x.links ?? []))
      .filter((l: { label: string }) => l.label.startsWith('Download'));
    expect(dl.map((l: { icon: string }) => l.icon)).toEqual(['download.svg', 'download.svg', 'download.svg']);
  });
  it('every .vcf the Contact cards offer is a declared qrcode_gen output', () => {
    const outs = manifest.vcfFiles.map((v: { output: string }) => v.output.replace(/^src\//, ''));
    const urls = contactDeck.slides.flatMap((s: { sections: Array<{ links: Array<{ url: string }> }> }) => s.sections.flatMap((x) => (x.links ?? []).map((l) => l.url)))
      .filter((u: string) => u.endsWith('.vcf'));
    expect(urls.length).toBe(3);
    for (const u of urls) expect(outs, u).toContain(u);
  });
  it('the cards render as ordinary page cards that open the pages in the same tab', async () => {
    const { renderSlide } = await import('../src/typescript/modules/portal-render');
    const titles: string[] = [];
    for (const id of contactMounts(html)) {
      const tree = renderSlide(id) as HTMLElement;
      expect(tree.classList.contains('swiper-slide'), id).toBe(true);
      expect(tree.querySelector('.link-section'), id).not.toBeNull();
      titles.push(tree.querySelector('.link-section > h2')?.textContent || '');
      const links = [...tree.querySelectorAll('a.link')];
      const primary = links[links.length - 1] as HTMLAnchorElement;
      expect(primary.getAttribute('target'), id).toBe('_self');
    }
    expect(titles).toEqual(['PROFESSIONAL', 'PERSONAL', 'QR CODES']);
  });
  it('the hamburger/FAB menu keeps every previous group and item; the Contact group has the same order', () => {
    const menu = read('src/typescript/modules/menuData.ts');
    for (const id of ['btn-pixelworld', 'btn-mindmap', 'iconview-btn', 'cardview-btn', 'zoom-out-btn', 'zoom-in-btn', 'theme-switcher',
      'audio-toggle', 'commits-toggle', 'devtools-toggle', 'logcat-toggle', 'sw-reset-toggle', 'about-toggle',
      'vcards-qrcode', 'vcards-personal', 'vcards-professional']) expect(menu, id).toContain(`id: '${id}'`);
    expect(menuGroups(menu).map((g) => g.label)).toEqual(['View', 'Contact', 'Controls', 'Theme', 'Dev']);
    expect(contactGroupHrefs(menu)).toEqual(CONTACT_PAGES);
    expect(menuGroups(menu).find((g) => g.label === 'Contact')?.items.map((i) => i.label)).toEqual(['VCard Professional', 'VCard Personal', 'QR Codes']);
  });
  it('mutations go red: Contact back after xPROJECTS, cards in the old order, menu in the old order', () => {
    // Contact moved back to where VCards was (after xPROJECTS)
    const cStart = html.lastIndexOf('<hr class="section-separator">', sectionAt(html, 'contact-section'));
    const cEnd = html.indexOf('</section>', sectionAt(html, 'contact-section')) + '</section>'.length;
    const block = html.slice(cStart, cEnd);
    const without = html.slice(0, cStart) + html.slice(cEnd);
    const pEnd = without.indexOf('</section>', sectionAt(without, 'projects-section')) + '</section>'.length;
    const m1 = without.slice(0, pEnd) + block + without.slice(pEnd);
    expect(m1).not.toBe(html);
    expect(contactOrderOk(m1)).toBe(false);
    // cards swapped (QR Codes first, as VCards had it)
    const m2 = html.replace('data-portal-mount="contact-professional"', 'data-portal-mount="TMP"')
      .replace('data-portal-mount="contact-qrcodes"', 'data-portal-mount="contact-professional"').replace('data-portal-mount="TMP"', 'data-portal-mount="contact-qrcodes"');
    expect(contactMounts(m2)).not.toEqual(contactMounts(html));
    // menu back to the #1995 order
    const menu = read('src/typescript/modules/menuData.ts');
    const lines = menu.split('\n');
    const iq = lines.findIndex((l) => l.includes("id: 'vcards-qrcode'"));
    const ip = lines.findIndex((l) => l.includes("id: 'vcards-professional'"));
    [lines[iq], lines[ip]] = [lines[ip], lines[iq]];
    expect(contactGroupHrefs(lines.join('\n'))).not.toEqual(CONTACT_PAGES);
  });
  it('the build ships the Contact pages', () => {
    const build = JSON.parse(read('build.json')).build as Array<{ mod: string; files?: string }>;
    expect(build.some((s) => s.mod === 'copy' && s.files === 'vcard-*')).toBe(true);
    expect(build.some((s) => s.mod === 'copy' && s.files === 'qrcode.html')).toBe(true);
    for (const f of ['vcard-personal.html', 'vcard-professional.html', 'vcard-card.css', 'vcard-card.js']) expect(existsSync(resolve(root, 'src', f)), f).toBe(true);
  });
});

describe('card manifest', () => {
  it('personal card = the owner design fields', () => {
    const c = manifest.contact;
    expect(c.displayName).toBe('Diego Coelho Marcos');
    expect(c.tel).toBe('+34 634 76 98 33');
    expect(c.email).toBe('me@diegonmarcos.com');
    expect(c.address).toMatchObject({ street: 'Harzer Straße 42', city: 'Berlin', country: 'Germany' });
    expect(c.birthday).toBe('1987-07-18');
    const urls = c.urls.map((u: { ref: string }) => manifest.links[u.ref].value);
    expect(urls).toEqual(['@diegonmarcos', 'https://linktree.diegonmarcos.com', 'https://t.me/diegonmarcos',
      'https://api.whatsapp.com/send?phone=34634769833', 'https://diegonmarcos.com']);
  });
  it('each card points at a real contact, QR and vcf entry', () => {
    expect(manifest.cards.map((c: { id: string }) => c.id)).toEqual(['personal', 'professional']);
    for (const c of manifest.cards) {
      expect(c.contact === '' || manifest.contacts[c.contact], c.id).toBeTruthy();
      expect(manifest.qrcodes.some((q: { id: string }) => q.id === c.qr), c.id).toBe(true);
      expect(manifest.vcfFiles.some((v: { id: string }) => v.id === c.vcf), c.id).toBe(true);
    }
  });
});

describe('generated vCards + QRs (after qrcode_gen)', () => {
  const unfold = (t: string): string[] => t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter((l) => l !== '');
  for (const v of manifest.vcfFiles as Array<{ id: string; output: string; contact?: string }>) {
    it(`vcf ${v.id} is a valid vCard 3.0`, () => {
      const lines = unfold(read(v.output));
      expect(lines[0]).toBe('BEGIN:VCARD');
      expect(lines[1]).toBe('VERSION:3.0');
      expect(lines[lines.length - 1]).toBe('END:VCARD');
      expect(lines.filter((l) => l === 'BEGIN:VCARD')).toHaveLength(1);
      const fn = lines.find((l) => l.startsWith('FN:'));
      expect(fn).toBeTruthy();
      expect(lines.some((l) => l.startsWith('N:'))).toBe(true); // N is required by RFC 2426
      expect(lines.some((l) => l.startsWith('EMAIL'))).toBe(true);
      const c = v.contact ? manifest.contacts[v.contact] : manifest.contact;
      expect(fn).toBe(`FN:${c.displayName}`);
      for (const l of lines) expect(l, l).toMatch(/^[A-Za-z0-9-]+(;[^:]*)?:/);
    });
  }
  it('professional vcf carries TITLE and the professional links', () => {
    const t = read('src/public/diegonmarcos-contact-professional.vcf');
    expect(t).toContain('TITLE:Product & Software Engineer');
    for (const u of ['https://linkedin.com/in/diegonmarcos', 'https://github.com/diegonmarcos', 'https://diegonmarcos.com']) expect(t).toContain(u);
  });
  for (const q of manifest.qrcodes as Array<{ id: string; output: string }>) {
    it(`qr ${q.id} is a generated PNG`, () => {
      const buf = readFileSync(resolve(root, 'src/public', q.output));
      expect([...buf.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(buf.readUInt32BE(16)).toBeGreaterThanOrEqual(400); // width
    });
  }
});

// #2019 the card face is the owner's design on every screen: ONE landscape card (2:1, sized in container units so it scales
// to the width and never restacks), name and lines at the left in the design's order (socials handle last), a plain
// black-on-white QR in a white tile at the right, the label bottom left, and nothing else on the face. The per-line copy /
// open actions, the downloads, the hint and the page chips are all still on the page, under the card (rule 16).
// The renderer runs here against the real manifest in jsdom; the mutated copies prove each assertion can go red.
describe('card face + actions under it (#2019)', () => {
  const js = read('src/vcard-card.js');
  const css = read('src/vcard-card.css');
  const render = async (src: string, card: string): Promise<HTMLElement> => {
    document.body.innerHTML = '<main id="vcard"></main>';
    document.body.dataset.card = card;
    (globalThis as unknown as { fetch: unknown }).fetch = () => Promise.resolve({ json: () => Promise.resolve(manifest) });
    new Function(src)();
    for (let i = 0; i < 20 && !document.querySelector('.vc-card'); i++) await new Promise((r) => setTimeout(r, 5));
    return document.getElementById('vcard') as HTMLElement;
  };
  const face = (root: HTMLElement): string[] => [...root.querySelectorAll('.vc-face .vc-lines li')].map((s) => s.textContent || '');
  const actions = (root: HTMLElement): string[] => [...root.querySelectorAll('.vc-panel .vc-fields li .vc-copy span')].map((s) => s.textContent || '');
  const DESIGN = ['+34 634 76 98 33', 'me@diegonmarcos.com', 'Harzer Straße 42, Berlin, Germany', 'linktree.diegonmarcos.com', 't.me/diegonmarcos',
    'api.whatsapp.com/send?phone=34634769833', 'diegonmarcos.com', 'BDAY 1987-07-18', 'Socials @diegonmarcos'];
  const PRO = ['me@diegonmarcos.com', 'Berlin, Germany', 'diegonmarcos.com', 'linkedin.com/in/diegonmarcos', 'github.com/diegonmarcos', 'diegonmarcos.github.io/cv_web', 'linktree.diegonmarcos.com'];
  const rule = (s: string, sel: string): string => {
    const i = s.indexOf('\n' + sel + ' {');
    return i < 0 ? '' : s.slice(i, s.indexOf('}', i));
  };
  // the face is clean when it holds only text, the QR button and the label: no per-line button, link or icon
  const faceIsClean = (root: HTMLElement): boolean => {
    const f = root.querySelector('.vc-face') as HTMLElement;
    return !!f && f.querySelectorAll('a, svg, .vc-copy, .vc-open, nav').length === 0 && f.querySelectorAll('button').length === 1;
  };

  it('personal face: name, the nine lines in the design order (single Germany, socials handle last), QR, VCARD', async () => {
    const r = await render(js, 'personal');
    expect(r.querySelector('.vc-face .vc-name')?.textContent).toBe('Diego Coelho Marcos');
    expect(face(r)).toEqual(DESIGN);
    expect([...(r.querySelector('.vc-face') as HTMLElement).children].map((e) => e.className)).toEqual(['vc-main', 'vc-qr', 'vc-label']);
    expect(r.querySelector('.vc-label')?.textContent).toBe('VCARD');
    expect(faceIsClean(r)).toBe(true);
  });
  it('professional face is the counterpart: name, title and role, its lines, QR, VCARD PRO', async () => {
    const r = await render(js, 'professional');
    expect((r.querySelector('.vc-card') as HTMLElement).dataset.accent).toBe('professional');
    expect(r.querySelector('.vc-face .vc-name')?.textContent).toBe('Diego Nepomuceno Marcos');
    expect([...r.querySelectorAll('.vc-face .vc-sub')].map((e) => e.textContent)).toEqual(['Product & Software Engineer', 'Venture Capital & Portfolio Management Analyst']);
    expect(face(r)).toEqual(PRO);
    expect(r.querySelector('.vc-label')?.textContent).toBe('VCARD PRO');
    expect(faceIsClean(r)).toBe(true);
  });
  it('nothing removed: every line keeps its copy action and its open link, under the card; downloads and hint follow', async () => {
    const r = await render(js, 'personal');
    expect(actions(r)).toEqual(DESIGN);
    expect(r.querySelectorAll('.vc-panel .vc-copy')).toHaveLength(9);
    expect([...r.querySelectorAll('.vc-panel .vc-open')].map((a) => a.getAttribute('href'))).toEqual(['tel:+34634769833', 'mailto:me@diegonmarcos.com',
      'https://www.openstreetmap.org/search?query=' + encodeURIComponent('Harzer Straße 42, Berlin, Germany'), 'https://linktree.diegonmarcos.com', 'https://t.me/diegonmarcos',
      'https://api.whatsapp.com/send?phone=34634769833', 'https://diegonmarcos.com']);
    expect([...r.querySelectorAll('.vc-actions a')].map((a) => a.textContent)).toEqual(['Download .vcf', 'Download .vcf with photo']);
    expect(r.querySelector('.vc-hint')?.textContent).toContain('copy');
    // page order: the card first, then the actions, the downloads, the note and the hint
    expect([...r.children].map((e) => e.className)).toEqual(['vc-card', 'vc-zoom', 'vc-panel', 'vc-actions', 'vc-toast', 'vc-hint']);
    expect(actions(await render(js, 'professional'))).toEqual(PRO);
  });
  // #2040 the vCard pages show ONLY the card: the face with its QR and its actions (rendered into main#vcard), plus the
  // one way back to the Contact section. No page chips, header or other sections.
  const shellIsCardOnly = (h: string): boolean => {
    const body = h.slice(h.indexOf('<body'), h.indexOf('</body>')).replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...body.matchAll(/<(main|nav|section|header|footer|aside|div|a|button|h[1-6])\b[^>]*>/g)].map((m) => m[0]);
    return tags.length === 3 && tags[0].startsWith('<main id="vcard"') && tags[1] === '<nav class="vc-back" aria-label="Back">'
      && tags[2] === '<a href="index.html#contact">';
  };
  it('the page shells hold only the card and one link back to the Contact section', () => {
    for (const f of ['src/vcard-personal.html', 'src/vcard-professional.html']) {
      const h = read(f);
      expect(shellIsCardOnly(h), f).toBe(true);
      expect(h, f).not.toContain('class="vc-tabs"');
      expect(h.indexOf('<main id="vcard">'), f).toBeLessThan(h.indexOf('<nav class="vc-back"'));
      expect(h, f).toContain('<script src="vcard-card.js" defer></script>');
    }
  });
  it('mutations go red: the page chips back, an extra section', () => {
    const h = read('src/vcard-personal.html');
    const m1 = h.replace('</nav>', '</nav>\n    <nav class="vc-tabs" aria-label="VCards"><a href="qrcode.html">QR Codes</a></nav>');
    expect(m1).not.toBe(h);
    expect(shellIsCardOnly(m1)).toBe(false);
    const m2 = h.replace('<main id="vcard">', '<header><h1>VCards</h1></header>\n    <main id="vcard">');
    expect(shellIsCardOnly(m2)).toBe(false);
  });
  it('the card QR is the plain black-on-white code of the same vCard, no logo', async () => {
    const byId = (id: string) => manifest.qrcodes.find((q: { id: string }) => q.id === id);
    expect(manifest.cards.map((c: { qr: string }) => c.qr)).toEqual(['vcf-plain', 'vcf-pro-plain']);
    const st = manifest.defaults.styleByCategory['vcard-plain'];
    expect(st.image).toBe('');
    for (const k of ['dotsOptions', 'cornersSquareOptions', 'cornersDotOptions']) { expect(st[k].color, k).toBe('#000000'); expect(st[k].gradient, k).toBeUndefined(); }
    expect(manifest.defaults.style.backgroundOptions.color).toBe('#ffffff');
    // same payload as the styled codes (which stay in the QR Codes page)
    expect(byId('vcf-plain').source).toEqual(byId('vcf').source);
    expect(byId('vcf-pro-plain').source).toEqual(byId('vcf-pro').source);
    expect(byId('vcf-plain').category).toBe('vcard-plain');
    const r = await render(js, 'personal');
    expect(r.querySelector('.vc-face .vc-qr img')?.getAttribute('src')).toBe('public/' + byId('vcf-plain').output);
  });
  it('a tap on the QR shows it large over the page, a tap on that closes it', async () => {
    const r = await render(js, 'personal');
    const qr = r.querySelector('.vc-face .vc-qr') as HTMLButtonElement;
    const zoom = r.querySelector('.vc-zoom') as HTMLButtonElement;
    expect(zoom.hidden).toBe(true);
    qr.click();
    expect(zoom.hidden).toBe(false);
    zoom.click();
    expect(zoom.hidden).toBe(true);
  });
  it('CSS: one landscape card that scales with its width and never restacks', () => {
    expect(rule(css, '.vc-card')).toMatch(/container-type: inline-size/);
    const f = rule(css, '.vc-face');
    expect(f).toMatch(/aspect-ratio: 2 \/ 1/);
    expect(f).toMatch(/grid-template-columns: minmax\(0, 1fr\) 30cqw/);
    expect(rule(css, '.vc-qr')).toMatch(/grid-column: 2; grid-row: 1/);
    expect(rule(css, '.vc-label')).toMatch(/grid-row: 2/);
    expect(rule(css, '.vc-lines li')).toMatch(/font-size: [\d.]+cqw/);
    // no breakpoint touches the face: the phone gets the same card, smaller
    for (const m of css.match(/@media[^{]*\{[\s\S]*?\n\}/g) || []) expect(m).not.toMatch(/\.vc-(face|card|qr|main|lines|name|label)\b/);
  });
  it('mutations go red: socials back in manifest order, icons back on the face, a restacking breakpoint, the QR in a row of its own', async () => {
    const m1 = js.replace('else handles.push(', 'else f.push(');
    expect(m1).not.toBe(js);
    expect(face(await render(m1, 'personal'))).not.toEqual(DESIGN);
    const m2 = js.replace("lines.appendChild(el('li', '', fd.text));", "lines.appendChild(el('li', '', fd.text)).insertAdjacentHTML('beforeend', OPEN_SVG);");
    expect(m2).not.toBe(js);
    expect(faceIsClean(await render(m2, 'personal'))).toBe(false);
    const m3 = css + '\n@media (max-width: 560px) {\n  .vc-face { grid-template-columns: 1fr; }\n}';
    expect((m3.match(/@media[^{]*\{[\s\S]*?\n\}/g) || []).some((m) => /\.vc-(face|card|qr|main|lines|name|label)\b/.test(m))).toBe(true);
    const m4 = css.replace('grid-column: 2; grid-row: 1; align-self: start;', 'grid-column: 1; grid-row: 3;');
    expect(m4).not.toBe(css);
    expect(rule(m4, '.vc-qr')).not.toMatch(/grid-column: 2; grid-row: 1/);
  });
});

// #2040 the QR Codes page shows EVERY code of qrcodes.json as a thumbnail: its label, a tap that enlarges it, a Download
// of the generated PNG and a Copy URL of the address it points at. The page script runs here against the real manifest.
describe('QR Codes page: thumbnail grid of every code (#2040)', () => {
  const tpl = read('src/typescript/qrcode/qrcode.template.html');
  const scriptOf = (h: string): string => {
    const s = h.lastIndexOf('<script>');
    return h.slice(s + '<script>'.length, h.indexOf('</script>', s));
  };
  const bodyOf = (h: string): string => h.slice(h.indexOf('<body>') + 6, h.lastIndexOf('<script>'));
  const renderQr = async (h: string): Promise<HTMLElement> => {
    document.body.innerHTML = bodyOf(h);
    (globalThis as unknown as { fetch: unknown }).fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) });
    new Function(scriptOf(h))();
    for (let i = 0; i < 20 && !document.querySelector('.qr-thumb'); i++) await new Promise((r) => setTimeout(r, 5));
    return document.getElementById('qr-grid') as HTMLElement;
  };
  const thumbs = (g: HTMLElement): HTMLElement[] => [...g.querySelectorAll<HTMLElement>('.qr-thumb')];
  const gridOk = (g: HTMLElement): boolean => {
    const t = thumbs(g);
    return t.length === manifest.qrcodes.length && t.every((c, i) => {
      const q = manifest.qrcodes[i];
      const dl = c.querySelector('a.qr-download');
      return c.dataset.qr === q.id && c.querySelector('.qr-label')?.textContent === (q.title || q.id)
        && c.querySelector('.qr-open img')?.getAttribute('src') === 'public/' + q.output
        && dl?.getAttribute('href') === 'public/' + q.output && dl?.getAttribute('download') === q.output
        && !!(c.querySelector('button.qr-copy') as HTMLElement | null)?.dataset.url;
    });
  };

  it('the generated page is the template (only the title is baked in)', () => {
    const page = read('src/qrcode.html');
    expect(page).toBe(tpl.replace('{{title}}', manifest.page.title).replace('{{subtitle}}', manifest.page.subtitle));
  });
  it('one thumbnail per qrcodes.json entry, in manifest order, each with label, image, Download and Copy URL', async () => {
    const g = await renderQr(tpl);
    expect(thumbs(g).length).toBe(manifest.qrcodes.length);
    expect(manifest.qrcodes.length).toBeGreaterThanOrEqual(9);
    expect(gridOk(g)).toBe(true);
    expect(document.getElementById('qr-count')?.textContent).toContain(String(manifest.qrcodes.length));
  });
  it('Copy URL carries the address the code stands for: the encoded link, or the .vcf file of a vCard code', async () => {
    const g = await renderQr(tpl);
    const url = (id: string): string => (g.querySelector(`.qr-thumb[data-qr="${id}"] button.qr-copy`) as HTMLElement).dataset.url || '';
    expect(url('linktree')).toBe(manifest.links.linktree.value);
    expect(url('whatsapp')).toBe(manifest.links.whatsapp.value);
    expect(url('vcf')).toMatch(/\/public\/diegonmarcos-contact\.vcf$/);
    expect(url('vcf-plain')).toMatch(/\/public\/diegonmarcos-contact\.vcf$/);
    expect(url('vcf-pro')).toMatch(/\/public\/diegonmarcos-contact-professional\.vcf$/);
    expect(url('vcf-photo')).toBe(manifest.links.vcard_photo_landing.value);
  });
  it('a tap on a thumbnail enlarges it with its label and the same actions; a tap on the backdrop closes it', async () => {
    const g = await renderQr(tpl);
    const modal = document.getElementById('qrModal') as HTMLElement;
    expect(modal.classList.contains('open')).toBe(false);
    (g.querySelector('.qr-thumb[data-qr="telegram"] .qr-open') as HTMLButtonElement).click();
    expect(modal.classList.contains('open')).toBe(true);
    expect(document.getElementById('modalTitle')?.textContent).toBe('Telegram');
    expect(document.getElementById('modalImage')?.getAttribute('src')).toBe('public/qr-code-diegonmarcos-telegram.png');
    expect(document.getElementById('modalUrl')?.textContent).toBe(manifest.links.telegram.value);
    expect(modal.querySelectorAll('.qr-actions a.qr-download, .qr-actions button.qr-copy')).toHaveLength(2);
    modal.click();
    expect(modal.classList.contains('open')).toBe(false);
  });
  it('mutations go red: a code dropped from the grid, the Download pointing elsewhere, no Copy URL', async () => {
    const m1 = tpl.replace('const codes = manifest.qrcodes || [];', 'const codes = (manifest.qrcodes || []).slice(1);');
    expect(m1).not.toBe(tpl);
    expect(gridOk(await renderQr(m1))).toBe(false);
    const m2 = tpl.replace("dl.href = PUBLIC_DIR + '/' + qr.output;", "dl.href = '#';");
    expect(m2).not.toBe(tpl);
    expect(gridOk(await renderQr(m2))).toBe(false);
    const m3 = tpl.replace('cp.dataset.url = url;', '');
    expect(m3).not.toBe(tpl);
    expect(gridOk(await renderQr(m3))).toBe(false);
  });
});

// #2048 Cloud Me's Prof > Contact > VCard Professional drew only its Back link: the card script never ran (the app served a stored 404 mark for
// vcard-card.js) and the page had nothing to say. The page now always states what it is doing: "Loading the card" from the shell, the card, or the
// reason it could not be drawn (the script did not load; qrcodes.json failed or did not answer within 10 s, with Retry). Never an empty page.
describe('the vCard page never stays empty (#2048)', () => {
  const js = read('src/vcard-card.js');
  const watchdogOf = (h: string): string => {
    const m = h.match(/<script>([\s\S]*?)<\/script>/);
    return m ? m[1] : '';
  };
  type Fetch = (u: string, o?: { signal?: AbortSignal }) => Promise<unknown>;
  const start = (src: string, fetchImpl: Fetch, card = 'professional'): HTMLElement => {
    document.body.innerHTML = '<main id="vcard"></main>';
    document.body.dataset.card = card;
    delete (window as unknown as { __vcardCard?: string }).__vcardCard;
    (globalThis as unknown as { fetch: unknown }).fetch = fetchImpl;
    new Function(src)();
    return document.getElementById('vcard') as HTMLElement;
  };
  const ok: Fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(manifest) });
  const hang: Fetch = (_u, o) => new Promise((_r, rej) => o?.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const mark = () => (window as unknown as { __vcardCard?: string }).__vcardCard;

  it('a qrcodes.json that never answers shows why within 10 s, with Retry; Retry draws the card', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const r = start(js, (u, o) => (++calls === 1 ? hang(u, o) : ok(u, o)));
      await flush();
      expect(r.querySelector('.vc-face')).toBeNull();
      vi.advanceTimersByTime(10000);
      await flush();
      expect(r.querySelector('.vc-status')?.textContent).toContain('did not answer within 10 s');
      expect(mark()).toBe('failed');
      (r.querySelector('.vc-retry') as HTMLButtonElement).click();
      await flush();
      expect(r.querySelector('.vc-face .vc-name')?.textContent).toBe('Diego Nepomuceno Marcos');
      expect(mark()).toBe('drawn');
    } finally { vi.useRealTimers(); }
  });
  it('a failed answer (404) is named on the page', async () => {
    const r = start(js, () => Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('x')) }));
    await flush();
    expect(r.querySelector('.vc-status')?.textContent).toBe('Could not load the card: qrcodes.json answered 404');
    expect(r.querySelector('.vc-retry')).not.toBeNull();
  });
  it('both shells keep the card script and add the watchdog line: Loading, then the script named when it never ran', () => {
    vi.useFakeTimers();
    try {
      for (const f of ['src/vcard-personal.html', 'src/vcard-professional.html']) {
        const w = watchdogOf(read(f));
        expect(w, f).toContain('__vcardCard');
        // the card script never ran: no mark
        const r = start(w, ok);
        expect(r.querySelector('.vc-status')?.textContent, f).toBe('Loading the card…');
        vi.advanceTimersByTime(8000);
        expect(r.querySelector('.vc-status')?.textContent, f).toContain('vcard-card.js) did not load');
        // the card script runs: the watchdog stays quiet
        document.body.innerHTML = '<main id="vcard"></main>';
        new Function(w)();
        (window as unknown as { __vcardCard?: string }).__vcardCard = 'running';
        vi.advanceTimersByTime(8000);
        expect((document.querySelector('#vcard .vc-status') as HTMLElement).dataset.state, f).toBe('loading');
      }
    } finally { vi.useRealTimers(); }
  });
  it('mutations go red: no time limit, no watchdog message, no watchdog', async () => {
    vi.useFakeTimers();
    try {
      const m1 = js.replace('var LOAD_MS = 10000;', 'var LOAD_MS = 1e9;');
      expect(m1).not.toBe(js);
      const r1 = start(m1, hang);
      vi.advanceTimersByTime(10000);
      await flush();
      expect(r1.querySelector('.vc-status')).toBeNull();
      const w = watchdogOf(read('src/vcard-professional.html'));
      const m2 = w.replace("s.dataset.state = 'failed'; s.textContent = ", "s.dataset.state = 'failed'; s.title = ");
      expect(m2).not.toBe(w);
      const r2 = start(m2, ok);
      vi.advanceTimersByTime(8000);
      expect(r2.querySelector('.vc-status')?.textContent).not.toContain('did not load');
      const shell = read('src/vcard-professional.html');
      expect(watchdogOf(shell.replace(/<script>[\s\S]*?<\/script>/, ''))).toBe('');
    } finally { vi.useRealTimers(); }
  });
});

describe('Universal IDs on Contact > Personal: mock numbers only, never a real one', () => {
  type Id = { label: string; value: string };
  const ids: Id[] = contactDeck.slides.flatMap((s: { sections: Array<{ ids?: Id[] }> }) => s.sections.flatMap((x) => x.ids ?? []));
  it('declares the Spain and Brasil ID only, with the declared mock values', () => {
    expect(ids.map((i) => i.label)).toEqual(['EU Spain ID (DNI/NIE) - mock', 'Brasil ID (CPF) - mock']);
    for (const i of ids) expect(Object.keys(i).sort(), i.label).toEqual(['item', 'label', 'value']);
    expect(ids.map((i) => i.value)).toEqual(['X0000000T', '000.000.000-00']);
  });
  it('both render on the Personal card', async () => {
    const { renderSlide } = await import('../src/typescript/modules/portal-render');
    const rows = [...(renderSlide('contact-personal') as HTMLElement).querySelectorAll('.universal-id')].map((e) => e.textContent);
    expect(rows).toEqual(ids.map((i) => `${i.label}: ${i.value}`));
  });
  it('no other identity field leaks into the Contact data', () => {
    const raw = read('src/data/contact.json');
    expect(raw.match(/\b([XYZ]\d{7}|\d{8})[A-Z]\b|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g)).toEqual(['X0000000T', '000.000.000-00']);
    expect(raw).not.toMatch(/passport|passaporte|pasaporte|\bmrz\b|<<|birth|\bdob\b|nascimento|nacimiento|signature|\brg\b/i);
    expect(raw).not.toMatch(/\b\d{2}\/\d{2}\/\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/);
  });
});

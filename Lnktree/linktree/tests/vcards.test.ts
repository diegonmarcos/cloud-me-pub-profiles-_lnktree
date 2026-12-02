// #1995 VCards parity + vCard validity. Rule 16: adding VCards must not remove any linktree section or page.
// The vCard/QR half reads the artefacts qrcode_gen emits (build.json runs it before the npm test step).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');
const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf8');
const html = read('src/index.html');
const manifest = JSON.parse(read('src/typescript/qrcode/qrcodes.json'));

// Every section box index.html had before #1995, in order, then VCards.
// #2005: the Personal box moved after VCards (Prof, Areas, Proj, VCards, Pers); nothing was removed.
const PRIOR = ['professional-profiles-section', 'areas-section', 'projects-section'];

describe('VCards nav parity (rule 16)', () => {
  const at = (c: string): number => html.indexOf(`class="section-box ${c}"`);
  it('all prior sections remain, in order, and VCards sits right after Proj (xPROJECTS)', () => {
    const pos = [...PRIOR, 'vcards-section', 'personal-profiles-section'].map(at);
    expect(pos.every((p) => p >= 0), `positions ${pos}`).toBe(true);
    expect(pos).toEqual([...pos].sort((a, b) => a - b));
    // nothing between the end of Proj and VCards but its separator
    const between = html.slice(html.indexOf('</section>', at('projects-section')), at('vcards-section'));
    expect(between.match(/<section/g)).toHaveLength(1); // only VCards' own opening tag
  });
  it('the old pages are still linked: index, qrcode, gh', () => {
    expect(html).toContain('href="qrcode.html"');
    expect(html).toContain('href="gh"');
    expect(html).toContain('<h2 class="box-title">xPROJECTS</h2>');
  });
  it('VCards holds exactly the three pages and each exists in src', () => {
    const start = at('vcards-section');
    const box = html.slice(start, html.indexOf('</section>', start));
    const hrefs = [...box.matchAll(/class="vcards-tile" href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['qrcode.html', 'vcard-personal.html', 'vcard-professional.html']);
    for (const h of hrefs) expect(existsSync(resolve(root, 'src', h)), h).toBe(true);
    expect(box.indexOf('QR Codes')).toBeLessThan(box.indexOf('VCard Personal'));
    expect(box.indexOf('VCard Personal')).toBeLessThan(box.indexOf('VCard Professional'));
  });
  it('the hamburger/FAB menu keeps every previous group and item and adds VCards', () => {
    const menu = read('src/typescript/modules/menuData.ts');
    for (const id of ['btn-pixelworld', 'btn-mindmap', 'iconview-btn', 'cardview-btn', 'zoom-out-btn', 'zoom-in-btn', 'theme-switcher',
      'audio-toggle', 'commits-toggle', 'devtools-toggle', 'logcat-toggle', 'sw-reset-toggle', 'about-toggle',
      'vcards-qrcode', 'vcards-personal', 'vcards-professional']) expect(menu, id).toContain(`id: '${id}'`);
  });
  it('the build ships the VCards pages', () => {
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
  it('the page shells put the card first and keep the four page chips after it', () => {
    for (const f of ['src/vcard-personal.html', 'src/vcard-professional.html']) {
      const h = read(f);
      expect(h.indexOf('<main id="vcard">'), f).toBeLessThan(h.indexOf('<nav class="vc-tabs"'));
      expect(h.slice(h.indexOf('<body'), h.indexOf('<main id="vcard">')), f).not.toMatch(/<(nav|a|button|header)\b/);
      for (const href of ['index.html', 'qrcode.html', 'vcard-personal.html', 'vcard-professional.html']) expect(h, f).toContain(`<a href="${href}"`);
    }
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

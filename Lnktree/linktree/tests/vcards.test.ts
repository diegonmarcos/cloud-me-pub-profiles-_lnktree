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

// #2002 Icons must be WHITE (visible) in the default dark theme and in the
// lightweight (lite-mode) theme, and still DARK (inverted) in the light
// theme. The icon SVGs are black-stroked (stroke=currentColor inside an
// <img>), so "white" means `filter: invert(1)` reaches the <img>. The
// lite-mode kill switch (`* { filter: none !important }`) used to strip it,
// leaving black icons on the dark background (lite mode is auto-selected for
// prefers-reduced-motion).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scss = (f: string): string =>
  readFileSync(resolve(__dirname, '..', 'src', 'scss', f), 'utf8');

// Body of the first rule whose selector list contains `anchor` verbatim.
const ruleBody = (css: string, anchor: string): string | null => {
  const at = css.indexOf(anchor);
  if (at < 0) return null;
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return open < 0 || close < 0 ? null : css.slice(open + 1, close);
};

const inverts = (body: string | null): boolean =>
  !!body && /filter:\s*invert\(1\)/.test(body) && !/filter:\s*none/.test(body);

// The checks, parameterised on the sources so a mutation can feed bad ones.
const darkIconsWhite = (icons: string, mixins: string, lite: string): boolean =>
  inverts(ruleBody(icons, '.inline-icon {')) &&
  /filter:\s*invert\(1\)/.test(ruleBody(mixins, 'img {') ?? '') &&
  inverts(ruleBody(lite, 'img[src*="icons/"]'));

const lightStillInverts = (light: string): boolean =>
  inverts(ruleBody(light, 'img.icon,'));

describe('#2002 icon colour per theme', () => {
  const icons = scss('components/_icons.scss');
  const mixins = scss('abstracts/_mixins.scss');
  const lite = scss('components/_lite-mode.scss');
  const light = scss('components/_theme-light.scss');

  it('dark + lite-mode theme: contact/profile/nav icons are inverted to white', () => {
    expect(darkIconsWhite(icons, mixins, lite)).toBe(true);
  });

  it('light theme still inverts the icons (dark on light)', () => {
    expect(lightStillInverts(light)).toBe(true);
  });

  it('mutation: lite-mode without the icon restore is red', () => {
    const mutated = lite.replace(/img\[src\*="icons\/"\]/g, 'img.__removed__');
    expect(darkIconsWhite(icons, mixins, mutated)).toBe(false);
  });

  it('mutation: a black/none icon filter is red', () => {
    const mutated = lite.replace(
      /(img\[src\*="icons\/"\][^{]*\{\s*)filter:\s*invert\(1\)/,
      '$1filter: none',
    );
    expect(darkIconsWhite(icons, mixins, mutated)).toBe(false);
  });

  it('mutation: light theme without the invert is red', () => {
    expect(lightStillInverts(light.replace(/filter:\s*invert\(1\) !important/g, 'filter: none'))).toBe(false);
  });
});

// #2019 The icons were still BLACK inside the Cloud Me app after #2002. Proven cause: the app's WebView allows
// algorithmic darkening (Chromium auto dark mode) for embedded pages, and a page that does not declare a dark
// colour scheme gets its icon-like images inverted by the browser; the page's own `filter: invert(1)` then turns
// them black again (reproduced on the live site with CDP Emulation.setAutoDarkModeOverride; the computed filter
// stays invert(1), so only the declaration below prevents it). Every shipped page shell must declare that it
// supports dark, which switches the browser's darkening off for it.
describe('#2019 every page declares its colour scheme (no browser auto-darkening)', () => {
  const page = (f: string): string => readFileSync(resolve(__dirname, '..', 'src', f), 'utf8');
  const declaresDark = (html: string): boolean => {
    const head = html.slice(0, html.indexOf('</head>'));
    const m = head.match(/<meta\s+name="color-scheme"\s+content="([^"]*)"\s*\/?>/);
    return !!m && m[1].split(/\s+/).includes('dark');
  };
  const PAGES = ['index.html', 'qrcode.html', 'typescript/qrcode/qrcode.template.html', 'gh.html', 'vcard-personal.html', 'vcard-professional.html'];

  for (const f of PAGES) {
    it(`${f} declares color-scheme with dark, before any stylesheet`, () => {
      const html = page(f);
      expect(declaresDark(html)).toBe(true);
      const at = html.indexOf('name="color-scheme"');
      const css = html.search(/<link[^>]+rel="stylesheet"|<style/);
      expect(css < 0 || at < css).toBe(true);
    });
  }
  it('the main page is dark only (its icons are inverted for a dark surface in every theme but light)', () => {
    expect(page('index.html')).toMatch(/<meta name="color-scheme" content="dark">/);
  });
  it('mutation: a page without the declaration, or declaring light only, is red', () => {
    const html = page('index.html');
    expect(declaresDark(html.replace(/<meta name="color-scheme"[^>]*>/, ''))).toBe(false);
    expect(declaresDark(html.replace('content="dark">', 'content="light">'))).toBe(false);
    expect(declaresDark(html.replace('content="dark">', 'content="only light">'))).toBe(false);
  });
});

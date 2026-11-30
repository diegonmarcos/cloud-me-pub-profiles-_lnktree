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

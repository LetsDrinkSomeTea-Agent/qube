import { describe, expect, test } from 'bun:test';
import { isActiveLink, NAV_LINKS } from './nav-links';

const activeLabels = (pathname: string) =>
  NAV_LINKS.filter((link) => isActiveLink(pathname, link)).map((link) => link.label);

describe('isActiveLink', () => {
  test('Dashboard only on the root path', () => {
    expect(activeLabels('/')).toEqual(['Dashboard']);
  });

  test('sub pages activate their section', () => {
    expect(activeLabels('/container')).toEqual(['Servers']);
    expect(activeLabels('/container/abc/settings')).toEqual(['Servers']);
    expect(activeLabels('/browse/42')).toEqual(['Deploy']);
  });

  test('deploy pages belong to Deploy', () => {
    expect(activeLabels('/deploy/minecraft-java')).toEqual(['Deploy']);
  });

  test('similar prefixes do not match', () => {
    expect(activeLabels('/containers')).toEqual([]);
  });
});

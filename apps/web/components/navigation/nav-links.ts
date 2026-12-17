import {
  IconLayoutDashboard,
  IconRocket,
  IconServer,
  IconWorldUpload,
  type Icon,
} from '@tabler/icons-react';

interface NavLink {
  href: string;
  label: string;
  icon: Icon;
  /** Weitere Pfade, unter denen der Eintrag aktiv gilt (z. B. die Deploy-Seiten). */
  alsoActiveFor?: string[];
}

export const NAV_LINKS: NavLink[] = [
  { href: '/', label: 'Dashboard', icon: IconLayoutDashboard },
  { href: '/browse', label: 'Deploy', icon: IconRocket, alsoActiveFor: ['/deploy'] },
  { href: '/container', label: 'Servers', icon: IconServer },
  { href: '/tunnel', label: 'Tunnel', icon: IconWorldUpload },
];

const isWithin = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/** Der Dashboard-Eintrag gilt nur für "/", alle anderen auch für ihre Unterseiten. */
export function isActiveLink(pathname: string, link: NavLink): boolean {
  if (link.href === '/') return pathname === '/';
  return [link.href, ...(link.alsoActiveFor ?? [])].some((base) => isWithin(pathname, base));
}

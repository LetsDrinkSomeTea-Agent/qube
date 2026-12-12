const MAX_SLUG_LENGTH = 40;
const SUBDOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
/** Subdomains the platform itself uses (web UI at qube.<DOMAIN>). */
const RESERVED_SLUGS = ['qube'];

const TRANSLITERATIONS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

export function isValidSubdomain(subdomain: string): boolean {
  return SUBDOMAIN_PATTERN.test(subdomain);
}

/** Lower-case DNS label from a free-form name ('Mein Büro-Server!' -> 'mein-buero-server'). */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[äöüß]/g, (char) => TRANSLITERATIONS[char]!)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug || 'server';
}

export function isSlugTaken(slug: string, taken: ReadonlySet<string>): boolean {
  return taken.has(slug) || RESERVED_SLUGS.includes(slug);
}

/** `base`, or `base-2`, `base-3`, ... – the first one not in `taken`. */
export function makeUniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!isSlugTaken(base, taken)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '') + suffix;
    if (!isSlugTaken(candidate, taken)) return candidate;
  }
}

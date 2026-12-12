const DEFAULT_TARGET = '/container';

/** Lässt nur seiten-interne Pfade als Login-Ziel zu (kein Open Redirect). */
export function sanitizeNextPath(raw: unknown, fallback = DEFAULT_TARGET): string {
  if (typeof raw !== 'string') return fallback;
  const isInternal = raw.startsWith('/') && !raw.startsWith('//') && !/[\\\u0000-\u001f]/.test(raw);
  const isLogin = raw === '/login' || raw.startsWith('/login?');
  return isInternal && !isLogin ? raw : fallback;
}

// Einzel-Admin aus Umgebungsvariablen. Reiner Kern: env wird hineingegeben.

export const MIN_PASSWORD_LENGTH = 12;
const MIN_SECRET_LENGTH = 32;

export interface AuthConfig {
  user: string;
  password: string;
  sessionSecret: string;
}

export type AuthConfigResult = { ok: true; config: AuthConfig } | { ok: false; problems: string[] }; // nur Variablennamen, nie Werte

type Env = Record<string, string | undefined>;

export function readAuthConfig(env: Env = process.env): AuthConfigResult {
  const problems: string[] = [];
  const password = env.QUBE_ADMIN_PASSWORD;
  const sessionSecret = env.QUBE_SESSION_SECRET;

  if (!password) problems.push('QUBE_ADMIN_PASSWORD is missing');
  // Raten wird nur gebremst, nicht gesperrt (sonst könnte jeder den Admin aussperren) –
  // deshalb muss das Passwort selbst lang genug sein.
  else if (password.length < MIN_PASSWORD_LENGTH) {
    problems.push(`QUBE_ADMIN_PASSWORD is too short (at least ${MIN_PASSWORD_LENGTH} characters)`);
  }
  if (!sessionSecret) problems.push('QUBE_SESSION_SECRET is missing');
  else if (sessionSecret.length < MIN_SECRET_LENGTH) {
    problems.push(`QUBE_SESSION_SECRET is too short (at least ${MIN_SECRET_LENGTH} characters)`);
  }

  if (problems.length > 0 || !password || !sessionSecret) return { ok: false, problems };
  return { ok: true, config: { user: env.QUBE_ADMIN_USER || 'admin', password, sessionSecret } };
}

// Beide Seiten hashen, damit weder Inhalt noch Länge über die Laufzeit durchsickern.
async function digest(text: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function equalConstantTime(a: string, b: string) {
  const [hashA, hashB] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < hashA.length; i++) diff |= hashA[i] ^ hashB[i];
  return diff === 0;
}

export async function verifyCredentials(config: AuthConfig, user: string, password: string) {
  // beide Vergleiche immer ausführen (kein Kurzschluss)
  const [userOk, passwordOk] = await Promise.all([
    equalConstantTime(user, config.user),
    equalConstantTime(password, config.password),
  ]);
  return userOk && passwordOk;
}

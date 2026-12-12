// Laufzeit-Konfiguration des Servers. Alles hier wird nur serverseitig gelesen,
// nie mit NEXT_PUBLIC_ (der Token darf nicht ins Client-Bundle).

const DEFAULT_API_URL = 'http://localhost:8080';

export const getBasePath = () => process.env.NEXT_BASE_PATH || '';

export const getApiUrl = () =>
  process.env.QUBE_API_URL || process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL;

export const getApiHeaders = (): Record<string, string> => {
  const token = process.env.QUBE_API_TOKEN;
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Weitergeleitete Header (x-forwarded-*, x-real-ip) setzt sonst der Client selbst.
// Nur auswerten, wenn ein eigener Reverse Proxy davor steht und sie überschreibt.
export function trustProxy(): boolean {
  return process.env.QUBE_TRUST_PROXY === 'true';
}

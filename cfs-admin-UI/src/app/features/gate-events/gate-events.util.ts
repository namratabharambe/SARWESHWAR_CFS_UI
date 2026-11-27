/** Small helpers shared by the Gate Events pages. */

/** Lane from the gate-in camera's device ID ("CAM-L6-IN-01" -> "L6"); the short device ID when it has no lane. */
export function laneFromDevice(deviceId: string): string {
  const m = /L(?:ANE)?[-_ ]?(\d+)/i.exec(deviceId);
  // No lane number in the id (e.g. EDGE-GATE-01): the whole device id, not a cut-off "EDGE-G".
  return m ? `L${m[1]}` : deviceId ? deviceId.toUpperCase() : '—';
}

/** Stable small number from a string, for demo values that must not change between reloads. */
export function stableHash(v: string): number {
  let h = 0;
  for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) >>> 0;
  return h;
}

const yymmdd = (t: number) => {
  const d = new Date(t || Date.now());
  return `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

/** Demo values (no API yet), stable per visit so every screen shows the same one. */
export const demoBookingNo = (visitId: string) => 'BKGN' + String(stableHash(visitId) % 10_000_000).padStart(7, '0');
export const demoGatePass = (visitId: string) => 'GP-' + String(stableHash(visitId + ':gp') % 1_000_000).padStart(6, '0');
export const demoTaskId = (visitId: string, time: number) => `DEP${yymmdd(time)}${String(stableHash(visitId) % 1000).padStart(3, '0')}`;

/** True when OCR read no usable container number (empty, unknown, pending, or the mapper's placeholder). */
export function containerUnread(containerNo: string): boolean {
  const no = (containerNo || '').replace(/\s+/g, '').toUpperCase();
  return !no || no === 'MSCU0000000' || no.includes('PENDING') || no.includes('UNKNOWN');
}

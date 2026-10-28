/** Small helpers shared by the Gate Events pages. */

/** Lane from the gate-in camera's device ID ("CAM-L6-IN-01" -> "L6"); the short device ID when it has no lane. */
export function laneFromDevice(deviceId: string): string {
  const m = /L(?:ANE)?[-_ ]?(\d+)/i.exec(deviceId);
  return m ? `L${m[1]}` : deviceId ? deviceId.slice(0, 6).toUpperCase() : '—';
}

/** Stable small number from a string, for demo values that must not change between reloads. */
export function stableHash(v: string): number {
  let h = 0;
  for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) >>> 0;
  return h;
}

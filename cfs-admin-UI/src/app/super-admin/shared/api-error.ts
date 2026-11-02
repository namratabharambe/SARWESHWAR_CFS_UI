/** Turns a failed API call into something readable: status, the server's message and any field errors. */
export function apiError(e: { status?: number; error?: { message?: string; detail?: string; error?: string; errors?: Record<string, string[]> | string[] } }, fallback: string): string {
  if (!e?.status) return `${fallback} The API could not be reached (network or CORS); see the browser console.`;
  const b = e.error;
  const fields = b?.errors ? Object.entries(b.errors).map(([k, v]) => `${k}: ${[v].flat().join(', ')}`).join('; ') : '';
  return `${fallback} (HTTP ${e.status}) ${[b?.message ?? b?.detail ?? b?.error, fields].filter(Boolean).join(' ')}`.trim();
}

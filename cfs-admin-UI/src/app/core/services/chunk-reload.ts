import { NavigationError } from '@angular/router';

/**
 * After a new deployment, a tab opened earlier still runs the old main.js, which asks for page files (chunk-XXXX.js)
 * that the new build no longer has: the server answers 404, the route never loads and the sidebar link "does nothing".
 * When that happens, load the page the user asked for in full: the browser then gets the new index.html and main.js.
 * At most once every 10 s, so a chunk that is really missing can never cause a reload loop.
 */
const KEY = 'cfs.chunkReloadAt';
const WINDOW_MS = 10_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = String((error as { message?: unknown })?.message ?? error ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|ChunkLoadError/i.test(msg);
}

export function reloadOnChunkError(e: NavigationError, win: Pick<Window, 'location' | 'sessionStorage'> = window): void {
  if (!isChunkLoadError(e.error)) return;
  let last = 0;
  try {
    last = Number(win.sessionStorage.getItem(KEY)) || 0;
  } catch {
    /* storage blocked: still reload once */
  }
  if (Date.now() - last < WINDOW_MS) return;
  try {
    win.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  win.location.assign(e.url || '/');
}

import { NavigationError } from '@angular/router';
import { isChunkLoadError, reloadOnChunkError } from './chunk-reload';

const fakeWin = () => {
  const store = new Map<string, string>();
  const assign = vi.fn();
  return {
    assign,
    win: {
      location: { assign } as unknown as Location,
      sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage,
    },
  };
};
const chunkErr = new TypeError('Failed to fetch dynamically imported module: https://cfs.prosperinfotech.com/chunk-WMOPACVS.js');

describe('reload when a page file from an older deployment is gone', () => {
  it('recognises the browsers\' chunk load errors only', () => {
    expect(isChunkLoadError(chunkErr)).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot match any routes'))).toBe(false);
  });

  it('loads the page the user clicked, once; a second failure right after does not loop', () => {
    const { win, assign } = fakeWin();
    reloadOnChunkError(new NavigationError(1, '/inventory', chunkErr), win);
    expect(assign).toHaveBeenCalledWith('/inventory');
    reloadOnChunkError(new NavigationError(2, '/inventory', chunkErr), win);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('other navigation errors are left alone', () => {
    const { win, assign } = fakeWin();
    reloadOnChunkError(new NavigationError(1, '/x', new Error('guard failed')), win);
    expect(assign).not.toHaveBeenCalled();
  });
});

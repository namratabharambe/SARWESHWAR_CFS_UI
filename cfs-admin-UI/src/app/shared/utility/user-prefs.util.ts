/** What the display-settings stores need from AuthService (tests pass a small mock). */
export interface PrefsAuth {
  getUserId(): string;
  userName(): string;
  userClaims?: () => any;
}

/**
 * The signed-in user's key for saved display settings: the user id from the token, else the login (email / user name
 * claim), lower case. Never the display name: that changes when the profile loads (claim name -> full name) and reads
 * "User" while signed out, and a changed key found nothing, so the screens fell back to the defaults.
 * '' = no one signed in (yet): keep what is shown, save nothing.
 */
export function prefsUserKey(auth: PrefsAuth): string {
  const id = auth.getUserId();
  if (id) return id;
  const c = auth.userClaims?.();
  if (!c) return '';
  const login =
    c['email'] ??
    c['preferred_username'] ??
    c['unique_name'] ??
    c['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ??
    c['http://schemas.microsoft.com/ws/2008/06/identity/claims/name'] ??
    c['name'];
  return login ? String(login).trim().toLowerCase() : '';
}

/**
 * The saved value under `key`; if there is none, the first one found under the `legacy` keys (where older versions
 * saved it), which is copied to `key` so it is found there from now on. undefined = nothing saved.
 */
export function readPrefs(key: string, legacy: string[] = []): unknown {
  try {
    const own = localStorage.getItem(key);
    if (own !== null) return JSON.parse(own);
    for (const old of legacy) {
      if (!old || old === key) continue;
      const v = localStorage.getItem(old);
      if (v === null) continue;
      localStorage.setItem(key, v);
      return JSON.parse(v);
    }
  } catch {
    /* unreadable or private mode: defaults */
  }
  return undefined;
}

/** Saves `value` under `key` (nothing when no one is signed in). */
export function writePrefs(key: string, value: unknown): void {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: kept for this session only */
  }
}

/**
 * Keys older versions saved a user's settings under: `prefix:<user id or display name>` (so the full name, or the
 * name claim before the profile loaded). Read once, on first load under the new key.
 */
export function legacyPrefsKeys(prefix: string, auth: PrefsAuth): string[] {
  const c = auth.userClaims?.() ?? {};
  const names = [
    auth.userName(),
    c['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'],
    c['http://schemas.microsoft.com/ws/2008/06/identity/claims/name'],
    c['name'],
    c['unique_name'],
    c['email'],
  ];
  return [...new Set(names.filter((n) => n && n !== 'User').map((n) => `${prefix}:${n}`))];
}

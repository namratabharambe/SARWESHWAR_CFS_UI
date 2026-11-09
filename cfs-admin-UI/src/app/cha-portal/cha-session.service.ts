import { Injectable, signal } from '@angular/core';

const KEY = 'cha_session';
// ponytail: demo-only gate checked in the browser. Real CFS users skip it: the portal uses their session and the real API.
export const CHA_DEMO = { email: 'cha@globalforwarders.com', password: 'Cha@2026', name: 'John Doe', org: 'CHA - Global Logistics' };

/** The demo sign-in only. Deliberately light: the login page injects this, so it must not start any data loading. */
@Injectable({ providedIn: 'root' })
export class ChaSession {
  readonly demoLoggedIn = signal(this.restore());

  login(email: string, password: string): boolean {
    if (email.trim().toLowerCase() !== CHA_DEMO.email || password !== CHA_DEMO.password) return false;
    this.demoLoggedIn.set(true);
    try { sessionStorage.setItem(KEY, '1'); } catch { /* session lasts until reload */ }
    return true;
  }

  logout(): void {
    this.demoLoggedIn.set(false);
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  }

  private restore(): boolean {
    try { return !!sessionStorage.getItem(KEY); } catch { return false; }
  }
}

import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from 'core/auth/auth.service';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';

export interface Profile {
  name: string;
  email: string;
  phone: string;
  designation: string;
}

const KEY = 'sa_profile';

const read = (): Partial<Profile> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

/**
 * The signed-in Super Admin's personal details. Edits are kept in this browser only (they do not change the CFS
 * account), and override the defaults taken from the demo account or the real account's sign-in token.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly demo = inject(SuperAdminAuthService);
  private readonly cfs = inject(AuthService);
  private readonly saved = signal<Partial<Profile>>(read());

  /** True for the built-in demo account, which has no mailbox behind it. */
  readonly isDemoAccount = computed(() => this.demo.user() !== null);

  /** What to send a password-reset request for: the real account's email or user name. */
  readonly accountId = computed(() => {
    if (this.isDemoAccount()) return this.demo.user()!.username;
    const c = this.cfs.userClaims() ?? {};
    return String(c['email'] ?? c['unique_name'] ?? c['sub'] ?? this.cfs.userName());
  });

  /** Sign-in name, shown read-only on the profile. */
  readonly username = this.accountId;

  readonly profile = computed<Profile>(() => {
    const s = this.saved();
    const demo = this.isDemoAccount();
    const claims = this.cfs.userClaims() ?? {};
    return {
      name: s.name ?? (demo ? this.demo.user()!.name : this.cfs.userName()),
      email: s.email ?? (demo ? 'superadmin@prosper.com' : String(claims['email'] ?? '')),
      phone: s.phone ?? (demo ? '+91 98765 43210' : ''),
      designation: s.designation ?? (demo ? 'Platform Administrator' : ''),
    };
  });

  update(p: Profile): void {
    this.saved.set({ ...p });
    try { localStorage.setItem(KEY, JSON.stringify(this.saved())); } catch { /* storage unavailable: lasts until reload */ }
  }
}

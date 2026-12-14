import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { AuthService } from 'core/services/auth/auth.service';
import { MyProfileService } from 'core/services/my-profile.service';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';

export interface Profile {
  name: string;
  firstName: string;
  lastName: string;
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
  private readonly my = inject(MyProfileService);
  private readonly saved = signal<Partial<Profile>>(read());

  constructor() {
    if (!this.isDemoAccount()) this.my.load();
  }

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
    const rec = this.my.record();
    // Real account: name, email and phone come from the Users record, so they match the Users list and the Site Admin app.
    if (!demo && rec) {
      return { name: this.my.fullName(), firstName: rec.firstName ?? '', lastName: rec.lastName ?? '', email: rec.email ?? '', phone: rec.mobileNumber ?? '', designation: s.designation ?? '' };
    }
    if (!demo) {
      // Real account, Users record not loaded yet: the sign-in token only. Details saved in this browser may belong to
      // another account that signed in here before, so they are not used for the name, email or phone.
      const name = this.cfs.userName();
      const [first, ...rest] = name.trim().split(/\s+/);
      return { name, firstName: first, lastName: rest.join(' '), email: String(claims['email'] ?? ''), phone: '', designation: s.designation ?? '' };
    }
    const name = s.name ?? this.demo.user()!.name;
    const [first, ...rest] = name.trim().split(/\s+/);
    return {
      name,
      firstName: s.firstName ?? first,
      lastName: s.lastName ?? rest.join(' '),
      email: s.email ?? 'superadmin@prosper.com',
      phone: s.phone ?? '+91 98765 43210',
      designation: s.designation ?? 'Platform Administrator',
    };
  });

  /** Demo account: kept in this browser. Real account: saved to the Users record (designation stays on this device). */
  update(p: Profile): Observable<unknown> {
    p = { ...p, name: `${p.firstName} ${p.lastName}`.trim() };
    if (this.isDemoAccount()) {
      this.persist(p);
      return of(null);
    }
    this.persist({ ...this.saved(), designation: p.designation } as Profile);
    return this.my.save({ firstName: p.firstName, lastName: p.lastName, email: p.email, mobileNumber: p.phone || null });
  }

  private persist(p: Partial<Profile>): void {
    this.saved.set({ ...p });
    try { localStorage.setItem(KEY, JSON.stringify(this.saved())); } catch { /* storage unavailable: lasts until reload */ }
  }
}

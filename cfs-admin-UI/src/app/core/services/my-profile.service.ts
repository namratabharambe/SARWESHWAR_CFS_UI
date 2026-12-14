import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';
import { AuthService } from 'core/services/auth/auth.service';
import { UserService } from 'shared/services/user.service';
import { User } from 'shared/types/user/user.interface';

export interface ProfileChange {
  firstName: string;
  lastName: string;
  email?: string;
  mobileNumber?: string | null;
}

/**
 * The signed-in user's own record from the Users API: the same record the Users list shows in both the Site Admin app
 * and the Administration portal, so a change made on either side is seen on the other.
 */
@Injectable({ providedIn: 'root' })
export class MyProfileService {
  private readonly users = inject(UserService);
  private readonly auth = inject(AuthService);

  readonly record = signal<User | null>(null);
  readonly fullName = computed(() => {
    const r = this.record();
    return r ? `${r.firstName ?? ''} ${r.lastName ?? ''}`.trim() : '';
  });

  constructor() {
    // Whenever the signed-in account changes (logout, then sign-in as someone else), drop the old record and load the
    // new one, so every screen shows the right person without a page refresh.
    let last: string | null = null;
    effect(() => {
      const id = this.auth.getUserId();
      if (id === last) return;
      last = id;
      untracked(() => this.load());
    });
  }

  /**
   * Loads (or refreshes) the record of whoever is signed in now; stays silent when there is no real account (e.g. the
   * demo login). A record of another user (the one signed in before) is dropped first, so their name and details are
   * never shown for the new account, not even while this request runs.
   */
  load(): void {
    // untracked: load() is called from effects, which must not re-run (and call the API again) when the record arrives
    const id = untracked(() => this.auth.getUserId());
    const held = untracked(() => this.record());
    if (held && String(held.id) !== String(id)) {
      this.record.set(null);
      this.auth.profileName.set('');
    }
    if (!id) return;
    this.users.getUserById(id).pipe(catchError(() => of(null))).subscribe((u) => u && this.auth.getUserId() === id && this.apply(u));
  }

  save(p: ProfileChange): Observable<unknown> {
    const id = this.auth.getUserId();
    // The server requires a last name: keep the existing one when none is given.
    p = { ...p, lastName: p.lastName || this.record()?.lastName || p.firstName };
    return this.users.updateDetails(id, p).pipe(
      tap(() => this.apply({ ...(this.record() ?? ({ id } as User)), firstName: p.firstName, lastName: p.lastName, email: p.email ?? '', mobileNumber: p.mobileNumber ?? undefined })),
    );
  }

  private apply(u: User): void {
    this.record.set(u);
    // Always overwrite: a record with no name falls back to the sign-in name, never to a previous user's name
    this.auth.profileName.set(this.fullName());
  }
}

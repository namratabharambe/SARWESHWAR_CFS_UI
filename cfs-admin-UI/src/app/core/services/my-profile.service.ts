import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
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

  /** Loads (or refreshes) the record; stays silent when there is no real account (e.g. the demo login). */
  load(): void {
    const id = this.auth.getUserId();
    if (!id) return;
    this.users.getUserById(id).pipe(catchError(() => of(null))).subscribe((u) => u && this.apply(u));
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
    if (this.fullName()) this.auth.profileName.set(this.fullName());
  }
}

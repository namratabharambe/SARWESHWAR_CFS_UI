import { TestBed } from '@angular/core/testing';
import { effect, signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AuthService } from 'core/services/auth/auth.service';
import { UserService } from 'shared/services/user.service';
import { MyProfileService } from './my-profile.service';

describe('MyProfileService', () => {
  it('shows the new account after logout and sign-in as someone else, without a refresh', () => {
    const userId = signal('u-1');
    const auth = { getUserId: () => userId(), profileName: signal('') };
    const people: Record<string, { firstName: string; lastName: string }> = { 'u-1': { firstName: 'Asha', lastName: 'Patil' }, 'u-2': { firstName: 'Ravi', lastName: 'Kumar' } };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: UserService, useValue: { getUserById: (id: string) => of({ id, ...people[id] }) } },
      ],
    });
    const my = TestBed.inject(MyProfileService);
    TestBed.tick();
    expect(my.fullName()).toBe('Asha Patil');
    expect(auth.profileName()).toBe('Asha Patil');

    userId.set(''); // logout
    TestBed.tick();
    expect(my.record()).toBeNull();
    expect(auth.profileName()).toBe('');

    userId.set('u-2'); // another account signs in
    TestBed.tick();
    expect(my.fullName()).toBe('Ravi Kumar');
    expect(auth.profileName()).toBe('Ravi Kumar');
  });

  it('calls GET /users/{id} once per sign-in, not again and again', () => {
    const userId = signal('u-1');
    const auth = { getUserId: () => userId(), profileName: signal('') };
    let calls = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: UserService, useValue: { getUserById: (id: string) => (calls++, of({ id, firstName: 'Abhay', lastName: 'Mohite' })) } },
      ],
    });
    const my = TestBed.inject(MyProfileService);
    // a screen calling load() from its own effect must not loop when the record arrives
    TestBed.runInInjectionContext(() => effect(() => my.load()));
    for (let i = 0; i < 5; i++) TestBed.tick();
    expect(my.fullName()).toBe('Abhay Mohite');
    expect(calls).toBeLessThanOrEqual(2); // the service's own load + that screen's one call
    userId.set('u-1'); // same account (e.g. token refresh): no new call
    TestBed.tick();
    expect(calls).toBeLessThanOrEqual(2);
  });
});

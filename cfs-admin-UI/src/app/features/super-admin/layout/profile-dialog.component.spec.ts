import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from 'core/services/auth/auth.service';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';
import { ProfileService } from '../shared/profile.service';
import { ProfileDialogComponent } from './profile-dialog.component';

const setup = (demo: boolean) => {
  const forgotPassword = vi.fn(() => of(undefined));
  TestBed.configureTestingModule({
    providers: [
      { provide: SuperAdminAuthService, useValue: { user: signal(demo ? { username: 'superadmin@prosper', name: 'Super Admin', role: 'Super Admin' } : null) } },
      { provide: AuthService, useValue: { userClaims: signal({ email: 'real.admin@prosperinfotech.com' }), userName: () => 'Real Admin', getUserId: () => '', forgotPassword } },
    ],
  });
  const fixture = TestBed.createComponent(ProfileDialogComponent);
  fixture.detectChanges();
  return { fixture, c: fixture.componentInstance, forgotPassword };
};

describe('My Profile', () => {
  beforeEach(() => localStorage.removeItem('sa_profile'));
  afterEach(() => vi.useRealTimers());

  it('a real account asks the portal to send the reset link to its own email', () => {
    const { c, forgotPassword } = setup(false);
    c.view.set('reset');
    c.sendLink();
    expect(forgotPassword).toHaveBeenCalledWith('real.admin@prosperinfotech.com');
    expect(c.sent()).toBe(true);
    expect(c.sentMessage()).toContain('reset link has been sent');
  });

  it('the demo account never calls the API and says no email was sent', () => {
    vi.useFakeTimers();
    const { c, forgotPassword } = setup(true);
    c.view.set('reset');
    c.sendLink();
    vi.advanceTimersByTime(800);
    expect(forgotPassword).not.toHaveBeenCalled();
    expect(c.sent()).toBe(true);
    expect(c.sentMessage()).toContain('no email was sent');
  });

  it('edits are validated, saved, and shown by the profile service', () => {
    const { c } = setup(true);
    c.startEdit();
    c.form.patchValue({ firstName: '  ', email: 'not-an-email' });
    c.save();
    expect(c.view()).toBe('edit'); // invalid: stays on the form
    c.form.patchValue({ firstName: 'Anita', lastName: 'Rao', email: 'anita.rao@prosper.com', phone: '+91 99999 11111', designation: 'Head of Platform' });
    c.save();
    expect(c.view()).toBe('view');
    expect(TestBed.inject(ProfileService).profile()).toEqual({ name: 'Anita Rao', firstName: 'Anita', lastName: 'Rao', email: 'anita.rao@prosper.com', phone: '+91 99999 11111', designation: 'Head of Platform' });
    expect(JSON.parse(localStorage.getItem('sa_profile')!).name).toBe('Anita Rao');
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { AuthService } from 'core/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { OperatorPrefs } from 'app/operator/operator-prefs';
import { TaskPrefs } from 'app/features/tasks/task-prefs';
import { prefsUserKey } from './user-prefs.util';

/** A token without a user-id claim: the old key was the display name, which changes when the profile loads. */
const claims = signal<any>({ name: 'ravi.k', email: 'Ravi.K@Example.com' });
const profileName = signal('');
const auth = {
  getUserId: () => '',
  userClaims: () => claims(),
  userName: () => profileName() || (claims() ? claims().name : 'User'),
};

describe('Saved display settings stay with the user', () => {
  beforeEach(() => {
    localStorage.clear();
    claims.set({ name: 'ravi.k', email: 'Ravi.K@Example.com' });
    profileName.set('');
  });

  it('the user key is the id, else the login, never the display name', () => {
    expect(prefsUserKey({ getUserId: () => 'u-7', userName: () => 'Ravi Kumar' })).toBe('u-7');
    expect(prefsUserKey(auth)).toBe('ravi.k@example.com');
    profileName.set('Ravi Kumar');
    expect(prefsUserKey(auth)).toBe('ravi.k@example.com');
    claims.set(null);
    expect(prefsUserKey(auth)).toBe('');
  });

  it('Stacker Operator: the choice survives the profile name loading, sign-out and sign-in', () => {
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    const p = TestBed.inject(OperatorPrefs);
    p.set('kpis', 'alerts', false);
    profileName.set('Ravi Kumar'); // before: the key changed here and the screens showed the defaults
    expect(p.shows('kpis', 'alerts')).toBe(false);
    claims.set(null); // signed out
    p.set('kpis', 'total', false); // nothing saved for "no one"
    claims.set({ name: 'ravi.k', email: 'ravi.k@example.com' }); // signed in again
    expect(p.shows('kpis', 'alerts')).toBe(false);
    expect(p.shows('kpis', 'total')).toBe(true);
  });

  it('Stacker Operator: takes over what an older version saved under the display name', () => {
    localStorage.setItem('operator-display-prefs:ravi.k', JSON.stringify({ kpis: ['completed'], tiles: [], columns: ['sla'], task: [] }));
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    const p = TestBed.inject(OperatorPrefs);
    expect(p.shows('kpis', 'completed')).toBe(false);
    expect(p.shows('columns', 'sla')).toBe(false);
    expect(localStorage.getItem('operator-display-prefs:ravi.k@example.com')).toBeTruthy();
  });

  describe('Task module (browser + server copy)', () => {
    const setup = () => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth }, { provide: ApiUrlService, useValue: { yardOpsApiUrl: '/api' } }],
      });
      const p = TestBed.inject(TaskPrefs);
      TestBed.flushEffects();
      return { p, http: TestBed.inject(HttpTestingController) };
    };

    it('a server answer that left before the user changed something does not undo it', () => {
      const { p, http } = setup();
      const get = http.expectOne('/api/tasks/display-settings');
      p.set('columns', 'sla', false);
      http.expectOne((r) => r.method === 'PUT').flush({});
      get.flush({ hidden: { visuals: [], columns: [], fields: [], detail: [] } }); // the old (default) copy arrives late
      expect(p.shows('columns', 'sla')).toBe(false);
      const again = http.expectOne((r) => r.method === 'PUT'); // and the server gets the user's choice
      expect(again.request.body.hidden.columns).toContain('sla');
    });

    it("this browser's later choice wins over an older or undated server copy, which is then updated", () => {
      localStorage.setItem('task-display-prefs:ravi.k@example.com', JSON.stringify({ visuals: ['bySla'], columns: [], fields: [], detail: [], savedAt: '2026-12-08T10:00:00Z' }));
      const { p, http } = setup();
      http.expectOne('/api/tasks/display-settings').flush({ hidden: { visuals: [], columns: [], fields: [], detail: [] } });
      expect(p.shows('visuals', 'bySla')).toBe(false);
      expect(http.expectOne((r) => r.method === 'PUT').request.body.hidden.visuals).toEqual(['bySla']);
    });

    it('a newer server copy (saved on another device) wins', () => {
      localStorage.setItem('task-display-prefs:ravi.k@example.com', JSON.stringify({ visuals: ['bySla'], columns: [], fields: [], detail: [], savedAt: '2026-12-08T10:00:00Z' }));
      const { p, http } = setup();
      http.expectOne('/api/tasks/display-settings').flush({ hidden: { visuals: ['byType'], columns: [], fields: [], detail: [] }, savedAt: '2026-12-09T09:00:00Z' });
      expect(p.shows('visuals', 'bySla')).toBe(true);
      expect(p.shows('visuals', 'byType')).toBe(false);
      http.expectNone((r) => r.method === 'PUT');
    });

    it('the choice survives the profile name loading (no reload, no reset)', () => {
      const { p, http } = setup();
      http.expectOne('/api/tasks/display-settings').flush(null);
      p.set('columns', 'operator', false);
      http.expectOne((r) => r.method === 'PUT').flush({});
      profileName.set('Ravi Kumar');
      TestBed.flushEffects();
      http.expectNone('/api/tasks/display-settings');
      expect(p.shows('columns', 'operator')).toBe(false);
    });
  });
});

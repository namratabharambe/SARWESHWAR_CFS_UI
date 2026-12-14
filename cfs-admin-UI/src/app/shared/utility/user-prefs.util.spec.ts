import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { AuthService } from 'core/services/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { OperatorPrefs } from 'app/features/operator/operator-prefs';
import { TaskPrefs } from 'app/features/tasks/task-prefs';
import { YardPrefs } from 'app/features/yard-map/yard-prefs';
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

  describe('Server copy (GET / PUT /display-settings/{module})', () => {
    const URL = '/api/display-settings/tasks';
    const empty = { visuals: [], columns: [], fields: [], detail: [] };
    const setup = <T>(store: new (...a: any[]) => T) => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth }, { provide: ApiUrlService, useValue: { yardOpsApiUrl: '/api' } }],
      });
      const p = TestBed.inject(store);
      TestBed.flushEffects();
      return { p, http: TestBed.inject(HttpTestingController) };
    };
    afterEach(() => TestBed.inject(HttpTestingController).verify());

    it('Task: a change is sent as { settings: { hidden }, savedAt }', () => {
      const { p, http } = setup(TaskPrefs);
      http.expectOne(URL).flush({ module: 'tasks', settings: null });
      p.set('columns', 'sla', false);
      const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
      expect(put.request.body.settings.hidden.columns).toEqual(['created', 'updated', 'sla']);
      expect(Date.parse(put.request.body.savedAt)).toBeGreaterThan(0);
      put.flush({});
    });

    it('Task: a server answer that left before the user changed something does not undo it', () => {
      const { p, http } = setup(TaskPrefs);
      const get = http.expectOne(URL);
      p.set('columns', 'sla', false);
      http.expectOne((r) => r.method === 'PUT').flush({});
      get.flush({ settings: { hidden: empty }, savedAt: '2026-12-01T00:00:00Z' }); // the old copy arrives late
      expect(p.shows('columns', 'sla')).toBe(false);
      const again = http.expectOne((r) => r.method === 'PUT'); // and the server gets the user's choice
      expect(again.request.body.settings.hidden.columns).toContain('sla');
      again.flush({});
    });

    it("Task: this browser's later choice (also one saved by the older version) wins and is sent to the server", () => {
      localStorage.setItem('task-display-prefs:ravi.k@example.com', JSON.stringify({ ...empty, visuals: ['bySla'], savedAt: '2026-12-08T10:00:00Z' }));
      const { p, http } = setup(TaskPrefs);
      http.expectOne(URL).flush({ settings: { hidden: empty }, savedAt: '2026-12-07T10:00:00Z' });
      expect(p.shows('visuals', 'bySla')).toBe(false);
      const put = http.expectOne((r) => r.method === 'PUT');
      expect(put.request.body).toEqual({ settings: { hidden: { ...empty, visuals: ['bySla'] } }, savedAt: '2026-12-08T10:00:00.000Z' });
      put.flush({});
    });

    it('Task: a newer server copy (saved on another device) wins, also wrapped in data', () => {
      localStorage.setItem('task-display-prefs:ravi.k@example.com', JSON.stringify({ ...empty, visuals: ['bySla'], savedAt: '2026-12-08T10:00:00Z' }));
      const { p, http } = setup(TaskPrefs);
      http.expectOne(URL).flush({ data: { module: 'tasks', settings: { hidden: { ...empty, visuals: ['byType'] } }, savedAt: '2026-12-09T09:00:00Z' } });
      expect(p.shows('visuals', 'bySla')).toBe(true);
      expect(p.shows('visuals', 'byType')).toBe(false);
      http.expectNone((r) => r.method === 'PUT');
    });

    it('Task: the choice survives the profile name loading (no reload, no reset)', () => {
      const { p, http } = setup(TaskPrefs);
      http.expectOne(URL).flush({ settings: null });
      p.set('columns', 'operator', false);
      http.expectOne((r) => r.method === 'PUT').flush({});
      profileName.set('Ravi Kumar');
      TestBed.flushEffects();
      http.expectNone(URL);
      expect(p.shows('columns', 'operator')).toBe(false);
    });

    it('Yard Map: the saved cards come from the server on a new device, and a change is sent back', () => {
      const { p, http } = setup(YardPrefs);
      http.expectOne('/api/display-settings/yard-map').flush({ module: 'yard-map', settings: ['occupied'], savedAt: '2026-12-09T09:00:00Z' });
      expect(p.shows('occupied')).toBe(false);
      expect(JSON.parse(localStorage.getItem('yard-map-display-prefs:ravi.k@example.com')!)).toEqual(['occupied']);
      p.set('slots', false);
      const put = http.expectOne((r) => r.method === 'PUT');
      expect(put.request.url).toBe('/api/display-settings/yard-map');
      expect(put.request.body.settings).toEqual({ hidden: ['occupied', 'slots'] });
      put.flush({});
    });

    it("Stacker Operator: settings stored as a JSON string are read too; nothing on the server sends this tablet's copy", () => {
      const first = setup(OperatorPrefs);
      first.http.expectOne('/api/display-settings/operator').flush({ settings: JSON.stringify({ kpis: ['alerts'], tiles: [], columns: [], task: [] }), savedAt: '2026-12-09T09:00:00Z' });
      expect(first.p.shows('kpis', 'alerts')).toBe(false);
      TestBed.resetTestingModule();
      localStorage.clear();
      localStorage.setItem('operator-display-prefs:ravi.k@example.com', JSON.stringify({ kpis: [], tiles: ['yard'], columns: [], task: [] }));
      const second = setup(OperatorPrefs);
      second.http.expectOne('/api/display-settings/operator').flush({ settings: null });
      const put = second.http.expectOne((r) => r.method === 'PUT');
      expect(put.request.body.settings.tiles).toEqual(['yard']);
      put.flush({});
    });

    it('the server cannot be reached: the browser copy stays', () => {
      localStorage.setItem('yard-map-display-prefs:ravi.k@example.com', JSON.stringify(['blocks']));
      const { p, http } = setup(YardPrefs);
      http.expectOne('/api/display-settings/yard-map').flush(null, { status: 500, statusText: 'Error' });
      expect(p.shows('blocks')).toBe(false);
    });
  });
});

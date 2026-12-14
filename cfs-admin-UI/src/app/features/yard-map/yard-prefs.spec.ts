import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from 'core/services/auth/auth.service';
import { YARD_KPIS, YardPrefs } from './yard-prefs';

const authWith = (id: () => string) => ({ provide: AuthService, useValue: { getUserId: id, userName: () => 'User', userClaims: () => null } });

describe('Yard Map KPI card switches', () => {
  beforeEach(() => localStorage.clear());

  it('hides a card, remembers it for this user, and Reset shows all again', () => {
    TestBed.configureTestingModule({ providers: [authWith(() => 'u1')] });
    const p = TestBed.inject(YardPrefs);
    expect(YARD_KPIS.every((k) => p.shows(k.key))).toBe(true);
    p.set('occupied', false);
    expect(YARD_KPIS.filter((k) => p.shows(k.key)).map((k) => k.label)).toEqual(['Total Blocks', 'Total Slots', 'Available']);
    expect(JSON.parse(localStorage.getItem('yard-map-display-prefs:u1')!)).toEqual(['occupied']);
    p.reset();
    expect(p.shows('occupied')).toBe(true);
    expect(JSON.parse(localStorage.getItem('yard-map-display-prefs:u1')!)).toEqual([]);
  });

  it('keeps what an older version saved for this browser, and is per user from then on', () => {
    localStorage.setItem('yard-map-display-prefs', JSON.stringify(['slots']));
    const user = signal('u1');
    TestBed.configureTestingModule({ providers: [authWith(() => user())] });
    const p = TestBed.inject(YardPrefs);
    expect(p.shows('slots')).toBe(false); // taken over
    p.set('blocks', false);
    user.set('u2');
    expect(p.shows('blocks')).toBe(true); // u2 never hid it
    user.set('u1');
    expect(p.shows('blocks')).toBe(false);
  });
});

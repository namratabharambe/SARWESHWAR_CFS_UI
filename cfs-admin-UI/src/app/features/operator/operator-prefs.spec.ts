import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from 'core/services/auth/auth.service';
import { OperatorPrefs } from './operator-prefs';

describe('Operator display switches are per user', () => {
  it('one login switching a card off does not switch it off for the next login on the same tablet', () => {
    localStorage.clear();
    const user = signal('u1');
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { getUserId: () => user(), userName: () => '' } }] });
    const prefs = TestBed.inject(OperatorPrefs);
    prefs.set('kpis', 'alerts', false);
    expect(prefs.shows('kpis', 'alerts')).toBe(false);
    user.set('u2'); // another operator signs in
    expect(prefs.shows('kpis', 'alerts')).toBe(true); // their own default view
    user.set('u1');
    expect(prefs.shows('kpis', 'alerts')).toBe(false); // u1's choice is kept
  });
});

import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { OperatorStore } from '../operator.store';
import { AuthService } from 'core/services/auth/auth.service';
import { ProfileComponent } from './profile.component';

describe('Break / Status', () => {
  it('shift starts on first open; break time adds up; the state is kept on the tablet for today', () => {
    localStorage.clear();
    const s = { key: () => 'ravi', name: () => 'Ravi', duty: signal('On Duty'), shiftEnded: signal(false), pending: () => [], online: () => true, say: vi.fn(), confirm: vi.fn() };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: OperatorStore, useValue: s }, { provide: AuthService, useValue: { logout: vi.fn() } }] });
    const c = TestBed.createComponent(ProfileComponent).componentInstance;
    const start = c.shift().start;
    expect([c.status().text, c.times()[2].value]).toEqual(['On Duty', '0m']);

    c.toggle(); // Start Break
    expect([c.onBreak(), s.duty(), c.status().text]).toEqual([true, 'On Break', 'On Break']);
    c.now.set(c.shift().breakAt! + 5 * 60_000 + 7_000);
    expect([c.breakNow(), c.times()[2].value]).toEqual(['5:07', '5m']);
    c.toggle(); // End Break: counted into Break Time
    expect([c.onBreak(), s.duty(), c.shift().breakMs >= 0]).toEqual([false, 'On Duty', true]);

    // Opened again later the same day: same shift start
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: OperatorStore, useValue: s }, { provide: AuthService, useValue: { logout: vi.fn() } }] });
    expect(TestBed.createComponent(ProfileComponent).componentInstance.shift().start).toBe(start);
  });
});

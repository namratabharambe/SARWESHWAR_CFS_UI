import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomeComponent } from './home.component';
import { OperatorStore } from '../operator.store';
import { OperatorPrefs } from '../operator-prefs';

describe('Operator home: items switched off in Settings leave no gap', () => {
  it('uses as many columns as there are cards / tiles shown', () => {
    localStorage.clear();
    const s = { tasks: signal([]), pending: signal([]), completedToday: signal(0), alerts: [], queue: signal({ tasks: 0, scans: 0 }), counts: signal({ all: 0, assigned: 0, unassigned: 0, completed: 0 }), name: signal('Ravi'), online: signal(true) };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: OperatorStore, useValue: s }] });
    const prefs = TestBed.inject(OperatorPrefs);
    const f = TestBed.createComponent(HomeComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const kpis = () => el.querySelector<HTMLElement>('.kpis');
    expect(kpis()!.style.getPropertyValue('--n')).toBe('5');
    prefs.set('kpis', 'alerts', false);
    prefs.set('kpis', 'completed', false);
    f.detectChanges();
    expect(kpis()!.style.getPropertyValue('--n')).toBe('3'); // 3 cards fill the row
    for (const k of ['total', 'assigned', 'unassigned']) prefs.set('kpis', k, false);
    f.detectChanges();
    expect(kpis()).toBeNull(); // nothing left: no empty band
    for (const k of ['manual', 'search', 'yard', 'alerts']) prefs.set('tiles', k, false);
    f.detectChanges();
    expect(el.querySelector<HTMLElement>('.tiles')!.style.getPropertyValue('--d')).toBe('2'); // Tasks + Break / Status side by side
    prefs.reset();
  });
});

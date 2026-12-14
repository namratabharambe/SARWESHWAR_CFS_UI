import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AuthService } from 'core/services/auth/auth.service';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateEventsLayoutComponent } from './gate-events-layout.component';

@Component({ standalone: true, template: '' })
class BlankComponent {}

describe('GateEventsLayoutComponent', () => {
  it('picks the main title and sub-option from the URL', async () => {
    TestBed.configureTestingModule({
      imports: [GateEventsLayoutComponent],
      providers: [
        provideRouter([{ path: '**', component: BlankComponent }]),
        { provide: GateEventService, useValue: { getGateCounts: () => of({ totalCount: 5, totalGateIn: 3, totalGateOut: 2 }) } },
        { provide: AuthService, useValue: { selectedSiteId: signal(''), selectedClientId: signal('') } },
      ],
    });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(GateEventsLayoutComponent);
    const c = fixture.componentInstance;
    const at = async (url: string) => {
      await router.navigateByUrl(url);
      return { section: c.section(), sub: c.sub(), tabs: c.subTabs().length };
    };

    expect(await at('/gate-events')).toEqual({ section: 'all', sub: '', tabs: 0 });
    expect(await at('/gate-events/in')).toEqual({ section: 'in', sub: '', tabs: 5 });
    expect(await at('/gate-events/in/details/V-1')).toEqual({ section: 'in', sub: 'details', tabs: 5 });
    expect(await at('/gate-events/out/review?x=1')).toEqual({ section: 'out', sub: 'review', tabs: 4 });
    expect(c.link({ label: 'Truck Queue', path: '' })).toBe('/gate-events/out');
    fixture.detectChanges(); // runs the effect behind toObservable, which loads the counts
    expect(c.counts()).toEqual({ all: 5, in: 3, out: 2 });
  });
});

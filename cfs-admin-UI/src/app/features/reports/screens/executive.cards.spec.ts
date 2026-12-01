import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ExecutiveComponent } from './executive.component';

describe('Executive KPI Dashboard: Movement Trend and Yard Inventory look like the main Dashboard', () => {
  it('uses the Dashboard trend chart and the Dashboard-style inventory donut (Import / Export / Empty)', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(ExecutiveComponent);
    f.componentInstance.liveCounts.set({ byCargo: { import: 30, export: 10, empty: 0 }, totalContainers: 40 });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('.exec-db app-gate-performance')?.textContent).toContain('Container Movement Trend');
    expect([...el.querySelectorAll('.exec-db .legend-row')].map((r) => r.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Import30', 'Export10', 'Empty0']);
    expect(f.componentInstance.invDonut().map((s) => [s.label, s.pct, s.color])).toEqual([['Import', 75, '#16aa69'], ['Export', 25, '#29a3e8'], ['Empty', 0, '#94a3b8']]);
  });
});

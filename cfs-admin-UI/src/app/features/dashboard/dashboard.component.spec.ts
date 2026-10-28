import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, beforeEach } from 'vitest';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './services/dashboard.service';
import { AuthService } from 'core/auth/auth.service';
import { MockAuthService, MockDashboardService } from 'shared/utility/test-mocks';

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useClass: MockDashboardService },
        { provide: AuthService, useClass: MockAuthService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and render dashboard sub-components', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    // Board M06 screen 2: six KPI tiles, then trend / inventory / gate summary, then alerts / tasks / yard map.
    expect(compiled.querySelectorAll('app-kpi-metric-card').length).toBe(6);
    expect(compiled.querySelector('app-gate-performance')).toBeTruthy();
    expect(compiled.querySelector('app-yard-capacity-utilization')).toBeTruthy();
    expect(compiled.querySelector('app-needs-attention')).toBeTruthy();
    expect(compiled.querySelector('app-yard-overview')).toBeTruthy();
    expect(compiled.querySelector('app-recent-gate-activity')).toBeNull();
    for (const title of ['Gate Summary', 'Task Summary', 'Container Movement Trend', 'Yard Inventory (Live)', 'Recent Alerts', 'Yard Map (Live)']) {
      expect(compiled.textContent).toContain(title);
    }
  });
});

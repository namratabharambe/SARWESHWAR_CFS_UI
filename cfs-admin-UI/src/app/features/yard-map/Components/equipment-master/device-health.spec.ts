import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { deviceHealth } from './equipment-master.models';
import { EquipmentMasterComponent } from './equipment-master.component';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const H = 3_600_000;

describe('deviceHealth', () => {
  it('uses the API value when there is one', () => {
    expect(deviceHealth({ status: 'Active', apiHealth: 'Degraded' }, NOW)).toEqual({ health: 'Warning', note: 'Degraded' });
    expect(deviceHealth({ status: 'Offline', apiHealth: 'Healthy' }, NOW).health).toBe('Good');
  });

  it('works health out from status, battery and last signal', () => {
    const h = (d: Parameters<typeof deviceHealth>[0]) => deviceHealth(d, NOW);
    expect(h({ status: 'Offline', batteryLevel: 90 })).toEqual({ health: 'Critical', note: 'Device offline' });
    expect(h({ status: 'Active', batteryLevel: 12 })).toEqual({ health: 'Critical', note: 'Low battery (12%)' });
    expect(h({ status: 'Active', batteryLevel: 90, lastSeenAt: NOW - 72 * H })).toEqual({ health: 'Critical', note: 'No signal for 3 days' });
    expect(h({ status: 'Maintenance', batteryLevel: 90 })).toEqual({ health: 'Warning', note: 'Under maintenance' });
    expect(h({ status: 'Active', batteryLevel: 35 })).toEqual({ health: 'Warning', note: 'Battery 35%' });
    expect(h({ status: 'Active', lastSeenAt: NOW - 3 * H })).toEqual({ health: 'Warning', note: 'Last signal 3 h ago' });
    expect(h({ status: 'Active' })).toEqual({ health: 'Unknown', note: 'No device data' });
    expect(h({ status: 'Active', batteryLevel: 80, lastSeenAt: NOW - 60_000 })).toEqual({ health: 'Good', note: 'Battery 80%' });
  });
});

describe('Equipment Master: Device Health column', () => {
  it('shows each unit’s health and reason', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(EquipmentMasterComponent);
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    http.match((r) => /\/equipment$/.test(r.url))[0].flush({
      items: [{ id: 'e1', code: 'RS-01', type: 'Reach Stacker', status: 'OFFLINE' }, { id: 'e2', code: 'RS-02', type: 'Reach Stacker', status: 'AVAILABLE', batteryLevel: 15 }],
      totalCount: 2,
    });
    f.detectChanges();
    vi.useRealTimers();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('thead')?.textContent).toContain('Device Health');
    const cells = [...el.querySelectorAll('[data-eq-health]')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());
    expect(cells).toHaveLength(2);
    expect(cells.join(' | ')).toContain('Critical');
    expect(cells.join(' | ')).toContain('Device offline');
    expect(cells.join(' | ')).toContain('Low battery (15%)');
  });
});

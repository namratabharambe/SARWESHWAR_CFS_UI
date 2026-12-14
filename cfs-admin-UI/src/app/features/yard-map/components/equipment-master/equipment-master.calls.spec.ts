import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { EquipmentMasterComponent } from './equipment-master.component';

describe('Equipment screen: GET /equipment calls', () => {
  it('asks for Page=1&PageSize=10 only (no 200-row load), and page 2 on the next page', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(EquipmentMasterComponent);
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    const calls = () => http.match((r) => /\/equipment$/.test(r.url));
    const first = calls();
    expect(first.map((r) => [r.request.params.get('Page'), r.request.params.get('PageSize')])).toEqual([['1', '10']]);
    first[0].flush({ items: [{ id: 'e1', code: 'RS-01', type: 'Reach Stacker' }], totalCount: 25 });
    expect(f.componentInstance.total()).toBe(25);
    expect(f.componentInstance.paginatedEquipment().map((e) => e.equipmentId)).toEqual(['RS-01']);

    f.componentInstance.setPage(2);
    TestBed.tick();
    expect(calls().map((r) => [r.request.params.get('Page'), r.request.params.get('PageSize')])).toEqual([['2', '10']]);
    vi.useRealTimers();
  });
});

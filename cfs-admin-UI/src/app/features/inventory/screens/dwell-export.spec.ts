import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

const downloads: any[] = [];
vi.mock('shared/components/organisms/rp/rp-export', async (orig) => ({ ...(await orig<any>()), downloadCsv: (...a: any[]) => downloads.push(a) }));

describe('Dwell Monitoring export', () => {
  const open = async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.url.endsWith('/inventory/containers')).forEach((r) => r.flush({ items: [], total: 0 }));
    return { f, http };
  };

  it('uses GET /inventory/containers/export with the list filters and saves the file the server names', async () => {
    const { f, http } = await open();
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
    (URL as any).createObjectURL ??= () => 'blob:x';
    (URL as any).revokeObjectURL ??= () => {};
    f.componentInstance.setStatus('Overstay');
    f.componentInstance.export();
    const req = http.expectOne((r) => r.url.endsWith('/inventory/containers/export'));
    expect(req.request.params.getAll('yardStatus')).toEqual(['Overstay']);
    expect(req.request.params.get('sort')).toBe('dwellDesc');
    expect(req.request.params.has('page')).toBe(false);
    req.flush(new Blob(['Container No,ISO Code\n'], { type: 'text/csv' }), { headers: { 'Content-Disposition': "attachment; filename=dwell-monitoring-2026-12-08.csv; filename*=UTF-8''dwell-monitoring-2026-12-08.csv" } });
    expect(clicks).toEqual(['dwell-monitoring-2026-12-08.csv']);
    expect(f.componentInstance.exporting()).toBe(false);
    expect(http.match((r) => r.params.get('pageSize') === '200').length).toBe(0); // no page-by-page fetch
  });

  it('a 400 (too many rows) shows the server message', async () => {
    const { f, http } = await open();
    f.componentInstance.export();
    http.expectOne((r) => r.url.endsWith('/containers/export')).flush(new Blob([JSON.stringify({ message: 'More than 20,000 rows: narrow the filter.' })]), { status: 400, statusText: 'Bad Request' });
    await new Promise((r) => setTimeout(r, 0));
    expect(f.componentInstance.exportError()).toBe('More than 20,000 rows: narrow the filter.');
  });

  it('no export route on the server (404): writes the KPIs and then the WHOLE Containers In Yard list (every page)', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') === '10').forEach((r) => r.flush({ items: [], total: 0 }));

    f.componentInstance.export();
    http.expectOne((r) => r.url.endsWith('/containers/export')).flush(new Blob(['{}']), { status: 404, statusText: 'Not Found' });
    const row = (no: string, out = false) => ({ containerNo: no, isoCode: '22G1', sizeType: '20', yardStatus: out ? 'Gate Out' : 'In Yard', gateInAt: '2026-11-26T08:52:07Z', gateOutAt: out ? '2026-11-26T09:00:00Z' : null, daysInYard: 4 });
    // Page 1 of 200 says there are 201 stays, so page 2 is asked as well.
    http.expectOne((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') === '200' && r.params.get('page') === '1')
      .flush({ items: [...Array.from({ length: 199 }, (_, i) => row('C' + i)), row('GONE', true)], total: 201 });
    http.expectOne((r) => r.params.get('pageSize') === '200' && r.params.get('page') === '2').flush({ items: [row('C199')], total: 201 });

    expect(downloads.length).toBe(1);
    const [, , , sections] = downloads[0];
    expect(sections[0]).toMatchObject({ title: 'KPIs', head: ['Metric', 'Value'] }); // no Change / Data Source
    expect(sections[0].rows[0].length).toBe(2);
    expect(sections[1].title).toBe('Containers In Yard (200)'); // the gated-out stay is left out
    expect(sections[1].head).toEqual(['Container No.', 'ISO Code', 'Dwell Time (Days)', 'Container Size', 'Status', 'Gate In']);
    expect(sections[1].rows[0].slice(0, 5)).toEqual(['C0', '22G1', 4, '20 ft', 'In Yard']);
    expect(sections[1].rows[0][5]).toMatch(/^="\d{2} \w{3} \d{4} \d{2}:\d{2}"$/); // text, so Excel shows it (no #####)
  });
});

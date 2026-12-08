import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AddInventoryFormData } from 'shared/types/inventory/inventory.interface';
import { BULK_MAX, BulkAddResult, InventoryService } from 'shared/services/inventory.service';
import { BulkUploadModalComponent } from './bulk-upload-modal.component';

const CSV = 'Container No *,Size/Type *,Shipping Line *,Full/Empty *\nMSCU1234567,40\' HC,MSK,Full\nBAD,20\' GP,MSK,Full\nTGHU7654321,20\' GP,OOCL,Empty\n';

describe('Inventory bulk upload window', () => {
  const setup = async () => {
    TestBed.configureTestingModule({ imports: [BulkUploadModalComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const inv = TestBed.inject(InventoryService);
    vi.spyOn(inv, 'loadPage').mockImplementation(() => {});
    vi.spyOn(inv, 'loadOverview').mockImplementation(() => {});
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BulkUploadModalComponent);
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    await c.loadFile(new File([CSV], 'containers.csv', { type: 'text/csv' }));
    fixture.detectChanges();
    const results = () => [...fixture.nativeElement.querySelectorAll('[data-result]')].map((td: Element) => td.textContent!.replace(/\s+/g, ' ').trim());
    return { inv, http, fixture, c, results };
  };

  it('sends the ready rows in ONE POST /inventory/containers/bulk (rowNo + fileName) and shows each row\'s result', async () => {
    const { inv, http, fixture, c, results } = await setup();
    expect([...fixture.nativeElement.querySelectorAll('[data-summary] span')].map((s: Element) => s.textContent!.trim())).toEqual(['3 rows', '2 ready', '1 with problems (skipped)']);
    expect(fixture.nativeElement.querySelector('[data-add]').textContent.trim()).toBe('Add 2 containers');

    c.addAll();
    const bulk = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers/bulk'));
    expect(bulk.request.body.fileName).toBe('containers.csv');
    expect(bulk.request.body.items).toEqual([
      expect.objectContaining({ rowNo: 2, containerNo: 'MSCU1234567', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full' }),
      expect.objectContaining({ rowNo: 4, containerNo: 'TGHU7654321', sizeType: "20' GP", line: 'OOCL', fullEmpty: 'Empty' }),
    ]);
    bulk.flush({ added: 1, failed: 1, results: [{ rowNo: 2, containerNo: 'MSCU1234567', ok: true }, { rowNo: 4, containerNo: 'TGHU7654321', ok: false, error: 'TGHU7654321 is already in inventory' }] });
    fixture.detectChanges();
    http.expectNone((r) => r.url.endsWith('/inventory/containers')); // no one-by-one posts
    expect(results()).toEqual(['check_circle Added', 'Container No BAD must be 4 letters + 7 digits', 'Failed: TGHU7654321 is already in inventory']);
    expect(inv.loadPage).toHaveBeenCalled();
    expect(c.done()).toBe(true);
  });

  it('a whole-request error (400 / 413 / 500) marks every row failed with the API message', async () => {
    const { http, fixture, c, results } = await setup();
    c.addAll();
    http.expectOne((r) => r.url.endsWith('/containers/bulk')).flush({ message: 'Too many rows' }, { status: 413, statusText: 'Payload Too Large' });
    fixture.detectChanges();
    expect(results()).toEqual(['Failed: Too many rows', 'Container No BAD must be 4 letters + 7 digits', 'Failed: Too many rows']);
  });

  it('when the server has no bulk route yet (404), it falls back to one POST per row', async () => {
    const { http, fixture, c, results } = await setup();
    c.addAll();
    http.expectOne((r) => r.url.endsWith('/containers/bulk')).flush({ statusCode: 404, message: 'Resource not found' }, { status: 404, statusText: 'Not Found' });
    const posts = http.match((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers'));
    expect(posts.map((p) => p.request.body.containerNo)).toEqual(['MSCU1234567', 'TGHU7654321']);
    posts[0].flush({});
    posts[1].flush({ message: 'Container TGHU7654321 already exists' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(results()).toEqual(['check_circle Added', 'Container No BAD must be 4 letters + 7 digits', 'Failed: Container TGHU7654321 already exists']);
  });
});

describe('InventoryService.addInventoryBulk', () => {
  it('splits more than 500 rows into requests of 500, sent in turn', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const inv = TestBed.inject(InventoryService);
    vi.spyOn(inv, 'loadPage').mockImplementation(() => {});
    vi.spyOn(inv, 'loadOverview').mockImplementation(() => {});
    const http = TestBed.inject(HttpTestingController);
    const rows = Array.from({ length: 1200 }, (_, i) => ({ rowNo: i + 2, data: { containerNo: `MSCU${String(i).padStart(7, '0')}`, sizeType: "20' GP", line: 'MSK', fullEmpty: 'Full' } as AddInventoryFormData }));
    let out: BulkAddResult[] = [];
    inv.addInventoryBulk(rows).subscribe((r) => (out = r));
    const okAll = (req: ReturnType<HttpTestingController['expectOne']>) => req.flush({ results: req.request.body.items.map((x: any) => ({ rowNo: x.rowNo, ok: true })) });
    const sizes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const req = http.expectOne((r) => r.url.endsWith('/containers/bulk'));
      sizes.push(req.request.body.items.length);
      okAll(req);
    }
    expect(sizes).toEqual([BULK_MAX, BULK_MAX, 200]);
    expect(out.length).toBe(1200);
    expect(out.every((r) => r.ok)).toBe(true);
  });
});

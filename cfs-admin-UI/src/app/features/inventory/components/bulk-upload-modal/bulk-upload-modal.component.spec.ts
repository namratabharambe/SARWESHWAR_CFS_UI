import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { InventoryService } from 'shared/services/inventory.service';
import { BulkUploadModalComponent } from './bulk-upload-modal.component';

describe('Inventory bulk upload window', () => {
  it('checks an uploaded file, adds the ready rows one POST each, and shows which were added or failed', async () => {
    TestBed.configureTestingModule({ imports: [BulkUploadModalComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const inv = TestBed.inject(InventoryService);
    vi.spyOn(inv, 'loadPage').mockImplementation(() => {});
    vi.spyOn(inv, 'loadOverview').mockImplementation(() => {});
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BulkUploadModalComponent);
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    const c = fixture.componentInstance;

    const csv = 'Container No *,Size/Type *,Shipping Line *,Full/Empty *\nMSCU1234567,40\' HC,MSK,Full\nBAD,20\' GP,MSK,Full\nTGHU7654321,20\' GP,OOCL,Empty\n';
    await c.loadFile(new File([csv], 'containers.csv', { type: 'text/csv' }));
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll('[data-summary] span')].map((s: Element) => s.textContent!.trim())).toEqual(['3 rows', '2 ready', '1 with problems (skipped)']);
    expect(fixture.nativeElement.querySelector('[data-add]').textContent.trim()).toBe('Add 2 containers');

    c.addAll();
    const posts = http.match((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers'));
    expect(posts.map((p) => p.request.body.containerNo)).toEqual(['MSCU1234567', 'TGHU7654321']);
    posts[0].flush({});
    posts[1].flush({ message: 'Container TGHU7654321 already exists' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    const results = [...fixture.nativeElement.querySelectorAll('[data-result]')].map((td: Element) => td.textContent!.replace(/\s+/g, ' ').trim());
    expect(results).toEqual(['check_circle Added', 'Container No BAD must be 4 letters + 7 digits', 'Failed: Container TGHU7654321 already exists']);
    expect(inv.loadPage).toHaveBeenCalled(); // the inventory table reloads with the new container
    expect(c.done()).toBe(true);
  });
});

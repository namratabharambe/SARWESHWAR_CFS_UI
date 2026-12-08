import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { ContainerFormComponent } from '../components/container-form/container-form.component';

const setup = (no = 'GESU1234567') => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no }), queryParamMap: convertToParamMap({}) } } }],
  });
  TestBed.inject(InventoryService).ensureAll();
  TestBed.inject(InventoryService).containers.set(demoContainers());
};

const field = (el: HTMLElement, name: string) => el.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
const type = (input: HTMLInputElement | HTMLSelectElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
};

describe('Container Detail > Edit Container', () => {
  it('edits the container no., ISO code and size; asks a reason for a new number; sends PUT /inventory/containers/{no}', async () => {
    setup();
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('[data-edit]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field(el, 'containerNo').value).toBe('GESU1234567');

    type(field(el, 'containerNo'), 'GESU1234568');
    type(field(el, 'isoCode'), '45r1'); // fills Size/Type
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-edit-save]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-error]')?.textContent).toContain('Give a reason for changing the container number');

    type(field(el, 'reason'), 'OCR misread');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-edit-save]')!.click();
    const http = TestBed.inject(HttpTestingController);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(put.request.url).toMatch(/\/inventory\/containers\/GESU1234567$/);
    expect(put.request.body).toMatchObject({ containerNo: 'GESU1234568', previousContainerNo: 'GESU1234567', isoCode: '45R1', sizeType: "40' Reefer", reason: 'OCR misread' });

    // The edit API is not on the backend yet: the change shows on this page only, and the page says so.
    put.flush('Not found', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('GESU1234568');
    expect(el.querySelector('[data-edit-notice]')?.textContent).toContain('not saved');
  });
});

describe('Container form (Add one container)', () => {
  it('checks the fields like the Excel upload and sends the basic data', () => {
    TestBed.configureTestingModule({ imports: [ContainerFormComponent] });
    const fixture = TestBed.createComponent(ContainerFormComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const sent: unknown[] = [];
    const problems: string[] = [];
    c.submitted.subscribe((v) => sent.push(v.data));
    c.invalid.subscribe((m) => problems.push(m));

    c.submit();
    expect(problems[0]).toContain('Container No is required');

    c.containerNo.set('mscu 1234567');
    c.onIso('22g1');
    c.line.set('msk');
    c.tier.set('G');
    c.submit();
    expect(sent).toEqual([expect.objectContaining({ containerNo: 'MSCU1234567', isoCode: '22G1', sizeType: "20' GP", line: 'MSK', fullEmpty: 'Full', yardStatus: 'In Yard', tier: 'G' })]);
    expect(fixture.nativeElement.querySelector('[data-field="block"]')).not.toBeNull(); // Yard location only when adding
  });
});

describe('Container Detail > Edit: answers of PUT /inventory/containers/{no}', () => {
  const saveRename = async () => {
    setup();
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('[data-edit]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    type(field(el, 'containerNo'), 'GESU1234568');
    fixture.detectChanges();
    type(field(el, 'reason'), 'OCR misread');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-edit-save]')!.click();
    const put = TestBed.inject(HttpTestingController).expectOne((r) => r.method === 'PUT');
    return { fixture, el, put };
  };

  it('200: saved; the page moves to the new number and says so', async () => {
    const { fixture, el, put } = await saveRename();
    put.flush({ containerNo: 'GESU1234568' });
    fixture.detectChanges();
    const c = fixture.componentInstance as any;
    expect(c.editNotice()).toBe('Saved. Container GESU1234567 is now GESU1234568.');
    expect(c.editOpen()).toBe(false);
    expect(c.editError()).toBe('');
    expect(el).toBeTruthy();
  });

  it('409 from the API (new number already in the yard): the form stays open with the message', async () => {
    const { fixture, el, put } = await saveRename();
    put.flush({ message: 'GESU1234568 is already in inventory' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(el.querySelector('[data-error]')?.textContent).toContain('GESU1234568 is already in inventory');
    expect(el.querySelector('[data-edit-notice]')).toBeNull();
  });

  it('404 from the API ("… not found") is an error, not the route-missing fallback', async () => {
    const { fixture, el, put } = await saveRename();
    put.flush({ message: 'GESU1234567 not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el.querySelector('[data-error]')?.textContent).toContain('GESU1234567 not found');
  });

  it('the gateway\'s 404 "Resource not found" (route not deployed) keeps the page-only fallback', async () => {
    const { fixture, el, put } = await saveRename();
    put.flush({ statusCode: 404, message: 'Resource not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el.querySelector('[data-edit-notice]')?.textContent).toContain('not saved');
  });
});

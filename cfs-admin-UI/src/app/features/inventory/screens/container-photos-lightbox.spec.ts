import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { demoContainers } from 'shared/types/inventory/inventory-demo';

const NO = 'GESU1234567';

describe('Container Detail: Photos & Condition Inspection opens photos full size, like Gate events', () => {
  const open = async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no: NO }), queryParamMap: convertToParamMap({}) } } }],
    });
    TestBed.inject(InventoryService).ensureAll();
    TestBed.inject(InventoryService).containers.set(demoContainers());
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const f = TestBed.createComponent(ContainerDetailComponent);
    const c = f.componentInstance;
    c.photosState.set('done'); // photos already loaded (no gate API in the test)
    c.photos.set([
      { url: 'https://img.test/front.jpg', label: 'Front', at: 'Gate In', group: 'Gate In' },
      { url: 'https://img.test/left.jpg', label: 'Left side', at: 'Gate In', group: 'Gate In' },
    ]);
    c.tab.set('Photos');
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  };

  it('opens the clicked photo in the full-size preview and closes it again', async () => {
    const { f, el } = await open();
    expect(el.querySelector('.lightbox-backdrop')).toBeNull();
    expect(el.textContent).toContain('Click photo for full preview');

    // a thumbnail
    el.querySelector<HTMLButtonElement>('button[aria-label="Open full preview: Left side"]')!.click();
    f.detectChanges();
    const img = el.querySelector<HTMLImageElement>('.lightbox-backdrop .lightbox-img')!;
    expect(img.getAttribute('src')).toBe('https://img.test/left.jpg');
    expect(el.querySelector('.lightbox-header h3')!.textContent).toContain('Gate In · Left side');
    expect(el.querySelector<HTMLAnchorElement>('.lightbox-header a')!.getAttribute('href')).toBe('https://img.test/left.jpg');

    // the close button
    el.querySelector<HTMLButtonElement>('.btn-close-lightbox')!.click();
    f.detectChanges();
    expect(el.querySelector('.lightbox-backdrop')).toBeNull();

    // the large photo, then Esc
    el.querySelector<HTMLButtonElement>('button[aria-label="Open full preview: Left side"].h-64')!.click();
    f.detectChanges();
    expect(el.querySelector('.lightbox-backdrop')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    f.detectChanges();
    expect(el.querySelector('.lightbox-backdrop')).toBeNull();
  });

  it('steps to the next and previous photo with the arrows and the arrow keys, wrapping round', async () => {
    const { f, el } = await open();
    const src = () => el.querySelector<HTMLImageElement>('.lightbox-img')!.getAttribute('src');
    const count = () => el.querySelector('.lightbox-count')!.textContent!.trim();
    el.querySelector<HTMLButtonElement>('button[aria-label="Open full preview: Front"]:not(.h-64)')!.click();
    f.detectChanges();
    expect(src()).toBe('https://img.test/front.jpg');
    expect(count()).toBe('1 / 2');

    el.querySelector<HTMLButtonElement>('.lightbox-next')!.click();
    f.detectChanges();
    expect(src()).toBe('https://img.test/left.jpg');
    expect(count()).toBe('2 / 2');
    expect(f.componentInstance.photoIdx()).toBe(1); // the large photo on the tab follows

    el.querySelector<HTMLButtonElement>('.lightbox-next')!.click(); // wraps to the first
    f.detectChanges();
    expect(src()).toBe('https://img.test/front.jpg');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })); // wraps to the last
    f.detectChanges();
    expect(src()).toBe('https://img.test/left.jpg');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    f.detectChanges();
    expect(src()).toBe('https://img.test/front.jpg');

    el.querySelector<HTMLButtonElement>('.lightbox-prev')!.click();
    f.detectChanges();
    expect(src()).toBe('https://img.test/left.jpg');
  });
});

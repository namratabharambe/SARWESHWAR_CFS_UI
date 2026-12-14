import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { SortHeaderComponent } from 'shared/components/atoms/sort-header/sort-header.component';
import { compareSortValues, nextSort, parseSort, sortRows } from './table-sort.util';

describe('Column sort', () => {
  it('reads and flips the sort, and keeps old filter-panel values working', () => {
    expect(parseSort('date-desc')).toEqual({ col: 'date', dir: 'desc' });
    expect(parseSort('size')).toEqual({ col: 'size', dir: 'asc' });
    expect(nextSort('date-desc', 'container')).toBe('container-asc');
    expect(nextSort('container-asc', 'container')).toBe('container-desc');
    expect(nextSort('container-desc', 'container')).toBe('container-asc');
    expect(nextSort('container-asc', 'date', 'desc')).toBe('date-desc');
  });

  it('numbers by size, text with numbers in order, empty values last either way', () => {
    const rows = [{ v: 'B-10' }, { v: '' }, { v: 'B-2' }, { v: 'A-1' }];
    expect(sortRows(rows, 'x-asc', (r) => r.v).map((r) => r.v)).toEqual(['A-1', 'B-2', 'B-10', '']);
    expect(sortRows(rows, 'x-desc', (r) => r.v).map((r) => r.v)).toEqual(['B-10', 'B-2', 'A-1', '']);
    expect(compareSortValues(9, 10, 'asc')).toBeLessThan(0);
    expect(compareSortValues(true, false, 'desc')).toBeLessThan(0);
  });

  it('header: arrows on the left of the label, the active one lit, click emits the next sort', () => {
    const f = TestBed.createComponent(SortHeaderComponent);
    f.componentRef.setInput('col', 'container');
    f.componentRef.setInput('sort', 'container-asc');
    f.detectChanges();
    const btn: HTMLButtonElement = f.nativeElement.querySelector('[data-sort-header]');
    expect(btn.firstElementChild!.querySelector('[data-arrow-up]')).toBeTruthy(); // arrows come first
    expect(btn.querySelector('[data-arrow-up]')!.classList).toContain('text-brand');
    let got = '';
    f.componentInstance.sortChange.subscribe((s) => (got = s));
    btn.click();
    expect(got).toBe('container-desc');
  });
});

describe('Inventory column sort covers every page', () => {
  const rec = (no: string, line: string, days: number) => ({ id: no, containerNo: no, sizeType: '40', isoCode: '45G1', line, status: 'In Yard', yardStatus: 'In Yard', gateInAt: '2026-12-07T04:00:00Z', gateOutAt: null, daysInYard: days });

  it('loads every page once, sorts all rows, then re-sorts and pages without asking again', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const s = TestBed.inject(InventoryService);
    const http = TestBed.inject(HttpTestingController);
    s.pageSize.set(2);
    s.sortBy.set('dwell-desc');
    expect(s.sortsAll()).toBe(true);
    s.loadPage();
    const p1 = http.expectOne((r) => r.url.endsWith('/containers/records') && r.params.get('page') === '1');
    expect(p1.request.params.has('sort')).toBe(false);
    p1.flush({ items: [rec('C1', 'MSC', 3), rec('C2', 'HLB', 12)], totalCount: 101 });
    http.expectOne((r) => r.params.get('page') === '2').flush({ items: [rec('C3', 'ONE', 40)], totalCount: 101 });

    expect(s.listTotal()).toBe(3);
    expect(s.paginatedContainers().map((c) => c.containerNo)).toEqual(['C3', 'C2']); // 40, 12 days: across both pages
    s.currentPage.set(2);
    s.loadPage();
    expect(s.paginatedContainers().map((c) => c.containerNo)).toEqual(['C1']);
    s.sortBy.set('line-asc');
    s.currentPage.set(1);
    s.loadPage();
    expect(s.paginatedContainers().map((c) => c.line)).toEqual(['HLB', 'MSC']);
    http.expectNone((r) => r.url.endsWith('/containers/records'));
  });
});

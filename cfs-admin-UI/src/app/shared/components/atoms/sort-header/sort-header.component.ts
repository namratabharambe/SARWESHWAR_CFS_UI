import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SortDir, nextSort, parseSort } from 'shared/utility/table-sort.util';

/**
 * A sortable column header: up / down arrows on the LEFT of the label. Click sorts by this column; click again
 * reverses it. The active arrow is highlighted. Use inside a <th>:
 *   <th><app-sort-header col="container" [sort]="sortBy()" (sortChange)="setSort($event)">Container No.</app-sort-header></th>
 */
@Component({
  selector: 'app-sort-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block' },
  template: `
    <button type="button" data-sort-header [attr.data-col]="col()" (click)="sortChange.emit(next())"
      class="inline-flex cursor-pointer items-center gap-1.5 uppercase tracking-wider hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded"
      [class.text-brand]="dir()" [title]="title()" [attr.aria-label]="title()">
      <span class="flex flex-col text-[8px] leading-[8px]" aria-hidden="true">
        <span data-arrow-up [class.text-brand]="dir() === 'asc'" [class.opacity-30]="dir() !== 'asc'">▲</span>
        <span data-arrow-down [class.text-brand]="dir() === 'desc'" [class.opacity-30]="dir() !== 'desc'">▼</span>
      </span>
      <span><ng-content /></span>
    </button>
  `,
})
export class SortHeaderComponent {
  /** This column's key in the list's sort ("container" for "container-asc"). */
  public readonly col = input.required<string>();
  /** The list's current sort. */
  public readonly sort = input<string>('');
  /** Direction of the first click on this column (dates: newest first). */
  public readonly firstDir = input<SortDir>('asc');
  /** The new sort string. */
  public readonly sortChange = output<string>();

  /** This column's direction when it is the sorted one, else null. */
  protected readonly dir = computed<SortDir | null>(() => {
    const s = parseSort(this.sort());
    return s.col === this.col() ? s.dir : null;
  });
  protected readonly next = computed(() => nextSort(this.sort(), this.col(), this.firstDir()));
  protected readonly title = computed(() => {
    const d = this.dir();
    const to = parseSort(this.next()).dir === 'asc' ? 'ascending' : 'descending';
    return d ? `Sorted ${d === 'asc' ? 'ascending' : 'descending'}; click to sort ${to}` : `Sort ${to}`;
  });
}

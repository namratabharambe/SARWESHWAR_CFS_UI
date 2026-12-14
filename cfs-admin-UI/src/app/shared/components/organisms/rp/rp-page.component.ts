
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation
} from '@angular/core';

import { Location } from '@angular/common';
import { Router } from '@angular/router';

export type RpExportFormat = 'csv' | 'excel';
export type RpExportScope = 'current' | 'all';
export interface RpExportSelection {
  scope: RpExportScope;
  format: RpExportFormat;
}

/**
 * Frame for a report screen.
 *
 * Inside a domain page (tabs above), it shows only
 * the filters and Export button.
 *
 * Standalone pages (catalog, builder, scheduled)
 * pass heading and optionally backLink to get
 * a title with a back arrow.
 */
@Component({
  selector: 'rp-page',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rp-page.component.scss',

  template: `
    <div class="rp-page">
      <div class="rp-head">

        @if (heading()) {
          <div class="flex items-center gap-2">

            @if (backLink()) {
              <button
                type="button"
                class="rp-icon-btn"
                (click)="back()"
                [attr.aria-label]="backLabel()"
                [title]="backLabel()">

                <span class="material-icons-outlined">
                  arrow_back
                </span>

              </button>
            }

            <h1 class="rp-title">{{ title() }}</h1>

          </div>
        } @else {
          <h2 class="sr-only">{{ title() }}</h2>
        }

        <div class="rp-filters">

          <ng-content select="[filters]" />

          @if (exportable()) {

            @if (exportFormats()) {

              <div class="relative" data-rp-export-menu>

                <button
                  type="button"
                  class="rp-btn accent"
                  (click)="toggleExportMenu($event)"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="exportMenuOpen()"
                  title="Export report">

                  <span class="material-icons-outlined">
                    download
                  </span>

                  <span>Export</span>

                  <span
                    class="material-icons-outlined text-sm transition-transform"
                    [class.rotate-180]="exportMenuOpen()">
                    expand_more
                  </span>

                </button>

                @if (exportMenuOpen()) {

                  @if (exportScopes()) {

                    <div
                      role="menu"
                      aria-label="Export options"
                      (click)="$event.stopPropagation()"
                      class="rp-export-menu absolute right-0 z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]">

                      <div class="mb-2">
                        <div class="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Data Option
                        </div>
                        <div class="flex flex-col gap-1" role="radiogroup" aria-label="Export data option">
                          @for (opt of scopeOptions; track opt.id) {
                            <button
                              type="button"
                              role="menuitemradio"
                              [attr.aria-checked]="selectedScope() === opt.id"
                              (click)="selectedScope.set(opt.id)"
                              class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors cursor-pointer"
                              [class.bg-blue-50]="selectedScope() === opt.id"
                              [class.text-brand]="selectedScope() === opt.id"
                              [class.dark:bg-blue-950/60]="selectedScope() === opt.id"
                              [class.dark:text-blue-300]="selectedScope() === opt.id"
                              [class.text-slate-700]="selectedScope() !== opt.id"
                              [class.hover:bg-slate-50]="selectedScope() !== opt.id"
                              [class.dark:text-slate-200]="selectedScope() !== opt.id"
                              [class.dark:hover:bg-slate-800]="selectedScope() !== opt.id">
                              <span>{{ opt.label }}</span>
                              @if (selectedScope() === opt.id) {
                                <span class="material-icons-outlined text-sm">check</span>
                              }
                            </button>
                          }
                        </div>
                      </div>

                      <div class="my-2 border-t border-slate-100 dark:border-slate-800"></div>

                      <div class="mb-2.5">
                        <div class="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Format
                        </div>
                        <div class="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Export format">
                          @for (fmt of formatOptions; track fmt.id) {
                            <button
                              type="button"
                              role="menuitemradio"
                              [attr.aria-checked]="selectedFormat() === fmt.id"
                              (click)="selectedFormat.set(fmt.id)"
                              class="flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer"
                              [class.border-brand]="selectedFormat() === fmt.id"
                              [class.bg-blue-50]="selectedFormat() === fmt.id"
                              [class.text-brand]="selectedFormat() === fmt.id"
                              [class.dark:border-blue-500]="selectedFormat() === fmt.id"
                              [class.dark:bg-blue-950/60]="selectedFormat() === fmt.id"
                              [class.dark:text-blue-300]="selectedFormat() === fmt.id"
                              [class.border-slate-200]="selectedFormat() !== fmt.id"
                              [class.text-slate-600]="selectedFormat() !== fmt.id"
                              [class.hover:bg-slate-50]="selectedFormat() !== fmt.id"
                              [class.dark:border-slate-700]="selectedFormat() !== fmt.id"
                              [class.dark:text-slate-300]="selectedFormat() !== fmt.id"
                              [class.dark:hover:bg-slate-800]="selectedFormat() !== fmt.id">
                              <span class="material-icons-outlined text-sm">{{ fmt.icon }}</span>
                              <span>{{ fmt.label }}</span>
                            </button>
                          }
                        </div>
                      </div>

                      <button
                        type="button"
                        role="menuitem"
                        (click)="confirmExportSelection()"
                        class="btn-confirm-rp-export flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-brand-dark cursor-pointer">
                        <span class="material-icons-outlined text-sm">download</span>
                        <span>Export {{ selectedScope() === 'all' ? 'All Data' : 'Current Data' }} ({{ selectedFormat() === 'excel' ? 'Excel' : 'CSV' }})</span>
                      </button>

                    </div>

                  } @else {

                    <div
                      role="menu"
                      aria-label="Export format"
                      class="rp-export-menu absolute right-0 z-50 mt-1.5 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]">

                      <button
                        type="button"
                        role="menuitem"
                        (click)="selectExportFormat('csv')"
                        class="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer">

                        <span class="material-icons-outlined text-sm text-brand">
                          description
                        </span>

                        <span>CSV</span>

                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        (click)="selectExportFormat('excel')"
                        class="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer">

                        <span class="material-icons-outlined text-sm text-emerald-600">
                          table_view
                        </span>

                        <span>Excel</span>

                      </button>

                    </div>

                  }
                }

              </div>

            } @else {

              <button
                type="button"
                class="rp-btn accent"
                (click)="exported.emit()"
                title="Export this report as CSV">

                <span class="material-icons-outlined">
                  download
                </span>

                Export

              </button>

            }
          }

        </div>
      </div>

      <ng-content />

    </div>
  `,
})
export class RpPageComponent {

  // Injected dependencies
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  // Page configuration inputs
  public readonly title = input.required<string>();
  public readonly heading = input<boolean>(false);
  public readonly backLink = input<string>('');
  public readonly backLabel = input<string>('Back to all reports');

  // Export configuration inputs
  public readonly exportable = input<boolean>(false);
  public readonly exportFormats = input<boolean>(false);
  public readonly exportScopes = input<boolean>(false);

  // Export output events
  public readonly exported = output<void>();
  public readonly exportedFormat = output<RpExportFormat>();
  public readonly exportedWithScope = output<RpExportSelection>();

  // Export dropdown state
  public readonly exportMenuOpen = signal(false);
  public readonly selectedScope = signal<RpExportScope>('current');
  public readonly selectedFormat = signal<RpExportFormat>('csv');

  public readonly scopeOptions: readonly { id: RpExportScope; label: string }[] = [
    { id: 'current', label: 'Current Data' },
    { id: 'all', label: 'All Data' },
  ];

  public readonly formatOptions: readonly { id: RpExportFormat; label: string; icon: string }[] = [
    { id: 'csv', label: 'CSV', icon: 'description' },
    { id: 'excel', label: 'Excel', icon: 'table_view' },
  ];

  /**
   * Navigate to the previous screen.
   * Use backLink as a fallback when there is
   * no known previous Angular navigation.
   */
  public back(): void {
    this.exportMenuOpen.set(false);

    const navigationId =
      this.location.getState() as { navigationId?: number } | null;

    if ((navigationId?.navigationId ?? 0) > 1) {
      this.location.back();
    } else if (this.backLink()) {
      void this.router.navigateByUrl(this.backLink());
    }
  }

  /**
   * Open or close the export dropdown.
   */
  public toggleExportMenu(event: Event): void {
    event.stopPropagation();

    this.exportMenuOpen.update(value => !value);
  }

  /**
   * Emit the selected export format.
   */
  public selectExportFormat(format: RpExportFormat): void {
    this.exportMenuOpen.set(false);

    this.exportedFormat.emit(format);
  }

  /**
   * Emit both the chosen data scope (Current Data / All Data) and format (CSV / Excel).
   */
  public confirmExportSelection(): void {
    this.exportMenuOpen.set(false);

    this.exportedWithScope.emit({
      scope: this.selectedScope(),
      format: this.selectedFormat(),
    });
  }

  /**
   * Close the dropdown when clicking outside
   * the export menu.
   */
  @HostListener('document:click', ['$event'])
  public onDocClick(event: Event): void {
    if (!this.exportMenuOpen()) {
      return;
    }

    const exportMenu = this.el.nativeElement.querySelector(
      '[data-rp-export-menu]'
    );

    if (!exportMenu?.contains(event.target as Node)) {
      this.exportMenuOpen.set(false);
    }
  }

  /**
   * Close the dropdown using the Escape key.
   */
  @HostListener('document:keydown.escape')
  public onEsc(): void {
    if (this.exportMenuOpen()) {
      this.exportMenuOpen.set(false);
    }
  }
}

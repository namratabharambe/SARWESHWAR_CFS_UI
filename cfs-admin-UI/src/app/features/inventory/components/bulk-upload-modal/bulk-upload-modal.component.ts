import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BulkAddResult, InventoryService } from 'shared/services/inventory.service';
import { readCsv, readXlsx } from 'shared/utils/xlsx';
import { buildTemplate, ParsedRow, parseContainerRows } from '../../bulk/container-template';

/**
 * Inventory > Add Containers > Bulk upload: 1. download the Excel template, 2. upload it filled in, 3. check the rows,
 * 4. add the valid ones (POST /inventory/containers each) and see which were added and which failed, and why.
 */
@Component({
  selector: 'app-bulk-upload-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isOpen()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs" (click)="onBackdrop($event)" data-backdrop>
        <div class="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111a2e]" role="dialog" aria-labelledby="bulk-title">
          <!-- Header -->
          <div class="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <div class="flex items-center gap-2.5">
              <span class="material-icons rounded-xl bg-blue-50 p-2 text-lg text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">upload_file</span>
              <div>
                <h3 id="bulk-title" class="text-base font-bold text-slate-900 dark:text-white">Bulk upload containers</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400">Download the Excel template, fill one container per row, then upload it.</p>
              </div>
            </div>
            <button type="button" (click)="closeModal()" [disabled]="busy()" aria-label="Close"
              class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed dark:hover:bg-slate-800">
              <span class="material-icons text-base">close</span>
            </button>
          </div>

          <div class="flex flex-col gap-4 overflow-y-auto px-6 py-5">
            <!-- Step 1 and 2 -->
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">Step 1</p>
                <p class="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">Download the template</p>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Excel file with the inventory columns, drop-downs for Size/Type, Full/Empty and Yard Status, and an Instructions sheet.</p>
                <button type="button" (click)="downloadTemplate()"
                  class="mt-3 flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-500 bg-white px-3.5 py-2 text-xs font-bold text-blue-600 transition hover:bg-blue-50 dark:bg-transparent dark:text-blue-400 dark:hover:bg-blue-950/40">
                  <span class="material-icons text-base">download</span> Download template
                </button>
              </div>
              <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">Step 2</p>
                <p class="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">Upload the filled file</p>
                <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Excel (.xlsx) or CSV. Rows are checked before anything is added.</p>
                <label class="mt-3 flex w-fit cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-dark"
                  [class.pointer-events-none]="busy()" [class.opacity-60]="busy()">
                  <span class="material-icons text-base">upload</span> Upload Excel
                  <input type="file" class="hidden" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" (change)="onFile($event)" data-file />
                </label>
                @if (fileName()) {
                  <p class="mt-2 truncate text-xs font-semibold text-slate-600 dark:text-slate-300" [title]="fileName()">{{ fileName() }}</p>
                }
              </div>
            </div>

            @if (fileError()) {
              <div class="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300" role="alert">
                <span class="material-icons text-base">error_outline</span> {{ fileError() }}
              </div>
            }

            <!-- Step 3: preview and results -->
            @if (rows().length) {
              <div class="flex flex-wrap items-center gap-2 text-xs font-bold" data-summary>
                <span class="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{{ rows().length }} rows</span>
                <span class="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{{ ready().length }} ready</span>
                @if (invalid().length) {
                  <span class="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{{ invalid().length }} with problems (skipped)</span>
                }
                @if (results().size) {
                  <span class="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{{ addedCount() }} added · {{ failedCount() }} failed</span>
                }
              </div>
              <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table class="w-full border-collapse text-left text-xs">
                  <thead class="bg-[#f4f7fb] font-bold text-slate-700 dark:bg-[#17233d] dark:text-slate-200">
                    <tr>
                      <th class="px-3 py-2">Row</th><th class="px-3 py-2">Container No</th><th class="px-3 py-2">Size/Type</th><th class="px-3 py-2">Line</th>
                      <th class="px-3 py-2">Full/Empty</th><th class="px-3 py-2">Location</th><th class="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    @for (r of rows(); track r.line) {
                      <tr data-row>
                        <td class="px-3 py-2 text-slate-500">{{ r.line }}</td>
                        <td class="px-3 py-2 font-mono font-bold text-slate-900 dark:text-white">{{ r.containerNo || '—' }}</td>
                        <td class="px-3 py-2">{{ r.data?.sizeType || '—' }}</td>
                        <td class="px-3 py-2">{{ r.data?.line || '—' }}</td>
                        <td class="px-3 py-2">{{ r.data?.fullEmpty || '—' }}</td>
                        <td class="px-3 py-2">{{ locationOf(r) }}</td>
                        <td class="px-3 py-2" data-result>
                          @if (r.errors.length) {
                            <span class="font-semibold text-rose-600 dark:text-rose-400">{{ r.errors.join('; ') }}</span>
                          } @else if (results().get(r.containerNo); as res) {
                            @if (res.ok) {
                              <span class="inline-flex items-center gap-1 font-bold text-emerald-600"><span class="material-icons text-sm">check_circle</span> Added</span>
                            } @else {
                              <span class="font-semibold text-rose-600 dark:text-rose-400">Failed: {{ res.error }}</span>
                            }
                          } @else {
                            <span class="font-semibold text-slate-500">{{ busy() ? 'Adding…' : 'Ready' }}</span>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>

          <!-- Footer -->
          <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
            <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
              @if (busy()) { Adding {{ results().size }} of {{ ready().length }}… }
            </span>
            <div class="flex gap-2">
              <button type="button" (click)="closeModal()" [disabled]="busy()"
                class="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {{ done() ? 'Close' : 'Cancel' }}
              </button>
              @if (!done()) {
                <button type="button" (click)="addAll()" [disabled]="busy() || !ready().length" data-add
                  class="cursor-pointer rounded-xl bg-brand px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50">
                  {{ busy() ? 'Adding…' : 'Add ' + ready().length + ' container' + (ready().length === 1 ? '' : 's') }}
                </button>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class BulkUploadModalComponent {
  public readonly isOpen = input(false);
  public readonly close = output<void>();
  private readonly inventory = inject(InventoryService);

  public readonly fileName = signal('');
  public readonly fileError = signal('');
  public readonly rows = signal<ParsedRow[]>([]);
  public readonly results = signal(new Map<string, BulkAddResult>());
  public readonly busy = signal(false);
  public readonly done = signal(false);

  public readonly ready = computed(() => this.rows().filter((r) => r.data));
  public readonly invalid = computed(() => this.rows().filter((r) => !r.data));
  public readonly addedCount = computed(() => [...this.results().values()].filter((r) => r.ok).length);
  public readonly failedCount = computed(() => [...this.results().values()].filter((r) => !r.ok).length);

  public downloadTemplate(): void {
    const blob = new Blob([buildTemplate() as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory-containers-template.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  public async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again after a fix
    if (file) await this.loadFile(file);
  }

  /** Reads and checks an uploaded .xlsx or .csv file. */
  public async loadFile(file: File): Promise<void> {
    this.fileName.set(file.name);
    this.fileError.set('');
    this.rows.set([]);
    this.results.set(new Map());
    this.done.set(false);
    try {
      const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
      const sheet = isCsv ? readCsv(await file.text()) : await readXlsx(new Uint8Array(await file.arrayBuffer()));
      const rows = parseContainerRows(sheet);
      if (!rows.length) this.fileError.set('The file has no containers. Fill the Containers sheet from row 2.');
      this.rows.set(rows);
    } catch (e: any) {
      this.fileError.set(e?.message || 'The file could not be read. Please use the downloaded template.');
    }
  }

  public addAll(): void {
    const list = this.ready().map((r) => ({ rowNo: r.line, data: r.data! }));
    if (!list.length || this.busy()) return;
    this.busy.set(true);
    this.results.set(new Map());
    this.inventory
      .addInventoryBulk(list, (r) => this.results.update((m) => new Map(m).set(r.containerNo, r)), this.fileName() || undefined)
      .subscribe({
        next: (all) => {
          const added = all.filter((r) => r.ok).length;
          this.inventory.showToast(`${added} of ${all.length} containers added to the inventory.`);
        },
        complete: () => {
          this.busy.set(false);
          this.done.set(true);
        },
      });
  }

  public locationOf(r: ParsedRow): string {
    const d = r.data;
    return d ? [d.block, d.row, d.bay, d.tier].filter(Boolean).join('-') || '—' : '—';
  }

  public onBackdrop(event: MouseEvent): void {
    if ((event.target as HTMLElement).hasAttribute('data-backdrop')) this.closeModal();
  }

  public closeModal(): void {
    if (this.busy()) return;
    this.fileName.set('');
    this.fileError.set('');
    this.rows.set([]);
    this.results.set(new Map());
    this.done.set(false);
    this.close.emit();
  }
}

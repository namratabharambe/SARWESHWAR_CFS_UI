import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MoveContainerModalComponent } from '../components/move-container-modal/move-container-modal.component';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { InventoryService } from 'shared/services/inventory.service';
import { conditionOf, fmtDateTime, isGateOut, locationCode, statusOf } from 'shared/types/inventory/inventory-view';
import { ALERT_ROWS, AUDIT_ROWS, CUSTOMS_ROWS, DOC_TYPES, Hold, movementOf, PHOTO_ANGLES, PHOTO_TABS, profileOf } from '../inventory-detail.data';
import { InventoryStoreService } from '../inventory-store.service';
import { InventoryDialogsComponent } from '../dialogs/inventory-dialogs.component';

const TABS = ['Overview', 'Movement History', 'Documents', 'Customs / CHA', 'Holds', 'Photos', 'Alerts', 'Audit Trail'] as const;
type Tab = (typeof TABS)[number];
const TONE: Record<string, string> = { green: '#16aa69', blue: '#1d78d8', red: '#e04848', amber: '#f0a000', gray: '#9aa5b5' };

/** Screens 03-06 and 09: Container 360 view with Overview, Movement History, Holds, Documents and Photos tabs. */
@Component({
  selector: 'app-container-detail',
  standalone: true,
  imports: [FormsModule, RpPageComponent, InventoryDialogsComponent, MoveContainerModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (c(); as c) {
      <rp-page [title]="c.containerNo" [heading]="true" backLink="/inventory" backLabel="Back to inventory">
        <ng-container filters>
          <span class="rp-pill blue">{{ c.sizeType }}</span>
          <span [class]="'rp-pill ' + (status() === 'Gate-Out' ? 'gray' : 'green')">{{ status() }}</span>
          <span [class]="'rp-pill ' + (gateOut() ? 'gray' : 'green')">{{ gateOut() ? 'Gate Out' : 'In Yard' }}</span>
          <button type="button" class="rp-btn" (click)="store.dialog.set({ kind: 'printCard', c })"><span class="material-icons-outlined">print</span>Print Container Card</button>
          <div class="relative">
            <button type="button" class="rp-btn" (click)="menu.set(!menu())" [attr.aria-expanded]="menu()">More Actions<span class="material-icons-outlined">expand_more</span></button>
            @if (menu()) {
              <ul class="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border p-1 shadow-xl" style="background: var(--rp-surface); border-color: var(--rp-line)" (click)="menu.set(false)">
                <li><button type="button" class="rp-btn w-full !justify-start !border-0" (click)="store.dialog.set({ kind: 'createHold', c })">Create Hold</button></li>
                <li><button type="button" class="rp-btn w-full !justify-start !border-0" (click)="move(c)">Move Container</button></li>
                <li><button type="button" class="rp-btn w-full !justify-start !border-0" (click)="store.requestDispatch(c)">Dispatch (Gate Out)</button></li>
                <li><button type="button" class="rp-btn w-full !justify-start !border-0" (click)="locate()">Locate on Yard Map</button></li>
              </ul>
            }
          </div>
        </ng-container>

        @if (store.isDemo()) {<div><span class="rp-demo">Sample container data</span></div>}

        <section class="rp-card">
          <dl class="grid grid-cols-2 gap-4 md:grid-cols-6">
            @for (k of summary(); track k[0]) {
              <div><dt class="text-[11px] font-semibold" style="color: var(--rp-muted)">{{ k[0] }}</dt><dd class="font-bold">{{ k[1] }}</dd></div>
            }
          </dl>
        </section>

        <div class="rp-tabs" role="tablist">
          @for (t of tabs; track t) {
            <button type="button" role="tab" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}@if (t === 'Holds') { ({{ holds().length }})}</button>
          }
        </div>

        @switch (tab()) {
          @case ('Overview') {
            <section class="rp-grid" style="--cols: 3">
              <div class="rp-card">
                <h3 class="rp-card-title mb-2">Container Information</h3>
                <dl class="grid gap-1.5" style="grid-template-columns: auto 1fr">
                  @for (r of info(); track r[0]) {<dt style="color: var(--rp-muted)">{{ r[0] }}</dt><dd class="font-bold">{{ r[1] }}</dd>}
                </dl>
              </div>
              <div class="rp-card">
                <h3 class="rp-card-title mb-2">Current Location</h3>
                <div class="relative h-36 overflow-hidden rounded-lg" style="background: #0f2851 url('assets/images/cfs-yard-map.jpg') center / cover">
                  <span class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-white px-2 py-1 text-xs font-black text-slate-900 shadow">{{ slot() }}</span>
                </div>
                <dl class="mt-3 grid gap-1.5" style="grid-template-columns: auto 1fr">
                  <dt style="color: var(--rp-muted)">Yard Block</dt><dd class="font-bold">{{ slot() }}</dd>
                  <dt style="color: var(--rp-muted)">Lane / Row</dt><dd class="font-bold">{{ profile().lane || '—' }}</dd>
                  <dt style="color: var(--rp-muted)">Zone</dt><dd class="font-bold">{{ profile().zone }}</dd>
                  <dt style="color: var(--rp-muted)">Temperature</dt><dd class="font-bold">{{ profile().temperature }}</dd>
                  <dt style="color: var(--rp-muted)">Power Connected</dt><dd class="font-bold">{{ profile().power }}</dd>
                </dl>
              </div>
              <div class="rp-card">
                <h3 class="rp-card-title mb-2">Status & Condition</h3>
                <dl class="grid gap-1.5" style="grid-template-columns: auto 1fr">
                  <dt style="color: var(--rp-muted)">Status</dt><dd><span [class]="'rp-pill ' + (gateOut() ? 'gray' : 'green')">{{ gateOut() ? 'Gate Out' : 'In Yard' }}</span></dd>
                  <dt style="color: var(--rp-muted)">Condition</dt><dd><span [class]="'rp-pill ' + (condition() === 'Good' ? 'green' : 'red')">{{ condition() }}</span></dd>
                  <dt style="color: var(--rp-muted)">Hold Status</dt><dd><span [class]="'rp-pill ' + (activeHolds().length ? 'red' : 'green')">{{ activeHolds().length ? activeHolds().length + ' Active' : 'No Hold' }}</span></dd>
                  <dt style="color: var(--rp-muted)">Hazardous</dt><dd class="font-bold">No</dd>
                  <dt style="color: var(--rp-muted)">Reefer</dt><dd class="font-bold">{{ profile().power === 'Yes' ? 'Yes' : 'No' }}</dd>
                  <dt style="color: var(--rp-muted)">Last Move</dt><dd class="font-bold">{{ c.lastUpdated }}</dd>
                </dl>
                <h4 class="mt-4 text-xs font-extrabold">Quick Links</h4>
                <div class="mt-2 flex flex-col gap-2">
                  <button type="button" class="rp-btn" (click)="locate()"><span class="material-icons-outlined">place</span>Locate on Yard Map</button>
                  <button type="button" class="rp-btn" (click)="store.dialog.set({ kind: 'createHold', c })"><span class="material-icons-outlined">add_circle_outline</span>Create Hold</button>
                </div>
              </div>
            </section>
          }

          @case ('Movement History') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Movement History <span class="rp-demo">Demo</span></h3>
                <div class="flex items-center gap-2">
                  @if (!detailed()) {
                    <div class="rp-tabs" style="border: 0">
                      <button type="button" [class.on]="moveView() === 'timeline'" (click)="moveView.set('timeline')">Timeline View</button>
                      <button type="button" [class.on]="moveView() === 'grid'" (click)="moveView.set('grid')">Grid View</button>
                    </div>
                  }
                  <button type="button" class="rp-btn accent" (click)="detailed.set(!detailed())">{{ detailed() ? '< Summary' : 'More Details >' }}</button>
                </div>
              </div>

              @if (detailed()) {
                <div class="flex flex-col gap-3">
                  @for (s of steps(); track s.seq + s.title) {
                    <article class="rounded-xl border p-3" style="border-color: var(--rp-line)">
                      <header class="flex flex-wrap items-center justify-between gap-2">
                        <h4 class="flex items-center gap-2 font-bold"><span class="h-2.5 w-2.5 rounded-full" [style.background]="tone[s.tone]"></span>{{ s.title }}</h4>
                        <span style="color: var(--rp-muted)">{{ s.at }}</span>
                      </header>
                      <dl class="mt-2 grid gap-1.5" style="grid-template-columns: 130px 1fr">
                        <dt style="color: var(--rp-muted)">Location</dt><dd>{{ s.location }}</dd>
                        <dt style="color: var(--rp-muted)">Operator</dt><dd>{{ s.operator }}</dd>
                        @for (d of s.details; track d[0]) {<dt style="color: var(--rp-muted)">{{ d[0] }}</dt><dd>{{ d[1] }}</dd>}
                      </dl>
                    </article>
                  }
                </div>
              } @else if (moveView() === 'timeline') {
                <ol class="flex flex-col">
                  @for (s of steps(); track s.seq + s.title; let last = $last) {
                    <li class="relative flex gap-3 pb-4">
                      @if (!last) {<span class="absolute left-[11px] top-6 h-full w-px" style="background: var(--rp-line)"></span>}
                      <span class="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white" [style.background]="tone[s.tone]">{{ s.seq }}</span>
                      <div class="min-w-0 flex-1">
                        <div class="text-[11px]" style="color: var(--rp-muted)">{{ s.at }}</div>
                        <div class="flex flex-wrap items-center justify-between gap-2"><b>{{ s.title }}</b>@if (s.badge) {<span class="rp-pill" [class.red]="s.tone === 'red'" [class.green]="s.tone !== 'red'">{{ s.badge }}</span>}</div>
                        <div>{{ s.line1 }}</div>
                        <div style="color: var(--rp-muted)">{{ s.line2 }}</div>
                      </div>
                    </li>
                  }
                </ol>
              } @else {
                <div class="rp-table-wrap">
                  <table class="rp-table">
                    <thead><tr><th>Seq / Timestamp</th><th>Milestone / Action Stage</th><th>Location & Transition</th><th>Operator, Task & Verification</th></tr></thead>
                    <tbody>
                      @for (s of steps(); track s.seq + s.title) {
                        <tr><td><b>{{ s.seq }}.</b> {{ s.at }}</td><td class="font-bold">{{ s.title }}</td><td>{{ s.location }}</td><td>{{ s.operator }} · {{ s.details[0][1] }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }

          @case ('Documents') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Container Documents</h3>
                <div class="flex items-center gap-2">
                  <select class="rp-select" aria-label="Document type" [ngModel]="uploadType()" (ngModelChange)="uploadType.set($event)">@for (t of docTypes; track t) {<option>{{ t }}</option>}</select>
                  <label class="rp-btn primary cursor-pointer"><span class="material-icons-outlined">upload</span>Upload Document<input type="file" class="sr-only" accept=".pdf,image/*" (change)="upload($event)" /></label>
                </div>
              </div>
              <div class="rp-table-wrap">
                <table class="rp-table">
                  <thead><tr><th>Document Type</th><th>File Name</th><th>Date</th><th class="ctr">Actions</th></tr></thead>
                  <tbody>
                    @for (d of docs(); track d.id) {
                      <tr>
                        <td><span class="material-icons-outlined align-middle text-base" style="color: var(--rp-accent)">description</span> {{ d.type }}</td><td class="font-mono">{{ d.file }}</td><td>{{ d.date }}</td>
                        <td class="ctr">
                          <button type="button" class="rp-icon-btn" title="Preview" (click)="preview(d)"><span class="material-icons-outlined">visibility</span></button>
                          <button type="button" class="rp-icon-btn" title="Download" (click)="download(d)"><span class="material-icons-outlined">download</span></button>
                        </td>
                      </tr>
                    } @empty {
                      <tr><td colspan="4" class="ctr">No documents attached.</td></tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (!store.hasBoe(c)) {<p class="mt-3 text-xs font-bold" style="color: #d93025">Mandatory BOE is missing for this container.</p>}
            </section>
          }

          @case ('Customs / CHA') {
            <section class="rp-card">
              <h3 class="rp-card-title mb-2">Customs & CHA <span class="rp-demo">Demo</span></h3>
              <dl class="grid gap-2" style="grid-template-columns: 180px 1fr">
                @for (r of customs(); track r[0]) {<dt style="color: var(--rp-muted)">{{ r[0] }}</dt><dd class="font-bold">{{ r[1] }}</dd>}
              </dl>
            </section>
          }

          @case ('Holds') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Holds ({{ holds().length }})</h3>
                <button type="button" class="rp-btn accent" (click)="store.dialog.set({ kind: 'createHold', c })"><span class="material-icons-outlined">add</span>Create Hold</button>
              </div>
              <div class="flex flex-col gap-3">
                @for (h of holds(); track h.ref) {
                  <article class="rounded-xl border p-3" style="border-color: var(--rp-line)">
                    <header class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2"><span [class]="'rp-pill ' + (h.type.startsWith('Damage') ? 'amber' : 'red')">{{ h.type }}</span><span [class]="'rp-pill ' + (h.status === 'Active' ? 'red' : 'green')">{{ h.status }}</span></div>
                      @if (h.status === 'Active') {<button type="button" class="rp-btn" (click)="store.dialog.set({ kind: 'releaseHold', c, hold: h })">Release</button>}
                    </header>
                    <dl class="mt-2 grid gap-1" style="grid-template-columns: 110px 1fr">
                      <dt style="color: var(--rp-muted)">Hold Ref</dt><dd class="font-mono">{{ h.ref }}</dd>
                      <dt style="color: var(--rp-muted)">Reason</dt><dd>{{ h.reason }}</dd>
                      <dt style="color: var(--rp-muted)">Created By</dt><dd>{{ h.createdBy }}</dd>
                      <dt style="color: var(--rp-muted)">Created On</dt><dd>{{ h.createdOn }}</dd>
                      @if (h.releasedOn) {<dt style="color: var(--rp-muted)">Released On</dt><dd>{{ h.releasedOn }}</dd>}
                    </dl>
                  </article>
                } @empty {
                  <p style="color: var(--rp-muted)">No holds on this container.</p>
                }
              </div>
              <p class="mt-3 text-xs" style="color: var(--rp-muted)">An active hold blocks yard-to-gate dispatch and shows the Move Restriction Warning if movement is attempted.</p>
            </section>
          }

          @case ('Photos') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Photos & Condition Inspection <span class="rp-demo">Demo</span></h3>
                <label class="rp-btn primary cursor-pointer"><span class="material-icons-outlined">add_a_photo</span>Add Photos<input type="file" class="sr-only" accept="image/*" multiple (change)="store.say('Photos selected (not stored in demo).')" /></label>
              </div>
              <div class="rp-tabs mb-3">
                @for (p of photoTabs; track p.id) {<button type="button" [class.on]="photoTab() === p.id" (click)="photoTab.set(p.id)">{{ p.label }} ({{ p.count }})</button>}
              </div>
              <div class="grid gap-3 md:grid-cols-[2fr_1fr]">
                <div class="flex h-64 items-end rounded-xl p-3 text-xs font-bold text-white" style="background: linear-gradient(135deg, #0f2851, #1d78d8)">
                  <span class="rounded bg-black/50 px-2 py-1">{{ gateInTime() }} · {{ photoLabel() }}</span>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  @for (a of angles; track a) {
                    <button type="button" class="relative flex h-[76px] items-end rounded-lg p-1.5 text-left text-[10px] font-bold text-white" [style.background]="a.startsWith('Damage') ? 'linear-gradient(135deg,#5b1f1f,#e04848)' : 'linear-gradient(135deg,#17305c,#3a78c4)'">
                      {{ a }}
                      @if (a.startsWith('Damage')) {<span class="absolute right-1 top-1 rounded bg-red-600 px-1 text-[9px]">!</span>}
                    </button>
                  }
                </div>
              </div>
            </section>
          }

          @case ('Alerts') {
            <section class="rp-card">
              <h3 class="rp-card-title mb-2">Alerts <span class="rp-demo">Demo</span></h3>
              <div class="rp-table-wrap"><table class="rp-table"><thead><tr><th>When</th><th>Level</th><th>Alert</th></tr></thead><tbody>
                @for (a of alerts; track a.when) {<tr><td>{{ a.when }}</td><td><span [class]="'rp-pill ' + (a.level === 'High' ? 'red' : 'amber')">{{ a.level }}</span></td><td>{{ a.text }}</td></tr>}
              </tbody></table></div>
            </section>
          }

          @case ('Audit Trail') {
            <section class="rp-card">
              <h3 class="rp-card-title mb-2">Audit Trail <span class="rp-demo">Demo</span></h3>
              <div class="rp-table-wrap"><table class="rp-table"><thead><tr><th>When</th><th>User / System</th><th>Action</th></tr></thead><tbody>
                @for (a of audit; track a.when) {<tr><td>{{ a.when }}</td><td>{{ a.who }}</td><td>{{ a.what }}</td></tr>}
              </tbody></table></div>
            </section>
          }
        }
      </rp-page>
    } @else {
      <rp-page title="Container not found" [heading]="true" backLink="/inventory" backLabel="Back to inventory">
        <div class="rp-card">No container matches “{{ no() }}”. It may not be loaded yet, or it has left the inventory.</div>
      </rp-page>
    }

    <app-move-container-modal [container]="inventory.selectedContainer()" [isOpen]="inventory.isMoveModalOpen()" (close)="inventory.closeMoveModal()" (move)="inventory.moveContainer($event.id, $event.location)" />
    <app-inventory-dialogs />
  `,
})
export class ContainerDetailComponent {
  public readonly store = inject(InventoryStoreService);
  public readonly inventory = inject(InventoryService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  public readonly tabs = TABS;
  public readonly tone = TONE;
  public readonly docTypes = DOC_TYPES;
  public readonly photoTabs = PHOTO_TABS;
  public readonly angles = PHOTO_ANGLES;
  public readonly alerts = ALERT_ROWS;
  public readonly audit = AUDIT_ROWS;

  public readonly tab = signal<Tab>('Overview');
  public readonly menu = signal(false);
  public readonly moveView = signal<'timeline' | 'grid'>('timeline');
  public readonly detailed = signal(false);
  public readonly uploadType = signal<string>(DOC_TYPES[0]);
  public readonly photoTab = signal<string>('gate-in');

  public readonly no = signal<string>(this.route.snapshot.paramMap.get('no') ?? '');
  /** Re-reads the inventory signal so holds/moves made elsewhere show up here. */
  public readonly c = computed(() => {
    this.inventory.containers();
    return this.store.find(this.no());
  });

  public readonly status = computed(() => statusOf(this.c()!));
  public readonly gateOut = computed(() => isGateOut(this.c()!));
  public readonly condition = computed(() => conditionOf(this.c()!));
  public readonly slot = computed(() => locationCode(this.c()!));
  public readonly profile = computed(() => profileOf(this.c()!));
  public readonly holds = computed<Hold[]>(() => this.store.holdsFor(this.c()!));
  public readonly activeHolds = computed(() => this.holds().filter((h) => h.status === 'Active'));
  public readonly docs = computed(() => this.store.docsFor(this.c()!));
  public readonly steps = computed(() => movementOf(this.c()!, this.holds()));
  public readonly customs = computed<[string, string][]>(() => [CUSTOMS_ROWS[0], ['CHA', this.c()!.customerName ?? '—'], ...CUSTOMS_ROWS.slice(2)]);
  public readonly gateInTime = computed(() => fmtDateTime(this.c()!.arrivalDate));
  public readonly photoLabel = computed(() => (this.photoTabs.find((p) => p.id === this.photoTab())?.label ?? '') + ' - Front View');

  public readonly summary = computed<[string, string][]>(() => {
    const c = this.c()!;
    return [['Shipping Line', c.line], ['Customer / CHA', c.customerName ?? '—'], ['Booking No.', c.bookingNo ?? '—'], ['BOE No.', c.blNumber ?? '—'], ['Gate In', this.gateInTime()], ['Dwell Days', `${c.daysInYard}`]];
  });
  public readonly info = computed<[string, string][]>(() => {
    const c = this.c()!;
    const p = this.profile();
    return [
      ['Container No.', c.containerNo], ['Size / Type', c.sizeType], ['ISO Code', p.iso], ['Tare Weight', `${p.tare.toLocaleString('en-US')} kg`],
      ['Max Gross', `${p.maxGross.toLocaleString('en-US')} kg`], ['Payload', `${p.payload.toLocaleString('en-US')} kg`], ['Manufacture Date', p.manufactured],
    ];
  });

  public move(c: NonNullable<ReturnType<typeof this.c>>): void {
    if (this.store.canMove(c)) this.inventory.openMoveModal(c);
  }

  public locate(): void {
    void this.router.navigate(['/yard-map'], { queryParams: { q: this.c()?.containerNo } });
  }

  public upload(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.store.addDoc(this.c()!, this.uploadType(), file);
    input.value = '';
  }

  public preview(d: { url?: string; file: string }): void {
    if (d.url) window.open(d.url, '_blank', 'noopener');
    else this.store.say(`Preview of ${d.file} is not available for sample documents.`);
  }

  public download(d: { url?: string; file: string }): void {
    if (!d.url) return this.store.say(`${d.file} is a sample document: nothing to download.`);
    const a = document.createElement('a');
    a.href = d.url;
    a.download = d.file;
    a.click();
  }
}

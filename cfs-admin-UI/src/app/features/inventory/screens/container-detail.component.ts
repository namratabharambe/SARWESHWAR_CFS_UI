import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MoveContainerModalComponent } from '../components/move-container-modal/move-container-modal.component';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { InventoryService } from 'shared/services/inventory.service';
import { InventoryApiService, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { conditionOf, fmtDateTime, isGateOut, lifecycleOf, locationCode, statusOf } from 'shared/types/inventory/inventory-view';
import { ALERT_ROWS, AUDIT_ROWS, CUSTOMS_ROWS, DOC_TYPES, DocItem, Hold, profileOf } from '../inventory-detail.data';
import { InventoryDwellService } from '../inventory-dwell.service';
import { InventoryStoreService } from '../inventory-store.service';
import { ContainerCardComponent, printElement } from '../components/container-card/container-card.component';
import { InventoryDialogsComponent } from '../dialogs/inventory-dialogs.component';

const TABS = ['Overview', 'Container Card', 'Movement History', 'Documents', 'Customs / CHA', 'Holds', 'Photos', 'Alerts', 'Audit Trail'] as const;
type Tab = (typeof TABS)[number];
const TONE: Record<string, string> = { green: '#16aa69', blue: '#1d78d8', red: '#e04848', amber: '#f0a000', gray: '#9aa5b5' };

interface ContainerPhoto { url: string; label: string; at: string; group: string }

const norm = (s: unknown): string => String(s ?? '').replace(/\s+/g, '').toUpperCase();

/** The images a gate visit holds for one container: per event (Gate In / Gate Out), per container and visit-wide. */
export function photosOfVisit(v: any, containerNo: string): ContainerPhoto[] {
  const no = norm(containerNo);
  const visitId = v.visitId ?? v.VisitId;
  const out: ContainerPhoto[] = [];
  const add = (img: any, group: string) => {
    const imgNo = norm(img.containerNumber ?? img.ContainerNumber);
    if (imgNo && imgNo !== no) return;
    let url = img.imageUrl ?? img.ImageUrl ?? img.s3Url ?? img.S3Url ?? img.image ?? img.Image ?? img.url ?? img.Url ?? '';
    const id = img.id ?? img.Id;
    if (!url && id && visitId) url = `${GateEventService.getResolvedGateBaseUrl()}/gate/visits/${encodeURIComponent(visitId)}/images/${encodeURIComponent(id)}`;
    if (!url) return;
    const at = img.capturedAt ?? img.CapturedAt ?? img.createdAt ?? '';
    out.push({ url, label: String(img.imageType ?? img.ImageType ?? 'Camera'), at: at ? fmtDateTime(at) : '', group });
  };
  for (const e of v.events ?? v.Events ?? []) {
    const type = String(e.eventType ?? e.EventType ?? '').toUpperCase();
    for (const img of e.images ?? e.Images ?? []) add(img, /OUT|EXIT/.test(type) && !/IN|ENTER/.test(type) ? 'Gate Out' : 'Gate In');
  }
  for (const c of v.containers ?? v.Containers ?? []) {
    if (norm(c.containerNumber ?? c.ContainerNumber) === no) for (const img of c.images ?? c.Images ?? []) add(img, 'Gate');
  }
  for (const img of v.images ?? v.Images ?? []) add(img, 'Gate');
  return out;
}

/** Screens 03-06 and 09: Container 360 view with Overview, Movement History, Holds, Documents and Photos tabs. */
@Component({
  selector: 'app-container-detail',
  standalone: true,
  imports: [FormsModule, RpPageComponent, InventoryDialogsComponent, MoveContainerModalComponent, ContainerCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (c(); as c) {
      <rp-page [title]="c.containerNo" [heading]="true" backLink="/inventory" backLabel="Back to inventory">
        <ng-container filters>
          <span class="rp-pill blue">{{ c.sizeType }}</span>
          <span [class]="'rp-pill ' + (status() === 'Gate-Out' ? 'gray' : 'green')">{{ status() }}</span>
          <span [class]="'rp-pill ' + yardPill().tone">{{ yardPill().text }}</span>
          <button type="button" class="rp-btn" (click)="store.dialog.set({ kind: 'printCard', c })"><span class="material-icons-outlined">print</span>Print Container Card</button>
          <button type="button" class="rp-btn" (click)="createTask(c.containerNo)"><span class="material-icons-outlined">add_task</span>Create Task</button>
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
              <div><dt class="text-[11px] font-semibold" style="color: var(--rp-muted)">{{ k[0] }}@if (demoLabels.has(k[0])) {<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span>}</dt><dd class="font-bold">{{ k[1] }}</dd></div>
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
                  @for (r of info(); track r[0]) {<dt style="color: var(--rp-muted)">{{ r[0] }}@if (demoLabels.has(r[0])) {<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span>}</dt><dd class="font-bold">{{ r[1] }}</dd>}
                </dl>
              </div>
              <div class="rp-card">
                <h3 class="rp-card-title mb-2">Current Location</h3>
                <dl class="grid gap-1.5" style="grid-template-columns: auto 1fr">
                  <dt style="color: var(--rp-muted)">Yard Block</dt><dd class="font-bold">{{ slot() }}</dd>
                  <dt style="color: var(--rp-muted)">Block / Row / Bay / Tier</dt><dd class="font-bold">{{ slotParts() }}</dd>
                  <dt style="color: var(--rp-muted)">Zone<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span></dt><dd class="font-bold">{{ profile().zone }}</dd>
                  <dt style="color: var(--rp-muted)">Temperature<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span></dt><dd class="font-bold">{{ profile().temperature }}</dd>
                  <dt style="color: var(--rp-muted)">Power Connected<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span></dt><dd class="font-bold">{{ profile().power }}</dd>
                </dl>
              </div>
              <div class="rp-card">
                <h3 class="rp-card-title mb-2">Status & Condition</h3>
                <dl class="grid gap-1.5" style="grid-template-columns: auto 1fr">
                  <dt style="color: var(--rp-muted)">Status</dt><dd><span [class]="'rp-pill ' + yardPill().tone">{{ yardPill().text }}</span></dd>
                  <dt style="color: var(--rp-muted)">Condition</dt><dd><span [class]="'rp-pill ' + (condition() === 'Good' ? 'green' : 'red')">{{ condition() }}</span></dd>
                  <dt style="color: var(--rp-muted)">Hold Status</dt><dd><span [class]="'rp-pill ' + (activeHolds().length ? 'red' : 'green')">{{ activeHolds().length ? activeHolds().length + ' Active' : 'No Hold' }}</span></dd>
                  <dt style="color: var(--rp-muted)">Hazardous<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span></dt><dd class="font-bold">No</dd>
                  <dt style="color: var(--rp-muted)">Reefer<span class="rp-demo ml-1" title="Sample value: the gate data has no such field yet">Demo</span></dt><dd class="font-bold">{{ profile().power === 'Yes' ? 'Yes' : 'No' }}</dd>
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

          @case ('Container Card') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Container Card</h3>
                <button type="button" class="rp-btn accent" (click)="printCard(cardHost)"><span class="material-icons-outlined">print</span>Print Card</button>
              </div>
              <div #cardHost><app-container-card [c]="c" /></div>
            </section>
          }

          @case ('Movement History') {
            <section class="rp-card">
              <div class="rp-card-head">
                <h3 class="rp-card-title">Movement History</h3>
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

              @if (!steps()[0].done && !steps()[4].done) {
                <p class="py-6 text-center text-xs" style="color: var(--rp-muted)">{{ dwell.ready() ? 'No gate events were found for this container.' : 'Loading gate events…' }}</p>
              }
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
                  @for (s of steps(); track s.seq + s.title; let last = $last; let i = $index) {
                    <li class="relative flex gap-3 pb-4">
                      @if (!last) {<span class="absolute left-[11px] top-6 h-full w-0.5" [style.background]="s.done && steps()[i + 1].done ? tone['green'] : 'var(--rp-line)'"></span>}
                      <span class="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white" [style.background]="tone[s.tone]">{{ s.seq }}</span>
                      <div class="min-w-0 flex-1">
                        <div class="text-[11px]" style="color: var(--rp-muted)">{{ s.at }}</div>
                        <div class="flex flex-wrap items-center justify-between gap-2"><b [style.color]="s.done ? '' : 'var(--rp-muted)'">{{ s.title }}@if (s.demo) {<span class="rp-demo ml-1" title="The gate does not record this yet">Demo</span>}</b>@if (s.badge) {<span class="rp-pill" [class.red]="s.tone === 'red'" [class.green]="s.tone !== 'red'">{{ s.badge }}</span>}</div>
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
                <h3 class="rp-card-title">Container Documents <span class="rp-demo" title="Documents are not stored by the backend yet">Demo</span></h3>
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
              <h3 class="rp-card-title mb-2">Customs & CHA @if (!liveCustoms()) {<span class="rp-demo">Demo</span>}</h3>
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
                <h3 class="rp-card-title">Photos & Condition Inspection</h3>
                <span class="rp-pill" [class.red]="condition() !== 'Good'" [class.green]="condition() === 'Good'" title="As reported at the gate">Condition: {{ condition() }}</span>
              </div>
              @if (photosState() === 'loading') {
                <p class="py-8 text-center text-xs" style="color: var(--rp-muted)">Loading photos…</p>
              } @else if (!photos().length) {
                <p class="py-8 text-center text-xs" style="color: var(--rp-muted)">No photos are available for this container.</p>
              } @else {
                <div class="rp-tabs mb-3">
                  @for (g of photoGroups(); track g.name) {<button type="button" [class.on]="photoGroup() === g.name" (click)="photoGroup.set(g.name); photoIdx.set(0)">{{ g.name }} ({{ g.count }})</button>}
                </div>
                <div class="grid gap-3 md:grid-cols-[2fr_1fr]">
                  @if (photo(); as p) {
                    <div class="relative flex h-64 items-end overflow-hidden rounded-xl bg-slate-900">
                      <img [src]="p.url" [alt]="p.label" class="absolute inset-0 h-full w-full object-contain" />
                      <span class="relative m-3 rounded bg-black/60 px-2 py-1 text-xs font-bold text-white">{{ p.at }}{{ p.at ? ' · ' : '' }}{{ p.label }}</span>
                    </div>
                  }
                  <div class="grid grid-cols-2 content-start gap-2">
                    @for (p of shownPhotos(); track p.url; let i = $index) {
                      <button type="button" class="relative h-[76px] overflow-hidden rounded-lg border" [style.border-color]="photoIdx() === i ? 'var(--rp-accent)' : 'var(--rp-line)'" [attr.aria-label]="p.label" (click)="photoIdx.set(i)">
                        <img [src]="p.url" [alt]="p.label" class="h-full w-full object-cover" loading="lazy" />
                      </button>
                    }
                  </div>
                </div>
              }
            </section>
          }

          @case ('Alerts') {
            <section class="rp-card">
              <h3 class="rp-card-title mb-2">Alerts @if (!liveAlerts()) {<span class="rp-demo">Demo</span>}</h3>
              <div class="rp-table-wrap"><table class="rp-table"><thead><tr><th>When</th><th>Level</th><th>Alert</th></tr></thead><tbody>
                @for (a of alerts(); track $index) {<tr><td>{{ a.when }}</td><td><span [class]="'rp-pill ' + (a.level === 'High' ? 'red' : 'amber')">{{ a.level }}</span></td><td>{{ a.text }}</td></tr>}
              </tbody></table></div>
            </section>
          }

          @case ('Audit Trail') {
            <section class="rp-card">
              <h3 class="rp-card-title mb-2">Audit Trail @if (!liveAudit()) {<span class="rp-demo">Demo</span>}</h3>
              <div class="rp-table-wrap"><table class="rp-table"><thead><tr><th>When</th><th>User / System</th><th>Action</th></tr></thead><tbody>
                @for (a of audit(); track $index) {<tr><td>{{ a.when }}</td><td>{{ a.who }}</td><td>{{ a.what }}</td></tr>}
              </tbody></table></div>
            </section>
          }
        }
      </rp-page>
    } @else if (quickLoading()) {
      <rp-page [title]="no()" [heading]="true" backLink="/inventory" backLabel="Back to inventory">
        <div class="rp-card">Loading container {{ no() }}…</div>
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

  /** Prints only the card shown in the Container Card tab. */
  /** Create Task form with this container number filled in. */
  public createTask(no: string): void {
    void this.router.navigate(['/tasks/create'], { queryParams: { container: no } });
  }
  public printCard(host: HTMLElement): void {
    const card = host.querySelector<HTMLElement>('.cc');
    if (card) printElement(card, this.no());
  }

  public readonly tab = signal<Tab>('Overview');
  public readonly menu = signal(false);
  public readonly moveView = signal<'timeline' | 'grid'>('timeline');
  public readonly detailed = signal(false);
  public readonly uploadType = signal<string>(DOC_TYPES[0]);

  public readonly no = signal<string>(this.route.snapshot.paramMap.get('no') ?? '');
  /** Re-reads the inventory signal so holds/moves made elsewhere show up here. */
  public readonly c = computed(() => {
    this.inventory.containers();
    // The GET /inventory/containers record first (its yardStatus, e.g. Overstay, is what the page shows); the list
    // built from the gate visits only while that has not come back.
    return this.quick() ?? this.store.find(this.no());
  });
  /** This one container, asked for straight away (GET /inventory/containers?search=no), so the page does not wait for
   *  the whole inventory list to load. The full list replaces it once it is in. */
  private readonly quick = signal<ContainerInventoryItem | undefined>(undefined);
  public readonly quickLoading = signal(true);

  public readonly status = computed(() => statusOf(this.c()!));
  public readonly gateOut = computed(() => isGateOut(this.c()!));
  /** Yard status pill: Gate Out, Overstay (yardStatus from the inventory API) or In Yard. */
  public readonly yardPill = computed(() => {
    const l = lifecycleOf(this.c()!);
    return l === 'Gate Out' ? { text: 'Gate Out', tone: 'gray' } : l === 'Overstay' ? { text: 'Overstay', tone: 'red' } : { text: 'In Yard', tone: 'green' };
  });
  public readonly condition = computed(() => conditionOf(this.c()!));
  public readonly slot = computed(() => locationCode(this.c()!));
  /** The API's yardSlot parts, e.g. B / 2 / B / 3 ('—' for a part it does not send). */
  public readonly slotParts = computed(() => {
    const c = this.c()!;
    return [c.block, c.row, c.bay, c.tier].map((v) => (v && v !== '-' ? v : '—')).join(' / ');
  });
  public readonly profile = computed(() => profileOf(this.c()!));
  public readonly holds = computed<Hold[]>(() => this.store.holdsFor(this.c()!));
  public readonly activeHolds = computed(() => this.holds().filter((h) => h.status === 'Active'));
  public readonly docs = computed(() => this.store.docsFor(this.c()!));
  public readonly dwell = inject(InventoryDwellService);
  /** Real gate events of this container (Gate In / Gate Out). */
  public readonly steps = computed(() => {
    const steps = this.dwell.historyOf(this.c()!.containerNo, this.hasSlot() ? this.slot() : '');
    const moves = this.store.movesFor(this.c()!);
    const last = moves?.[moves.length - 1];
    // The Movement stage comes from the yard moves recorded by the inventory API, when there are any.
    if (moves && last) {
      steps[3] = {
        ...steps[3], at: last.at, done: true, demo: false, tone: 'green',
        line1: `Moved ${last.from} → ${last.to}`, line2: `${moves.length} move${moves.length === 1 ? '' : 's'} recorded`,
        location: `${last.from} → ${last.to}`, operator: last.operator,
        details: [['Moves', String(moves.length)], ['Equipment', last.equipment], ['Reason', last.reason]],
      };
    }
    return steps;
  });
  /** A real yard slot is known (the gate-built list leaves block, row and bay as "-"). */
  private readonly hasSlot = computed(() => !!this.c()!.block && this.c()!.block !== '-');
  public readonly liveCustoms = computed(() => !!this.store.customsFor(this.c()!));
  public readonly liveAlerts = computed(() => !!this.store.alertsFor(this.c()!));
  public readonly liveAudit = computed(() => !!this.store.auditFor(this.c()!));
  public readonly customs = computed<[string, string][]>(() => this.store.customsFor(this.c()!) ?? [CUSTOMS_ROWS[0], ['CHA', this.c()!.customerName ?? '—'], ...CUSTOMS_ROWS.slice(2)]);
  public readonly alerts = computed(() => this.store.alertsFor(this.c()!) ?? ALERT_ROWS);
  public readonly audit = computed(() => this.store.auditFor(this.c()!) ?? AUDIT_ROWS);
  public readonly gateInTime = computed(() => fmtDateTime(this.c()!.arrivalDate));

  // ---- Photos: the gate's own images for this container's visits, loaded when the tab is opened ----
  private readonly gateApi = inject(GateEventService);
  public readonly photos = signal<ContainerPhoto[]>([]);
  public readonly photosState = signal<'idle' | 'loading' | 'done'>('idle');
  public readonly photoGroup = signal('All');
  public readonly photoIdx = signal(0);
  public readonly photoGroups = computed(() => {
    const all = this.photos();
    return ['All', ...new Set(all.map((p) => p.group))].map((name) => ({ name, count: name === 'All' ? all.length : all.filter((p) => p.group === name).length }));
  });
  public readonly shownPhotos = computed(() => (this.photoGroup() === 'All' ? this.photos() : this.photos().filter((p) => p.group === this.photoGroup())));
  public readonly photo = computed(() => this.shownPhotos()[this.photoIdx()] ?? this.shownPhotos()[0]);

  constructor() {
    const no = this.no().replace(/\s+/g, '').toUpperCase();
    inject(InventoryApiService).containers({ search: no, page: 1, pageSize: 10 }).subscribe({
      next: (r) => {
        // Newest stay of this container.
        const rows = rowsOf(r).map(toInventoryItem).filter((x) => x.containerNo.replace(/\s+/g, '').toUpperCase() === no);
        this.quick.set(rows.sort((a, b) => String(b.arrivalDate ?? '').localeCompare(String(a.arrivalDate ?? '')))[0]);
        this.quickLoading.set(false);
      },
      error: () => this.quickLoading.set(false),
    });
    // Only this container: no every-page load of the inventory (pageSize 200) or of the gate visits.
    this.visits$ = this.dwell.loadContainer(no);
    this.visits$.subscribe();
    effect(() => {
      const c = this.c();
      if (c) this.store.loadDetail(c);
    });
    effect(() => {
      if (this.tab() === 'Photos' && this.photosState() === 'idle' && this.c()) this.loadPhotos(this.c()!.containerNo);
    });
  }

  /** This container's gate visits (GET /gate/visits?containerNumber=&page=1&pageSize=10), loaded once. */
  private visits$: Observable<any[]> = of([]);
  /**
   * Photos: for each visit of this container, GET /gate/visits/{visitId} and its camera images (events[].images,
   * containers[].images). The visit list row's own images are used when that call fails; inventory API photos only
   * when the gate has none.
   */
  private loadPhotos(containerNo: string): void {
    this.photosState.set('loading');
    const idOf = (v: any) => String(v?.visitId ?? v?.VisitId ?? '');
    this.visits$
      .pipe(
        switchMap((listed) => {
          const ids = [...new Set(listed.map(idOf).filter(Boolean))];
          return ids.length ? forkJoin(ids.map((id) => this.gateApi.getVisitById(id).pipe(map((v) => [v, listed.find((l) => idOf(l) === id)])))) : of([]);
        }),
      )
      .subscribe({
        next: (pairs) => {
          const seen = new Set<string>();
          const gate = pairs.flatMap(([v, l]) => [...(v ? photosOfVisit(v, containerNo) : []), ...(l ? photosOfVisit(l, containerNo) : [])]).filter((p) => !seen.has(p.url) && !!seen.add(p.url));
          this.photos.set(gate.length ? gate : (untracked(() => this.store.photosFor(this.c()!)) ?? []));
          this.photosState.set('done');
        },
        error: () => this.photosState.set('done'),
      });
  }

  /** Fields the gate data does not carry: shown from sample values and tagged Demo. */
  public readonly demoLabels = new Set(['Max Gross', 'Payload', 'Manufacture Date']);

  public readonly summary = computed<[string, string][]>(() => {
    const c = this.c()!;
    return [['Shipping Line', c.line], ['Customer / CHA', c.customerName ?? '—'], ['Booking No.', c.bookingNo ?? '—'], ['BOE No.', c.blNumber ?? '—'], ['Gate In', this.gateInTime()], ['Dwell Days', `${c.daysInYard}`]];
  });
  public readonly info = computed<[string, string][]>(() => {
    const c = this.c()!;
    const p = this.profile();
    return [
      ['Container No.', c.containerNo], ['Size / Type', c.sizeType], ['ISO Code', c.isoCode ?? '—'], ['Seal No.', c.sealNo ?? '—'],
      ['Tare Weight', c.tareWeight ? (/^[\d.]+$/.test(c.tareWeight) ? `${Number(c.tareWeight).toLocaleString('en-US')} kg` : c.tareWeight) : '—'], ['Gate Location', c.gateLocation ?? '—'],
      ['Max Gross', `${p.maxGross.toLocaleString('en-US')} kg`], ['Payload', `${p.payload.toLocaleString('en-US')} kg`], ['Manufacture Date', p.manufactured],
      // Container Details (same as the Inventory list): — when the API has none
      ...(['Container Type', 'Movement', 'Special Handling'].map((l) => [l === 'Movement' ? 'Movement Category' : l, c.details?.find((d) => d.label === l)?.value || '—']) as [string, string][]),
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

  public preview(d: DocItem): void {
    if (d.remote) return this.store.openRemoteDoc(d, false);
    if (d.url) window.open(d.url, '_blank', 'noopener');
    else this.store.say(`Preview of ${d.file} is not available for sample documents.`);
  }

  public download(d: DocItem): void {
    if (d.remote) return this.store.openRemoteDoc(d, true);
    if (!d.url) return this.store.say(`${d.file} is a sample document: nothing to download.`);
    const a = document.createElement('a');
    a.href = d.url;
    a.download = d.file;
    a.click();
  }
}

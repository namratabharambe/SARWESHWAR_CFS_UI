import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ChaStore } from '../cha.store';
import { BadgeComponent } from './badge.component';
import { PlaceHoldComponent } from './place-hold.component';

const TABS = ['Overview', 'Movement', 'Documents', 'Requests', 'Charges', 'Photos', 'History'] as const;
const PHOTO_ICON: Record<string, string> = { Exterior: 'inventory_2', Interior: 'meeting_room', Damage: 'report_problem' };

/** Screens 4 and 13: Container Detail with live status timeline, and Photos & Condition Inspection. */
@Component({
  selector: 'app-cha-container-detail',
  imports: [RouterLink, BadgeComponent, PlaceHoldComponent],
  template: `
    @if (c(); as c) {
      <div class="hero">
        <a routerLink="/cha/containers" class="link" aria-label="Back to search"><span class="material-icons">arrow_back</span></a>
        <h1>{{ c.no }}</h1>
        <span class="chip">{{ c.direction }}</span><span class="chip">{{ c.size }}</span><span class="chip">{{ c.yard.includes('GATE') ? 'Gate' : 'In Yard' }}</span>
        <span class="chip" style="background:#e3f6ee;color:var(--sa-success)">{{ c.condition }}</span>
        <span style="flex:1"></span><cha-badge [label]="c.status" />
      </div>
      <div class="card hero" style="gap:10px 40px">
        @for (m of meta(); track m[0]) { <div class="meta"><small>{{ m[0] }}</small><strong>{{ m[1] }}</strong></div> }
      </div>

      <div class="tabs mt" role="tablist">
        @for (t of tabs; track t) { <button type="button" role="tab" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }
      </div>

      <div class="grid g32">
        <div>
          @switch (tab()) {
            @case ('Overview') {
              <div class="card"><h2>Container Details</h2>
                <dl class="kv">@for (d of details(); track d[0]) { <dt>{{ d[0] }}</dt><dd>{{ d[1] }}</dd> }</dl></div>
              @if (holdsHere().length) {
                <div class="card mt"><h2>Holds</h2>
                  <table class="tbl"><thead><tr><th>Type</th><th>Reason</th><th>Placed</th><th>Status</th></tr></thead><tbody>
                    @for (h of holdsHere(); track h.id) { <tr><td>{{ h.type }}</td><td>{{ h.reason }}</td><td>{{ h.date }}</td><td><cha-badge [label]="h.status" /></td></tr> }
                  </tbody></table></div>
              }
              @if (customs().length) { <div class="card mt"><h2>Customs</h2><dl class="kv">@for (d of customs(); track d[0]) { <dt>{{ d[0] }}</dt><dd>{{ d[1] }}</dd> }</dl></div> }
            }
            @case ('Movement') {
              <div class="card"><h2>Movement</h2><ul class="tl">@for (e of timeline(); track e.at + e.title) { <li><i>✓</i><div><strong>{{ e.title }}</strong><small>{{ e.at }}</small><p>{{ e.note }}</p></div></li> } @empty { <li>No movements recorded.</li> }</ul></div>
            }
            @case ('Documents') {
              <div class="card"><h2>Documents</h2><p>{{ uploaded() }} of {{ store.docs().length }} documents on file.</p>
                <p class="mt"><a class="btn btn--b" routerLink="/cha/documents">Open Document Checklist</a></p></div>
            }
            @case ('Requests') {
              <div class="card"><h2>Requests</h2>
                <table class="tbl"><thead><tr><th>Request No.</th><th>Type</th><th>Status</th></tr></thead><tbody>
                  @for (r of requests(); track r.id) { <tr><td><a [routerLink]="['/cha/requests', r.id]">{{ r.id }}</a></td><td>{{ r.type }}</td><td><cha-badge [label]="r.status" /></td></tr> }
                  @empty { <tr><td colspan="3" style="color:var(--sa-muted)">No requests for this container.</td></tr> }
                </tbody></table></div>
            }
            @case ('Charges') {
              <div class="card"><h2>Charges</h2><p>Outstanding: <strong>INR {{ store.unpaid().toLocaleString('en-IN') }}</strong></p>
                <p class="mt"><a class="btn btn--b" routerLink="/cha/payments">Go to Payments</a></p></div>
            }
            @case ('Photos') {
              <div class="card"><h2>Container Photos &amp; Condition Inspection</h2>
                <div class="tabs">@for (g of groups(); track g) { <button type="button" [class.on]="activeGroup() === g" (click)="group.set(g)">{{ g }} Photos</button> }</div>
                <div class="photos">
                  @for (p of photoList(); track p.name + p.at) {
                    <figure><button type="button" (click)="zoom(p.name)" [attr.aria-label]="'Enlarge ' + p.name">
                      @if (p.url) { <img class="ph" [src]="p.url" [alt]="p.name" style="width:100%;object-fit:cover" /> } @else { <div class="ph"><span class="material-icons-outlined">{{ icon(activeGroup()) }}</span></div> }</button>
                      <figcaption>{{ p.name }}<small>{{ p.at }}</small></figcaption></figure>
                  } @empty { <p>No photos available.</p> }
                </div></div>
            }
            @default {
              <div class="card"><h2>History</h2>
                <table class="tbl"><thead><tr><th>Date &amp; Time</th><th>User</th><th>Activity</th></tr></thead><tbody>
                  @for (h of history(); track h.when + h.what) { <tr><td>{{ h.when }}</td><td>{{ h.who }}</td><td>{{ h.what }}</td></tr> }
                  @empty { <tr><td colspan="3" style="color:var(--sa-muted)">No history recorded for this container.</td></tr> }
                </tbody></table></div>
            }
          }
        </div>

        <div class="grid" style="align-content:start">
          <div class="card"><h2>Live Status Timeline <a routerLink="/cha/audit">View All</a></h2>
            <ul class="tl">@for (e of timeline().slice(0, 4); track e.at + e.title) { <li><i>✓</i><div><strong>{{ e.title }}</strong><small>{{ e.at }}</small></div></li> }</ul></div>
          <div class="card"><h2>Quick Actions</h2>
            <div class="grid">
              <button type="button" class="btn btn--y btn--block" (click)="createRequest(c.no)">Create Request</button>
              <button type="button" class="btn btn--o btn--block" (click)="holdOpen.set(true)"><span class="material-icons-outlined">front_hand</span>Place Hold</button>
              @for (a of actions; track a[0]) { <button type="button" class="btn btn--o btn--block" (click)="quick(a[0])"><span class="material-icons-outlined">{{ a[1] }}</span>{{ a[0] }}</button> }
            </div></div>
        </div>
      </div>

      @if (holdOpen()) { <cha-place-hold [container]="c.no" (closed)="holdOpen.set(false)" /> }
    } @else {
      <div class="card"><h2>Container not found</h2><a routerLink="/cha/containers">Back to Container Search</a></div>
    }
  `,
})
export class ContainerDetailComponent {
  readonly store = inject(ChaStore);
  private readonly router = inject(Router);
  private readonly no = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('no') ?? '')), { initialValue: '' });
  readonly c = computed(() => this.store.container(this.no()));
  readonly tabs = TABS;
  readonly tab = signal<(typeof TABS)[number]>('Overview');
  readonly group = signal('');

  readonly holdOpen = signal(false);
  readonly timeline = computed(() => this.store.timelineFor(this.no()));
  readonly history = computed(() => this.store.historyFor(this.no()));
  readonly customs = computed(() => this.store.customsFor(this.no()));
  readonly holdsHere = computed(() => {
    const key = (s: string) => s.replace(/\s+/g, '').toUpperCase();
    return this.store.holds().filter((h) => key(h.container) === key(this.no()));
  });
  private readonly photoSets = computed(() => this.store.photosFor(this.no()));
  readonly groups = computed(() => Object.keys(this.photoSets()));
  readonly activeGroup = computed(() => (this.groups().includes(this.group()) ? this.group() : (this.groups()[0] ?? '')));
  readonly photoList = computed(() => this.photoSets()[this.activeGroup()] ?? []);
  readonly actions = [['Download Gate Pass', 'download'], ['View BOE', 'article'], ['View Documents', 'folder_open'], ['View Charges', 'receipt_long'], ['Track Live Location', 'place']];

  readonly uploaded = computed(() => this.store.docs().filter((d) => d.status === 'Uploaded').length);
  readonly requests = computed(() => this.store.requests().filter((r) => r.container === this.no()));
  readonly meta = computed(() => {
    const c = this.c();
    return c ? [['Vessel', c.vessel + ' ' + c.voyage], ['BOE No.', c.boe], ['IGM No.', c.igm], ['ETA', c.eta], ['Terminal', c.terminal], ['Yard Location', c.yard]] : [];
  });
  readonly details = computed(() => {
    const c = this.c();
    return c ? [['Container No.', c.no], ['Size / Type', c.size.replace(' Dry', '') + ' Dry'], ['ISO Code', c.iso], ['Gross Weight', c.weight], ['Commodity', c.commodity],
      ['Consignee', c.consignee], ['CHA', c.cha], ['Customs Station', c.customsStation], ['Current Location', c.location]] : [];
  });

  constructor() {
    effect(() => this.store.ensureDetail(this.no()));
  }

  icon = (g: string) => PHOTO_ICON[g] ?? 'photo_camera';

  createRequest(no: string): void { this.router.navigate(['/cha/requests/new'], { queryParams: { container: no } }); }

  quick(label: string): void {
    const to: Record<string, string> = { 'View Documents': '/cha/documents', 'View Charges': '/cha/payments' };
    if (to[label]) this.router.navigateByUrl(to[label]);
    else this.store.open({ kind: 'info', title: label, text: `${label} is available once the live integration is connected. This prototype uses sample data.`, primary: 'OK' });
  }

  zoom(name: string): void {
    this.store.open({ kind: 'info', title: name, text: `${this.no()} · 22 Apr 2024 10:32. Full-size viewer comes with the camera integration.`, primary: 'Close' });
  }
}

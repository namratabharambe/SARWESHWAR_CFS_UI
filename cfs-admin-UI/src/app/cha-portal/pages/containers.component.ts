import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Container } from '../cha.data';
import { ChaStore } from '../cha.store';
import { BadgeComponent } from './badge.component';

/** Screen 3: Container Search & Advanced Filters. `q` comes from the ?q= query param (top-bar search). */
@Component({
  selector: 'app-cha-containers',
  imports: [FormsModule, RouterLink, BadgeComponent],
  template: `
    <div class="title">
      <h1>Container Search</h1><span class="sp"></span>
      <button type="button" class="btn" [class.btn--b]="showSearch()" [class.btn--o]="!showSearch()" (click)="showSearch.set(!showSearch())"
        aria-label="Search by container or BOE number" [attr.aria-expanded]="showSearch()" title="Search"><span class="material-icons">search</span></button>
      <button type="button" class="btn" [class.btn--b]="showFilters()" [class.btn--o]="!showFilters()" (click)="showFilters.set(!showFilters())"
        aria-label="Filters" [attr.aria-expanded]="showFilters()" title="Filters"><span class="material-icons">filter_list</span>Filters@if (filterCount()) { <b class="chip" style="margin-left:4px">{{ filterCount() }}</b> }</button>
    </div>

    @if (showSearch()) {
      <div class="card" style="margin-bottom:14px">
        <div class="grid g3">
          <label class="field">Container No.<input [(ngModel)]="no" placeholder="Enter container number" (keydown.enter)="run()" autofocus /></label>
          <label class="field">BOE No.<input [(ngModel)]="boe" placeholder="Enter BOE number" (keydown.enter)="run()" /></label>
        </div>
        <div class="actions"><button type="button" class="btn btn--o" (click)="reset()">Reset</button><button type="button" class="btn btn--y" (click)="run()">Search</button></div>
      </div>
    }

    @if (showFilters()) {
      <div class="card" style="margin-bottom:14px">
        <div class="grid g3">
          <label class="field">Vessel / Voyage<select [(ngModel)]="vessel"><option value="">Select vessel</option>@for (v of vessels; track v) { <option>{{ v }}</option> }</select></label>
          <label class="field">Container Type<select [(ngModel)]="size"><option value="">All Types</option><option>20' Dry</option><option>40' HC</option><option>40' Dry</option></select></label>
          <label class="field">Status<select [(ngModel)]="status"><option value="">All Status</option>@for (s of statuses; track s) { <option>{{ s }}</option> }</select></label>
          <label class="field">Export / Import<select [(ngModel)]="dir"><option value="">All</option><option>Import</option><option>Export</option></select></label>
          <label class="field">Terminal / Yard<select [(ngModel)]="terminal"><option value="">All Terminals</option><option>Nhava Sheva CFS</option></select></label>
          <label class="field">Customs Hold<select [(ngModel)]="hold"><option value="">All</option><option value="y">On hold</option><option value="n">Not on hold</option></select></label>
        </div>
        <div class="actions"><button type="button" class="btn btn--o" (click)="reset()">Reset</button><button type="button" class="btn btn--y" (click)="run()">Apply Filters</button></div>
      </div>
    }

    <div class="card mt">
      <h2>Results ({{ rows().length }})</h2>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>Container No.</th><th>BOE No.</th><th>Type</th><th>Vessel</th><th>Status</th><th>Location</th><th></th></tr></thead>
          <tbody>
            @for (c of rows(); track c.no) {
              <tr><td><a [routerLink]="['/cha/containers', c.no]">{{ c.no }}</a></td><td>{{ c.boe }}</td><td>{{ c.size }}</td><td>{{ c.vessel }}</td>
                <td><cha-badge [label]="c.status" /></td><td>{{ c.location }}</td>
                <td><a class="btn btn--o btn--sm" [routerLink]="['/cha/containers', c.no]">View</a></td></tr>
            } @empty { <tr><td colspan="7" style="text-align:center;color:var(--sa-muted)">{{ store.loading() ? 'Loading containers…' : store.live() && !store.containers().length ? 'The API returned no containers for this account.' : 'No containers match these filters.' }}</td></tr> }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class ContainersComponent {
  readonly store = inject(ChaStore);
  private readonly q = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((p) => p.get('q') ?? '')), { initialValue: '' });
  readonly showSearch = signal(false);
  readonly showFilters = signal(false);
  readonly vessels = ['MAERSK VARNA', 'MSC AURORA'];
  readonly statuses = ['Released', 'Under Customs Hold', 'Exam Scheduled', 'In Yard', 'Gate In'];
  no = ''; boe = ''; vessel = ''; size = ''; status = ''; dir = ''; terminal = ''; hold = '';
  private readonly applied = signal<Record<string, string> | null>(null);

  readonly rows = computed<Container[]>(() => {
    const f = this.applied() ?? { no: this.q() };
    // Ignore case and spaces: gate data stores numbers like "MSCU 556123 4".
    const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();
    const has = (v: string, x: string) => !x || norm(v).includes(norm(x));
    return this.store.containers().filter((c) =>
      (has(c.no, f['no'] ?? '') || has(c.boe, f['no'] ?? '')) && has(c.boe, f['boe'] ?? '') && has(c.vessel, f['vessel'] ?? '') && has(c.size, f['size'] ?? '') &&
      has(c.status, f['status'] ?? '') && has(c.direction, f['dir'] ?? '') && has(c.terminal, f['terminal'] ?? '') &&
      (!f['hold'] || (f['hold'] === 'y') === (c.status === 'Under Customs Hold')));
  });

  /** How many advanced filters are set (shown on the Filters button). */
  filterCount(): number {
    return [this.vessel, this.size, this.status, this.dir, this.terminal, this.hold].filter(Boolean).length;
  }

  constructor() {
    // Arriving from the top-bar search: show the search panel with the text filled in.
    const q = this.q();
    if (q) { this.no = q; this.showSearch.set(true); }
  }

  run(): void {
    this.applied.set({ no: this.no, boe: this.boe, vessel: this.vessel, size: this.size, status: this.status, dir: this.dir, terminal: this.terminal, hold: this.hold });
  }

  reset(): void {
    this.no = this.boe = this.vessel = this.size = this.status = this.dir = this.terminal = this.hold = '';
    this.applied.set({});
  }
}

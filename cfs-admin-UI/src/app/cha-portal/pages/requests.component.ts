import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { apiMessage } from '../cha-api.service';
import { REQUEST_TYPES } from '../cha.data';
import { ChaStore } from '../cha.store';
import { BadgeComponent } from './badge.component';

const param = (key: string, query = false) => {
  const r = inject(ActivatedRoute);
  return toSignal((query ? r.queryParamMap : r.paramMap).pipe(map((p) => p.get(key) ?? '')), { initialValue: '' });
};

/** Screen 8: My Requests list. */
@Component({
  selector: 'app-cha-requests',
  imports: [FormsModule, RouterLink, BadgeComponent],
  template: `
    <div class="title"><h1>My Requests</h1><span class="sp"></span><a class="btn btn--y" routerLink="/cha/requests/new"><span class="material-icons">add</span>New Request</a></div>
    @if (store.requestsError(); as err) { <p class="card" role="alert" style="color:#92400e;background:#fef3d9;margin-bottom:12px">{{ err }}</p> }
    <div class="card">
      <div class="tabs">
        @for (t of tabs(); track t[0]) { <button type="button" [class.on]="status() === t[0]" (click)="status.set(t[0]); page.set(1)">{{ t[0] }} ({{ t[1] }})</button> }
      </div>
      <div class="toolbar">
        <input class="grow" [ngModel]="q()" (ngModelChange)="q.set($event); page.set(1)" placeholder="Search request no., container no..." aria-label="Search requests" />
        <select [ngModel]="type()" (ngModelChange)="type.set($event); page.set(1)" aria-label="Request type"><option value="">All Types</option>@for (t of types; track t.name) { <option>{{ t.name }}</option> }</select>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>Request No.</th><th>Container No.</th><th>Request Type</th><th>Request Date</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (r of pageRows(); track r.id) {
              <tr><td><a [routerLink]="['/cha/requests', r.id]">{{ r.id }}</a></td><td><a [routerLink]="['/cha/containers', r.container]">{{ r.container }}</a></td><td>{{ r.type }}</td><td>{{ r.date }}</td>
                <td><cha-badge [label]="r.status" /></td><td><a [routerLink]="['/cha/requests', r.id]">View</a></td></tr>
            } @empty { <tr><td colspan="6" style="text-align:center;color:var(--sa-muted)">No requests found.</td></tr> }
          </tbody>
        </table>
      </div>
      <div class="foot"><span>Showing {{ pageRows().length }} of {{ rows().length }} requests</span>
        <div class="pg"><button type="button" [disabled]="page() === 1" (click)="page.set(page() - 1)" aria-label="Previous page">‹</button>
          @for (p of pages(); track p) { <button type="button" [class.on]="p === page()" (click)="page.set(p)">{{ p }}</button> }
          <button type="button" [disabled]="page() >= pages().length" (click)="page.set(page() + 1)" aria-label="Next page">›</button></div></div>
    </div>
  `,
})
export class RequestsComponent {
  readonly store = inject(ChaStore);
  readonly types = REQUEST_TYPES;
  readonly q = signal('');
  readonly type = signal('');
  readonly status = signal('All');
  readonly page = signal(1);
  private readonly size = 5;

  readonly tabs = computed(() =>
    ['All', 'Pending', 'Approved', 'Rejected', 'In Progress', 'Cancelled'].map((s) => [s, this.store.countOf(s)] as const));
  readonly rows = computed(() => {
    const q = this.q().toLowerCase();
    return this.store.requests().filter((r) => (this.status() === 'All' || r.status === this.status()) && (!this.type() || r.type === this.type()) && (!q || (r.id + r.container).toLowerCase().includes(q)));
  });
  readonly pages = computed(() => Array.from({ length: Math.max(1, Math.ceil(this.rows().length / this.size)) }, (_, i) => i + 1));
  readonly pageRows = computed(() => this.rows().slice((this.page() - 1) * this.size, this.page() * this.size));
}

/** Screen 7: Create Request. */
@Component({
  selector: 'app-cha-request-new',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="title"><a routerLink="/cha/requests" class="link" aria-label="Back"><span class="material-icons">arrow_back</span></a><h1>Create Request</h1></div>
    <form class="card" (ngSubmit)="submit()" #f="ngForm">
      <h2>Select Request Type</h2>
      <div class="types" role="radiogroup" aria-label="Request type">
        @for (t of types; track t.name) {
          <button type="button" role="radio" [attr.aria-checked]="type() === t.name" [class.on]="type() === t.name" (click)="type.set(t.name)"><span class="material-icons-outlined">{{ t.icon }}</span>{{ t.name }}</button>
        }
      </div>
      <h2 class="mt">Request Details</h2>
      <div class="grid g3">
        <label class="field" [class.field--err]="tried() && !container">Container No.
          <select name="c" [(ngModel)]="container" (ngModelChange)="boe = store.container($event)?.boe ?? ''"><option value="">Select container</option>@for (c of store.containers(); track c.no) { <option>{{ c.no }}</option> }</select></label>
        <label class="field">BOE No.<input name="boe" [(ngModel)]="boe" readonly /></label>
        <label class="field">Request Date<input name="date" type="date" [(ngModel)]="date" required /></label>
        <label class="field">Preferred Slot (for Examination)
          <select name="slot" [(ngModel)]="slot">@for (s of slots; track s) { <option>{{ s }}</option> }</select></label>
      </div>
      <label class="field mt">Remarks (Optional)<textarea name="rem" [(ngModel)]="remarks" placeholder="Enter additional information"></textarea></label>
      @if (tried() && (!type() || !container)) { <p class="mt" role="alert" style="color:var(--sa-error)">Choose a request type and a container.</p> }
      <div class="actions"><a class="btn btn--o" routerLink="/cha/requests">Cancel</a><button type="submit" class="btn btn--y" [disabled]="busy()">Submit Request</button></div>
    </form>
  `,
})
export class RequestNewComponent {
  readonly store = inject(ChaStore);
  private readonly router = inject(Router);
  readonly types = REQUEST_TYPES;
  readonly slots = ['08:00 - 10:00', '10:00 - 12:00', '12:00 - 14:00', '14:00 - 16:00', '16:00 - 18:00'];
  readonly type = signal('Examination Request');
  readonly tried = signal(false);
  readonly busy = signal(false);
  container = param('container', true)();
  boe = this.store.container(this.container)?.boe ?? '';
  date = new Date().toISOString().slice(0, 10);
  slot = this.slots[1];
  remarks = '';

  submit(): void {
    this.tried.set(true);
    if (!this.type() || !this.container) return;
    if (this.busy()) return;
    this.busy.set(true);
    const d = new Date(this.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    this.store.submitRequest({ container: this.container, type: this.type(), date: d, boe: this.boe, slot: this.slot, remarks: this.remarks }).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.store.open({
          kind: 'success', title: 'Request Created Successfully', text: `Your request ${r.id} has been submitted successfully.`, primary: 'View Request',
          onPrimary: () => this.router.navigate(['/cha/requests', r.id]),
        });
      },
      error: (e) => { this.busy.set(false); this.store.open({ kind: 'error', title: 'Request Not Submitted', text: apiMessage(e), primary: 'OK' }); },
    });
  }
}

/** Screen 9: Request Detail & Approvals. */
@Component({
  selector: 'app-cha-request-detail',
  imports: [RouterLink, BadgeComponent],
  template: `
    @if (r(); as r) {
      <div class="title"><a routerLink="/cha/requests" class="link" aria-label="Back"><span class="material-icons">arrow_back</span></a>
        <h1>Request No. {{ r.id }}</h1><cha-badge [label]="r.status" /><span class="sp"></span>
        @if (r.status === 'Pending') { <button type="button" class="btn btn--o" (click)="cancel(r.id)">Cancel Request</button> }</div>
      <p style="color:var(--sa-muted);margin:-8px 0 14px">{{ r.type }}, {{ r.slot }}</p>
      <div class="tabs">@for (t of tabs; track t) { <button type="button" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }</div>
      <div class="grid g32">
        <div class="card">
          @switch (tab()) {
            @case ('Overview') {
              <dl class="kv"><dt>Container No.</dt><dd>{{ r.container }}</dd><dt>BOE No.</dt><dd>{{ r.boe }}</dd><dt>Request Type</dt><dd>{{ r.type }}</dd>
                <dt>Request Date</dt><dd>{{ r.date }}</dd><dt>Preferred Slot</dt><dd>{{ r.slot }}</dd><dt>Status</dt><dd><cha-badge [label]="r.status" /></dd>
                <dt>Approved By</dt><dd>{{ r.approvedBy || '—' }}</dd><dt>Remarks</dt><dd>{{ r.remarks || '—' }}</dd></dl>
            }
            @case ('Attachments') { <h2>Attachments (3)</h2><div class="tbl-wrap"><table class="tbl"><tbody>@for (a of files; track a) { <tr><td><span class="material-icons-outlined">description</span> {{ a }}</td></tr> }</tbody></table></div> }
            @default { <p>No {{ tab().toLowerCase() }} yet for this request.</p> }
          }
        </div>
        <div class="card"><h2>Timeline</h2>
          <ul class="tl">
            @for (e of steps(); track e[0]) { <li><i>✓</i><div><strong>{{ e[0] }}</strong><small>{{ e[1] }}</small></div></li> }
          </ul></div>
      </div>
    } @else { <div class="card"><h2>Request not found</h2><a routerLink="/cha/requests">Back to My Requests</a></div> }
  `,
})
export class RequestDetailComponent {
  readonly store = inject(ChaStore);
  private readonly id = param('id');
  readonly r = computed(() => this.store.request(this.id()));
  readonly tabs = ['Overview', 'Timeline', 'Documents', 'Comments', 'Approvals', 'Attachments'];
  readonly tab = signal('Overview');
  readonly files = ['BOE.pdf', 'Invoice.pdf', 'PackingList.pdf'];
  cancel(id: string): void {
    this.store.open({
      kind: 'confirm', title: 'Cancel Request', text: `Cancel request ${id}? This cannot be undone.`, primary: 'Cancel Request', secondary: 'Keep',
      onPrimary: () => this.store.cancelRequest(id).subscribe((err) => this.store.open(err
        ? { kind: 'error', title: 'Could Not Cancel', text: err, primary: 'OK' }
        : { kind: 'success', title: 'Request Cancelled', text: `Request ${id} has been cancelled.`, primary: 'OK' })),
    });
  }

  readonly steps = computed(() => {
    const r = this.r();
    if (!r) return [];
    const base = [['Request Submitted', `${r.date} 08:40 by CHA - Global Logistics`], ['Draft Created', `${r.date} 08:30`]];
    return r.status === 'Approved' || r.status === 'Completed'
      ? [['Approved by Customs Officer', `${r.date} 09:20`], ['Documents verified', `${r.date} 09:00`], ...base] : base;
  });
}

import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Doc, SLOTS, alertIcon, alertLink, alertTone } from '../cha.data';
import { ChaStore } from '../cha.store';
import { BadgeComponent } from './badge.component';
import { PlaceHoldComponent } from './place-hold.component';

const inr = (n: number) => 'INR ' + n.toLocaleString('en-IN');

/** Screen 5: Customs Hold Management. */
@Component({
  selector: 'app-cha-holds',
  imports: [FormsModule, RouterLink, BadgeComponent, PlaceHoldComponent],
  template: `
    <div class="title"><h1>Customs Hold Management</h1><span class="sp"></span>
      <button type="button" class="btn btn--y" (click)="placing.set(true)"><span class="material-icons">add</span>Place Hold</button></div>
    @if (placing()) { <cha-place-hold (closed)="placing.set(false)" /> }
    @if (store.holdsError(); as err) { <p class="card" role="alert" style="color:#92400e;background:#fef3d9;margin-bottom:12px">{{ err }}</p> }
    <div class="card">
      <div class="tabs">@for (t of tabs(); track t[0]) { <button type="button" [class.on]="type() === t[0]" (click)="type.set(t[0])">{{ t[0] }} ({{ t[1] }})</button> }</div>
      <div class="toolbar"><input class="grow" [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Search containers, BOE, DO..." aria-label="Search holds" /></div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>Container No.</th><th>BOE No.</th><th>Hold Type</th><th>Reason</th><th>Hold Date</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            @for (h of rows(); track h.id) {
              <tr><td><a [routerLink]="['/cha/containers', h.container]">{{ h.container }}</a></td><td>{{ h.boe }}</td><td>{{ h.type }}</td><td>{{ h.reason }}</td><td>{{ h.date }}</td>
                <td><cha-badge [label]="h.status" /></td>
                <td>@if (h.status === 'Active') { <button type="button" class="btn btn--o btn--sm" (click)="confirm(h.id)">{{ store.live() ? 'Release' : 'Request Release' }}</button> }</td></tr>
            } @empty { <tr><td colspan="7" style="text-align:center;color:var(--sa-muted)">No holds found.</td></tr> }
          </tbody>
        </table>
      </div>
      <div class="foot"><span>Showing {{ rows().length }} of {{ store.holds().length }} holds</span></div>
    </div>
  `,
})
export class HoldsComponent {
  readonly store = inject(ChaStore);
  readonly placing = signal(false);
  readonly q = signal('');
  readonly type = signal('All Holds');
  readonly tabs = computed(() =>
    ['All Holds', 'Customs Hold', 'Exam Hold', 'Document Hold', 'Payment Hold'].map((t) => [t, t === 'All Holds' ? this.store.holds().length : this.store.holds().filter((h) => h.type === t).length] as const));
  readonly rows = computed(() => {
    const q = this.q().toLowerCase();
    return this.store.holds().filter((h) => (this.type() === 'All Holds' || h.type === this.type()) && (!q || (h.container + h.boe).toLowerCase().includes(q)));
  });

  confirm(id: string): void {
    const h = this.store.holds().find((x) => x.id === id);
    if (!h) return;
    const text = this.store.live()
      ? `Release the hold on container ${h.container}? If someone else placed it, a release request is sent to site staff instead.`
      : `Are you sure you want to request release of hold for container ${h.container}?`;
    this.store.open({ kind: 'confirm', title: 'Confirm Hold Release', text, primary: 'Confirm', secondary: 'Cancel', onPrimary: () => this.store.releaseHold(h) });
  }
}

/** Screen 6: Document Checklist & Upload Center. */
@Component({
  selector: 'app-cha-documents',
  imports: [FormsModule, BadgeComponent],
  template: `
    <div class="title"><h1>Document Checklist &amp; Upload Center</h1></div>
    <div class="card">
      <div class="tabs">@for (t of tabs; track t) { <button type="button" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }</div>
      <div class="hero"><select [ngModel]="store.docNo()" (ngModelChange)="store.docContainer.set($event)" aria-label="Container" style="height:36px;border:1px solid var(--sa-border);border-radius:8px;padding:0 28px 0 10px;font-weight:700">@for (c of store.containers(); track c.no) { <option>{{ c.no }}</option> }</select><span class="chip">{{ box()?.direction }}</span><span class="chip">{{ box()?.boe }}</span><span style="flex:1"></span>
        <div style="min-width:220px"><small>{{ done() }}/{{ req() }} Documents · {{ pct() }}%</small><div class="prog" role="progressbar" [attr.aria-valuenow]="pct()" aria-valuemin="0" aria-valuemax="100"><i [style.width.%]="pct()"></i></div></div></div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>#</th><th>Document Name</th><th>Mandatory</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            @for (d of rows(); track d.name; let i = $index) {
              <tr><td>{{ i + 1 }}</td><td>{{ d.name }}</td><td [class.req]="d.mandatory">{{ d.mandatory ? 'Yes' : 'No' }}</td><td><cha-badge [label]="d.status" /></td>
                <td>@if (d.status === 'Pending') { <button type="button" class="btn btn--y btn--sm" (click)="upload(d)">Upload</button> }
                  @else if (d.status === 'Uploaded') { <button type="button" class="link" (click)="store.viewDoc(d)">View</button> }</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class DocumentsComponent {
  readonly store = inject(ChaStore);
  readonly tabs = ['Required Documents', 'Upload Documents', 'Download Documents'];
  readonly tab = signal(this.tabs[0]);
  readonly rows = computed(() => (this.tab() === 'Upload Documents' ? this.store.docs().filter((d) => d.status === 'Pending') : this.tab() === 'Download Documents' ? this.store.docs().filter((d) => d.status === 'Uploaded') : this.store.docs()));
  readonly req = computed(() => this.store.docs().length);
  readonly done = computed(() => this.store.docs().filter((d) => d.status === 'Uploaded').length);
  readonly pct = computed(() => Math.round((this.done() / this.req()) * 100));
  readonly box = computed(() => this.store.container(this.store.docNo()));

  /** Live session: pick a file and send it to the inventory API. Demo: just flips the row. */
  upload(d: Doc): void {
    if (!this.store.live()) return this.store.uploadDoc(d.name);
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = () => { const f = input.files?.[0]; if (f) this.store.uploadDocFile(d, f); };
    input.click();
  }
}

/** Screen 10: Appointment / Inspection Scheduling. */
@Component({
  selector: 'app-cha-appointments',
  imports: [FormsModule, BadgeComponent],
  template: `
    <div class="title"><h1>Appointment / Inspection Scheduling</h1></div>
    @if (store.live()) { <p class="card" role="status" style="color:#92400e;background:#fef3d9;margin-bottom:12px">Scheduling is not connected to a data source yet, so nothing is shown here.</p> }
    <div class="grid g23">
      <div class="card"><h2>Book a slot</h2>
        <div class="grid">
          <label class="field">Container<select [(ngModel)]="container">@for (c of store.containers(); track c.no) { <option>{{ c.no }}</option> }</select></label>
          <label class="field">Type<select [(ngModel)]="type"><option>Examination</option><option>Seal Check</option><option>Survey</option></select></label>
          <label class="field">Date<input type="date" [(ngModel)]="date" /></label>
        </div></div>
      <div class="card"><h2>Examination Slots</h2>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Time Slot</th><th>Available</th><th>Booked</th><th>Action</th></tr></thead>
          <tbody>@for (s of slots; track s.time) {
            <tr [class.slot-on]="picked() === s.time"><td>{{ s.time }}</td><td>{{ s.available }}</td><td>{{ s.booked }}</td>
              <td><button type="button" class="btn btn--sm" [class.btn--b]="picked() === s.time" [class.btn--o]="picked() !== s.time" (click)="pick(s.time)">{{ picked() === s.time ? 'Selected' : 'Book' }}</button></td></tr> }</tbody>
        </table></div></div>
    </div>
    <div class="card mt"><h2>My Scheduled Appointments</h2>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Date</th><th>Container No.</th><th>Type</th><th>Slot</th><th>Status</th></tr></thead>
        <tbody>@for (a of store.appointments(); track a.date + a.container + a.slot) { <tr><td>{{ a.date }}</td><td>{{ a.container }}</td><td>{{ a.type }}</td><td>{{ a.slot }}</td><td><cha-badge [label]="a.status" /></td></tr> }</tbody>
      </table></div>
      <div class="foot"><span>Showing {{ store.appointments().length }} of {{ store.appointments().length }}</span></div></div>
  `,
})
export class AppointmentsComponent {
  readonly store = inject(ChaStore);
  readonly slots = SLOTS;
  readonly picked = signal('');
  container = 'GESU1234567';
  type = 'Examination';
  date = new Date().toISOString().slice(0, 10);

  pick(time: string): void {
    this.picked.set(time);
    this.store.book(time, this.container, this.type, new Date(this.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));
  }
}

/** Screen 11: Charges, Invoices & Online Payment. */
@Component({
  selector: 'app-cha-payments',
  imports: [FormsModule, BadgeComponent],
  template: `
    <div class="title"><h1>Charges, Invoices &amp; Online Payment</h1></div>
    @if (store.live()) { <p class="card" role="status" style="color:#92400e;background:#fef3d9;margin-bottom:12px">Billing is not connected to a data source yet, so nothing is shown here.</p> }
    <div class="card">
      <div class="tabs">@for (t of tabs; track t) { <button type="button" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }</div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th></th><th>Description</th><th class="num">Amount (INR)</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          @for (c of rows(); track c.desc) {
            <tr><td>@if (c.status === 'Unpaid') { <input type="checkbox" [checked]="sel().has(c.desc)" (change)="toggle(c.desc)" [attr.aria-label]="'Select ' + c.desc" /> }</td>
              <td>{{ c.desc }}</td><td class="num">{{ c.amount.toLocaleString('en-IN') }}.00</td><td><cha-badge [label]="c.status" /></td>
              <td>@if (c.status === 'Unpaid') { <button type="button" class="btn btn--y btn--sm" (click)="pay([c.desc])">Pay Now</button> } @else { <button type="button" class="link" (click)="receipt(c.desc)">View Receipt</button> }</td></tr>
          }
          <tr><td></td><td><strong>Total</strong></td><td class="num"><strong>{{ store.dueTotal().toLocaleString('en-IN') }}.00</strong></td><td colspan="2"></td></tr>
        </tbody></table></div>
    </div>
    <div class="card mt"><h2>Make Payment</h2>
      <div class="grid g3">
        <label class="field">Amount (INR)<input [value]="selTotal()" readonly aria-label="Amount" /></label>
        <label class="field">Payment Method<select [(ngModel)]="method"><option>Credit Card</option><option>Net Banking</option><option>UPI</option></select></label>
        <div style="display:flex;align-items:flex-end"><button type="button" class="btn btn--y btn--block" [disabled]="!sel().size" (click)="pay([...sel()])">Pay Now</button></div>
      </div></div>
  `,
})
export class PaymentsComponent {
  readonly store = inject(ChaStore);
  readonly tabs = ['Container Charges', 'Invoices', 'Payment History'];
  readonly tab = signal(this.tabs[0]);
  readonly sel = signal(new Set<string>());
  method = 'Credit Card';
  readonly rows = computed(() => (this.tab() === 'Payment History' ? this.store.charges().filter((c) => c.status === 'Paid') : this.store.charges()));
  readonly selTotal = computed(() => inr(this.store.charges().filter((c) => this.sel().has(c.desc)).reduce((s, c) => s + c.amount, 0)));

  toggle(d: string): void {
    this.sel.update((s) => { const n = new Set(s); n.has(d) ? n.delete(d) : n.add(d); return n; });
  }

  pay(ids: string[]): void {
    const ref = this.store.pay(ids);
    this.sel.set(new Set());
    this.store.open({ kind: 'success', title: 'Payment Successful', text: `Payment of ${ref} has been completed.`, primary: 'View Receipt', onPrimary: () => this.receipt(ref) });
  }

  receipt(what: string): void { this.store.open({ kind: 'info', title: 'Receipt', text: `${what} — receipt download is available once the payment gateway is connected.`, primary: 'Close' }); }
}

/** Screen 12: Alert Center / Notifications. */
@Component({
  selector: 'app-cha-alerts',
  imports: [RouterLink],
  template: `
    <div class="title"><h1>Alerts &amp; Notifications</h1><span class="sp"></span><button type="button" class="btn btn--o" (click)="store.readAll()">Mark all as read</button></div>
    @if (store.live()) { <p class="card" role="status" style="color:#92400e;background:#fef3d9;margin-bottom:12px">The alert feed is not connected to a data source yet, so nothing is shown here.</p> }
    <div class="card">
      <div class="tabs">@for (t of tabs(); track t[0]) { <button type="button" [class.on]="f() === t[0]" (click)="f.set(t[0])">{{ t[0] }} ({{ t[1] }})</button> }</div>
      @for (a of rows(); track a.id) {
        <div class="alert-row" [class.unread]="!a.read">
          <i [class]="tone(a.sev)"><span class="material-icons-outlined">{{ icon(a.type) }}</span></i>
          <p>{{ a.title }}<small>{{ a.msg }}</small></p><small style="color:var(--sa-muted)">{{ a.time }}</small>
          <a class="btn btn--o btn--sm" [routerLink]="link(a.type)" (click)="store.readAlert(a.id)">View</a>
        </div>
      } @empty { <p>Nothing here.</p> }
      <div class="foot"><span>Showing {{ rows().length }} of {{ store.alerts().length }} notifications</span></div>
    </div>
  `,
})
export class AlertsComponent {
  readonly store = inject(ChaStore);
  readonly f = signal('All');
  readonly tabs = computed(() => {
    const a = this.store.alerts();
    return [['All', a.length], ['Unread', a.filter((x) => !x.read).length], ['Critical', a.filter((x) => x.sev === 'Critical').length], ['Info', a.filter((x) => x.sev === 'Info').length]] as const;
  });
  readonly rows = computed(() => this.store.alerts().filter((a) => this.f() === 'All' || (this.f() === 'Unread' ? !a.read : a.sev === this.f())));
  tone = alertTone;
  icon = alertIcon;
  link = alertLink;
}

/** Screen 14: Audit Trail / Activity History (the Administration entry). */
@Component({
  selector: 'app-cha-audit',
  imports: [FormsModule],
  template: `
    <div class="title"><h1>Audit Trail / Activity History</h1></div>
    <div class="card">
      <div class="toolbar"><input class="grow" [ngModel]="q()" (ngModelChange)="q.set($event); page.set(1)" placeholder="Search activity, user, reference..." aria-label="Search activity" /></div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Date &amp; Time</th><th>User</th><th>Activity</th><th>Details</th></tr></thead>
        <tbody>@for (a of pageRows(); track a.at + a.details + a.action) { <tr><td>{{ a.at }}</td><td>{{ a.user }}</td><td>{{ a.action }}</td><td>{{ a.details }}</td></tr> }
          @empty { <tr><td colspan="4" style="text-align:center;color:var(--sa-muted)">No activity found.</td></tr> }</tbody>
      </table></div>
      <div class="foot"><span>Showing {{ pageRows().length }} of {{ rows().length }} records</span>
        <div class="pg"><button type="button" [disabled]="page() === 1" (click)="page.set(page() - 1)" aria-label="Previous page">‹</button><button type="button" class="on">{{ page() }}</button>
          <button type="button" [disabled]="page() >= last()" (click)="page.set(page() + 1)" aria-label="Next page">›</button></div></div>
    </div>
  `,
})
export class AuditComponent {
  private readonly store = inject(ChaStore);
  readonly q = signal('');
  readonly page = signal(1);
  private readonly size = 8;
  readonly rows = computed(() => { const q = this.q().toLowerCase(); return this.store.audit().filter((a) => !q || (a.user + a.action + a.details).toLowerCase().includes(q)); });
  readonly last = computed(() => Math.max(1, Math.ceil(this.rows().length / this.size)));
  readonly pageRows = computed(() => this.rows().slice((this.page() - 1) * this.size, this.page() * this.size));
}

/** Reports is in the nav on the board but has no screen of its own yet. */
@Component({
  selector: 'app-cha-reports',
  template: `<div class="title"><h1>Reports</h1></div><div class="card"><p>Reports are not part of this release. Dwell, clearance and payment reports will appear here.</p></div>`,
})
export class ReportsComponent {}

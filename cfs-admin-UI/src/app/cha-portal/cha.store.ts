import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from 'core/auth/auth.service';
import { InventoryStoreService } from '../features/inventory/inventory-store.service';
import { InventoryService } from '../shared/services/inventory.service';
import { pick, rowsOf } from '../shared/services/inventory-api.service';
import { ChaApiService, apiMessage } from './cha-api.service';
import { CHA_DEMO, ChaSession } from './cha-session.service';
import { ContainerInventoryItem } from '../shared/types/inventory/inventory.interface';
import { DateRangeValue, presetRange } from '../shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ToastService } from '../super-admin/shared/toast.service';
import {
  ALERTS, APPOINTMENTS, AUDIT, Alert, Appointment, AuditEntry, CHARGES, CONTAINERS, Charge, ChaRequest, Container, DOCS, Doc, HOLDS, Hold,
  PHOTOS, REQUESTS, TIMELINE, TimelineEvent,
} from './cha.data';

export { CHA_DEMO } from './cha-session.service';

export interface Popup {
  kind: 'success' | 'warning' | 'error' | 'info' | 'confirm';
  title: string;
  text: string;
  primary: string;
  secondary?: string;
  onPrimary?: () => void;
}
export interface Photo { name: string; at: string; url?: string }

const text = (r: any, ...k: string[]) => String(pick(r, ...k) ?? '');
const shortDate = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
/** One /cha/requests row as the portal shows it. */
const toRequest = (r: any): ChaRequest => ({
  id: text(r, 'number', 'id'), container: text(r, 'containerNo'), type: text(r, 'type', 'requestType'), date: shortDate(pick(r, 'requestDate', 'createdAt')),
  status: text(r, 'status'), boe: text(r, 'boeNo'), slot: text(r, 'preferredSlot'), remarks: text(r, 'remarks'), approvedBy: text(r, 'reviewedBy'),
  at: text(r, 'requestDate', 'createdAt'),
});

/** "12 mins ago" style text for an ISO time. */
export const ago = (iso?: string): string => {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (isNaN(t)) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};

const H = 3_600_000;
const D = 24 * H;
/**
 * Chart buckets for a range: hourly up to 2 days, otherwise daily (wider than a day once there would be more than 62 bars).
 * Labels are "HH:mm" or "dd Mon".
 */
export const rangeBuckets = (r: { start: number; end: number }) => {
  const span = Math.max(H, r.end - r.start);
  const size = span <= 2 * D ? H : D * Math.max(1, Math.ceil(span / D / 62));
  const starts = Array.from({ length: Math.ceil(span / size) }, (_, k) => r.start + k * size);
  const hourly = size === H;
  const labels = starts.map((t) => (hourly
    ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })));
  return { size, starts, labels, hourly };
};

const boxKey = (no: string) => no.replace(/\s+/g, '').toUpperCase();
/** One /inventory/holds row as the portal shows it. */
const toHold = (r: any, boe: string): Hold => ({
  id: text(r, 'id'), ref: text(r, 'ref'), container: text(r, 'containerNo'), boe, type: text(r, 'type'), reason: text(r, 'reason'),
  date: shortDate(pick(r, 'createdOn', 'createdAt')), status: /release/i.test(text(r, 'status')) ? 'Resolved' : 'Active',
  at: text(r, 'createdOn', 'createdAt'),
});
const dash = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : String(v));

/** One inventory API container as the CHA screens show it. Fields the API does not carry (vessel, IGM, ETA...) show "—". */
const toContainer = (i: ContainerInventoryItem): Container => ({
  no: i.containerNo,
  size: i.sizeType,
  type: /reefer/i.test(i.sizeType) ? 'Reefer' : 'Dry',
  iso: dash(i.isoCode),
  weight: i.grossWeightKg ? i.grossWeightKg.toLocaleString('en-IN') + ' Kgs' : '—',
  commodity: dash(i.cargoDescription),
  consignee: dash(i.customerName),
  cha: '—',
  customsStation: '—',
  location: [i.block, i.row, i.bay].filter((x) => x && x !== '-').join(' / ') || dash(i.gateLocation),
  vessel: '—',
  voyage: '',
  boe: dash(i.blNumber),
  igm: '—',
  eta: i.arrivalDate ? shortDate(i.arrivalDate) || dash(i.arrivalDate) : '—',
  terminal: dash(i.gateLocation),
  yard: [i.block, i.row, i.bay].filter((x) => x && x !== '-').join('-') || '—',
  direction: i.cargoType === 'Export' ? 'Export' : 'Import',
  status: i.yardStatus === 'Hold' ? 'Under Customs Hold' : i.yardStatus === 'Gate Out' || i.yardStatus === 'Ready Out' ? 'Released' : 'In Yard',
  condition: i.hasWarning ? (i.warningText ?? 'Damage reported') : 'Good Condition',
});

/**
 * In-memory state + actions for the whole portal. Every action also appends to the audit trail.
 * A real CFS session (`live`) reads containers, holds, documents, movements, photos and audit from the existing inventory
 * API; the demo account keeps using the sample data. Requests, appointments, charges and alerts have no API yet.
 */
@Injectable({ providedIn: 'root' })
export class ChaStore {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly inv = inject(InventoryService);
  private readonly invStore = inject(InventoryStoreService);
  private readonly chaApi = inject(ChaApiService);

  private readonly session = inject(ChaSession);
  /** True for a real CFS login: data comes from the API instead of the samples. */
  readonly live = computed(() => this.auth.authenticated());

  private readonly items = computed(() => this.inv.containers());
  readonly loading = computed(() => this.live() && this.inv.isLoading());

  private readonly mockHolds = signal<Hold[]>(HOLDS);
  private readonly mockDocs = signal<Doc[]>(DOCS);
  private readonly apiHolds = signal<any[]>([]);
  /** Set when the holds service could not be reached; the Holds screen shows it instead of an empty list. */
  readonly holdsError = signal('');
  readonly holds = computed<Hold[]>(() =>
    this.live()
      ? this.apiHolds().map((r) => toHold(r, dash(this.items().find((i) => boxKey(i.containerNo) === boxKey(text(r, 'containerNo')))?.blNumber)))
      : this.mockHolds());
  /** Containers with at least one active hold. */
  private readonly heldNos = computed(() => new Set(this.holds().filter((h) => h.status === 'Active').map((h) => boxKey(h.container))));

  /** Live: the inventory list with hold status taken from the holds service. Demo: the board's samples. */
  readonly containers = computed<Container[]>(() =>
    this.live()
      ? this.items().map((i) => { const c = toContainer(i); return this.heldNos().has(boxKey(c.no)) ? { ...c, status: 'Under Customs Hold' as const } : c; })
      : CONTAINERS);

  /** Container whose checklist the Documents screen shows (defaults to the first one). */
  readonly docContainer = signal('');
  readonly docNo = computed(() => this.docContainer() || this.containers()[0]?.no || '');
  readonly docs = computed<Doc[]>(() => {
    if (!this.live()) return this.mockDocs();
    const item = this.item(this.docNo());
    const have = item ? this.invStore.liveDocsFor(item) : [];
    return DOCS.map((d) => ({
      ...d,
      status: have.some((x) => d.keys.some((k) => `${x.type} ${x.file}`.toLowerCase().includes(k))) ? 'Uploaded' : d.required ? 'Pending' : 'Not Required',
    }));
  });

  readonly requests = signal<ChaRequest[]>(REQUESTS);
  /** Set when the live requests service could not be reached; the screen shows it instead of an empty list. */
  readonly requestsError = signal('');
  private readonly statusCounts = signal<Record<string, number> | null>(null);
  readonly charges = signal<Charge[]>(CHARGES);
  readonly alerts = signal<Alert[]>(ALERTS);
  readonly appointments = signal<Appointment[]>(APPOINTMENTS);
  readonly audit = signal<AuditEntry[]>(AUDIT);
  readonly popup = signal<Popup | null>(null);

  readonly unread = computed(() => this.alerts().filter((a) => !a.read).length);
  readonly activeHolds = computed(() => this.holds().filter((h) => h.status === 'Active').length);
  readonly dueTotal = computed(() => this.charges().reduce((s, c) => s + c.amount, 0));
  readonly unpaid = computed(() => this.charges().filter((c) => c.status === 'Unpaid').reduce((s, c) => s + c.amount, 0));
  /** The dashboard's date filter (date and time range). Defaults to the last 24 hours, as on the board. */
  readonly dashRange = signal<DateRangeValue>(presetRange('Last 24 Hours'));
  private inRange(iso?: string): boolean {
    const t = iso ? new Date(iso).getTime() : NaN;
    const r = this.dashRange();
    return t >= r.start && t < r.end;
  }
  /** Containers that arrived inside the selected range. */
  private readonly rangeItems = computed(() => this.items().filter((c) => this.inRange(c.arrivalDate)));

  /** Live dashboard figures for the selected range. Holds count when placed in the range and still active. */
  readonly liveStats = computed(() => {
    const list = this.rangeItems();
    const gone = (c: ContainerInventoryItem) => c.yardStatus === 'Gate Out' || c.yardStatus === 'Ready Out';
    return {
      total: list.length,
      held: new Set(this.holds().filter((h) => h.status === 'Active' && this.inRange(h.at)).map((h) => boxKey(h.container))).size,
      overstay: list.filter((c) => !gone(c) && c.daysInYard > 7).length,
      released: list.filter(gone).length,
    };
  });

  /** Live requests raised in the selected range, in one status (or "All"). Counted from the loaded list (first 100). */
  rangeRequestCount(status: string): number {
    return this.requests().filter((r) => this.inRange(r.at) && (status === 'All' || r.status === status)).length;
  }

  /** Gate-in arrivals per bucket of the selected range (see rangeBuckets). Raw counts; the chart scales them. */
  readonly liveMovement = computed(() => {
    const r = this.dashRange();
    const b = rangeBuckets(r);
    const n = Array<number>(b.starts.length).fill(0);
    for (const c of this.rangeItems()) n[Math.min(n.length - 1, Math.floor((new Date(c.arrivalDate!).getTime() - r.start) / b.size))]++;
    return { hours: b.labels, series: [{ k: 'Gate In', c: '#0069bc', v: n }] };
  });

  /** Actions the portal user took this session (newest first): the sample audit rows are not included. */
  readonly sessionLog = computed(() => (this.live() ? this.audit() : this.audit().slice(0, Math.max(0, this.audit().length - AUDIT.length))));

  /** Newest gate movements inside the selected range, for the dashboard's activity list. */
  readonly liveActivity = computed(() =>
    this.rangeItems().slice(0, 10).map((c) => ({
      icon: c.lastAction === 'Gated Out' ? 'logout' : 'login',
      tone: c.lastAction === 'Gated Out' ? 'success' : 'info',
      text: `Container ${c.containerNo} ${c.lastAction === 'Gated Out' ? 'gated out' : 'gated in'}`,
      when: ago(c.arrivalDate),
    })));

  constructor() {
    // Per-container detail (holds, documents, movements, photos, audit) is fetched once per container by the inventory store.
    effect(() => {
      if (!this.live()) return;
      untracked(() => {
        this.reloadRequests();
        this.reloadHolds();
        // The inventory list loads once when its service is created; make sure a real session actually has it.
        if (!this.inv.isLoading() && !this.inv.containers().length) this.inv.loadLiveGateData('ALL');
        // Alerts, appointments, charges and the audit list have no API yet: never show made-up rows on a live session.
        this.alerts.set([]);
        this.appointments.set([]);
        this.charges.set([]);
        this.audit.set([]);
      });
    });
    effect(() => {
      if (!this.live()) return;
      const doc = this.item(this.docNo());
      if (doc) this.invStore.loadDetail(doc);
    });
  }

  /** Requests in a status (or "All"): the server's counts on a live session, the loaded list otherwise. */
  countOf(status: string): number {
    const c = this.statusCounts();
    if (this.live() && c) return c[status] ?? 0;
    return status === 'All' ? this.requests().length : this.requests().filter((r) => r.status === status).length;
  }

  reloadHolds(): void {
    this.holdsError.set('');
    this.chaApi.holds({ pageSize: 200 }).subscribe({
      next: (res) => this.apiHolds.set(rowsOf(res)),
      error: (e) => { this.apiHolds.set([]); this.holdsError.set(apiMessage(e)); },
    });
  }

  reloadRequests(): void {
    this.requestsError.set('');
    this.chaApi.list({ pageSize: 100 }).subscribe({
      next: (res) => this.requests.set(rowsOf(res).map(toRequest)),
      error: (e) => { this.requests.set([]); this.requestsError.set(apiMessage(e)); },
    });
    this.chaApi.summary().pipe(catchError(() => of(null))).subscribe((c) => this.statusCounts.set(c));
  }

  /** Saves a request: to the API on a live session, in memory for the demo. */
  submitRequest(r: Omit<ChaRequest, 'id' | 'status' | 'approvedBy'>): Observable<ChaRequest> {
    if (!this.live()) return of(this.createRequest(r));
    return this.chaApi.create({ containerNo: r.container, boeNo: r.boe || undefined, requestType: r.type, preferredSlot: r.slot || undefined, remarks: r.remarks || undefined }).pipe(
      map(toRequest),
      tap((created) => { this.requests.update((l) => [created, ...l]); this.reloadRequests(); }),
    );
  }

  private requestRelease(h: Hold): void {
    this.submitRequest({
      container: h.container, type: 'Hold Release', date: shortDate(new Date()), boe: h.boe === '—' ? '' : h.boe, slot: '',
      remarks: `Release of ${h.type} ${h.ref ?? ''}: ${h.reason}`.replace(/\s+/g, ' ').trim(),
    }).subscribe({
      next: (r) => { this.log('Hold release requested', `${h.container} · ${r.id}`); this.toast.show(`Not your hold, so a release was requested (${r.id})`); },
      error: (e) => this.toast.show(apiMessage(e), 'error'),
    });
  }

  /** Cancels a pending request. Resolves with an error message, or '' on success. */
  cancelRequest(id: string): Observable<string> {
    const mark = () => this.requests.update((l) => l.map((x) => (x.id === id ? { ...x, status: 'Cancelled' } : x)));
    if (!this.live()) { mark(); this.log('Request cancelled', id); return of(''); }
    return this.chaApi.cancel(id).pipe(tap(() => { mark(); this.reloadRequests(); }), map(() => ''), catchError((e) => of(apiMessage(e))));
  }

  private item(no: string): ContainerInventoryItem | undefined {
    const n = no.replace(/\s+/g, '').toUpperCase();
    return this.items().find((c) => c.containerNo.replace(/\s+/g, '').toUpperCase() === n);
  }

  /** Call from a container screen so its detail is loaded. */
  ensureDetail(no: string): void {
    const i = this.live() ? this.item(no) : undefined;
    if (i) this.invStore.loadDetail(i);
  }

  timelineFor(no: string): TimelineEvent[] {
    if (!this.live()) return TIMELINE;
    const i = this.item(no);
    return (i ? this.invStore.movesFor(i) : null)?.map((m) => ({ at: m.at, title: `Moved ${m.from} → ${m.to}`, note: m.reason !== '—' ? m.reason : m.operator })) ?? [];
  }

  photosFor(no: string): Record<string, Photo[]> {
    if (!this.live()) return Object.fromEntries(Object.entries(PHOTOS).map(([g, l]) => [g, l.map((name) => ({ name, at: '22 Apr 2024 10:32' }))]));
    const i = this.item(no);
    const out: Record<string, Photo[]> = {};
    for (const p of (i ? this.invStore.photosFor(i) : null) ?? []) (out[p.group] ??= []).push({ name: p.label, at: p.at, url: p.url });
    return out;
  }

  historyFor(no: string): { when: string; who: string; what: string }[] {
    const i = this.live() ? this.item(no) : undefined;
    return (i ? this.invStore.auditFor(i) : null) ?? [];
  }

  customsFor(no: string): [string, string][] {
    const i = this.live() ? this.item(no) : undefined;
    return (i ? this.invStore.customsFor(i) : null) ?? [];
  }

  logout(): void {
    this.session.logout();
    if (this.live()) this.auth.logout();
  }

  container(no: string) {
    const n = no.replace(/\s+/g, '').toUpperCase();
    return this.containers().find((c) => c.no.replace(/\s+/g, '').toUpperCase() === n);
  }
  request(id: string) { return this.requests().find((r) => r.id === id); }

  createRequest(r: Omit<ChaRequest, 'id' | 'status' | 'approvedBy'>): ChaRequest {
    const id = 'REQ' + String(3242 + this.requests().length - 7).padStart(7, '0');
    const req: ChaRequest = { ...r, id, status: 'Pending', approvedBy: '' };
    this.requests.update((l) => [req, ...l]);
    this.log('Request submitted', id);
    return req;
  }

  /** Places a hold. Resolves with an error message, or '' on success. */
  placeHold(container: string, type: string, reason: string, remarks: string): Observable<string> {
    const done = () => { this.log('Hold placed', `${container} · ${type}`); this.toast.show(`${type} placed on ${container}`); };
    if (!this.live()) {
      const n = this.mockHolds().length + 1;
      this.mockHolds.update((l) => [{ id: 'H' + (100 + n), ref: `HOLD-DEMO-${n}`, container, boe: this.container(container)?.boe ?? '—', type, reason, date: shortDate(new Date()), status: 'Active' }, ...l]);
      done();
      return of('');
    }
    return this.chaApi.placeHold(container, { type, reason, remarks: remarks || undefined }).pipe(
      tap(() => { this.reloadHolds(); done(); }), map(() => ''), catchError((e) => of(apiMessage(e))));
  }

  /**
   * Releases a hold. Live: the API lets the person who placed it (or site staff) release it; for anyone else (403) a Hold Release
   * request is raised for staff instead. The demo flips the hold directly.
   */
  releaseHold(h: Hold): void {
    if (this.live()) {
      this.chaApi.releaseHold(h.id).subscribe({
        next: () => { this.reloadHolds(); this.log('Hold released', h.container); this.toast.show(`Hold released on ${h.container}`); },
        error: (e) => (e?.status === 403 ? this.requestRelease(h) : this.toast.show(apiMessage(e), 'error')),
      });
      return;
    }
    this.mockHolds.update((l) => l.map((x) => (x.id === h.id ? { ...x, status: 'Resolved' } : x)));
    this.log('Hold release requested', h.container);
    this.toast.show(`Hold release requested for ${h.container}`);
  }

  /** Demo uploads only flip the checklist row; on a live session use uploadDocFile. */
  uploadDoc(name: string): void {
    this.mockDocs.update((l) => l.map((d) => (d.name === name ? { ...d, status: 'Uploaded' } : d)));
    this.log('Document uploaded', name);
    this.toast.show(`${name} uploaded`);
  }

  uploadDocFile(d: Doc, file: File): void {
    const item = this.item(this.docNo());
    if (!item) return;
    this.invStore.addDoc(item, d.uploadType, file);
    this.log('Document uploaded', `${d.name} · ${file.name}`);
    this.toast.show(`${d.name} uploaded`);
  }

  /** Opens an uploaded document: real file on a live session, a notice for the demo. */
  viewDoc(d: Doc): void {
    const item = this.live() ? this.item(this.docNo()) : undefined;
    const doc = item && this.invStore.liveDocsFor(item).find((x) => d.keys.some((k) => `${x.type} ${x.file}`.toLowerCase().includes(k)));
    if (doc?.remote) this.invStore.openRemoteDoc(doc, false);
    else if (doc?.url) window.open(doc.url, '_blank', 'noopener');
    else this.open({ kind: 'info', title: d.name, text: 'Document preview is available once the document service is connected.', primary: 'Close' });
  }

  book(slot: string, container: string, type: string, date: string): void {
    this.appointments.update((l) => [{ date, container, type, slot, status: 'Scheduled' }, ...l]);
    this.log('Appointment booked', `${container} ${slot}`);
    this.toast.show(`Slot ${slot} booked`);
  }

  pay(ids: string[]): string {
    const paid = this.charges().filter((c) => ids.includes(c.desc));
    this.charges.update((l) => l.map((c) => (ids.includes(c.desc) ? { ...c, status: 'Paid' } : c)));
    const ref = 'INV-2024-' + (458 + this.audit().length);
    this.log('Payment received', ref);
    return ref + ' · INR ' + paid.reduce((s, c) => s + c.amount, 0).toLocaleString('en-IN');
  }

  readAlert(id: number): void {
    this.alerts.update((l) => l.map((a) => (a.id === id ? { ...a, read: true } : a)));
  }
  readAll(): void { this.alerts.update((l) => l.map((a) => ({ ...a, read: true }))); }

  open(p: Popup): void { this.popup.set(p); }
  closePopup(): void { this.popup.set(null); }

  private log(action: string, details: string): void {
    const at = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    this.audit.update((l) => [{ at, user: CHA_DEMO.name, action, details }, ...l]);
  }
}

/** Demo account or a real CFS session. The login page sends demo users here; real users open /cha directly. */
export const chaGuard: CanActivateFn = () =>
  inject(ChaSession).demoLoggedIn() || inject(AuthService).authenticated() ? true : inject(Router).createUrlTree(['/login']);

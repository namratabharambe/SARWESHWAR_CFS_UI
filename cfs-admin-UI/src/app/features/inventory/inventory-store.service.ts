import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LocalizationService } from 'core/services/localization.service';
import { catchError, forkJoin, Observable, of } from 'rxjs';
import { InventoryApiService, pick, rowsOf } from 'shared/services/inventory-api.service';
import { InventoryService } from 'shared/services/inventory.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { AdvancedQuery, fmtDateTime, NO_QUICK, QuickFilters } from 'shared/types/inventory/inventory-view';
import { CustomsHold, CustomsHoldService, holdError, toCustomsHold } from '../customs/customs-hold.service';
import { DocItem, Hold, seedDocs, seedHolds } from './inventory-detail.data';

/** A hold from the hold API, as the inventory screens show it. */
const fromRegister = (h: CustomsHold): Hold => ({
  id: h.id,
  ref: h.ref,
  type: h.type,
  reason: h.reason,
  remarks: h.notes || undefined,
  material: h.material || undefined,
  createdBy: h.createdBy,
  createdOn: fmtDateTime(h.createdAt) || h.createdAt,
  status: h.status,
  releasedOn: h.releasedAt ? fmtDateTime(h.releasedAt) || h.releasedAt : undefined,
  releasedBy: h.releasedBy,
  releaseNote: h.releaseNote,
});

export type InventoryDialog =
  | { kind: 'createHold'; c: ContainerInventoryItem }
  | { kind: 'releaseHold'; c: ContainerInventoryItem; hold: Hold }
  | { kind: 'moveRestriction'; c: ContainerInventoryItem }
  | { kind: 'missingDoc'; c: ContainerInventoryItem }
  | { kind: 'printCard'; c: ContainerInventoryItem }
  | { kind: 'saveFilter' };

export interface SavedFilter {
  /** A number for filters made in this session, the server UUID for those loaded from the API. */
  id: number | string;
  name: string;
  isDefault: boolean;
  search: string;
  quick: QuickFilters;
  advanced: AdvancedQuery | null;
}

export interface MoveRow { at: string; from: string; to: string; operator: string; equipment: string; reason: string }
export interface AlertRow { when: string; level: string; text: string }
export interface AuditRow { when: string; who: string; what: string }
export interface PhotoRow { url: string; label: string; at: string; group: string }

/** What the inventory API returned for one container; an empty list means "nothing from the API", so the screen keeps its sample data. */
interface ApiDetail {
  holds: Hold[];
  docs: DocItem[];
  moves: MoveRow[];
  customs: [string, string][];
  alerts: AlertRow[];
  audit: AuditRow[];
  photos: PhotoRow[];
}

const str = (r: any, ...k: string[]): string => String(pick(r, ...k) ?? '');
const when = (v: unknown): string => (v ? fmtDateTime(String(v)) : '');
const human = (k: string): string => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const json = (v: any): any => {
  if (typeof v !== 'string') return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};
/** GET /inventory/containers/{no}/holds row (same shape as the hold list). */
const toHold = (r: any): Hold => fromRegister(toCustomsHold(r));
const toDoc = (r: any): DocItem => ({
  id: str(r, 'id', 'documentId'),
  type: str(r, 'type'),
  file: str(r, 'fileName', 'file', 'name'),
  date: when(pick(r, 'uploadedAt', 'createdAt', 'date')).slice(0, 11),
  remote: true,
});
const toMove = (r: any): MoveRow => {
  const spot = (p: 'from' | 'to') => [pick(r, p + 'Block') ?? pick(r, p)?.block, pick(r, p + 'Row') ?? pick(r, p)?.row, pick(r, p + 'Bay') ?? pick(r, p)?.bay].filter(Boolean).join('-');
  return {
    at: when(pick(r, 'movedAt', 'at', 'createdAt', 'timestamp')),
    from: spot('from') || '—',
    to: spot('to') || '—',
    operator: str(r, 'operator') || '—',
    equipment: str(r, 'equipment') || '—',
    reason: str(r, 'reason') || '—',
  };
};
const toPhoto = (r: any): PhotoRow => ({
  url: str(r, 'url', 'imageUrl', 's3Url'),
  label: str(r, 'label', 'angle', 'type') || 'Photo',
  at: when(pick(r, 'capturedAt', 'createdAt')),
  group: str(r, 'group', 'stage', 'category') || 'Gate',
});
/** Customs response as label/value rows: whatever flat fields the backend returns. */
const toCustoms = (r: any): [string, string][] =>
  Object.entries(r ?? {})
    .filter(([, v]) => v !== null && v !== '' && typeof v !== 'object')
    .map(([k, v]) => [human(k), typeof v === 'boolean' ? (v ? 'Yes' : 'No') : /^\d{4}-\d\d-\d\dT/.test(String(v)) ? fmtDateTime(String(v)) : String(v)] as [string, string]);
const toSavedFilter = (r: any): SavedFilter => ({
  id: str(r, 'id'),
  name: str(r, 'name'),
  isDefault: !!pick(r, 'isDefault'),
  search: str(r, 'search'),
  quick: { ...NO_QUICK, ...(json(pick(r, 'quick')) ?? {}) },
  advanced: json(pick(r, 'advanced')),
});

const stamp = (): string => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * In-memory state for the inventory screens: holds, documents and saved filters have no API yet, so they live here for
 * the session. Seeded per container from inventory-detail.data.ts until the first change.
 */
@Injectable({ providedIn: 'root' })
export class InventoryStoreService {
  private readonly inventory = inject(InventoryService);
  private readonly router = inject(Router);
  private readonly api = inject(InventoryApiService);
  private readonly register = inject(CustomsHoldService);
  private readonly i18n = inject(LocalizationService);
  /** Create / release hold: customs officers only. */
  public readonly canManageHolds = this.register.canManage;

  public readonly dialog = signal<InventoryDialog | null>(null);
  public readonly toast = signal<string>('');

  private readonly holdMap = signal<Record<string, Hold[]>>({});
  private readonly docMap = signal<Record<string, DocItem[]>>({});
  private nextId = 3;

  private readonly apiDetail = signal<Record<string, ApiDetail>>({});
  private readonly requested = new Set<string>();

  constructor() {
    // Saved filters from the API are added after the built-in ones (same name = skipped).
    this.api.savedFilters().subscribe({
      next: (r) => {
        const loaded = rowsOf(r).map(toSavedFilter).filter((f) => f.name);
        this.savedFilters.update((l) => [...l, ...loaded.filter((f) => !l.some((x) => x.name === f.name))]);
      },
      error: () => {},
    });
  }

  /** Loads the container's holds, documents, moves, customs, alerts, audit trail and photos from the API once. Failures leave the sample data in place. */
  public loadDetail(c: ContainerInventoryItem): void {
    const no = c.containerNo;
    if (this.requested.has(no)) return;
    this.requested.add(no);
    const safe = (o: Observable<any>, fallback: any = []) => o.pipe(catchError(() => of(fallback)));
    forkJoin({
      holds: safe(this.api.holds(no)),
      docs: safe(this.api.documents(no)),
      moves: safe(this.api.movements(no)),
      customs: safe(this.api.customs(no), {}),
      alerts: safe(this.api.alerts(no)),
      audit: safe(this.api.audit(no)),
      photos: safe(this.api.photos(no)),
    }).subscribe((r) =>
      this.apiDetail.update((m) => ({
        ...m,
        [no]: {
          holds: rowsOf(r.holds).map(toHold),
          docs: rowsOf(r.docs).map(toDoc),
          moves: rowsOf(r.moves).map(toMove),
          customs: toCustoms(r.customs),
          alerts: rowsOf(r.alerts).map((a) => ({ when: when(pick(a, 'createdAt', 'raisedAt', 'at')), level: str(a, 'severity', 'level') || 'Medium', text: str(a, 'message', 'text', 'title') })),
          audit: rowsOf(r.audit).map((a) => ({ when: when(pick(a, 'at', 'createdAt', 'timestamp')), who: str(a, 'user', 'userName', 'performedBy', 'actor') || '—', what: str(a, 'action', 'description', 'what') })),
          photos: rowsOf(r.photos).map(toPhoto).filter((p) => p.url),
        },
      })),
    );
  }

  private fromApi<K extends keyof ApiDetail>(c: ContainerInventoryItem, key: K): ApiDetail[K] | null {
    const v = this.apiDetail()[c.containerNo]?.[key];
    return v && (v as unknown[]).length ? v : null;
  }
  /** Each of these is the API's rows for the container, or null when the API gave none (the screen then shows its sample data). */
  public movesFor(c: ContainerInventoryItem): MoveRow[] | null { return this.fromApi(c, 'moves'); }
  public customsFor(c: ContainerInventoryItem): [string, string][] | null { return this.fromApi(c, 'customs'); }
  public alertsFor(c: ContainerInventoryItem): AlertRow[] | null { return this.fromApi(c, 'alerts'); }
  public auditFor(c: ContainerInventoryItem): AuditRow[] | null { return this.fromApi(c, 'audit'); }
  public photosFor(c: ContainerInventoryItem): PhotoRow[] | null { return this.fromApi(c, 'photos'); }

  public readonly savedFilters = signal<SavedFilter[]>([
    { id: 1, name: 'Import Containers - April', isDefault: false, search: '', quick: { status: 'Import', size: 'All', type: 'All', line: 'All', block: 'All', hold: 'All' }, advanced: null },
    { id: 2, name: 'Reefer Containers', isDefault: false, search: '', quick: { status: 'All', size: 'All', type: 'Reefer', line: 'All', block: 'All', hold: 'All' }, advanced: null },
  ]);

  /** The container item for a route param: live data first, sample data while live loading is off. */
  public find(containerNo: string): ContainerInventoryItem | undefined {
    const no = containerNo.replace(/\s+/g, '').toUpperCase();
    return this.inventory.containers().find((c) => c.containerNo.replace(/\s+/g, '').toUpperCase() === no);
  }

  public readonly isDemo = this.inventory.isDemo;

  /**
   * The container's holds: from GET /inventory/containers/{no}/holds once loaded (updated in place by create / release).
   * Sample holds only for the sample data shown while live loading is off.
   */
  public holdsFor(c: ContainerInventoryItem): Hold[] {
    const fromServer = this.holdMap()[c.containerNo] ?? this.apiDetail()[c.containerNo]?.holds;
    if (fromServer) return fromServer;
    return this.isDemo() ? seedHolds(c) : [];
  }
  /** Fetches the container's hold history again (after a change, or when the API refused one). */
  public reloadHolds(c: ContainerInventoryItem): void {
    this.api.holds(c.containerNo).subscribe({
      next: (r) => {
        const list = rowsOf(r).map(toHold);
        this.holdMap.update((m) => ({ ...m, [c.containerNo]: list }));
        this.syncHoldColumn(c.id, list.filter((h) => h.status === 'Active').map((h) => h.type).join(', '));
      },
      error: () => {},
    });
  }
  public activeHolds(c: ContainerInventoryItem): Hold[] {
    return this.holdsFor(c).filter((h) => h.status === 'Active');
  }
  public docsFor(c: ContainerInventoryItem): DocItem[] {
    return this.docMap()[c.containerNo] ?? this.fromApi(c, 'docs') ?? seedDocs(c);
  }
  /** Opens or saves a document stored by the API (the file request needs the auth header, so it is fetched as a blob). */
  public openRemoteDoc(d: DocItem, download: boolean): void {
    this.api.documentFile(d.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        if (download) {
          const a = document.createElement('a');
          a.href = url;
          a.download = d.file;
          a.click();
        } else {
          window.open(url, '_blank', 'noopener');
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.say(this.i18n.translate('INVENTORY.OPEN_DOC_ERROR', { file: d.file })),
    });
  }

  public hasBoe(c: ContainerInventoryItem): boolean {
    return this.docsFor(c).some((d) => d.type === 'BOE');
  }

  /** POST /inventory/containers/{no}/holds; it then shows here, in Customs Holds and in the list's Hold column. */
  public createHold(c: ContainerInventoryItem, type: string, reason: string, remarks: string, material = ''): void {
    if (!this.canManageHolds()) return this.say(this.i18n.translate('INVENTORY.ONLY_CUSTOMS_CREATE'));
    this.register.create({ containerNo: c.containerNo, type, reason, material, notes: remarks }).subscribe({
      next: (h) => {
        this.holdMap.update((m) => ({ ...m, [c.containerNo]: [fromRegister(h), ...this.holdsFor(c).filter((x) => x.ref !== h.ref)] }));
        this.syncHoldColumn(c.id, this.activeHolds(c).map((x) => x.type).join(', '));
        this.say(this.i18n.translate('INVENTORY.HOLD_CREATED', { type: h.type, ref: h.ref, container: c.containerNo }));
      },
      error: (e) => {
        this.say(holdError(e, this.i18n.translate('INVENTORY.HOLD_CREATE_FAILED')));
        if ((e as { status?: number })?.status === 409) this.reloadHolds(c);
      },
    });
  }

  /** POST /inventory/holds/{id or ref}/release. */
  public releaseHold(c: ContainerInventoryItem, ref: string, note = ''): void {
    if (!this.canManageHolds()) return this.say(this.i18n.translate('INVENTORY.ONLY_CUSTOMS_RELEASE'));
    const hold = this.holdsFor(c).find((h) => h.ref === ref);
    this.register.release({ id: hold?.id, ref, containerNo: c.containerNo }, note).subscribe({
      next: (h) => {
        const done = fromRegister({ ...h, ref: h.ref || ref });
        this.holdMap.update((m) => ({ ...m, [c.containerNo]: this.holdsFor(c).map((x) => (x.ref === ref ? { ...x, ...done, releasedOn: done.releasedOn ?? stamp(), status: 'Released' as const } : x)) }));
        this.syncHoldColumn(c.id, this.activeHolds(c).map((x) => x.type).join(', '));
        this.say(this.i18n.translate('INVENTORY.HOLD_RELEASED', { ref }));
      },
      error: (e) => {
        this.say(holdError(e, this.i18n.translate('INVENTORY.HOLD_RELEASE_FAILED')));
        if ((e as { status?: number })?.status === 409) this.reloadHolds(c);
      },
    });
  }

  /** Keeps the inventory list's Hold column in step with the hold registry. */
  private syncHoldColumn(id: string, holds: string): void {
    this.inventory.containers.update((l) => l.map((x) => (x.id === id ? { ...x, holds } : x)));
  }

  public addDoc(c: ContainerInventoryItem, type: string, file: File): void {
    const doc: DocItem = { id: `u${this.nextId++}`, type, file: file.name, date: stamp().slice(0, 11), url: URL.createObjectURL(file) };
    this.docMap.update((m) => ({ ...m, [c.containerNo]: [doc, ...this.docsFor(c)] }));
    this.api.uploadDocument(c.containerNo, file, type).subscribe({ error: () => {} });
    this.say(this.i18n.translate('INVENTORY.DOC_UPLOADED', { file: file.name }));
  }

  public saveFilter(name: string, isDefault: boolean): void {
    const f: SavedFilter = { id: this.nextId++, name, isDefault, search: this.inventory.filter().searchQuery, quick: { ...this.inventory.quick() }, advanced: this.inventory.advanced() };
    this.savedFilters.update((l) => [f, ...l.map((x) => (isDefault ? { ...x, isDefault: false } : x))]);
    this.api.saveFilter({ name, isDefault, search: f.search, quick: f.quick, advanced: f.advanced }).subscribe({ error: () => {} });
    this.say(this.i18n.translate('INVENTORY.FILTER_SAVED', { name }));
  }

  public applyFilter(f: SavedFilter): void {
    this.inventory.setSearchQuery(f.search);
    this.inventory.quick.set({ ...f.quick });
    this.inventory.setAdvanced(f.advanced);
    void this.router.navigate(['/inventory']);
  }

  public deleteFilter(id: number | string): void {
    if (typeof id === 'string') this.api.deleteFilter(id).subscribe({ error: () => {} });
    this.savedFilters.update((l) => l.filter((x) => x.id !== id));
  }

  /** Gate Out / move is blocked by an active hold; a missing BOE blocks dispatch. Returns true when it may proceed. */
  public canMove(c: ContainerInventoryItem): boolean {
    if (this.activeHolds(c).length) {
      this.dialog.set({ kind: 'moveRestriction', c });
      return false;
    }
    return true;
  }

  public requestDispatch(c: ContainerInventoryItem): void {
    if (!this.canMove(c)) return;
    if (!this.hasBoe(c)) {
      this.dialog.set({ kind: 'missingDoc', c });
      return;
    }
    this.say(this.i18n.translate('INVENTORY.DISPATCH_APPROVED', { container: c.containerNo }));
  }

  public readonly hasDialog = computed(() => this.dialog() !== null);
  public close(): void {
    this.dialog.set(null);
  }

  public say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2600);
  }
}

import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { AdvancedQuery, QuickFilters } from 'shared/types/inventory/inventory-view';
import { DocItem, Hold, seedDocs, seedHolds } from './inventory-detail.data';

export type InventoryDialog =
  | { kind: 'createHold'; c: ContainerInventoryItem }
  | { kind: 'releaseHold'; c: ContainerInventoryItem; hold: Hold }
  | { kind: 'moveRestriction'; c: ContainerInventoryItem }
  | { kind: 'missingDoc'; c: ContainerInventoryItem }
  | { kind: 'printCard'; c: ContainerInventoryItem }
  | { kind: 'saveFilter' };

export interface SavedFilter {
  id: number;
  name: string;
  isDefault: boolean;
  search: string;
  quick: QuickFilters;
  advanced: AdvancedQuery | null;
}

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

  public readonly dialog = signal<InventoryDialog | null>(null);
  public readonly toast = signal<string>('');

  private readonly holdMap = signal<Record<string, Hold[]>>({});
  private readonly docMap = signal<Record<string, DocItem[]>>({});
  private nextId = 3;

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

  public holdsFor(c: ContainerInventoryItem): Hold[] {
    return this.holdMap()[c.containerNo] ?? seedHolds(c);
  }
  public activeHolds(c: ContainerInventoryItem): Hold[] {
    return this.holdsFor(c).filter((h) => h.status === 'Active');
  }
  public docsFor(c: ContainerInventoryItem): DocItem[] {
    return this.docMap()[c.containerNo] ?? seedDocs(c);
  }
  public hasBoe(c: ContainerInventoryItem): boolean {
    return this.docsFor(c).some((d) => d.type === 'BOE');
  }

  public createHold(c: ContainerInventoryItem, type: string, reason: string, remarks: string): void {
    const hold: Hold = { ref: `HOLD${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${String(this.nextId++).padStart(3, '0')}`, type, reason, remarks, createdBy: 'You', createdOn: stamp(), status: 'Active' };
    this.holdMap.update((m) => ({ ...m, [c.containerNo]: [hold, ...this.holdsFor(c)] }));
    this.syncHoldColumn(c.id, type);
    this.say(`${type} ${hold.ref} created.`);
  }

  public releaseHold(c: ContainerInventoryItem, ref: string): void {
    this.holdMap.update((m) => ({ ...m, [c.containerNo]: this.holdsFor(c).map((h) => (h.ref === ref ? { ...h, status: 'Released' as const, releasedOn: stamp() } : h)) }));
    this.syncHoldColumn(c.id, this.activeHolds(c)[0]?.type ?? '');
    this.say(`Hold ${ref} released.`);
  }

  /** Keeps the inventory list's Hold column in step with the hold registry. */
  private syncHoldColumn(id: string, holds: string): void {
    this.inventory.containers.update((l) => l.map((x) => (x.id === id ? { ...x, holds } : x)));
  }

  public addDoc(c: ContainerInventoryItem, type: string, file: File): void {
    const doc: DocItem = { id: `u${this.nextId++}`, type, file: file.name, date: stamp().slice(0, 11), url: URL.createObjectURL(file) };
    this.docMap.update((m) => ({ ...m, [c.containerNo]: [doc, ...this.docsFor(c)] }));
    this.say(`${file.name} uploaded.`);
  }

  public saveFilter(name: string, isDefault: boolean): void {
    const f: SavedFilter = { id: this.nextId++, name, isDefault, search: this.inventory.filter().searchQuery, quick: { ...this.inventory.quick() }, advanced: this.inventory.advanced() };
    this.savedFilters.update((l) => [f, ...l.map((x) => (isDefault ? { ...x, isDefault: false } : x))]);
    this.say(`Filter "${name}" saved.`);
  }

  public applyFilter(f: SavedFilter): void {
    this.inventory.setSearchQuery(f.search);
    this.inventory.quick.set({ ...f.quick });
    this.inventory.setAdvanced(f.advanced);
    void this.router.navigate(['/inventory']);
  }

  public deleteFilter(id: number): void {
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
    this.say(`Dispatch approved for ${c.containerNo} (demo).`);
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

import { Injectable, computed, signal } from '@angular/core';
import { CategoryMasterRecord, YardZoneRecord, zoneHasSlot } from './zone-category-master.models';

const ZONES_KEY = 'cfs.yard.zones.v1';
const CATEGORIES_KEY = 'cfs.yard.zone-categories.v1';

function read<T>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the list still works for this visit */
  }
}

/**
 * Yard zones and zone categories, shared by the Zone & Category page and the Yard Map.
 * There is no zones API yet (GET /yardops/api/zones answers 404), so they are kept in the browser; swap read / write
 * for API calls here when the backend adds one.
 */
@Injectable({ providedIn: 'root' })
export class ZoneStore {
  // Zones saved before stacks were used (they kept row letters) cover their whole blocks.
  public readonly zones = signal<YardZoneRecord[]>(
    read<YardZoneRecord>(ZONES_KEY).map((z) => ({ ...z, stacks: Array.isArray(z.stacks) ? z.stacks.map(Number).filter((n) => Number.isFinite(n)) : [] })),
  );
  public readonly categories = signal<CategoryMasterRecord[]>(read<CategoryMasterRecord>(CATEGORIES_KEY));

  /** Active zones that have a map colour: these tint their slots on the Yard Map. */
  public readonly colouredZones = computed(() => this.zones().filter((z) => z.status === 'Active' && !!z.colorHex));

  /** The zone a slot belongs to on the map (the newest active zone that covers it). */
  public zoneOf(slot: Parameters<typeof zoneHasSlot>[1]): YardZoneRecord | undefined {
    let hit: YardZoneRecord | undefined;
    for (const z of this.zones()) {
      if (z.status === 'Active' && zoneHasSlot(z, slot) && (!hit || z.createdAt > hit.createdAt)) hit = z;
    }
    return hit;
  }

  public saveZone(zone: YardZoneRecord): void {
    const list = this.zones();
    const next = list.some((z) => z.id === zone.id) ? list.map((z) => (z.id === zone.id ? zone : z)) : [...list, zone];
    this.zones.set(next);
    write(ZONES_KEY, next);
  }

  public deleteZone(id: string): void {
    const next = this.zones().filter((z) => z.id !== id);
    this.zones.set(next);
    write(ZONES_KEY, next);
  }

  public saveCategory(cat: CategoryMasterRecord, previousName?: string): void {
    const list = this.categories();
    const next = list.some((c) => c.id === cat.id) ? list.map((c) => (c.id === cat.id ? cat : c)) : [...list, cat];
    this.categories.set(next);
    write(CATEGORIES_KEY, next);
    // A renamed category keeps its zones.
    if (previousName && previousName !== cat.categoryName) {
      const zones = this.zones().map((z) => (z.category === previousName ? { ...z, category: cat.categoryName } : z));
      this.zones.set(zones);
      write(ZONES_KEY, zones);
    }
  }

  public deleteCategory(id: string): void {
    const next = this.categories().filter((c) => c.id !== id);
    this.categories.set(next);
    write(CATEGORIES_KEY, next);
  }
}

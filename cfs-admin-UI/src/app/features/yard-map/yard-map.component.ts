import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { YardMapService } from './yard-map.service';
import {
  ParkingSlot,
  ParkingSlotStatus,
  YardLabelZoomConfig,
  DEFAULT_YARD_LABEL_CONFIG,
} from './yard-map.models';
import { AuthService } from 'core/auth/auth.service';
import { AdminRepository } from 'core/data/admin.repository';
import * as L from 'leaflet';

interface BlockCluster {
  block: string;
  title: string;
  icon: string;
  color: string;
  centerLat: number;
  centerLng: number;
  totalSlots: number;
  occupiedSlots: number;
}

@Component({
  selector: 'app-yard-map',
  standalone: true,
  imports: [NgClass, DecimalPipe, FormsModule],
  templateUrl: './yard-map.component.html',
  styleUrls: ['./yard-map.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardMapComponent implements AfterViewInit, OnDestroy {
  public readonly yardService = inject(YardMapService);
  public readonly auth = inject(AuthService);
  public readonly repository = inject(AdminRepository);

  public readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('leafletMapContainer');

  // Leaflet map instance
  private map: L.Map | null = null;
  private polygonLayerGroup: L.LayerGroup | null = null;
  private markerLayerGroup: L.LayerGroup | null = null;
  private blockBadgeLayerGroup: L.LayerGroup | null = null;
  private highlightCircleGroup: L.LayerGroup | null = null;
  private currentTileLayer: L.TileLayer | null = null;

  // Configurable zoom thresholds and minimum pixel dimensions for Level of Detail
  public readonly labelConfig: YardLabelZoomConfig = { ...DEFAULT_YARD_LABEL_CONFIG };
  private lodUpdateTimer: ReturnType<typeof setTimeout> | null = null;

  // Map layer state (Default to Pure High-Resolution Satellite with ZERO POI/shop clutter)
  public readonly activeBaseLayer = signal<'google-satellite' | 'google-hybrid' | 'esri-satellite' | 'google-street'>('google-satellite');
  public readonly actionToast = signal<string>('');
  public readonly hoveredSlot = signal<ParkingSlot | null>(null);
  public readonly currentZoomLevel = signal<number>(19);
  public readonly liveCoordinates = signal<{ lat: number; lng: number }>({ lat: 18.9031, lng: 73.0466 });

  // Dropdown filter signals requested by user
  public readonly filterLocation = signal<string>('');
  public readonly filterContainerNo = signal<string>('');
  public readonly filterCycle = signal<string>('all');
  public readonly selectedTier = signal<number>(1);

  // Block Cluster Dropdown State (Center-right of screen, GPS coordinates theme)
  public readonly blockDropdownOpen = signal<boolean>(false);
  public readonly selectedBlockCluster = signal<BlockCluster | null>(null);

  public toggleBlockDropdown(): void {
    this.blockDropdownOpen.update((v) => !v);
  }

  public selectBlockCluster(cluster: BlockCluster): void {
    this.selectedBlockCluster.set(cluster);
    this.flyToBlockCluster(cluster);
    this.blockDropdownOpen.set(false);
  }

  public resetBlockClusterSelection(): void {
    this.selectedBlockCluster.set(null);
    this.resetZoom();
    this.blockDropdownOpen.set(false);
  }

  // Master slots from service
  public readonly allSlots = this.yardService.slots;
  public readonly selectedSlot = this.yardService.selectedSlot;

  // Active Tier Dynamic Information (updates when user clicks Tier 1, 2, 3, or 4)
  public readonly activeTierInfo = computed<{
    tier: number;
    tierLabel: string;
    containerNumber: string;
    cycle: string;
    isOccupied: boolean;
    shippingLine?: string;
    isoCode?: string;
    grossWeightKg?: number;
  }>(() => {
    const slot = this.selectedSlot();
    const tier = this.selectedTier();
    if (!slot) {
      return {
        tier: 1,
        tierLabel: 'Tier 1 (Ground Slot)',
        containerNumber: 'No Selection',
        cycle: 'N/A',
        isOccupied: false,
      };
    }

    const maxOccupiedTier = slot.status === 'occupied' ? (slot.tierLevel || 1) : 0;
    const isOccupied = tier <= maxOccupiedTier;
    const tierLabels = ['Ground (Tier 1)', 'Tier 2 (Mid Stack)', 'Tier 3 (Upper)', 'Tier 4 (Top Stack)'];
    const tierLabel = tierLabels[tier - 1] || `Tier ${tier}`;

    if (isOccupied) {
      const containerNo =
        tier === slot.tierLevel
          ? (slot.containerNumber || 'MSCU7091240')
          : `${(slot.shippingLine || 'MSCU').substring(0, 4).toUpperCase()}U${7000000 + (tier * 3317) % 899999}`;

      const cycle =
        tier === 1
          ? `${slot.cycle || 'Import Clearance Cycle'} • Ground Base Stacking`
          : `${slot.cycle || 'General Yard Storage'} • Elevated Stacking Tier ${tier}`;

      return {
        tier,
        tierLabel,
        containerNumber: containerNo,
        cycle,
        isOccupied: true,
        shippingLine: slot.shippingLine || 'MSCU',
        isoCode: slot.isoCode || '40HC',
        grossWeightKg: (slot.grossWeightKg || 22400) - (tier - 1) * 1200,
      };
    } else {
      return {
        tier,
        tierLabel,
        containerNumber: 'Available / Vacant Level',
        cycle: `Available for Inbound Allocation (Max Capacity: 4 Tiers)`,
        isOccupied: false,
        shippingLine: undefined,
        isoCode: undefined,
      };
    }
  });

  // Distinct dropdown options
  public readonly locationOptions = computed<string[]>(() => {
    const names = this.allSlots().map((s) => s.name);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  });

  public readonly containerOptions = computed<string[]>(() => {
    const containers = this.allSlots()
      .map((s) => s.containerNumber)
      .filter((c): c is string => !!c);
    return Array.from(new Set(containers)).sort();
  });

  public readonly cycleOptions = computed<{ id: string; name: string }[]>(() => {
    return [
      { id: 'all', name: 'All Operations Cycles' },
      { id: 'Import Clearance Cycle', name: 'Import Clearance Cycle' },
      { id: 'Export Buffer Cycle', name: 'Export Buffer Cycle' },
      { id: 'Empty Storage Cycle', name: 'Empty Storage Cycle' },
      { id: 'General Staging Cycle', name: 'General Staging Cycle' },
      { id: 'Trailer Marshalling Cycle', name: 'Trailer Marshalling Cycle' },
      { id: 'Reefer Cold Chain Cycle', name: 'Reefer Cold Chain Cycle' },
      { id: 'Customs Examination Cycle', name: 'Customs Examination Cycle' },
      { id: 'Hazardous Cargo Cycle', name: 'Hazardous Cargo Cycle' },
    ];
  });

  // Filtered slots based on active dropdowns
  public readonly displayedSlots = computed<ParkingSlot[]>(() => {
    let list = this.allSlots();

    const cycle = this.filterCycle();
    if (cycle && cycle !== 'all') {
      list = list.filter((s) => (s.cycle || '').toLowerCase() === cycle.toLowerCase());
    }

    return list;
  });

  // Compute Block Clusters for clean zoomed-out navigation
  public readonly blockClusters = computed<BlockCluster[]>(() => {
    const slots = this.allSlots();
    const blockKeys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'ED', 'HS', '14'];
    const meta: Record<string, { title: string; icon: string; color: string }> = {
      A: { title: 'Bay A (Blue)', icon: 'apartment', color: '#0072B2' },
      B: { title: 'Bay B (Orange)', icon: 'directions_boat', color: '#E69F00' },
      C: { title: 'Bay C (Green)', icon: 'inventory_2', color: '#009E73' },
      D: { title: 'Bay D (Vermilion)', icon: 'warehouse', color: '#D55E00' },
      E: { title: 'Bay E (Pink)', icon: 'layers', color: '#CC79A7' },
      F: { title: 'Bay F (Sky Blue)', icon: 'local_shipping', color: '#56B4E9' },
      G: { title: 'Bay G (Yellow)', icon: 'grid_view', color: '#F0E442' },
      H: { title: 'Bay H (Purple)', icon: 'ac_unit', color: '#7851A9' },
      I: { title: 'Bay I (Grey/Steel)', icon: 'policy', color: '#5a85b0' },
      ED: { title: 'Empty Depot (ED-1)', icon: 'archive', color: '#009E73' },
      HS: { title: 'Hazardous Grid (HS)', icon: 'warning', color: '#D55E00' },
      '14': { title: 'Bay 14 Marshalling', icon: 'commute', color: '#56B4E9' },
    };

    const clusters: BlockCluster[] = [];

    for (const b of blockKeys) {
      const bSlots = slots.filter((s) => s.block === b);
      if (bSlots.length === 0) continue;

      const avgLat = bSlots.reduce((acc, s) => acc + s.lat, 0) / bSlots.length;
      const avgLng = bSlots.reduce((acc, s) => acc + s.lng, 0) / bSlots.length;
      const occupied = bSlots.filter((s) => s.status === 'occupied').length;

      clusters.push({
        block: b,
        title: meta[b]?.title || `Block ${b}`,
        icon: meta[b]?.icon || 'pin_drop',
        color: meta[b]?.color || '#38bdf8',
        centerLat: avgLat,
        centerLng: avgLng,
        totalSlots: bSlots.length,
        occupiedSlots: occupied,
      });
    }

    return clusters;
  });

  public ngAfterViewInit(): void {
    this.initializeLeafletMap();
  }

  public ngOnDestroy(): void {
    if (this.lodUpdateTimer) {
      clearTimeout(this.lodUpdateTimer);
      this.lodUpdateTimer = null;
    }
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  private initializeLeafletMap(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container) return;

    this.map = L.map(container, {
      center: [18.9031, 73.0466],
      zoom: 19,
      minZoom: 15,
      maxZoom: 22,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    this.setTileLayer('google-satellite');

    this.polygonLayerGroup = L.layerGroup().addTo(this.map);
    this.blockBadgeLayerGroup = L.layerGroup().addTo(this.map);
    this.markerLayerGroup = L.layerGroup().addTo(this.map);
    this.highlightCircleGroup = L.layerGroup().addTo(this.map);

    // Zoom and pan listeners for clean Dynamic Level of Detail (LOD)
    this.map.on('zoomend moveend', () => {
      const z = this.map?.getZoom() ?? 19;
      this.currentZoomLevel.set(z);
      this.debouncedUpdateZoomLevelOfDetail();
    });

    // Mouse movement listener for live GPS coordinate telemetry
    this.map.on('mousemove', (e: L.LeafletMouseEvent) => {
      this.liveCoordinates.set({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    this.renderGpsPolygons();

    // Default focus directly on Sarveshwar CFS core container stacks
    this.map.setView([18.9031, 73.0466], 19);

    setTimeout(() => {
      this.map?.invalidateSize();
    }, 100);

    setTimeout(() => {
      this.map?.invalidateSize();
    }, 500);
  }

  @HostListener('window:resize')
  public onWindowResize(): void {
    this.map?.invalidateSize();
    this.debouncedUpdateZoomLevelOfDetail();
  }

  @HostListener('document:click', ['$event'])
  public onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.block-cluster-dropdown-container')) {
      this.blockDropdownOpen.set(false);
    }
  }

  public setTileLayer(type: 'google-satellite' | 'google-hybrid' | 'esri-satellite' | 'google-street'): void {
    if (!this.map) return;
    if (this.currentTileLayer) {
      this.map.removeLayer(this.currentTileLayer);
    }

    this.activeBaseLayer.set(type);

    let url = '';
    let attribution = '';

    if (type === 'google-satellite') {
      url = 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}';
      attribution = 'Google Satellite (Pure)';
    } else if (type === 'google-hybrid') {
      url = 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}';
      attribution = 'Google Satellite (Hybrid)';
    } else if (type === 'esri-satellite') {
      url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      attribution = 'Esri Satellite';
    } else {
      url = 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}';
      attribution = 'Google Street';
    }

    this.currentTileLayer = L.tileLayer(url, {
      maxZoom: 22,
      maxNativeZoom: 20,
      attribution,
    }).addTo(this.map);
  }

  // Vibrant, high-visibility Terminal Operating System (TOS) palette:
  // - Top clusters (F, E, 14): Bright Industrial Orange / Amber
  // A–I Bay Layout Color Scheme (User specified color palette):
  // Bay A: Blue — #0072B2
  // Bay B: Orange — #E69F00
  // Bay C: Green — #009E73
  // Bay D: Vermilion — #D55E00
  // Bay E: Pink — #CC79A7
  // Bay F: Sky Blue — #56B4E9
  // Bay G: Yellow — #F0E442
  // Bay H: Purple — #7851A9
  // Bay I: Grey — #62666A
  private readonly blockBorderColorMap: Record<string, { stroke: string; fill: string }> = {
    A: { stroke: '#0072B2', fill: '#0072B2' }, // Bay A: Blue
    B: { stroke: '#E69F00', fill: '#E69F00' }, // Bay B: Orange
    C: { stroke: '#009E73', fill: '#009E73' }, // Bay C: Green
    ED: { stroke: '#009E73', fill: '#009E73' }, // Bay C/ED: Green
    D: { stroke: '#D55E00', fill: '#D55E00' }, // Bay D: Vermilion
    E: { stroke: '#CC79A7', fill: '#CC79A7' }, // Bay E: Pink
    F: { stroke: '#56B4E9', fill: '#56B4E9' }, // Bay F: Sky Blue
    '14': { stroke: '#56B4E9', fill: '#56B4E9' }, // Bay F/14: Sky Blue
    G: { stroke: '#F0E442', fill: '#F0E442' }, // Bay G: Yellow
    H: { stroke: '#7851A9', fill: '#7851A9' }, // Bay H: Purple
    I: { stroke: '#5a85b0', fill: '#5a85b0' }, // Bay I: Grey/Steel Blue
    HS: { stroke: '#D55E00', fill: '#D55E00' }, // Hazardous: Vermilion
  };

  // Render high-accuracy surveyed GPS geofence polygons with clean, distinct styling
  public renderGpsPolygons(): void {
    if (!this.map || !this.polygonLayerGroup) return;

    this.polygonLayerGroup.clearLayers();

    const currentSelected = this.selectedSlot();
    const currentLoc = this.filterLocation();
    const slotsToRender = this.displayedSlots();

    for (const slot of slotsToRender) {
      if (!slot.polygonPoints || slot.polygonPoints.length === 0) continue;

      const latLngs: [number, number][] = slot.polygonPoints.map((p) => [p.lat, p.lng]);
      const isSelected = currentSelected?.id === slot.id || (currentLoc && slot.name === currentLoc);
      const isOccupied = slot.status === 'occupied';

      const blockLetter = (slot.block || 'A').toUpperCase();
      const blockColor = this.blockBorderColorMap[blockLetter] || { stroke: '#06b6d4', fill: '#0284c7' };

      // High-visibility parking location overlay with clear boundaries
      const strokeColor = isSelected ? '#facc15' : blockColor.stroke;
      const fillColor = isSelected ? '#facc15' : blockColor.fill;
      const fillOpacity = isSelected ? 0.70 : isOccupied ? 0.38 : 0.18;
      const weight = isSelected ? 3.5 : 2.0;
      const opacity = isSelected ? 1.0 : 0.95;

      const polygon = L.polygon(latLngs, {
        color: strokeColor,
        opacity,
        fillColor,
        fillOpacity,
        weight,
        className: `cfs-enterprise-slot-polygon ${isSelected ? 'slot-highlight-animated' : ''}`,
      });

      polygon.bindTooltip(
        `<div class="cfs-compact-tooltip">
          <div class="cfs-tip-title">📍 ${slot.name} <span class="cfs-tip-pill ${isOccupied ? 'occ' : 'avail'}">${isOccupied ? 'OCCUPIED' : 'AVAILABLE'}</span></div>
          <div class="cfs-tip-coords">🌐 ${slot.lat.toFixed(6)}° N, ${slot.lng.toFixed(6)}° E</div>
          <div class="cfs-tip-sub">${slot.zoneLabel}</div>
          ${slot.containerNumber ? `<div class="cfs-tip-cont">📦 ${slot.containerNumber}</div>` : ''}
        </div>`,
        {
          sticky: true,
          direction: 'top',
          className: 'cfs-standard-tooltip',
          offset: [0, -8],
        },
      );

      polygon.on('click', () => {
        this.selectAndHighlightSlot(slot);
      });

      polygon.on('mouseover', () => {
        this.hoveredSlot.set(slot);
      });

      polygon.on('mouseout', () => {
        this.hoveredSlot.set(null);
      });

      this.polygonLayerGroup.addLayer(polygon);
    }

    // Update Level of Detail markers based on current zoom level
    this.updateZoomLevelOfDetail();
  }

  // Helper to compute slot orientation angle (degrees) aligned with container's long edge
  public getSlotOrientationAngle(slot: ParkingSlot): number {
    if (typeof slot.orientationAngle === 'number') {
      return slot.orientationAngle;
    }
    if (!slot.polygonPoints || slot.polygonPoints.length < 3) return 0;
    const p1 = slot.polygonPoints[0];
    const p2 = slot.polygonPoints[1];
    const p3 = slot.polygonPoints[2];

    const dx12 = (p2.lng - p1.lng) * 104900;
    const dy12 = -(p2.lat - p1.lat) * 111000;
    const len12 = Math.hypot(dx12, dy12);

    const dx23 = (p3.lng - p2.lng) * 104900;
    const dy23 = -(p3.lat - p2.lat) * 111000;
    const len23 = Math.hypot(dx23, dy23);

    const dx = len12 >= len23 ? dx12 : dx23;
    const dy = len12 >= len23 ? dy12 : dy23;

    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    while (angle < -45) angle += 180;
    while (angle > 135) angle -= 180;
    return Math.round(angle * 10) / 10;
  }

  // Helper to detect if container slot is vertically oriented (height > width)
  private isVerticalSlot(slot: ParkingSlot): boolean {
    const angle = this.getSlotOrientationAngle(slot);
    return Math.abs(angle) > 45 && Math.abs(angle) < 135;
  }

  // Calculate actual screen-space bounding box and pixel dimensions of a slot
  private getSlotScreenMetrics(slot: ParkingSlot): {
    center: L.Point;
    length: number;
    thickness: number;
    isVertical: boolean;
  } {
    const center = this.map!.latLngToContainerPoint([slot.lat, slot.lng]);
    if (!slot.polygonPoints || slot.polygonPoints.length < 3) {
      return { center, length: 0, thickness: 0, isVertical: false };
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < slot.polygonPoints.length; i++) {
      const p = slot.polygonPoints[i];
      const cp = this.map!.latLngToContainerPoint([p.lat, p.lng]);
      if (cp.x < minX) minX = cp.x;
      if (cp.x > maxX) maxX = cp.x;
      if (cp.y < minY) minY = cp.y;
      if (cp.y > maxY) maxY = cp.y;
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const isVertical = height > width * 1.15;
    return {
      center,
      length: isVertical ? height : width,
      thickness: isVertical ? width : height,
      isVertical,
    };
  }

  // Collision detection between candidate label bounding box and already-placed label boxes
  private doesBoxCollide(
    candidate: { left: number; right: number; top: number; bottom: number },
    placed: { left: number; right: number; top: number; bottom: number }[],
    padding: number,
  ): boolean {
    for (let i = 0; i < placed.length; i++) {
      const b = placed[i];
      if (
        !(
          candidate.right + padding < b.left ||
          candidate.left - padding > b.right ||
          candidate.bottom + padding < b.top ||
          candidate.top - padding > b.bottom
        )
      ) {
        return true;
      }
    }
    return false;
  }

  // Debounced update to prevent expensive recalculations during fast continuous gestures
  public debouncedUpdateZoomLevelOfDetail(): void {
    if (this.lodUpdateTimer) {
      clearTimeout(this.lodUpdateTimer);
    }
    this.lodUpdateTimer = setTimeout(() => {
      this.updateZoomLevelOfDetail();
    }, 40);
  }

  // Render individual slot label badge maintaining existing exact numbering and orientation
  private renderSlotLabelMarker(slot: ParkingSlot, isSelected: boolean, isVertical?: boolean): void {
    if (!this.markerLayerGroup) return;

    const isOccupied = slot.status === 'occupied';
    const angle = this.getSlotOrientationAngle(slot);
    const isVert = isVertical ?? (Math.abs(angle) > 45 && Math.abs(angle) < 135);
    const orientationClass = isVert ? 'vertical-slot-badge' : 'horizontal-slot-badge';
    const stateClass = isSelected ? 'selected-beacon' : isOccupied ? 'occupied' : 'available';

    const baseTransform = 'translate(-50%, -50%)';
    const cssTransform = `${baseTransform} rotate(${angle}deg)`;

    const blockKey = (slot.block || 'A').toUpperCase();
    const labelHtml = `
      <div class="dark-slot-centroid-badge block-${blockKey} ${orientationClass} ${stateClass}"
           style="position:absolute;top:0;left:0;transform:${cssTransform};white-space:nowrap;">
        <span class="slot-code-text">${slot.code}</span>
      </div>
    `;

    const icon = L.divIcon({
      className: 'dark-slot-div-icon',
      html: labelHtml,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    const marker = L.marker([slot.lat, slot.lng], { icon });
    marker.on('click', () => {
      this.selectAndHighlightSlot(slot);
    });

    this.markerLayerGroup.addLayer(marker);
  }

  // DYNAMIC LEVEL OF DETAIL (LOD) - PREVENTS TEXT CLUTTER AT FULL YARD VIEW
  // Zoomed Out (zoom < 18.5): Slot coordinates hidden to prevent overlapping text clutter across the yard.
  // Zoomed In (zoom >= 18.5): All slot coordinates in viewport render uniformly and consistently with exact IDs.
  // Selected / Searched Slot: Always prominently visible at all zoom levels with animated yellow beacon.
  public updateZoomLevelOfDetail(): void {
    if (!this.map || !this.markerLayerGroup || !this.highlightCircleGroup) return;

    this.markerLayerGroup.clearLayers();
    if (this.blockBadgeLayerGroup) {
      this.blockBadgeLayerGroup.clearLayers();
    }
    this.highlightCircleGroup.clearLayers();

    const zoom = this.map.getZoom();
    const currentSelected = this.selectedSlot();
    const currentLoc = this.filterLocation();
    const currentCont = this.filterContainerNo();
    const slotsToRender = this.displayedSlots();
    const mapBounds = this.map.getBounds();
    const paddedBounds = mapBounds.pad(0.08); // 8% screen buffer

    // Viewport culling: only process slots located within the current viewport
    const visibleSlots = slotsToRender.filter((slot) => paddedBounds.contains([slot.lat, slot.lng]));

    // Threshold: When zoomed out (< 18.5), coordinates are hidden to keep overview clean.
    // When zoomed in (>= 18.5), ALL visible coordinates show uniformly at the same time.
    const showCoordinates = zoom >= this.labelConfig.overviewMaxZoom;

    if (showCoordinates) {
      for (const slot of visibleSlots) {
        const isSelected =
          currentSelected?.id === slot.id ||
          (currentLoc && slot.name === currentLoc) ||
          (currentCont && slot.containerNumber === currentCont);
        const isVertical = this.isVerticalSlot(slot);

        this.renderSlotLabelMarker(slot, !!isSelected, isVertical);
      }
    }

    // Selected or searched slot highlight beacon is ALWAYS visible across all zoom levels
    if (currentSelected) {
      this.renderSingleSlotBeacon(currentSelected);
      if (!showCoordinates) {
        const isVert = this.isVerticalSlot(currentSelected);
        this.renderSlotLabelMarker(currentSelected, true, isVert);
      }
    } else if (currentLoc) {
      const searchedSlot = this.allSlots().find((s) => s.name === currentLoc);
      if (searchedSlot) {
        this.renderSingleSlotBeacon(searchedSlot);
        if (!showCoordinates) {
          const isVert = this.isVerticalSlot(searchedSlot);
          this.renderSlotLabelMarker(searchedSlot, true, isVert);
        }
      }
    } else if (currentCont) {
      const contSlot = this.allSlots().find((s) => s.containerNumber === currentCont);
      if (contSlot) {
        this.renderSingleSlotBeacon(contSlot);
        if (!showCoordinates) {
          const isVert = this.isVerticalSlot(contSlot);
          this.renderSlotLabelMarker(contSlot, true, isVert);
        }
      }
    }
  }

  private renderSingleSlotBeacon(slot: ParkingSlot): void {
    if (!this.highlightCircleGroup) return;

    const pulseCircle = L.circleMarker([slot.lat, slot.lng], {
      radius: 26,
      color: '#facc15',
      weight: 2.5,
      fillColor: '#facc15',
      fillOpacity: 0.25,
      className: 'animated-pulse-marker',
    });
    this.highlightCircleGroup.addLayer(pulseCircle);
  }

  public flyToBlockCluster(cluster: BlockCluster): void {
    const bSlots = this.allSlots().filter((s) => s.block === cluster.block);
    if (bSlots.length > 0 && this.map) {
      const bounds = L.latLngBounds(bSlots.map((s) => [s.lat, s.lng]));
      this.map.flyToBounds(bounds, { padding: [40, 40], maxZoom: 20, duration: 1.2 });
      this.triggerToast(`Viewing ${cluster.title}`);
    }
  }

  // When user selects a Parking Location from dropdown
  public onLocationChange(locName: string): void {
    this.filterLocation.set(locName);
    if (!locName) {
      this.renderGpsPolygons();
      return;
    }

    const found = this.allSlots().find(
      (s) => s.name === locName || s.name.replace(/\s+/g, ' ') === locName.replace(/\s+/g, ' '),
    );
    if (found) {
      this.selectAndHighlightSlot(found);
      this.map?.flyTo([found.lat, found.lng], 20, { duration: 1.2 });
      this.triggerToast(`Locked onto ${found.name}`);
    }
  }

  // When user selects a Container Number from dropdown
  public onContainerChange(contNo: string): void {
    this.filterContainerNo.set(contNo);
    if (!contNo) {
      this.renderGpsPolygons();
      return;
    }

    const found = this.allSlots().find((s) => s.containerNumber === contNo);
    if (found) {
      this.selectAndHighlightSlot(found);
      this.map?.flyTo([found.lat, found.lng], 20, { duration: 1.2 });
      this.triggerToast(`Container ${found.containerNumber} located at ${found.name}`);
    }
  }

  // When user selects an Operations Cycle from dropdown
  public onCycleChange(cycle: string): void {
    this.filterCycle.set(cycle);
    this.renderGpsPolygons();

    const filtered = this.displayedSlots();
    if (filtered.length > 0 && this.map) {
      const bounds = L.latLngBounds(filtered.map((s) => [s.lat, s.lng]));
      this.map.flyToBounds(bounds, { padding: [40, 40], maxZoom: 19.5, duration: 1.2 });
      this.triggerToast(`Filtered: ${cycle === 'all' ? 'All Operations Cycles' : cycle} (${filtered.length} locations)`);
    }
  }

  // Clear all filters and return to whole map view
  public resetFilters(): void {
    this.filterLocation.set('');
    this.filterContainerNo.set('');
    this.filterCycle.set('all');
    this.yardService.selectSlot(null);
    this.renderGpsPolygons();

    const all = this.allSlots();
    if (all.length > 0 && this.map) {
      const allBounds = L.latLngBounds(all.map((s) => [s.lat, s.lng]));
      this.map.flyToBounds(allBounds, { padding: [30, 30], duration: 1.2 });
    }
    this.triggerToast('All filters cleared. Whole yard map active.');
  }

  public selectAndHighlightSlot(slot: ParkingSlot): void {
    this.selectedTier.set(slot.tierLevel || 1);
    this.yardService.selectSlot(slot);
    this.renderGpsPolygons();
    this.map?.panTo([slot.lat, slot.lng], { animate: true, duration: 0.5 });
  }

  public selectTier(tier: number): void {
    this.selectedTier.set(tier);
    this.triggerToast(`Viewing Level / Tier ${tier} specification`);
  }

  public closeDetailBox(): void {
    this.yardService.selectSlot(null);
    this.renderGpsPolygons();
  }

  public zoomIn(): void {
    this.map?.zoomIn();
  }

  public zoomOut(): void {
    this.map?.zoomOut();
  }

  public resetZoom(): void {
    const all = this.allSlots();
    if (all.length > 0 && this.map) {
      const allBounds = L.latLngBounds(all.map((s) => [s.lat, s.lng]));
      this.map.flyToBounds(allBounds, { padding: [30, 30], duration: 1 });
    }
  }

  public getSlotStatusBadgeClass(status: ParkingSlotStatus): string {
    switch (status) {
      case 'available':
        return 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/50 shadow-[0_0_12px_rgba(52,211,153,0.3)]';
      case 'occupied':
        return 'bg-cyan-500/20 text-cyan-400 border border-cyan-400/50 shadow-[0_0_12px_rgba(6,182,212,0.3)]';
      case 'reserved':
        return 'bg-amber-500/20 text-amber-300 border border-amber-400/50';
      case 'incoming':
        return 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/50 animate-pulse';
      case 'maintenance':
        return 'bg-rose-500/20 text-rose-300 border border-rose-400/50';
      default:
        return 'bg-slate-700 text-white';
    }
  }

  public getShippingLineColor(line?: string): string {
    if (!line) return 'bg-slate-800 text-white border-slate-700';
    const lower = line.toLowerCase();
    if (lower.includes('maersk')) return 'bg-sky-500/20 text-sky-400 border border-sky-400/50';
    if (lower.includes('msc')) return 'bg-amber-500/20 text-amber-400 border border-amber-400/50';
    if (lower.includes('cma')) return 'bg-rose-500/20 text-rose-400 border border-rose-400/50';
    if (lower.includes('hapag')) return 'bg-orange-500/20 text-orange-400 border border-orange-400/50';
    if (lower.includes('one')) return 'bg-pink-500/20 text-pink-400 border border-pink-400/50';
    if (lower.includes('evergreen')) return 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/50';
    return 'bg-slate-800 text-white border-slate-700';
  }

  public triggerToast(msg: string): void {
    this.actionToast.set(msg);
    setTimeout(() => {
      if (this.actionToast() === msg) {
        this.actionToast.set('');
      }
    }, 3500);
  }
}

import { DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { YardBlockRow, YardMetrics } from 'shared/types/dashboard/dashboard.interface';
import { CFS_GPS_SLOTS } from '../../../yard-map/yard-map-data';

declare const L: any;

export interface YardBlockBadge {
  name: string;
  occupancyPct: number;
  occupied: number;
  total: number;
}

@Component({
  selector: 'app-yard-overview',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './yard-overview.component.html',
  styleUrls: ['./yard-overview.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardOverviewComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer!: ElementRef<HTMLDivElement>;

  private readonly router = inject(Router);
  private map: any = null;
  private polygonLayerGroup: any = null;
  private badgeLayerGroup: any = null;

  public readonly liveCoordinates = signal<{ lat: number; lng: number }>({ lat: 18.9031, lng: 73.0466 });

  public readonly metrics = input<YardMetrics>({
    totalBlocks: 6,
    totalRows: 12,
    teuCapacity: 1200,
    currentTeu: 0,
    utilizationPercentage: 0,
  });
  public readonly yardRows = input<YardBlockRow[]>([]);

  public readonly activeView = signal<'map' | 'list'>('map');
  public readonly activeMapStyle = signal<'satellite' | 'street'>('satellite');

  public readonly blockBadges: YardBlockBadge[] = (() => {
    const blocks = [
      { key: 'A', name: 'Bay A (Blue)' },
      { key: 'B', name: 'Bay B (Orange)' },
      { key: 'C', name: 'Bay C (Green)' },
      { key: 'D', name: 'Bay D (Vermilion)' },
      { key: 'E', name: 'Bay E (Pink)' },
      { key: 'F', name: 'Bay F (Sky Blue)' },
      { key: 'G', name: 'Bay G (Yellow)' },
      { key: 'H', name: 'Bay H (Purple)' },
      { key: 'I', name: 'Bay I (Grey/Steel)' },
    ];
    return blocks.map((b) => {
      const bSlots = CFS_GPS_SLOTS.filter((s) => s.block === b.key);
      const total = bSlots.length;
      const occupied = bSlots.filter((s) => s.status === 'occupied').length;
      const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
      return { name: b.name, occupancyPct, occupied, total };
    });
  })();

  public readonly totalCapacity = computed(() => this.metrics()?.teuCapacity || 1200);
  public readonly usedCapacity = computed(() => this.metrics()?.currentTeu || 0);
  public readonly availableCapacity = computed(() => {
    const cap = this.totalCapacity();
    const used = this.usedCapacity();
    return Math.max(0, cap - used);
  });

  public readonly totalGeofencesCount = CFS_GPS_SLOTS.length;
  public readonly occupiedGeofencesCount = CFS_GPS_SLOTS.filter((s) => s.status === 'occupied').length;
  public readonly availableGeofencesCount = CFS_GPS_SLOTS.filter((s) => s.status === 'available').length;

  ngAfterViewInit(): void {
    if (this.activeView() === 'map') {
      setTimeout(() => this.initMap(), 60);
    }
  }

  public setView(view: 'map' | 'list'): void {
    this.activeView.set(view);
    if (view === 'map') {
      setTimeout(() => {
        this.initMap();
        if (this.map) {
          this.map.invalidateSize();
        }
      }, 60);
    }
  }

  public toggleMapStyle(style: 'satellite' | 'street'): void {
    this.activeMapStyle.set(style);
    this.initMap();
  }

  private initMap(): void {
    if (!this.mapContainer?.nativeElement) return;
    if (typeof L === 'undefined') return;

    if (this.map) {
      this.map.remove();
      this.map = null;
    }

    try {
      // Center at Sarveshwar CFS GPS coordinates: [18.9028, 73.0465]
      this.map = L.map(this.mapContainer.nativeElement, {
        center: [18.9028, 73.0465],
        zoom: 18.5,
        minZoom: 16,
        maxZoom: 21,
        zoomControl: false,
        attributionControl: false,
        scrollWheelZoom: true,
        smoothWheelZoom: true,
        touchZoom: true,
        doubleClickZoom: true,
        boxZoom: true,
      });

      if (this.map.scrollWheelZoom) {
        this.map.scrollWheelZoom.enable();
      }

      this.map.on('mousemove', (e: any) => {
        if (e?.latlng) {
          this.liveCoordinates.set({ lat: e.latlng.lat, lng: e.latlng.lng });
        }
      });

      // Base tile layer (Default to Pure High-Resolution Satellite without commercial POI clutter)
      const tileUrl =
        this.activeMapStyle() === 'satellite'
          ? 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}'
          : 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}';

      L.tileLayer(tileUrl, {
        maxZoom: 21,
        maxNativeZoom: 20,
      }).addTo(this.map);

      this.polygonLayerGroup = L.layerGroup().addTo(this.map);
      this.badgeLayerGroup = L.layerGroup().addTo(this.map);

      // Vibrant high-visibility Terminal Operating System (TOS) palette:
      // A–I Bay Layout Color Scheme (User specified color palette):
      // Bay A: Blue — #0072B2
      // Bay B: Orange — #E69F00
      // Bay C: Green — #009E73
      // Bay D: Vermilion — #D55E00
      // Bay E: Pink — #CC79A7
      // Bay F: Sky Blue — #56B4E9
      // Bay G: Yellow — #F0E442
      // Bay H: Purple — #7851A9
      // Bay I: Grey/Steel Blue — #5a85b0
      const blockColorMap: Record<string, { stroke: string; fill: string }> = {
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
        I: { stroke: '#5a85b0', fill: '#5a85b0' }, // Bay I: Grey/Steel Blue (Matching main map)
        HS: { stroke: '#D55E00', fill: '#D55E00' }, // Hazardous: Vermilion
      };

      // Render all surveyed geofences with clean high-visibility styling
      CFS_GPS_SLOTS.forEach((slot) => {
        const polyCoords = slot.polygon.map((pt) => [pt.lat, pt.lng]);
        const block = (slot.block || 'A').toUpperCase();
        const colors = blockColorMap[block] || { stroke: '#06b6d4', fill: '#0284c7' };
        const isOccupied = slot.status === 'occupied';

        const strokeColor = colors.stroke;
        const fillColor = colors.fill;
        const fillOpacity = isOccupied ? 0.38 : 0.18;
        const weight = 1.8;
        const opacity = 0.95;

        const polygon = L.polygon(polyCoords, {
          color: strokeColor,
          weight,
          opacity,
          fillColor,
          fillOpacity,
          className: 'yard-geofence-slot cursor-pointer',
        });

        const statusBadge = isOccupied
          ? '<span style="background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; padding: 2px 6px; border-radius: 4px; font-weight: 800; font-size: 9.5px; text-transform: uppercase;">OCCUPIED</span>'
          : '<span style="background: #dcfce7; color: #15803d; border: 1px solid #86efac; padding: 2px 6px; border-radius: 4px; font-weight: 800; font-size: 9.5px; text-transform: uppercase;">AVAILABLE</span>';

        polygon.bindTooltip(`
          <div class="cfs-light-popup-content" style="min-width: 175px; padding: 8px 10px; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; border-radius: 8px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 5px; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 4px;">
              <span style="font-family: monospace; font-size: 13px; font-weight: 900; color: #0f2851;">📍 ${slot.name}</span>
              ${statusBadge}
            </div>
            <div style="font-family: monospace; font-size: 10px; font-weight: 700; color: #0284c7; margin-bottom: 3px;">
              🌐 ${slot.center.lat.toFixed(6)}° N, ${slot.center.lng.toFixed(6)}° E
            </div>
            <div style="font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 3px;">
              ${slot.zoneType}
            </div>
            ${slot.containerNumber ? `<div style="font-family: monospace; font-size: 11px; font-weight: 800; color: #1e3a8a; background: #eff6ff; padding: 3px 6px; border-radius: 5px; border: 1px solid #bfdbfe; margin-top: 4px; display: flex; align-items: center; gap: 4px;"><span>📦</span> <span>${slot.containerNumber}</span></div>` : ''}
          </div>
        `, {
          sticky: true,
          direction: 'top',
          className: 'yard-light-dashboard-tooltip',
          offset: [0, -10],
          opacity: 1,
        });

        polygon.on('click', () => {
          this.navigateToYardMap();
        });

        this.polygonLayerGroup.addLayer(polygon);
      });

      // Render coordinates labels on each slot matching LOD visibility rules
      this.updateSlotLabels();

      this.map.on('zoomend moveend', () => {
        this.updateSlotLabels();
      });

      // Keep zoomed in by default on Sarveshwar CFS yard core container stacks
      this.map.setView([18.9031, 73.0466], 18.8);

      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
          this.updateSlotLabels();
        }
      }, 200);

    } catch (e) {
      console.warn('Leaflet map initialization skipped:', e);
    }
  }

  public getSlotOrientationAngle(slot: { polygon?: any[]; orientationAngle?: number }): number {
    if (typeof slot.orientationAngle === 'number') {
      return slot.orientationAngle;
    }
    if (!slot.polygon || slot.polygon.length < 3) return 0;
    const p1 = slot.polygon[0];
    const p2 = slot.polygon[1];
    const p3 = slot.polygon[2];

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

  private isVerticalSlot(slot: { polygon?: any[]; orientationAngle?: number }): boolean {
    const angle = this.getSlotOrientationAngle(slot);
    return Math.abs(angle) > 45 && Math.abs(angle) < 135;
  }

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

  // Render slot coordinate labels directly on each geofence
  // Zoomed Out (zoom < 20.0): Coordinates hidden to prevent dense overlapping text.
  // Zoomed In (zoom >= 20.0): All coordinates in viewport render uniformly and consistently.
  public updateSlotLabels(): void {
    if (!this.map || !this.badgeLayerGroup) return;
    this.badgeLayerGroup.clearLayers();

    const zoom = this.map.getZoom();
    if (zoom < 19.5) {
      // Zoomed out overview: no slot text clutter
      return;
    }

    const bounds = this.map.getBounds().pad(0.08);
    const visibleSlots = CFS_GPS_SLOTS.filter((slot) => bounds.contains([slot.center.lat, slot.center.lng]));

    for (const slot of visibleSlots) {
      const isOccupied = slot.status === 'occupied';
      const angle = this.getSlotOrientationAngle(slot);
      const isVertical = Math.abs(angle) > 45 && Math.abs(angle) < 135;
      const orientationClass = isVertical ? 'vertical-slot-badge' : 'horizontal-slot-badge';

      const baseTransform = 'translate(-50%, -50%)';
      const cssTransform = `${baseTransform} rotate(${angle}deg)`;

      const blockKey = (slot.block || 'A').toUpperCase();
      const labelHtml = `
        <div class="dark-slot-centroid-badge block-${blockKey} ${orientationClass} ${isOccupied ? 'occupied' : 'available'}"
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

      const marker = L.marker([slot.center.lat, slot.center.lng], {
        icon,
        interactive: false,
      });

      this.badgeLayerGroup.addLayer(marker);
    }
  }

  public navigateToYardMap(): void {
    this.router.navigate(['/yard-map']);
  }

  public zoomIn(): void {
    if (this.map) {
      this.map.zoomIn();
    }
  }

  public zoomOut(): void {
    if (this.map) {
      this.map.zoomOut();
    }
  }

  ngOnDestroy(): void {
    if (this.badgeLayerGroup) {
      this.badgeLayerGroup.clearLayers();
      this.badgeLayerGroup = null;
    }
    if (this.polygonLayerGroup) {
      this.polygonLayerGroup.clearLayers();
      this.polygonLayerGroup = null;
    }
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }
}




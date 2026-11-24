import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import * as L from 'leaflet';
import { YardMapService } from '../../../yard-map/yard-map.service';
import { buildGateLayer } from '../../../yard-map/gate-layer';
import { ParkingSlot } from '../../../yard-map/yard-map.models';

@Component({
  selector: 'app-yard-overview',
  standalone: true,
  templateUrl: './yard-overview.component.html',
  styleUrls: ['./yard-overview.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardOverviewComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer!: ElementRef<HTMLDivElement>;

  private readonly router = inject(Router);
  public readonly yardService = inject(YardMapService);

  private map: L.Map | null = null;
  private polygonLayerGroup: L.LayerGroup | null = null;

  // Exact yard bounds framing: shows entire terminal, the western pond, northern road, and surrounding area
  private readonly YARD_VIEW_BOUNDS: L.LatLngBoundsLiteral = [
    [18.9013, 73.0440],
    [18.9045, 73.0487],
  ];

  // High-visibility Terminal Operating System (TOS) palette matching the dashboard yard map:
  // Green: Import/Export (Block A, B)
  // Royal Blue: Empty Depot (Block C, ED)
  // Cyan: General / Reefer (Block D, H)
  // Orange: Staging / Trailer (Block E, F, EX)
  // Crimson: Customs Examination (Block I)
  // Blue: Heavy Ground (Block G)
  private readonly blockColorMap: Record<string, { stroke: string; fill: string }> = {
    A: { stroke: '#10b981', fill: '#10b981' }, // Import: Vivid Emerald Green
    B: { stroke: '#10b981', fill: '#10b981' }, // Export: Vivid Emerald Green
    BX: { stroke: '#10b981', fill: '#10b981' },
    C: { stroke: '#0171fd', fill: '#0171fd' }, // Empty Depot: Vivid Royal Blue
    ED: { stroke: '#0171fd', fill: '#0171fd' }, // Empty Depot: Vivid Royal Blue
    CX: { stroke: '#0171fd', fill: '#0171fd' },
    D: { stroke: '#06b6d4', fill: '#06b6d4' }, // General Staging: Vivid Cyan
    E: { stroke: '#f97316', fill: '#f97316' }, // Export Staging: Industrial Orange
    EX: { stroke: '#f97316', fill: '#f97316' },
    E9: { stroke: '#f97316', fill: '#f97316' },
    F: { stroke: '#f97316', fill: '#f97316' }, // Trailer Parking / Top horizontal strip: Industrial Orange
    '14': { stroke: '#f97316', fill: '#f97316' }, // Trailer Bay 14: Industrial Orange
    G: { stroke: '#0171fd', fill: '#0171fd' }, // Heavy Ground: Vivid Blue
    H: { stroke: '#06b6d4', fill: '#06b6d4' }, // Reefer Grid / Bottom strip: Vivid Cyan
    I: { stroke: '#ef4444', fill: '#ef4444' }, // Customs Examination: Safety Crimson Red
    HS: { stroke: '#f97316', fill: '#f97316' }, // Hazardous: Warning Orange
  };

  constructor() {
    // Reactively re-render slots whenever yardService.slots updates from the endpoint
    effect(() => {
      const slots = this.yardService.placedSlots();
      if (this.map && slots && slots.length > 0) {
        this.renderSlots(slots);
      }
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.initMap(), 60);
  }

  @HostListener('window:resize')
  public onWindowResize(): void {
    if (this.map) {
      this.map.invalidateSize();
      this.map.fitBounds(this.YARD_VIEW_BOUNDS, { padding: [2, 2] });
    }
  }

  private initMap(): void {
    if (!this.mapContainer?.nativeElement) return;

    if (this.map) {
      this.map.remove();
      this.map = null;
    }

    try {
      const mapOptions: any = {
        center: [18.90285, 73.04635],
        zoom: 17,
        zoomSnap: 0.1,
        zoomDelta: 0.5,
        minZoom: 15,
        maxZoom: 21,
        zoomControl: false,
        attributionControl: false,
        scrollWheelZoom: true,
        smoothWheelZoom: true,
        touchZoom: true,
        doubleClickZoom: true,
        boxZoom: true,
      };

      this.map = L.map(this.mapContainer.nativeElement, mapOptions);

      if (this.map.scrollWheelZoom) {
        this.map.scrollWheelZoom.enable();
      }

      // Base tile layer: High-Resolution Satellite
      const tileUrl = 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}';
      L.tileLayer(tileUrl, {
        maxZoom: 21,
        maxNativeZoom: 20,
      }).addTo(this.map);

      this.polygonLayerGroup = L.layerGroup().addTo(this.map);
      const gateMap = this.map;
      this.yardService.loadGates().subscribe((g) => this.map === gateMap && buildGateLayer(gateMap, g).addTo(gateMap));

      // Frame the entire yard and surroundings
      this.map.fitBounds(this.YARD_VIEW_BOUNDS, { padding: [2, 2] });

      // Initial render from current yardService slots
      const currentSlots = this.yardService.placedSlots();
      if (currentSlots && currentSlots.length > 0) {
        this.renderSlots(currentSlots);
      }

      // Fetch live parking spots from api/parking-spots
      this.yardService.loadParkingSpots().subscribe({
        next: (loadedSlots) => {
          if (this.map && loadedSlots && loadedSlots.length > 0) {
            this.renderSlots(loadedSlots);
          }
        },
      });

      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
          this.map.fitBounds(this.YARD_VIEW_BOUNDS, { padding: [2, 2] });
        }
      }, 150);

    } catch (e) {
      console.warn('Leaflet map initialization skipped:', e);
    }
  }

  // Render all parking slots with vibrant solid fills matching the target dashboard yard view
  private renderSlots(slots: ParkingSlot[]): void {
    const layerGroup = this.polygonLayerGroup;
    if (!this.map || !layerGroup) return;
    layerGroup.clearLayers();

    slots.forEach((slot) => {
      const polyCoords: [number, number][] =
        slot.polygonPoints && slot.polygonPoints.length >= 3
          ? slot.polygonPoints.map((pt) => [pt.lat, pt.lng] as [number, number])
          : [
              [slot.lat + 0.000025, slot.lng - 0.000012],
              [slot.lat - 0.000025, slot.lng - 0.000012],
              [slot.lat - 0.000025, slot.lng + 0.000012],
              [slot.lat + 0.000025, slot.lng + 0.000012],
            ];

      const block = (slot.block || 'A').toUpperCase();
      const colors = this.blockColorMap[block] || { stroke: '#06b6d4', fill: '#06b6d4' };
      const isOccupied = slot.status === 'occupied';

      const strokeColor = colors.stroke;
      const fillColor = colors.fill;
      const fillOpacity = 0.88;
      const weight = 1;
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
            🌐 ${slot.lat.toFixed(6)}° N, ${slot.lng.toFixed(6)}° E
          </div>
          <div style="font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 3px;">
            ${slot.zoneLabel || slot.zone}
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

      layerGroup.addLayer(polygon);
    });
  }

  public navigateToYardMap(): void {
    this.router.navigate(['/yard-map']);
  }

  ngOnDestroy(): void {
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

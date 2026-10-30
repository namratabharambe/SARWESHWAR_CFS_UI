import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { YardMapService } from '../../../yard-map/yard-map.service';
import { ParkingSlot } from '../../../yard-map/yard-map.models';

declare const L: any;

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

  private map: any = null;
  private polygonLayerGroup: any = null;

  // Vibrant high-visibility Terminal Operating System (TOS) palette:
  private readonly blockColorMap: Record<string, { stroke: string; fill: string }> = {
    A: { stroke: '#10b981', fill: '#059669' }, // Import: Vivid Terminal Emerald
    B: { stroke: '#10b981', fill: '#059669' }, // Export: Vivid Terminal Emerald
    BX: { stroke: '#10b981', fill: '#059669' },
    C: { stroke: '#3b82f6', fill: '#2563eb' }, // Empty Depot: Vivid Royal Blue
    ED: { stroke: '#3b82f6', fill: '#2563eb' }, // Empty Depot: Vivid Royal Blue
    CX: { stroke: '#3b82f6', fill: '#2563eb' },
    D: { stroke: '#06b6d4', fill: '#0284c7' }, // General Staging: Vivid Cyan / Sky Blue
    E: { stroke: '#f97316', fill: '#ea580c' }, // Export Staging: Industrial Orange
    EX: { stroke: '#f97316', fill: '#ea580c' },
    E9: { stroke: '#f97316', fill: '#ea580c' },
    F: { stroke: '#f97316', fill: '#ea580c' }, // Trailer Parking: Industrial Orange
    '14': { stroke: '#f97316', fill: '#ea580c' }, // Trailer Bay 14: Industrial Orange
    G: { stroke: '#6366f1', fill: '#4f46e5' }, // Heavy Ground: Vivid Indigo
    H: { stroke: '#06b6d4', fill: '#0891b2' }, // Reefer Grid: Arctic Ice Cyan
    I: { stroke: '#ef4444', fill: '#dc2626' }, // Customs Examination: Safety Crimson
    HS: { stroke: '#f59e0b', fill: '#d97706' }, // Hazardous: Warning Amber
  };

  constructor() {
    // Reactively re-render slots whenever yardService.slots updates from the endpoint
    effect(() => {
      const slots = this.yardService.slots();
      if (this.map && slots && slots.length > 0) {
        this.renderSlots(slots);
      }
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.initMap(), 60);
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

      // Base tile layer (High-Resolution Satellite without POI clutter)
      const tileUrl = 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}';

      L.tileLayer(tileUrl, {
        maxZoom: 21,
        maxNativeZoom: 20,
      }).addTo(this.map);

      this.polygonLayerGroup = L.layerGroup().addTo(this.map);

      // Initial render from current yardService slots
      const currentSlots = this.yardService.slots();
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

      // Keep zoomed in by default on Sarveshwar CFS yard core container stacks
      this.map.setView([18.9031, 73.0466], 18.8);

      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, 200);

    } catch (e) {
      console.warn('Leaflet map initialization skipped:', e);
    }
  }

  // Render all parking slots with clean high-visibility styling
  private renderSlots(slots: ParkingSlot[]): void {
    if (!this.map || !this.polygonLayerGroup) return;
    this.polygonLayerGroup.clearLayers();

    slots.forEach((slot) => {
      const polyCoords =
        slot.polygonPoints && slot.polygonPoints.length >= 3
          ? slot.polygonPoints.map((pt) => [pt.lat, pt.lng])
          : [
              [slot.lat + 0.000025, slot.lng - 0.000012],
              [slot.lat - 0.000025, slot.lng - 0.000012],
              [slot.lat - 0.000025, slot.lng + 0.000012],
              [slot.lat + 0.000025, slot.lng + 0.000012],
            ];

      const block = (slot.block || 'A').toUpperCase();
      const colors = this.blockColorMap[block] || { stroke: '#06b6d4', fill: '#0284c7' };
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

      this.polygonLayerGroup.addLayer(polygon);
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

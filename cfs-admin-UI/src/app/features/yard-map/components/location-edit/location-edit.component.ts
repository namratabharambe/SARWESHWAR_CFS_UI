import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { YardMapService } from '../../yard-map.service';
import { buildGateLayer } from '../../gate-layer';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';
import {
  LocationMasterRecord,
  VertexCoordinate,
  EXACT_LOCATION_MASTER_DATA,
} from '../location-master/location-master.models';

@Component({
  selector: 'app-location-edit',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './location-edit.component.html',
  styleUrls: ['./location-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationEditComponent implements AfterViewInit, OnDestroy {
  public readonly record = input.required<LocationMasterRecord>();
  public readonly cancelled = output<void>();
  public readonly saved = output<LocationMasterRecord>();

  public readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('locationLeafletMap');
  private map: L.Map | null = null;
  private readonly gates$ = inject(YardMapService).loadGates();
  private readonly i18n = inject(LocalizationService);
  private polygonLayer: L.Polygon | null = null;
  private vertexMarkersLayer: L.LayerGroup | null = null;

  // Active Tab: 'polygon' | 'additional'
  public readonly activeTab = signal<'polygon' | 'additional'>('polygon');

  // Interactive Polygon Drawing Mode
  public readonly isDrawing = signal<boolean>(false);
  public readonly tempDrawPoints = signal<{ lat: number; lng: number }[]>([]);
  private tempPolyline: L.Polyline | null = null;
  private tempMarkersLayer: L.LayerGroup | null = null;

  // Form Signals
  public readonly locationId = signal<string>('');
  public readonly block = signal<string>('A-01');
  public readonly bay = signal<string>('03');
  public readonly row = signal<string>('01');
  public readonly tier = signal<string>('01');
  public readonly slotType = signal<'Standard' | 'Reefer' | 'Empty' | 'Hazard'>('Standard');
  public readonly capacity = signal<"1 x 40'" | "1 x 20'" | "1 x 20'">("1 x 40'");
  public readonly reeferSupport = signal<boolean>(false);
  public readonly hazardSupport = signal<boolean>(false);
  public readonly maxTier = signal<number>(5);
  public readonly laneRestriction = signal<string>('None');
  public readonly sizeCompatibility = signal<{ c20: boolean; c40: boolean; c45: boolean }>({
    c20: true,
    c40: true,
    c45: false,
  });
  public readonly status = signal<'Available' | 'Occupied' | 'Blocked'>('Available');

  // Adjacency Signals
  public readonly adjacentNorth = signal<string>('');
  public readonly adjacentSouth = signal<string>('');
  public readonly adjacentEast = signal<string>('');
  public readonly adjacentWest = signal<string>('');

  // GPS Metadata Signals
  public readonly centerLat = signal<number>(19.07625);
  public readonly centerLng = signal<number>(72.90725);
  public readonly area = signal<number>(620);
  public readonly elevation = signal<number>(3.2);
  public readonly vertices = signal<VertexCoordinate[]>([]);

  // Toast feedback
  public readonly toastMessage = signal<string>('');

  // Dropdown options
  public readonly availableLocations = EXACT_LOCATION_MASTER_DATA;
  public readonly blockOptions = ['A-01', 'B-01', 'C-01', 'C-02', 'D-01', 'D-02', 'E-01', 'F-01', 'G-01', 'H-02', 'I-01'];
  public readonly slotTypeOptions: ('Standard' | 'Reefer' | 'Empty' | 'Hazard')[] = ['Standard', 'Reefer', 'Empty', 'Hazard'];
  public readonly capacityOptions: ("1 x 40'" | "1 x 20'" | "1 x 20'")[] = ["1 x 40'", "1 x 20'", "1 x 20'"];
  public readonly laneRestrictionOptions = ['None', 'One-way Inbound', 'One-way Outbound', 'Restricted Heavy'];

  constructor() {
    effect(() => {
      const rec = this.record();
      if (!rec) return;

      this.locationId.set(rec.location);
      this.block.set(rec.block);
      this.bay.set(rec.bay);
      this.row.set(rec.row);
      this.tier.set(rec.tier);
      this.slotType.set((rec.slotType as any) || 'Standard');
      this.capacity.set((rec.capacity as any) || "2 × 20'");
      this.reeferSupport.set(rec.reeferSupport ?? false);
      this.hazardSupport.set(rec.hazardSupport ?? false);
      this.maxTier.set(rec.maxTier ?? 5);
      this.laneRestriction.set(rec.laneRestriction ?? 'None');
      this.sizeCompatibility.set(rec.sizeCompatibility ? { ...rec.sizeCompatibility } : { c20: true, c40: true, c45: false });
      this.status.set((rec.status as any) || 'Available');

      this.adjacentNorth.set(rec.adjacentNorth ?? '');
      this.adjacentSouth.set(rec.adjacentSouth ?? '');
      this.adjacentEast.set(rec.adjacentEast ?? '');
      this.adjacentWest.set(rec.adjacentWest ?? '');

      this.centerLat.set(rec.centerLat ?? 19.07625);
      this.centerLng.set(rec.centerLng ?? 72.90725);
      this.area.set(rec.area ?? 620);
      this.elevation.set(rec.elevation ?? 3.2);
      this.vertices.set(rec.vertices ? [...rec.vertices] : []);

      if (this.map) {
        this.renderMapPolygon();
      }
    });
  }

  public ngAfterViewInit(): void {
    setTimeout(() => {
      this.initMiniMap();
    }, 60);
  }

  public ngOnDestroy(): void {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  private initMiniMap(): void {
    const el = this.mapContainer()?.nativeElement;
    if (!el) return;

    const lat = this.centerLat();
    const lng = this.centerLng();

    this.map = L.map(el, {
      center: [lat, lng],
      zoom: 19,
      zoomControl: false,
      attributionControl: false,
    });

    // High resolution satellite imagery
    L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      maxZoom: 22,
    }).addTo(this.map);
    const gateMap = this.map;
    this.gates$.subscribe((g) => this.map === gateMap && buildGateLayer(gateMap, g).addTo(gateMap));

    // Interactive Map Click for Polygon Drawing
    this.map.on('click', (e: L.LeafletMouseEvent) => {
      if (!this.isDrawing()) return;
      const clickedLat = +e.latlng.lat.toFixed(6);
      const clickedLng = +e.latlng.lng.toFixed(6);
      const updated = [...this.tempDrawPoints(), { lat: clickedLat, lng: clickedLng }];
      this.tempDrawPoints.set(updated);
      this.renderTempDrawing();
    });

    this.renderMapPolygon();
  }

  /**
   * When user types or changes the Location ID, automatically find the surveyed location
   * and focus the map directly on that place.
   */
  public onLocationIdChange(newId: string): void {
    this.locationId.set(newId);
    const clean = newId.trim().toUpperCase();
    const match = EXACT_LOCATION_MASTER_DATA.find(
      (m) =>
        m.location.toUpperCase() === clean ||
        m.location.replace(/[-\s]/g, '') === clean.replace(/[-\s]/g, '')
    );

    if (match) {
      this.block.set(match.block);
      this.bay.set(match.bay);
      this.row.set(match.row);
      this.tier.set(match.tier);
      this.slotType.set((match.slotType as any) || 'Standard');
      this.capacity.set((match.capacity as any) || "1 x 20'");
      this.status.set((match.status as any) || 'Available');
      this.adjacentNorth.set(match.adjacentNorth ?? '');
      this.adjacentSouth.set(match.adjacentSouth ?? '');
      this.adjacentEast.set(match.adjacentEast ?? '');
      this.adjacentWest.set(match.adjacentWest ?? '');
      this.centerLat.set(match.centerLat ?? 19.07625);
      this.centerLng.set(match.centerLng ?? 72.90725);
      this.area.set(match.area ?? 620);
      this.elevation.set(match.elevation ?? 3.2);
      this.vertices.set(match.vertices ? [...match.vertices] : []);

      this.renderMapPolygon();
      this.recenterMap();
      this.toastMessage.set(`Found location ${clean}! Map moved directly to this place.`);
      setTimeout(() => this.toastMessage.set(''), 3000);
    }
  }

  /**
   * Starts interactive polygon drawing on the current location map.
   */
  public startDrawing(): void {
    this.isDrawing.set(true);
    this.tempDrawPoints.set([]);

    if (this.polygonLayer) {
      this.polygonLayer.remove();
      this.polygonLayer = null;
    }
    if (this.vertexMarkersLayer) {
      this.vertexMarkersLayer.remove();
      this.vertexMarkersLayer = null;
    }

    this.toastMessage.set('Draw Mode: Click anywhere on the satellite image to place polygon corners.');
  }

  /**
   * Renders the in-progress polygon as the user clicks points on the map.
   */
  private renderTempDrawing(): void {
    if (!this.map) return;

    this.clearTempLayers();

    const points = this.tempDrawPoints();
    if (points.length === 0) return;

    const latLngs = points.map((p) => [p.lat, p.lng] as [number, number]);

    this.tempMarkersLayer = L.layerGroup().addTo(this.map);

    points.forEach((p, idx) => {
      L.circleMarker([p.lat, p.lng], {
        radius: 6,
        fillColor: '#ffffff',
        color: '#10b981',
        weight: 2.5,
        fillOpacity: 1,
      }).addTo(this.tempMarkersLayer!);
    });

    if (points.length >= 2) {
      this.tempPolyline = L.polyline(latLngs, {
        color: '#10b981',
        weight: 2.5,
        dashArray: '4, 4',
      }).addTo(this.map);
    }

    // Live update vertices list during drawing
    const previewVertices: VertexCoordinate[] = points.map((p, idx) => ({
      id: idx + 1,
      lat: p.lat,
      lng: p.lng,
    }));
    this.vertices.set(previewVertices);
    this.recalculateCenterAndArea(previewVertices);
  }

  /**
   * Completes the drawn polygon, calculates exact area and center coordinates.
   */
  public finishDrawing(): void {
    const points = this.tempDrawPoints();
    if (points.length < 3) {
      this.toastMessage.set('Please click at least 3 points on the satellite map to complete the polygon.');
      return;
    }

    const newVertices: VertexCoordinate[] = points.map((p, idx) => ({
      id: idx + 1,
      lat: p.lat,
      lng: p.lng,
    }));

    this.vertices.set(newVertices);
    this.isDrawing.set(false);
    this.clearTempLayers();

    this.recalculateCenterAndArea(newVertices);
    this.renderMapPolygon();

    this.toastMessage.set(`Polygon saved with ${newVertices.length} vertices! Area: ${this.area()} m²`);
    setTimeout(() => this.toastMessage.set(''), 3500);
  }

  /**
   * Cancels drawing mode and restores previous polygon.
   */
  public cancelDrawing(): void {
    this.isDrawing.set(false);
    this.clearTempLayers();
    this.vertices.set([...this.record().vertices]);
    this.recalculateCenterAndArea(this.vertices());
    this.renderMapPolygon();
    this.toastMessage.set('');
  }

  private clearTempLayers(): void {
    if (this.tempPolyline) {
      this.tempPolyline.remove();
      this.tempPolyline = null;
    }
    if (this.tempMarkersLayer) {
      this.tempMarkersLayer.remove();
      this.tempMarkersLayer = null;
    }
  }

  /**
   * Renders the finished polygon with draggable corner handle markers.
   */
  public renderMapPolygon(): void {
    if (!this.map) return;

    if (this.polygonLayer) {
      this.polygonLayer.remove();
      this.polygonLayer = null;
    }
    if (this.vertexMarkersLayer) {
      this.vertexMarkersLayer.remove();
      this.vertexMarkersLayer = null;
    }

    const verts = this.vertices();
    if (verts.length === 0) return;

    const latLngs = verts.map((v) => [v.lat, v.lng] as [number, number]);

    // Green filled polygon matching screenshot
    this.polygonLayer = L.polygon(latLngs, {
      color: '#10b981',
      fillColor: '#10b981',
      fillOpacity: 0.58,
      weight: 2.5,
    }).addTo(this.map);

    // Draggable vertex handles at each corner
    this.vertexMarkersLayer = L.layerGroup().addTo(this.map);

    verts.forEach((v, idx) => {
      const handleIcon = L.divIcon({
        className: 'polygon-vertex-handle',
        html: `<div style="width:14px;height:14px;background:#ffffff;border:2.5px solid #10b981;border-radius:50%;cursor:move;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });

      const marker = L.marker([v.lat, v.lng], {
        draggable: true,
        icon: handleIcon,
      });

      // Interactive drag update of polygon corners
      marker.on('drag', (e: L.LeafletEvent) => {
        const m = e.target as L.Marker;
        const pos = m.getLatLng();
        const updated = [...this.vertices()];
        updated[idx] = {
          ...updated[idx],
          lat: +pos.lat.toFixed(6),
          lng: +pos.lng.toFixed(6),
        };
        this.vertices.set(updated);

        if (this.polygonLayer) {
          this.polygonLayer.setLatLngs(updated.map((pt) => [pt.lat, pt.lng]));
        }
        this.recalculateCenterAndArea(updated);
      });

      marker.on('dragend', () => {
        this.renderMapPolygon();
      });

      marker.addTo(this.vertexMarkersLayer!);
    });

    this.map.fitBounds(this.polygonLayer.getBounds(), {
      padding: [40, 40],
      maxZoom: 20,
    });
    this.map.invalidateSize();
  }

  /**
   * Automatically calculates Center Coordinates and Real-world Area in m²
   */
  private recalculateCenterAndArea(verts: VertexCoordinate[]): void {
    if (verts.length === 0) return;

    const avgLat = verts.reduce((acc, v) => acc + v.lat, 0) / verts.length;
    const avgLng = verts.reduce((acc, v) => acc + v.lng, 0) / verts.length;
    this.centerLat.set(+avgLat.toFixed(5));
    this.centerLng.set(+avgLng.toFixed(5));

    // Geodesic Shoelace calculation
    if (verts.length >= 3) {
      const rad = Math.PI / 180;
      const mPerDegLat = 111139;
      const mPerDegLng = 111139 * Math.cos(avgLat * rad);

      let sum = 0;
      for (let i = 0; i < verts.length; i++) {
        const j = (i + 1) % verts.length;
        const xi = verts[i].lng * mPerDegLng;
        const yi = verts[i].lat * mPerDegLat;
        const xj = verts[j].lng * mPerDegLng;
        const yj = verts[j].lat * mPerDegLat;
        sum += xi * yj - xj * yi;
      }

      const calculatedArea = Math.round(Math.abs(sum) / 2);
      if (calculatedArea > 0) {
        this.area.set(calculatedArea);
      }
    }
  }

  /**
   * Updates coordinates manually typed in the Vertices table
   */
  public updateVertexCoord(id: number, lat: any, lng: any): void {
    const numLat = parseFloat(lat);
    const numLng = parseFloat(lng);
    if (isNaN(numLat) || isNaN(numLng)) return;

    const updated = this.vertices().map((v) =>
      v.id === id ? { ...v, lat: numLat, lng: numLng } : v
    );
    this.vertices.set(updated);
    this.recalculateCenterAndArea(updated);
    this.renderMapPolygon();
  }

  public zoomIn(): void {
    this.map?.zoomIn();
  }

  public zoomOut(): void {
    this.map?.zoomOut();
  }

  public recenterMap(): void {
    if (this.polygonLayer && this.map) {
      this.map.fitBounds(this.polygonLayer.getBounds(), {
        padding: [40, 40],
        maxZoom: 20,
      });
    } else if (this.map) {
      this.map.panTo([this.centerLat(), this.centerLng()]);
    }
  }

  public addVertex(): void {
    const current = this.vertices();
    const last = current[current.length - 1] || { lat: this.centerLat(), lng: this.centerLng() };
    const nextId = current.length > 0 ? Math.max(...current.map((v) => v.id)) + 1 : 1;
    const updated = [
      ...current,
      { id: nextId, lat: +(last.lat + 0.0001).toFixed(6), lng: +(last.lng + 0.0001).toFixed(6) },
    ];
    this.vertices.set(updated);
    this.recalculateCenterAndArea(updated);
    this.renderMapPolygon();
  }

  public removeVertex(id: number): void {
    const updated = this.vertices().filter((v) => v.id !== id);
    this.vertices.set(updated);
    this.recalculateCenterAndArea(updated);
    this.renderMapPolygon();
  }

  public toggleSize(key: 'c20' | 'c40' | 'c45'): void {
    const cur = this.sizeCompatibility();
    this.sizeCompatibility.set({
      ...cur,
      [key]: !cur[key],
    });
  }

  public onCancel(): void {
    this.cancelled.emit();
  }

  public onRequestApproval(): void {
    const updatedRecord: LocationMasterRecord = {
      ...this.record(),
      location: this.locationId(),
      block: this.block(),
      bay: this.bay(),
      row: this.row(),
      tier: this.tier(),
      slotType: this.slotType(),
      capacity: this.capacity(),
      reeferSupport: this.reeferSupport(),
      hazardSupport: this.hazardSupport(),
      maxTier: this.maxTier(),
      laneRestriction: this.laneRestriction(),
      sizeCompatibility: this.sizeCompatibility(),
      status: this.status(),
      occupied: this.status() === 'Occupied' ? 'Yes' : 'No',
      centerLat: this.centerLat(),
      centerLng: this.centerLng(),
      area: this.area(),
      elevation: this.elevation(),
      vertices: [...this.vertices()],
      adjacentNorth: this.adjacentNorth(),
      adjacentSouth: this.adjacentSouth(),
      adjacentEast: this.adjacentEast(),
      adjacentWest: this.adjacentWest(),
    };

    this.toastMessage.set(this.i18n.translate('YARD.APPROVAL_REQUESTED', { location: updatedRecord.location }));
    setTimeout(() => {
      this.saved.emit(updatedRecord);
    }, 1200);
  }
}

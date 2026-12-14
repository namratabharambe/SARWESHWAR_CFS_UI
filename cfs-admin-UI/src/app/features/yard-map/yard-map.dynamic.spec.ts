import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { YardMapComponent } from './yard-map.component';
import { YardMapService } from './yard-map.service';

describe('Yard Map dynamic API slots and design', () => {
  let httpMock: HttpTestingController;
  let service: YardMapService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [YardMapComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(YardMapService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  it('starts empty with no hardcoded old parking spots before api/parking-spots responds', () => {
    expect(service.slots()).toEqual([]);
    expect(service.placedSlots()).toEqual([]);
  });

  it('uses backend polygon, orientation, design colors, and names dynamically even for legacy slot names', () => {
    const customPolygon = [
      { lat: 19.0001, lng: 74.0001 },
      { lat: 19.0001, lng: 74.0002 },
      { lat: 19.0002, lng: 74.0002 },
      { lat: 19.0002, lng: 74.0001 },
    ];

    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([
        {
          id: 'dyn-f11',
          name: 'F-11-A',
          block: 'NORTH',
          bay: '11',
          row: 'A',
          activeContainers: 1,
          containerNumber: 'CONT1234567',
          zoneLabel: 'North Export Zone',
          cycle: 'Custom Express Cycle',
          strokeColor: '#123456',
          fillColor: '#abcdef',
          polygonPoints: customPolygon,
        },
        {
          id: 'dyn-e33',
          name: 'NEW-01-B',
          centerLatitude: 19.001,
          centerLongitude: 74.001,
          lengthMeters: 12.19,
          widthMeters: 2.44,
          orientationAngle: 30,
          activeContainers: 0,
        },
      ]);
    }

    const slots = service.slots();
    expect(slots.map((s) => s.name)).toEqual(['F-11-A', 'NEW-01-B']);
    expect(slots[0]).toMatchObject({
      block: 'NORTH',
      zoneLabel: 'North Export Zone',
      cycle: 'Custom Express Cycle',
      status: 'available',
      containerNumber: undefined,
      strokeColor: '#123456',
      fillColor: '#abcdef',
      polygonPoints: customPolygon,
    });
    expect(slots[1]).toMatchObject({
      block: 'NEW',
      orientationAngle: 30,
      lengthMeters: 12.19,
      widthMeters: 2.44,
    });
    expect(slots[1].polygonPoints?.length).toBe(4);
  });

  it('removes old parking spots and updates block clusters when backend spots change or become empty', () => {
    const fixture = TestBed.createComponent(YardMapComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;

    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([
        { id: '1', name: 'A-1-A', centerLatitude: 18.902, centerLongitude: 73.046, activeContainers: 0 },
        { id: 'd1', name: 'D-1-A', centerLatitude: 18.9023, centerLongitude: 73.0463, activeContainers: 0 },
        { id: 'dx1', name: 'DX-1-A', centerLatitude: 18.9024, centerLongitude: 73.0464, activeContainers: 1 },
      ]);
    }
    expect(cmp.allSlots().map((s) => s.name)).toEqual(['A-1-A', 'D-1-A', 'DX-1-A']);
    expect(cmp.blockClusters().map((b) => b.block)).toEqual(['A', 'D']);
    expect(cmp.blockClusters()[0]).toMatchObject({
      block: 'A',
      centerLat: 18.90270,
      centerLng: 73.04742,
    });
    expect(cmp.blockClusters()[1]).toMatchObject({
      block: 'D',
      centerLat: 18.90239,
      centerLng: 73.04640,
      totalSlots: 2,
      occupiedSlots: 0,
    });

    // Only real yard-event drops mark slots as occupied on the map
    service.eventDrops.set([
      { taskId: '', containerNo: 'CONT1234567', cycle: '', location: 'DX-1-A-G', taskType: 'YARD_EVENT', status: 'Completed', priority: '', source: 'Yard event', equipmentId: '', operatorName: '', due: 0, createdAt: 1, containerSize: '20FT' },
    ]);
    expect(cmp.blockClusters()[1].occupiedSlots).toBe(1);

    // Backend replaces block A spot with a new block Z spot
    service.loadParkingSpots().subscribe();
    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([
        { id: '2', name: 'Z-9-C', block: 'Z', centerLatitude: 18.91, centerLongitude: 73.05, activeContainers: 1 },
      ]);
    }
    expect(cmp.allSlots().map((s) => s.name)).toEqual(['Z-9-C']);
    expect(cmp.blockClusters().map((b) => b.block)).toEqual(['Z']);
    expect(cmp.blockClusters()[0]).toMatchObject({
      block: 'Z',
      centerLat: 18.91,
      centerLng: 73.05,
      totalSlots: 1,
      occupiedSlots: 0,
    });

    // Backend removes all spots -> UI shows zero old spots
    service.loadParkingSpots().subscribe();
    for (const r of httpMock.match((req) => req.url.includes('parking-spots'))) {
      r.flush([]);
    }
    expect(cmp.allSlots()).toEqual([]);
    expect(cmp.blockClusters()).toEqual([]);
  });
});

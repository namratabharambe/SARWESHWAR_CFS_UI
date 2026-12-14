import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { EQUIPMENT_ROUTES } from './equipment.routes';
import { EquipmentMasterPageComponent, GateMasterPageComponent } from './equipment-pages.component';
import { YardMapFocus } from 'app/features/yard-map/yard-map-focus';
import { GateMasterRecord } from 'app/features/yard-map/components/gate-master/gate-master.models';
import { EquipmentRecord } from 'app/features/yard-map/components/equipment-master/equipment-master.models';

describe('Equipment module', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  it('has Equipment Master (the default) and Gate Master tabs', async () => {
    expect(EQUIPMENT_ROUTES.find((r) => r.path === '')?.redirectTo).toBe('master');
    expect(await EQUIPMENT_ROUTES.find((r) => r.path === 'master')!.loadComponent!()).toBe(EquipmentMasterPageComponent);
    expect(await EQUIPMENT_ROUTES.find((r) => r.path === 'gates')!.loadComponent!()).toBe(GateMasterPageComponent);
  });

  it('shows the Yard Map screens as they are', () => {
    const eq = TestBed.createComponent(EquipmentMasterPageComponent);
    eq.detectChanges();
    expect((eq.nativeElement as HTMLElement).querySelector('app-equipment-master')).not.toBeNull();
    const gate = TestBed.createComponent(GateMasterPageComponent);
    gate.detectChanges();
    expect((gate.nativeElement as HTMLElement).querySelector('app-gate-master')).not.toBeNull();
  });

  it('"View on map" opens the Yard Map with the gate / equipment waiting to be shown', () => {
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const focus = TestBed.inject(YardMapFocus);
    const gate = { gateId: 'G1', name: 'Gate In', lat: 18.9, lng: 73.04 } as GateMasterRecord;
    (TestBed.createComponent(GateMasterPageComponent).componentInstance as any).showGate(gate);
    expect(nav).toHaveBeenCalledWith(['/yard-map']);
    expect(focus.take()).toEqual({ kind: 'gate', gate });
    expect(focus.pending()).toBeNull(); // shown once

    const equipment = { equipmentId: 'RS-01' } as EquipmentRecord;
    (TestBed.createComponent(EquipmentMasterPageComponent).componentInstance as any).showEquipment(equipment);
    expect(focus.take()).toEqual({ kind: 'equipment', equipment });
  });
});

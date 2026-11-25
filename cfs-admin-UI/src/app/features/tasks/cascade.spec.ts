import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { TaskApi, mapContainerMove, mapTask, sizeFt } from './task-api';

describe('POST /tasks/linked', () => {
  it('sends the backend body as is and reads the created tasks', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TaskApi);
    const http = TestBed.inject(HttpTestingController);
    const body = {
      TargetContainerNo: 'TCKU6170290',
      Notes: 'Planned linked dig-out and pickup task chain',
      Tasks: [
        { Type: 'REHANDLE', Priority: 'HIGH', ContainerNo: 'HAMU1452904', ContainerSize: '40FT', Source: 'B-2-B-2', Destination: 'B-2-A-G', Notes: 'Dig-out step 1: Move blocking container' },
        { Type: 'PICKUP', Priority: 'MEDIUM', ContainerNo: 'TCKU6170290', ContainerSize: '40FT', Source: 'B-1-B-G', Destination: 'GATE', Notes: 'Main target pickup task' },
      ],
    };
    const done = firstValueFrom(api.createLinked(body));
    const req = http.expectOne((r) => r.url.endsWith('/tasks/linked'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ tasks: [{ id: 'TSK-001020', containerNo: 'HAMU1452904' }, { id: 'TSK-001021', containerNo: 'TCKU6170290' }] });
    expect((await done).map((t) => t.id)).toEqual(['TSK-001020', 'TSK-001021']);
  });

  it('reads a linked main task with its subTasks from GET /tasks', () => {
    const t = mapTask({ id: 'TSK-001015', type: 'PICKUP', status: 'WAITING', groupId: 'GRP-8431957B', subTasks: [{ id: 'TSK-001013', type: 'REHANDLE', status: 'UNASSIGNED' }, { id: 'TSK-001014', type: 'REHANDLE', status: 'WAITING' }] });
    expect(t.subTasks?.map((s) => `${s.id} ${s.type} ${s.status}`)).toEqual(['TSK-001013 Rehandle Unassigned', 'TSK-001014 Rehandle Waiting']);
    expect(mapTask({ id: 'X', subTasks: null }).subTasks).toBeUndefined();
  });

  it('writes sizes the way the linked API takes them', () => {
    expect([sizeFt('40'), sizeFt("40' Dry"), sizeFt(20), sizeFt('')]).toEqual(['40FT', '40FT', '20FT', undefined]);
  });
});

/** Parking AI container-move answer for a container under another one (shortened from the live response). */
const CASCADING = {
  mode: 'CASCADING_PICK',
  source_location: 'F-2-A-G',
  container_number: 'SUDU6755180',
  status: 'SUCCESS',
  recommended_slot: null,
  candidates: [],
  target_location: 'F-2-A-G',
  can_pick_immediately: false,
  total_blockers: 1,
  ai_rationale: 'Container SUDU6755180 at F-2-A-G (Tier G) is blocked by 1 upper container(s).',
  cascading_steps: [
    {
      step_number: 1,
      blocker_container_number: 'MSNU6683964',
      blocker_size: 40,
      blocker_weight_kg: 24000,
      current_location: 'F-2-A-1',
      recommended_buffer_slot: 'F-2-B-1',
      suggested_buffer_slots: [
        { rank: 2, ai_score: 72.25, parking_location: 'F-2-C-G', distance_meters: 5.1, physical_spot_names: ['F-1-C', 'F-3-C'] },
        { rank: 1, ai_score: 99.9, parking_location: 'F-2-B-1', distance_meters: 2.5, is_nearest: true, physical_spot_names: ['F-1-B', 'F-3-B'] },
      ],
      instruction: 'Step 1: Unstack blocker MSNU6683964 (40FT) at tier 2 (F-2-A-1) and relocate to buffer slot F-2-B-1.',
    },
  ],
};

describe('Parking AI cascading pick', () => {
  it('reads each blocker, where it is, and the AI buffer slots best first', () => {
    const rec = mapContainerMove(CASCADING);
    expect(rec.suggested).toBeUndefined(); // no allocation: the target is to be picked, not placed
    expect(rec.cascade).toMatchObject({ target: 'F-2-A-G', totalBlockers: 1, canPickNow: false });
    const [step] = rec.cascade!.steps;
    expect(step).toMatchObject({ step: 1, containerNo: 'MSNU6683964', size: 40, from: 'F-2-A-1', buffer: 'F-2-B-1' });
    expect(step.options.map((o) => `${o.slot} ${o.score}`)).toEqual(['F-2-B-1 100', 'F-2-C-G 72']);
  });

  it('has no cascade for a normal allocation', () => {
    expect(mapContainerMove({ mode: 'ALLOCATION', recommended_slot: { parking_location: 'B-2-B-3', ai_score: 99.9 }, candidates: [] }).cascade).toBeUndefined();
  });
});

describe('task list order of a cascading task', () => {
  it('lists Main on top and its Sub tasks by dependency: the bottom row is done first', async () => {
    const { taskLines } = await import('./task-models');
    const t = (id: string, dependsOn: string[] = []) => ({ id, operator: 'Unassigned', dependsOn }) as any;
    // GET /tasks: TSK-001015 (Main, pickup) waits for 014; 014 (dig-out step 2) waits for 013 (step 1).
    const main = { ...t('TSK-001015', ['TSK-001014']), subTasks: [t('TSK-001013'), t('TSK-001014', ['TSK-001013'])] };
    expect(taskLines([main]).map((l) => `${l.role} ${l.t.id}`)).toEqual(['Main TSK-001015', 'Sub TSK-001014', 'Sub TSK-001013']);
  });
});

describe('cascading chain in work order (stacker operator header)', () => {
  it('runs first Sub ... last Sub, then Main', async () => {
    const { chainOrder } = await import('./task-models');
    const t = (id: string, dependsOn: string[] = []) => ({ id, operator: 'Unassigned', dependsOn }) as any;
    const main = { ...t('TSK-001015', ['TSK-001014']), subTasks: [t('TSK-001014', ['TSK-001013']), t('TSK-001013')] };
    expect(chainOrder(main).map((x) => x.id)).toEqual(['TSK-001013', 'TSK-001014', 'TSK-001015']);
  });
});

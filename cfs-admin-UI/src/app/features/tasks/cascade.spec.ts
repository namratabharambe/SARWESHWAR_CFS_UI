import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { TaskApi, mapContainerMove } from './task-api';

describe('POST /tasks/cascading', () => {
  it('sends the Swagger body (no empty or extra fields) and reads the tasks of the answer', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(TaskApi);
    const http = TestBed.inject(HttpTestingController);
    const done = firstValueFrom(api.createCascading('sudu6755180', { source: 'F-2-A-G', destination: '' }));
    const req = http.expectOne((r) => r.url.endsWith('/tasks/cascading'));
    expect(req.request.body).toEqual({ containerNo: 'SUDU6755180', source: 'F-2-A-G' });
    req.flush({ groupId: 'GRP-3408408D', tasks: [{ id: 'TSK-001011', seq: 1, status: 'UNASSIGNED', containerNo: 'SUDU6755180', source: 'F-2-A-G', destination: 'B-04-01' }] });
    const tasks = await done;
    expect(tasks.map((t) => t.id)).toEqual(['TSK-001011']);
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

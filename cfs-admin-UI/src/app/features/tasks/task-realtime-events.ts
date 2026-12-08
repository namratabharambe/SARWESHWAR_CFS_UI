import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Payload of the YardOps hub event `TaskStatusUpdated`. Backend statuses (COMPLETED, IN_PROGRESS ...) differ from the UI
 * TStatus values: never cast this to Task. It is only a hint to reload from the REST API, which stays authoritative.
 */
export interface TaskStatusNotification {
  taskId: string;
  clientId: string;
  siteId: string;
  containerNo: string;
  type: string;
  status: string;
  previousStatus: string;
  source: string;
  destination: string;
  previousDestination: string | null;
  equipmentId: string | null;
  operatorId: string | null;
  operatorName: string | null;
  completedAt: string | null;
  updatedAt: string;
  changedBy: string;
  trigger: string;
  yardEventId: string | null;
  unlockedTaskIds: string[] | null;
}

export interface LiveInvalidation {
  epoch: number;
  taskId?: string;
  status?: string;
}

/**
 * Invalidation bus between the SignalR service and TaskStore. Each client / site scope gets a new epoch, so a delayed
 * invalidation from the previous scope is dropped after a site switch. Not a notification inbox.
 */
@Injectable({ providedIn: 'root' })
export class TaskRealtimeEvents {
  private epoch = 0;
  private readonly subject = new Subject<LiveInvalidation>();
  readonly invalidations$ = this.subject.asObservable();

  reset(): number {
    return ++this.epoch;
  }
  snapshot(): number {
    return this.epoch;
  }
  isCurrent(value: LiveInvalidation): boolean {
    return value.epoch === this.epoch;
  }
  publish(epoch: number, info?: { taskId?: string; status?: string }): void {
    if (epoch === this.epoch) this.subject.next({ epoch, ...info });
  }
}

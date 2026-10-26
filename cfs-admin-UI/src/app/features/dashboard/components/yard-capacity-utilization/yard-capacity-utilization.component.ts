import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';

export interface BlockUsage {
  name: string;
  type: string;
  capacity: number;
  occupied: number;
  percentage: number;
  color: string;
}

const R = 40;
const CIRC = 2 * Math.PI * R;

// Block names only: the API has no per-block capacity or occupancy yet, so every figure shows 0.
const BLOCKS = [
  { name: 'Block A & B', type: 'Import / Export', color: '#10b981' },
  { name: 'Block C', type: 'Empty Depot', color: '#3b82f6' },
  { name: 'Block D', type: 'General Yard', color: '#06b6d4' },
  { name: 'Block E & F', type: 'Reefer / Staging', color: '#f97316' },
];

@Component({
  selector: 'app-yard-capacity-utilization',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './yard-capacity-utilization.component.html',
  styleUrls: ['./yard-capacity-utilization.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardCapacityUtilizationComponent {
  public readonly maxTeu = 0;
  public readonly currentTeu = 0;
  public readonly availableTeu = 0;
  public readonly totalUtilization = 0;
  public readonly circumference = CIRC;

  public readonly blocks: BlockUsage[] = BLOCKS.map((b) => ({ ...b, capacity: 0, occupied: 0, percentage: 0 }));
}

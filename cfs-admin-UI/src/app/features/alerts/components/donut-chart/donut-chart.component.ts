import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DonutSegment } from '../../alerts.models';

@Component({
  selector: 'app-donut-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="relative flex items-center justify-center" [style.width.px]="size()" [style.height.px]="size()">
      <svg
        [attr.viewBox]="'0 0 ' + viewBoxSize + ' ' + viewBoxSize"
        [style.width.px]="size()"
        [style.height.px]="size()"
        class="overflow-visible"
      >
        <!-- Background track ring -->
        <circle
          [attr.cx]="center"
          [attr.cy]="center"
          [attr.r]="radius"
          fill="none"
          stroke="#f1f5f9"
          class="dark:stroke-slate-800"
          [attr.stroke-width]="strokeWidth()"
        />

        <!-- Donut slices -->
        @for (slice of computedSlices(); track slice.label) {
          <circle
            [attr.cx]="center"
            [attr.cy]="center"
            [attr.r]="radius"
            fill="none"
            [attr.stroke]="slice.color"
            [attr.stroke-width]="strokeWidth()"
            [attr.stroke-dasharray]="slice.dashArray"
            [attr.stroke-dashoffset]="slice.dashOffset"
            [attr.transform]="'rotate(-90 ' + center + ' ' + center + ')'"
            class="transition-all duration-300 hover:opacity-85 cursor-pointer"
            (click)="segmentClick.emit(slice.raw)"
          >
            <title>{{ slice.label }}: {{ slice.percent }}%</title>
          </circle>
        }
      </svg>

      <!-- Center Typography -->
      <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
        <span class="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none">
          {{ centerValue() }}
        </span>
        <span class="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 leading-none">
          {{ centerLabel() }}
        </span>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-block;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DonutChartComponent {
  public readonly segments = input.required<DonutSegment[]>();
  public readonly centerValue = input<string>('');
  public readonly centerLabel = input<string>('');
  public readonly size = input<number>(140);
  public readonly strokeWidth = input<number>(24);

  public readonly segmentClick = output<DonutSegment>();

  public readonly viewBoxSize = 160;
  public readonly center = 80;
  public readonly radius = 54;
  public readonly circumference = 2 * Math.PI * 54; // ~339.292

  public readonly computedSlices = computed(() => {
    const list = this.segments() || [];
    let cumulative = 0;

    return list.map((item) => {
      const sliceLength = (item.percent / 100) * this.circumference;
      // Add a tiny gap between segments if multiple items
      const gap = list.length > 1 ? 1.5 : 0;
      const visibleLength = Math.max(0, sliceLength - gap);
      const dashArray = `${visibleLength} ${this.circumference - visibleLength}`;
      const dashOffset = -((cumulative / 100) * this.circumference);

      cumulative += item.percent;

      return {
        label: item.label,
        percent: item.percent,
        color: item.color,
        dashArray,
        dashOffset,
        raw: item,
      };
    });
  });
}

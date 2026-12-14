import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from 'app/shared/pipes';

const BLOCKS = ['A-12', 'B-04', 'B-06', 'C-10', 'C-06', 'D-04', 'A-08', 'C-03', 'D-01'];
const S = 30;
const TH = 0.45;
const proj = (x: number, y: number, z: number): [number, number] => [(x - y) * S * 0.866, (x + y) * S * 0.5 - z * S * TH];
const pts = (l: [number, number, number][]) => l.map(([x, y, z]) => proj(x, y, z).join(',')).join(' ');

interface Poly { pts: string; fill: string; block: string }

/** Screen 14: isometric digital twin with filters, layer toggles and block selection. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-twin',
  imports: [FormsModule, RouterLink, TranslatePipe],
  template: `
    <div class="twin">
      <aside class="rail op-card">
        <h2>{{ 'COMMON.FILTERS' | translate }}</h2>
        <label class="op-field"><span>{{ 'YARD_MAP.BLOCK' | translate }}</span>
          <select [ngModel]="block()" (ngModelChange)="block.set($event)"><option value="">{{ 'OPERATOR.ALL_BLOCKS' | translate }}</option>@for (b of blocks; track b) { <option>{{ b }}</option> }</select></label>
        <label class="op-field"><span>{{ 'OPERATOR.MAX_HEIGHT_TIERS' | translate }}</span>
          <select [ngModel]="maxTier()" (ngModelChange)="maxTier.set(+$event)"><option [ngValue]="3">{{ 'OPERATOR.TIERS_3' | translate }}</option><option [ngValue]="2">{{ 'OPERATOR.TIERS_2' | translate }}</option><option [ngValue]="1">{{ 'OPERATOR.TIERS_1' | translate }}</option></select></label>
        <label class="op-row sw"><input type="checkbox" [checked]="route()" (change)="route.set(!route())" /> {{ 'OPERATOR.SHOW_ROUTE' | translate }}</label>
        <label class="op-row sw"><input type="checkbox" [checked]="safety()" (change)="safety.set(!safety())" /> {{ 'OPERATOR.SHOW_SAFETY_ZONES' | translate }}</label>
        <label class="op-row sw"><input type="checkbox" [checked]="labels()" (change)="labels.set(!labels())" /> {{ 'OPERATOR.SHOW_LABELS' | translate }}</label>
      </aside>
      <section class="stage">
        <svg viewBox="-440 -20 940 560" preserveAspectRatio="xMidYMid meet" role="img" [attr.aria-label]="'OPERATOR.TWIN_ARIA' | translate">
          <rect x="-440" y="-20" width="940" height="560" fill="#16213a" />
          @for (p of polys(); track $index) {
            <polygon [attr.points]="p.pts" [attr.fill]="p.fill" stroke="#0f172a" stroke-width=".6" [attr.opacity]="!block() || block() === p.block ? 1 : .25" (click)="select(p.block)" style="cursor: pointer" />
          }
          @if (safety()) { <polygon [attr.points]="zone" fill="rgba(229,50,45,.35)" stroke="#e5322d" stroke-width="2" stroke-dasharray="6 4" /> }
          @if (route()) { <polyline [attr.points]="path" fill="none" stroke="#3b9bff" stroke-width="5" stroke-dasharray="2 10" stroke-linecap="round" /> }
          @if (labels()) { @for (l of tags; track l.n) { <text [attr.x]="l.x" [attr.y]="l.y" fill="#fff" font-size="13" font-weight="700" text-anchor="middle" [style.fill]="l.n === picked() ? '#ffc20e' : '#fff'">{{ l.n }}</text> } }
        </svg>
        <div class="legend op-row"><span class="op-chip" style="background:#2e86c1">{{ 'OPERATOR.DRY_40' | translate }}</span><span class="op-chip" style="background:#d68910">{{ 'OPERATOR.DRY_20' | translate }}</span><span class="op-chip" style="background:#27ae60">{{ 'OPERATOR.REEFER' | translate }}</span><span class="op-chip red">{{ 'OPERATOR.HOLD' | translate }}</span><span class="op-chip orange">{{ 'OPERATOR.SELECTED' | translate }}</span></div>
      </section>
      <aside class="info op-card">
        <span class="op-label">{{ 'OPERATOR.SELECTED_STACK' | translate }}</span>
        <h2>{{ 'YARD_MAP.BLOCK' | translate }} {{ picked() }}</h2>
        <p class="op-muted">{{ 'OPERATOR.TWIN_STACK_SUB' | translate }}</p>
        <ul><li>{{ 'OPERATOR.TIER_N' | translate:{ n: 3 } }} · 40' · HOLD</li><li>{{ 'OPERATOR.TIER_N' | translate:{ n: 2 } }} · 20' · OK</li><li>{{ 'OPERATOR.TIER_N' | translate:{ n: 1 } }} · 40' · OK</li></ul>
        <a class="op-btn block" routerLink="/stacker-operator/stack">{{ 'OPERATOR.PREF_STACK_DETAILS' | translate }}</a>
      </aside>
    </div>
  `,
  styles: `
    .twin { display: grid; gap: 12px; grid-template-columns: 1fr; }
    @media (min-width: 900px) { .twin { grid-template-columns: 220px 1fr 240px; height: calc(100dvh - 230px); } }
    .rail h2, .info h2 { font-size: 18px; margin: 4px 0 10px; } .sw { min-height: 44px; } .sw input { width: 22px; height: 22px; }
    .stage { background: #16213a; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; min-height: 320px; } svg { flex: 1; width: 100%; min-height: 0; }
    .legend { padding: 8px 12px; } .info ul { padding-left: 18px; display: grid; gap: 6px; margin: 10px 0 16px; }
  `,
})
export class TwinComponent {
    readonly blocks = BLOCKS;
  readonly block = signal('');
  readonly maxTier = signal(3);
  readonly route = signal(true);
  readonly safety = signal(true);
  readonly labels = signal(true);
  readonly picked = signal('C-03');

  private readonly origin = (i: number): [number, number] => [(i % 3) * 6, ((i / 3) | 0) * 5];
  readonly tags = BLOCKS.map((n, i) => { const [x, y] = this.origin(i); const [px, py] = proj(x + 2, y + 2, 0); return { n, x: px, y: py + 62 }; });
  readonly zone = pts([[10, 9.2, 0], [12, 9.2, 0], [12, 10.4, 0], [10, 10.4, 0]]);
  readonly path = pts([[-1, 12, 0], [-1, 4.2, 0], [4.8, 4.2, 0], [4.8, 8.6, 0], [10.8, 8.6, 0]]);

  readonly polys = computed(() => {
    const boxes: { x: number; y: number; z: number; block: string; tint: string }[] = [];
    BLOCKS.forEach((b, i) => {
      const [ox, oy] = this.origin(i);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const tiers = b === 'C-03' ? (r === 0 && c === 1 ? 3 : ((r + c) % 2) + 1) : ((i + r * 3 + c * 2) % 3) + 1;
        for (let z = 0; z < Math.min(tiers, this.maxTier()); z++) {
          const hold = b === 'C-03' && r === 0 && c === 1 && z === 2;
          boxes.push({ x: ox + c * 1.2, y: oy + r * 1.1, z, block: b, tint: hold ? '#e5322d' : b === this.picked() ? '#f59e0b' : ['#2e86c1', '#d68910', '#27ae60'][(i + r + c) % 3] });
        }
      }
    });
    boxes.sort((a, b) => a.x + a.y - (b.x + b.y) || a.z - b.z);
    return boxes.flatMap(({ x, y, z, block, tint }): Poly[] => {
      const w = 1.05, d = 0.9, z1 = z + 1;
      return [
        { pts: pts([[x + w, y, z1], [x + w, y + d, z1], [x + w, y + d, z], [x + w, y, z]]), fill: shade(tint, -45), block },
        { pts: pts([[x, y + d, z1], [x + w, y + d, z1], [x + w, y + d, z], [x, y + d, z]]), fill: shade(tint, -20), block },
        { pts: pts([[x, y, z1], [x + w, y, z1], [x + w, y + d, z1], [x, y + d, z1]]), fill: tint, block },
      ];
    });
  });

  select(b: string): void {
    this.picked.set(b);
  }
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

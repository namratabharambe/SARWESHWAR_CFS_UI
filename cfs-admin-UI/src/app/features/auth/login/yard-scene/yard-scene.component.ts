import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostBinding, NgZone, OnDestroy, computed, inject, signal, viewChild,
} from '@angular/core';
import { PALETTES, Palette, dayPart } from './palette';
import { SceneRenderer } from './scene-renderer';
import { EVENTS, OUTRO_AT, REAL_LOOP, frameAt, progressAt, sceneTime, stageAt, statusAt } from './yard-scene.timeline';
import { TranslatePipe } from 'shared/pipes';

/** Frame held when the user asks for reduced motion: the truck in the gate, its number being read. */
const STILL_AT = 4.6;

/**
 * Login page scene: one container's trip through the CFS, drawn on a canvas, with a progress strip underneath
 * showing what the app records at each step. The look follows the viewer's clock (morning, day, evening, night).
 * It only animates while visible, and draws nothing but the vehicles each frame (the yard is cached).
 */
@Component({
  selector: 'app-yard-scene',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './yard-scene.component.html',
  styleUrl: './yard-scene.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardSceneComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly stageEl = viewChild.required<ElementRef<HTMLElement>>('stageBox');
  private readonly skyEl = viewChild.required<ElementRef<HTMLCanvasElement>>('sky');
  private readonly yardEl = viewChild.required<ElementRef<HTMLCanvasElement>>('yard');
  private readonly stepsEl = viewChild.required<ElementRef<HTMLElement>>('steps');
  private readonly outroEl = viewChild.required<ElementRef<HTMLElement>>('outro');
  private outro = false;

  protected readonly events = EVENTS;
  private readonly sceneKeys: Record<string, string> = {
    'Gate in': 'AUTH.SCENE_STEP_GATE_IN',
    OCR: 'AUTH.SCENE_STEP_OCR',
    Task: 'AUTH.SCENE_STEP_TASK',
    Picked: 'AUTH.SCENE_STEP_PICKED',
    'Truck out': 'AUTH.SCENE_STEP_TRUCK_OUT',
    Stacked: 'AUTH.SCENE_STEP_STACKED',
    'OCR verified': 'AUTH.SCENE_TITLE_OCR',
    'Task assigned': 'AUTH.SCENE_TITLE_TASK',
    'Picked from truck': 'AUTH.SCENE_TITLE_PICKED',
    'Truck gate out': 'AUTH.SCENE_TITLE_TRUCK_OUT',
    'Placed in yard': 'AUTH.SCENE_TITLE_PLACED',
    Arriving: 'AUTH.SCENE_STATUS_ARRIVING',
    'At gate': 'AUTH.SCENE_STATUS_AT_GATE',
    'To unloading bay': 'AUTH.SCENE_STATUS_TO_BAY',
    'Waiting for pick': 'AUTH.SCENE_STATUS_WAITING',
    'On reach stacker': 'AUTH.SCENE_STATUS_ON_STACKER',
    'In yard': 'AUTH.SCENE_STATUS_IN_YARD',
    'Approaching Gate 1': 'AUTH.SCENE_LOC_APPROACHING',
    'Gate 1, OCR lane': 'AUTH.SCENE_LOC_OCR_LANE',
    'Yard road': 'AUTH.SCENE_LOC_YARD_ROAD',
    'Bay 2': 'AUTH.SCENE_LOC_BAY_2',
    'RS-02, to Block C': 'AUTH.SCENE_LOC_TO_BLOCK_C',
  };
  protected labelKey(text: string): string {
    return this.sceneKeys[text] ?? text;
  }
  /** Scene time the strip reflects; only changes when what it shows changes. */
  private readonly clock = signal(0);
  private readonly loopStart = signal(new Date());
  protected readonly stage = computed(() => stageAt(this.clock()));
  protected readonly status = computed(() => statusAt(this.clock()));
  protected readonly latest = computed(() => {
    const e = EVENTS[this.stage() - 1];
    if (!e) return null;
    const at = new Date(this.loopStart().getTime() + e.minutes * 60_000);
    return { title: e.title, time: at.toTimeString().slice(0, 5) };
  });

  private palette: Palette = PALETTES[dayPart(new Date())];
  @HostBinding('attr.data-daypart') get part() {
    return this.palette.part;
  }
  @HostBinding('style') get vars() {
    const [top, upper, horizon] = this.palette.sky;
    return `--sky-top:${top};--sky-upper:${upper};--sky-horizon:${horizon};--scene-ink:${this.palette.ink};--scene-muted:${this.palette.muted}`;
  }

  private renderer: SceneRenderer | null = null;
  private raf = 0;
  private start = 0;
  private lastT = 0; // scene time last painted
  private lastReal = 0; // real seconds into the loop
  private visible = true;
  private still = false;
  private key = '';
  private resizeObs?: ResizeObserver;
  private viewObs?: IntersectionObserver;

  ngAfterViewInit(): void {
    const sky = this.skyEl().nativeElement, yard = this.yardEl().nativeElement;
    if (!yard.getContext || !yard.getContext('2d')) return; // no canvas (tests)
    this.renderer = new SceneRenderer(sky, yard, this.palette);
    this.still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.zone.runOutsideAngular(() => {
      this.resize();
      if (typeof ResizeObserver === 'function') {
        let pending = 0;
        this.resizeObs = new ResizeObserver(() => {
          cancelAnimationFrame(pending);
          pending = requestAnimationFrame(() => this.resize());
        });
        this.resizeObs.observe(this.stageEl().nativeElement);
      }
      // Text on the boxes needs Inter; redraw the cached layers once it has loaded.
      document.fonts?.ready.then(() => {
        this.renderer?.rebuild();
        this.paint(this.lastT);
      });
      if (typeof IntersectionObserver === 'function') {
        this.viewObs = new IntersectionObserver(([e]) => {
          this.visible = e.isIntersecting;
          if (this.visible) this.play();
          else cancelAnimationFrame(this.raf);
        });
        this.viewObs.observe(this.host.nativeElement);
      }
      if (this.still) this.paint(STILL_AT);
      else this.play();
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    this.viewObs?.disconnect();
  }

  private resize(): void {
    const w = this.stageEl().nativeElement.clientWidth;
    if (!w || !this.renderer) return;
    this.renderer.resize(w, Math.min(window.devicePixelRatio || 1, 2));
    this.paint(this.still ? STILL_AT : this.lastT);
  }

  private play(): void {
    if (this.still || !this.renderer || typeof requestAnimationFrame !== 'function') return;
    cancelAnimationFrame(this.raf);
    // Resume where it was rather than jumping ahead after being hidden.
    this.start = performance.now() - this.lastReal * 1000;
    const tick = (now: number) => {
      const real = ((now - this.start) / 1000) % REAL_LOOP;
      if (real < this.lastReal - 1) this.newLoop();
      this.lastReal = real;
      this.paint(sceneTime(real));
      if (this.visible) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private newLoop(): void {
    const next = PALETTES[dayPart(new Date())];
    if (next !== this.palette) {
      this.palette = next;
      this.renderer?.setPalette(next);
    }
    this.zone.run(() => this.loopStart.set(new Date()));
  }

  private paint(t: number): void {
    this.lastT = t;
    const f = frameAt(t);
    this.renderer?.draw(f);
    const yard = this.yardEl().nativeElement;
    yard.style.opacity = f.fade < 1 ? f.fade.toFixed(3) : '';
    // The logo card is a CSS animation: adding the class plays it, removing it at the loop start rewinds it.
    const outro = !this.still && t >= OUTRO_AT;
    if (outro !== this.outro) {
      this.outro = outro;
      this.outroEl().nativeElement.classList.toggle('play', outro);
    }
    this.stepsEl().nativeElement.style.setProperty('--p', progressAt(t).toFixed(4));
    const key = `${stageAt(t)}|${statusAt(t).label}`;
    if (key !== this.key) {
      this.key = key;
      this.zone.run(() => this.clock.set(t));
    }
  }
}

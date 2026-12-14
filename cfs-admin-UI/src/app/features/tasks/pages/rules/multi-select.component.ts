import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, input, model, signal } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';

/** Dropdown with checkboxes for fields that take several values. Two-way bound: [(value)]="list". */
@Component({
  selector: 'app-multi-select',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { position: relative; display: block; }
      .trg { display: flex; width: 100%; min-height: 38px; align-items: center; gap: 6px; border: 1px solid #d6e0eb; border-radius: 10px; background: #fff; padding: 4px 10px; font-size: 13px; color: #041d3c; cursor: pointer; text-align: left; }
      .trg:focus-visible, .trg.open { border-color: #43bfc3; box-shadow: 0 0 0 3px rgba(67, 191, 195, 0.25); outline: none; }
      .trg.bad { border-color: #e5484d; }
      .tag { display: inline-flex; align-items: center; gap: 2px; padding: 2px 8px; border-radius: 999px; background: #e8f0f8; color: #0d477e; font-size: 12px; font-weight: 600; }
      .panel { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 40; max-height: 220px; overflow-y: auto; background: #fff; border: 1px solid #d6e0eb; border-radius: 12px; box-shadow: 0 14px 30px -10px rgba(4, 29, 60, 0.3); padding: 4px; }
      .opt { display: flex; width: 100%; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 8px; font-size: 13px; cursor: pointer; text-align: left; color: #041d3c; }
      .opt:hover { background: #eef4fa; }
      .box { display: flex; height: 16px; width: 16px; flex-shrink: 0; align-items: center; justify-content: center; border: 1.5px solid #9fb4c8; border-radius: 4px; color: #fff; }
      .opt.on .box { background: #0d477e; border-color: #0d477e; }
      .opt.off { cursor: not-allowed; color: #8aa0b4; }
      .opt.off:hover { background: transparent; }
      .why { margin-left: auto; font-size: 11px; font-weight: 600; color: #b45309; }
    `,
  ],
  template: `
    <button type="button" class="trg" [class.open]="open()" [class.bad]="invalid()" aria-haspopup="listbox" [attr.aria-expanded]="open()" (click)="open.set(!open())">
      <span class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        @if (!value().length) {<span class="text-[#8aa0b4]">{{ placeholder() }}</span>}
        @for (v of value().slice(0, 3); track v) {<span class="tag">{{ prefix() }}{{ v }}</span>}
        @if (value().length > 3) {<span class="tag">+{{ value().length - 3 }}</span>}
      </span>
      <span class="material-icons shrink-0 text-lg text-[#5a758d] transition-transform" [class.rotate-180]="open()">expand_more</span>
    </button>
    @if (open()) {
      <div class="panel" role="listbox" aria-multiselectable="true">
        @for (o of options(); track o) {
          <button type="button" role="option" class="opt" [class.on]="value().includes(o)" [class.off]="locked(o)" [attr.aria-selected]="value().includes(o)" [attr.aria-disabled]="locked(o)" [attr.title]="disabled()[o] || null" (click)="toggle(o)">
            <span class="box">@if (value().includes(o)) {<span class="material-icons text-[13px] leading-none">check</span>}</span>{{ prefix() }}{{ o }}@if (disabled()[o]; as why) {<span class="why">{{ why }}</span>}
          </button>
        }
        @if (value().length) {<button type="button" class="opt !text-[#d23c3c]" (click)="value.set([])"><span class="material-icons text-base">close</span>{{ 'TASKS.CLEAR_SELECTION' | translate }}</button>}
      </div>
    }
  `,
})
export class MultiSelectComponent {
  readonly options = input<string[]>([]);
  readonly placeholder = input('Select…');
  readonly invalid = input(false);
  /** Text shown before each option, e.g. "Block " for A, B, C. */
  readonly prefix = input('');
  readonly value = model<string[]>([]);
  /** Options that cannot be picked, with the reason shown beside them (one already chosen can still be removed). */
  readonly disabled = input<Partial<Record<string, string>>>({});
  readonly open = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  locked = (o: string): boolean => !!this.disabled()[o] && !this.value().includes(o);

  toggle(o: string): void {
    if (this.locked(o)) return;
    this.value.update((v) => (v.includes(o) ? v.filter((x) => x !== o) : [...v, o]));
  }
  @HostListener('document:click', ['$event']) outside(e: Event): void {
    if (!this.host.nativeElement.contains(e.target)) this.open.set(false);
  }
}

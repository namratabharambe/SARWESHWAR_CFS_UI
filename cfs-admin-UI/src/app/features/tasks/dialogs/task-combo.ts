import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from 'shared/pipes';

export interface ComboOption {
  value: string;
  /** small grey text after the value (e.g. the equipment type) */
  hint?: string;
}

/**
 * A text box you can type in, with a drop-down of choices under it. Typing filters the choices, picking one fills the box,
 * and an optional last entry ("＋ Create new …") raises `create`. Whatever is typed is kept, listed or not.
 */
@Component({
  selector: 'app-combo',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host { display: block; }'],
  template: `
    <div class="relative">
      <input type="text" autocomplete="off" [class]="inputClass() + ' !pr-8'" [placeholder]="placeholder()" [ngModel]="value()"
        (ngModelChange)="valueChange.emit($event); open.set(true)" (focus)="open.set(true)" (blur)="open.set(false)" (keydown.escape)="open.set(false)" [attr.aria-label]="placeholder()" />
      <button type="button" tabindex="-1" [attr.aria-label]="'TASKS.SHOW_CHOICES' | translate" (mousedown)="toggle($event)"
        class="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center text-slate-500">
        <span class="material-icons text-xl">expand_more</span>
      </button>
      @if (open()) {
        <ul role="listbox" class="absolute left-0 right-0 z-[1100] mt-1 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm text-slate-800 shadow-xl dark:border-slate-700 dark:bg-[#111a2e] dark:text-slate-200">
          @for (o of shown(); track o.value) {
            <li role="option">
              <button type="button" (mousedown)="pick(o.value, $event)" class="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800">
                <span>{{ o.value }}</span>@if (o.hint) {<span class="text-xs text-slate-500">{{ o.hint }}</span>}
              </button>
            </li>
          } @empty {
            <li class="px-3 py-2 text-xs text-slate-500">{{ 'TASKS.NO_MATCH_TYPED' | translate }}</li>
          }
          @if (createLabel()) {
            <li role="option" class="mt-1 border-t border-slate-200 dark:border-slate-700">
              <button type="button" (mousedown)="make($event)" class="w-full cursor-pointer px-3 py-2 text-left font-semibold text-blue-700 hover:bg-slate-100 dark:text-sky-400 dark:hover:bg-slate-800">＋ {{ createLabel() }}</button>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class ComboComponent {
  readonly value = input('');
  readonly options = input<ComboOption[]>([]);
  readonly placeholder = input('');
  /** text of the last entry, e.g. "Create new operator…"; no entry when empty */
  readonly createLabel = input('');
  readonly inputClass = input('h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200');
  readonly valueChange = output<string>();
  readonly create = output<void>();
  readonly open = signal(false);

  /** Choices matching what is typed; every choice while the box is empty or holds exactly one of them. */
  readonly shown = computed(() => {
    const q = this.value().trim().toLowerCase();
    const all = this.options();
    if (!q || all.some((o) => o.value.toLowerCase() === q)) return all.slice(0, 2000);
    return all.filter((o) => o.value.toLowerCase().includes(q) || (o.hint ?? '').toLowerCase().includes(q)).slice(0, 2000);
  });

  toggle(e: Event): void {
    e.preventDefault(); // keep the focus in the text box
    this.open.update((v) => !v);
  }
  pick(v: string, e: Event): void {
    e.preventDefault();
    this.valueChange.emit(v);
    this.open.set(false);
  }
  make(e: Event): void {
    e.preventDefault();
    this.open.set(false);
    this.create.emit();
  }
}

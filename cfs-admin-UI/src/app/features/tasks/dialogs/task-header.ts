import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, inject, model, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { input } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';

/** List | Kanban switch (icons only). Two-way bound: [(mode)]="view". */
@Component({
  selector: 'app-view-toggle',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex overflow-hidden rounded-lg border border-slate-300 dark:border-slate-600" role="group" [attr.aria-label]="'COMMON.VIEW' | translate">
      <button type="button" [title]="'TASKS.LIST_VIEW' | translate" [attr.aria-label]="'TASKS.LIST_VIEW' | translate" [attr.aria-pressed]="mode() === 'list'"
        class="flex h-9 w-9 cursor-pointer items-center justify-center"
        [class]="mode() === 'list' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950' : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-[#111a2e] dark:text-slate-300'"
        (click)="mode.set('list')">
        <span class="material-icons text-lg">view_list</span>
      </button>
      <button type="button" [title]="'TASKS.KANBAN_VIEW' | translate" [attr.aria-label]="'TASKS.KANBAN_VIEW' | translate" [attr.aria-pressed]="mode() === 'board'"
        class="flex h-9 w-9 cursor-pointer items-center justify-center border-l border-slate-300 dark:border-slate-600"
        [class]="mode() === 'board' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950' : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-[#111a2e] dark:text-slate-300'"
        (click)="mode.set('board')">
        <span class="material-icons text-lg">view_kanban</span>
      </button>
    </span>
  `,
})
export class ViewToggleComponent {
  readonly mode = model<'list' | 'board'>('list');
}

/** Back arrow: returns to the previous page; with no in-app history it falls back to the task screen. */
@Component({
  selector: 'app-back-link',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" (click)="back()" [title]="'COMMON.BACK' | translate" [attr.aria-label]="'COMMON.BACK' | translate"
      class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200 dark:hover:bg-slate-800">
      <span class="material-icons text-xl">arrow_back</span>
    </button>
  `,
})
export class BackLinkComponent {
  /** When set, the arrow always goes to this route instead of the previous page. */
  readonly to = input<string>('');
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  back(): void {
    if (this.to()) return void this.router.navigateByUrl(this.to());
    // Angular stamps history.state.navigationId; > 1 means we navigated here from another page of the app.
    if ((history.state?.navigationId ?? 0) > 1) this.location.back();
    else this.router.navigate(['/tasks']);
  }
}

/** Settings gear + "Create Task" split menu (Create Task / Manual Move / Cascading Planner). */
@Component({
  selector: 'app-task-actions',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center gap-2">
      <a routerLink="/tasks/drop-locations" [title]="'TASKS.DROP_LOCATIONS' | translate" [attr.aria-label]="'TASKS.DROP_LOCATIONS' | translate"
        class="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-300">
        <span class="material-icons text-lg">pin_drop</span>
      </a>
      <a routerLink="/tasks/settings" [title]="'TASKS.REHANDLE_SETTINGS' | translate" [attr.aria-label]="'SHELL.SETTINGS' | translate"
        class="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-300">
        <span class="material-icons text-lg">settings</span>
      </a>
      <div class="relative" (click)="$event.stopPropagation()">
        <div class="flex overflow-hidden rounded-lg bg-brand text-white">
          <a routerLink="/tasks/create" class="flex h-9 items-center gap-1 px-4 text-sm font-bold hover:bg-brand-dark">
            <span class="material-icons text-lg">add</span>{{ 'TASKS.CREATE_TASK' | translate }}
          </a>
          <button type="button" class="flex h-9 w-8 cursor-pointer items-center justify-center border-l border-white/30 hover:bg-brand-dark" (click)="open.set(!open())"
            aria-haspopup="menu" [attr.aria-expanded]="open()" [attr.aria-label]="'TASKS.MORE_CREATE_OPTIONS' | translate">
            <span class="material-icons text-lg">expand_more</span>
          </button>
        </div>
        @if (open()) {
          <div role="menu" class="absolute right-0 z-40 mt-1.5 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-xl dark:border-slate-700 dark:bg-[#111a2e]" (click)="open.set(false)">
            <a role="menuitem" routerLink="/tasks/create" class="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"><span class="material-icons text-base text-slate-500">add_task</span>{{ 'TASKS.CREATE_TASK' | translate }}</a>
            <a role="menuitem" routerLink="/tasks/manual" class="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"><span class="material-icons text-base text-slate-500">pan_tool_alt</span>{{ 'TASKS.MANUAL_MOVE' | translate }}</a>
            <a role="menuitem" routerLink="/tasks/cascading" class="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"><span class="material-icons text-base text-slate-500">account_tree</span>{{ 'TASKS.CASCADING_PLANNER' | translate }}</a>
          </div>
        }
      </div>
    </div>
  `,
})
export class TaskActionsComponent {
  readonly open = signal(false);
  @HostListener('document:click') close(): void {
    this.open.set(false);
  }
}

/** Same title row on every task screen: [back arrow] Title ........ [page actions]. */
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [BackLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative z-30 block' }, // keeps dropdowns (Create Task menu) above the cards below
  template: `
    <header class="flex min-h-11 flex-wrap items-center gap-3">
      @if (back()) {<app-back-link />}
      @if (title()) {<h1 class="text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">{{ title() }}</h1>}
      <div class="ml-auto flex items-center gap-2"><ng-content /></div>
    </header>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly back = input(true);
}

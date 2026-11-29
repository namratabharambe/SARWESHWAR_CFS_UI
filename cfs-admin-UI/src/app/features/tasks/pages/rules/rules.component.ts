import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { MultiSelectComponent } from './multi-select.component';
import { BlockMapComponent, GridCell, blockCells } from './block-map.component';
import { YardMapService } from 'app/features/yard-map/yard-map.service';
import { TaskNotifier } from '../../task-notifier';
import { apiError } from '../../task-store';
import { CATEGORIES, parkingLocations, Rule, RuleCategory, RulesStore } from './rules.store';

type Tab = 'all' | 'types' | 'movements' | 'handling';
type Draft = Omit<Rule, 'id' | 'created' | 'updated'>;

const TAB_CATEGORY: Partial<Record<Tab, RuleCategory>> = { types: 'Container Types', movements: 'Movement Categories', handling: 'Special Handling' };
const blank = (): Draft => ({
  name: '', category: 'Container Types', description: '', icon: 'inventory_2', tone: 'blue',
  containerTypes: [], sizes: [], movements: [], handling: [], areas: [], slots: 0, priority: 'Medium', active: true,
});

/** Task > Rules: container allocation and yard-planning rules, read from and saved to the YardOps API (RulesStore). */
@Component({
  selector: 'app-rules',
  standalone: true,
  imports: [FormsModule, DropdownComponent, MultiSelectComponent, BlockMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; --navy: #062746; --deep: #041d3c; --blue: #0d477e; --aqua: #43bfc3; --yellow: #ffcc00; --bg: #edf3f8; --line: #d6e0eb; }
      .rules-page { background: var(--bg); color: var(--deep); border-radius: 1.25rem; padding: 22px 24px 28px; min-height: 70vh; }
      .card { background: #fff; border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 2px 10px -6px rgba(4, 29, 60, 0.22); transition: box-shadow 0.15s, transform 0.15s; }
      .card:hover { box-shadow: 0 10px 26px -12px rgba(4, 29, 60, 0.3); transform: translateY(-1px); }
      .card.off { opacity: 0.72; }
      .btn-yellow { background: var(--yellow); color: var(--deep); font-weight: 800; box-shadow: 0 4px 14px rgba(255, 204, 0, 0.3); }
      .btn-yellow:hover { filter: brightness(0.96); }
      .btn-navy { background: var(--blue); color: #fff; font-weight: 700; }
      .btn-navy:hover { background: var(--navy); }
      .btn-ghost { background: #fff; border: 1px solid var(--line); color: var(--blue); font-weight: 600; }
      .btn-ghost:hover { background: #f4f8fc; }
      .tab { height: 36px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line); background: #fff; color: #3d5670; font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap; }
      .tab:hover { border-color: var(--aqua); }
      .tab.on { background: var(--navy); color: #fff; border-color: var(--navy); }
      .tab .n { margin-left: 6px; font-size: 11px; opacity: 0.7; }
      .field { height: 38px; border: 1px solid var(--line); border-radius: 10px; background: #fff; padding: 0 12px; font-size: 13px; color: var(--deep); outline: none; width: 100%; }
      textarea.field { height: auto; padding: 10px 12px; resize: vertical; }
      .field:focus { border-color: var(--aqua); box-shadow: 0 0 0 3px rgba(67, 191, 195, 0.25); }
      .field.bad { border-color: #e5484d; }
      .ico { display: flex; height: 48px; width: 48px; flex-shrink: 0; align-items: center; justify-content: center; border-radius: 999px; overflow: hidden; }
      .ico .material-icons-outlined, .ico .material-icons { font-size: 24px; line-height: 1; width: 24px; height: 24px; overflow: hidden; white-space: nowrap; }
      .t-blue { background: #e1ecf8; color: #0d477e; } .t-aqua { background: #dff5f6; color: #1f9aa0; } .t-orange { background: #fdeadb; color: #d9701c; }
      .t-purple { background: #ece6fa; color: #6b46c1; } .t-green { background: #dcf5e8; color: #16a05f; } .t-red { background: #fde4e4; color: #d23c3c; } .t-amber { background: #fff3cc; color: #b88700; }
      .chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--line); background: #fff; font-size: 12px; font-weight: 600; color: #3d5670; cursor: pointer; }
      .chip:hover { border-color: var(--aqua); }
      .chip.on { background: rgba(67, 191, 195, 0.16); border-color: var(--aqua); color: var(--blue); }
      .tag { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #e8f0f8; color: var(--blue); font-size: 12px; font-weight: 600; }
      .pill { padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
      .pill.on { background: #dcf5e8; color: #138a55; } .pill.off { background: #e8edf3; color: #5a758d; }
      .sw { position: relative; width: 40px; height: 22px; border-radius: 999px; background: #cbd5e1; border: 0; cursor: pointer; transition: background 0.15s; flex-shrink: 0; }
      .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
      .sw.on { background: var(--aqua); } .sw.on::after { transform: translateX(18px); }
      .menu { position: absolute; right: 0; top: 34px; z-index: 30; width: 190px; background: #fff; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 14px 30px -10px rgba(4, 29, 60, 0.3); padding: 4px; }
      .menu button { display: flex; width: 100%; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; font-size: 13px; color: var(--deep); cursor: pointer; text-align: left; }
      .menu button:hover { background: #eef4fa; }
      .menu button.danger { color: #d23c3c; }
      .scrim { position: fixed; inset: 0; z-index: 1500; background: rgba(4, 29, 60, 0.45); }
      .drawer { position: fixed; top: 50%; left: 50%; z-index: 1501; width: min(980px, calc(100vw - 24px)); max-height: calc(100vh - 32px); transform: translate(-50%, -50%); display: flex; flex-direction: column; overflow: hidden; border-radius: 16px; background: #fff; box-shadow: 0 24px 60px -16px rgba(4, 29, 60, 0.5); animation: popIn 0.18s ease-out; }
      .drawer.narrow { width: min(620px, calc(100vw - 24px)); }
      @keyframes popIn { from { opacity: 0; transform: translate(-50%, -48%); } to { opacity: 1; transform: translate(-50%, -50%); } }
      /* Field of a rule category that is not selected: shown, not editable */
      .locked { opacity: 0.45; pointer-events: none; }
      .lbl { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 700; color: #3d5670; }
      .err { margin-top: 4px; font-size: 12px; color: #d23c3c; }
      .meta { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #5a758d; }
      .meta .material-icons-outlined { font-size: 17px; }
    `,
  ],
  template: `
    @if (!formMode()) {
    <div class="rules-page flex flex-col gap-5">
      <!-- Title row: title left; search, filters, layout toggle and Add Rule right -->
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-black tracking-tight text-[#062746]">Rules</h1>
          @if (store.loading()) {<span class="text-xs font-semibold text-[#5a758d]">Loading…</span>}
          @if (store.demo()) {
            <span class="rounded-full border border-dashed border-amber-600 bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-700" [title]="store.error()">Sample data</span>
            <button type="button" class="text-xs font-bold text-[#0d477e] hover:underline" (click)="store.load()">Retry</button>
          }
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="relative w-[240px] max-w-full">
            <span class="material-icons-outlined pointer-events-none absolute left-3 top-2 text-xl text-[#5a758d]">search</span>
            <input class="field !pl-10" type="search" placeholder="Search rules…" aria-label="Search rules" [ngModel]="search()" (ngModelChange)="search.set($event)" />
          </div>
          <button type="button" class="btn-ghost flex h-[38px] cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm" [class.!border-[#43bfc3]]="showFilters() || filterCount() > 0" [attr.aria-expanded]="showFilters()" (click)="showFilters.set(!showFilters())">
            <span class="material-icons-outlined text-lg">filter_list</span>Filters
            @if (filterCount() > 0) {<span class="rounded-full bg-[#0d477e] px-1.5 text-[10px] font-bold text-white">{{ filterCount() }}</span>}
            <span class="material-icons text-base transition-transform" [class.rotate-180]="showFilters()">expand_more</span>
          </button>
          <span class="inline-flex overflow-hidden rounded-xl border border-[#d6e0eb] bg-white" role="group" aria-label="Layout">
            <button type="button" title="Grid view" aria-label="Grid view" class="flex h-[38px] w-10 cursor-pointer items-center justify-center" [class]="view() === 'grid' ? 'bg-[#062746] text-white' : 'text-[#5a758d] hover:bg-slate-50'" (click)="view.set('grid')"><span class="material-icons text-lg">grid_view</span></button>
            <button type="button" title="List view" aria-label="List view" class="flex h-[38px] w-10 cursor-pointer items-center justify-center border-l border-[#d6e0eb]" [class]="view() === 'list' ? 'bg-[#062746] text-white' : 'text-[#5a758d] hover:bg-slate-50'" (click)="view.set('list')"><span class="material-icons text-lg">view_list</span></button>
          </span>
          <button type="button" class="btn-yellow flex h-[38px] cursor-pointer items-center gap-1.5 rounded-xl px-4 text-sm" (click)="openAdd()">
            <span class="material-icons text-lg">add</span>Add Rule
          </button>
        </div>
      </header>

      @if (showFilters()) {
        <div class="card flex flex-wrap items-end gap-4 p-4">
          <div class="w-48"><label class="lbl" for="fs">Status</label>
            <select id="fs" class="field" [ngModel]="status()" (ngModelChange)="status.set($event)"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
          <div class="w-48"><label class="lbl" for="fa">Yard block</label>
            <select id="fa" class="field" [ngModel]="area()" (ngModelChange)="area.set($event)"><option value="all">All blocks</option>@for (a of areas; track a) {<option [value]="a">Block {{ a }}</option>}</select></div>
          @if (filterCount() > 0) {<button type="button" class="flex h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-semibold text-rose-700 hover:bg-rose-100" (click)="status.set('all'); area.set('all')"><span class="material-icons text-base">close</span>Clear</button>}
        </div>
      }

      <!-- Tabs -->
      <div class="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Rule categories">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" class="tab" [class.on]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="tab.set(t.id)">
            {{ t.label }}<span class="n">{{ counts()[t.id] }}</span>
          </button>
        }
      </div>

      <!-- Rules -->
      @for (g of groups(); track g.title) {
        <section>
          @if (g.title) {<h2 class="mb-2.5 flex items-center gap-2 text-sm font-extrabold text-[#0d477e]"><span class="material-icons-outlined text-lg">place</span>{{ g.title }}<span class="text-xs font-semibold text-[#5a758d]">{{ g.rules.length }} rules</span></h2>}
          <div [class]="view() === 'grid' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'flex flex-col gap-3'">
            @for (r of g.rules; track r.id) {
              <article class="card relative p-4" [class.z-20]="menuId() === r.id" [class.off]="!r.active" [class.flex]="view() === 'list'" [class.items-center]="view() === 'list'" [class.gap-4]="view() === 'list'">
                <div class="flex items-start gap-3" [class.min-w-0]="true" [class.flex-1]="view() === 'list'">
                  <span class="ico" [class]="'t-' + r.tone"><span class="material-icons-outlined ">{{ r.icon }}</span></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <h3 class="truncate text-[15px] font-extrabold text-[#062746]" [title]="r.name">{{ r.name }}</h3>
                      <span class="pill shrink-0" [class]="r.active ? 'on' : 'off'">{{ r.active ? 'Active' : 'Inactive' }}</span>
                    </div>
                    <p class="truncate text-[13px] text-[#5a758d]">{{ r.description }}</p>
                  </div>
                </div>
                <div [class]="view() === 'grid' ? 'mt-3.5 flex flex-col gap-1.5' : 'hidden flex-1 flex-wrap items-center gap-x-6 gap-y-1 md:flex'">
                  <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <span class="meta"><span class="material-icons-outlined">grid_view</span>{{ r.slots }} Slots</span>
                    <span class="meta"><span class="material-icons-outlined">event</span>Created: {{ fmt(r.created) }}</span>
                  </div>
                  <span class="meta"><span class="material-icons-outlined">place</span>Blocks: {{ r.areas.join(', ') }}</span>
                </div>
                <!-- three-dot menu -->
                <div [class]="view() === 'grid' ? 'absolute right-3 top-3' : 'relative'" (click)="$event.stopPropagation()">
                  <button type="button" class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#5a758d] hover:bg-[#eef4fa]" aria-label="Rule actions" aria-haspopup="menu" [attr.aria-expanded]="menuId() === r.id" (click)="menuId.set(menuId() === r.id ? '' : r.id)">
                    <span class="material-icons text-xl">more_vert</span>
                  </button>
                  @if (menuId() === r.id) {
                    <div class="menu" role="menu">
                      <button type="button" role="menuitem" (click)="openView(r)"><span class="material-icons-outlined text-lg text-[#5a758d]">visibility</span>View Details</button>
                      <button type="button" role="menuitem" (click)="openEdit(r)"><span class="material-icons-outlined text-lg text-[#5a758d]">edit</span>Edit Rule</button>
                      <button type="button" role="menuitem" (click)="duplicate(r)"><span class="material-icons-outlined text-lg text-[#5a758d]">content_copy</span>Duplicate Rule</button>
                      <button type="button" role="menuitem" (click)="toggleActive(r)"><span class="material-icons-outlined text-lg text-[#5a758d]">{{ r.active ? 'toggle_off' : 'toggle_on' }}</span>{{ r.active ? 'Deactivate' : 'Activate' }}</button>
                      <button type="button" role="menuitem" class="danger" (click)="askDelete(r)"><span class="material-icons-outlined text-lg">delete</span>Delete Rule</button>
                    </div>
                  }
                </div>
              </article>
            }
          </div>
        </section>
      } @empty {
        <div class="card flex flex-col items-center gap-2 py-16 text-center">
          <span class="material-icons-outlined text-5xl text-[#9fb4c8]">rule</span>
          <p class="font-bold text-[#062746]">No rules match your filters</p>
          <button type="button" class="btn-ghost mt-1 h-9 cursor-pointer rounded-lg px-4 text-sm" (click)="reset()">Clear filters</button>
        </div>
      }
    </div>
    }

    <!-- Add / Edit rule: a full page like Manual Entry. Fields on the left, the real yard map on the right. -->
    @if (formMode(); as mode) {
      <div class="rules-page flex flex-col gap-5">
        <header class="flex items-start gap-3">
          <button type="button" (click)="closeDrawer()" title="Back to Rules" aria-label="Back to Rules"
            class="mt-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-100">
            <span class="material-icons text-xl">arrow_back</span>
          </button>
          <div>
            <p class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#0d477e]">Task rules</p>
            <h1 class="text-2xl font-black tracking-tight text-[#062746]">{{ mode === 'edit' ? 'Edit rule' : 'Add rule' }}</h1>
            <p class="text-sm text-[#5a758d]">Set the rule details, then pick its ground slots on the yard map.</p>
          </div>
        </header>

        <form class="grid items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" (ngSubmit)="save()" novalidate>
          <!-- Left: rule fields -->
          <section class="card flex flex-col">
            <div class="flex flex-col gap-4 p-5">
              <div><label class="lbl" for="rn">Rule Name *</label>
                <input id="rn" name="name" class="field" [class.bad]="errors().name" [(ngModel)]="draft.name" placeholder="e.g. Reefer Container" autocomplete="off" />
                @if (errors().name) {<p class="err">{{ errors().name }}</p>}</div>
              <div><label class="lbl" for="rc">Rule Category *</label>
                <app-dropdown [options]="categoryOptions" [value]="draft.category" (valueChange)="setCategory($event)" [fullWidth]="true" />
                <p class="mt-1.5 text-xs text-[#5a758d]">Only the field of the selected category can be filled in below.</p></div>
              <div><label class="lbl" for="rd">Description</label>
                <textarea id="rd" name="description" rows="2" class="field" [(ngModel)]="draft.description" placeholder="Short description"></textarea></div>
              <div [class.locked]="draft.category !== 'Container Types'" [attr.aria-disabled]="draft.category !== 'Container Types'"><span class="lbl">Container Type</span><app-multi-select [options]="containerTypes" [(value)]="draft.containerTypes" [placeholder]="draft.category === 'Container Types' ? 'Select container types' : 'Only for the Container Types category'" /></div>
              <div><span class="lbl">Container Size</span><app-multi-select [options]="sizes" [(value)]="draft.sizes" placeholder="Select sizes" /></div>
              <div [class.locked]="draft.category !== 'Movement Categories'" [attr.aria-disabled]="draft.category !== 'Movement Categories'"><span class="lbl">Movement Category</span><app-multi-select [options]="movements" [(value)]="draft.movements" [placeholder]="draft.category === 'Movement Categories' ? 'Select movement categories' : 'Only for the Movement Categories category'" /></div>
              <div [class.locked]="draft.category !== 'Special Handling'" [attr.aria-disabled]="draft.category !== 'Special Handling'"><span class="lbl">Special Handling</span><app-multi-select [options]="handling" [(value)]="draft.handling" [placeholder]="draft.category === 'Special Handling' ? 'Select special handling' : 'Only for the Special Handling category'" />
                <p class="mt-1.5 text-xs text-[#5a758d]">Attributes combine — e.g. 40 FT + High Cube + Reefer + Import Loaded.</p></div>
              <div><span class="lbl">Applicable Yard Blocks *</span><app-multi-select [options]="areas" prefix="Block " [disabled]="fullBlocks()" [(value)]="draft.areas" (valueChange)="onBlocksChange()" [invalid]="!!errors().areas" placeholder="Select blocks" />
                @if (errors().areas) {<p class="err">{{ errors().areas }}</p>}</div>
              <!-- Ground slots per block: one number per selected block; the total is their sum -->
              @if (draft.areas.length) {
                <div>
                  <span class="lbl" title="How many ground positions (squares on the map) this rule reserves in each block">Ground Slots per Block *</span>
                  <div class="flex flex-col gap-2">
                    @for (b of draft.areas; track b) {
                      <div class="flex items-center gap-3 rounded-xl border border-[#d6e0eb] bg-[#f6f9fc] px-3 py-2">
                        <label class="w-20 shrink-0 text-sm font-bold text-[#062746]" [for]="'bs-' + b">Block {{ b }}</label>
                        <input [id]="'bs-' + b" [name]="'bs-' + b" type="number" min="0" step="1" class="field !h-9 !w-24" [ngModel]="(draft.grids?.[b] ?? []).length" (ngModelChange)="pickBlock(b, $event)" />
                        <span class="text-xs text-[#5a758d]">of {{ freeIn(b) }} available</span>
                      </div>
                    }
                  </div>
                </div>
              }
              <div class="grid grid-cols-2 gap-3">
                <div><span class="lbl">Ground Slots Allotted</span>
                  <div class="field flex items-center bg-[#f6f9fc] font-bold" [class.bad]="errors().slots" aria-live="polite">{{ draft.slots }}</div>
                  <p class="mt-1 text-[11px] text-[#5a758d]">Total of all blocks</p>
                  @if (errors().slots) {<p class="err">{{ errors().slots }}</p>}</div>
                <div><label class="lbl" for="rp">Priority</label>
                  <app-dropdown [options]="priorityOptions" [value]="draft.priority" (valueChange)="draft.priority = $event" [fullWidth]="true" /></div>
              </div>
              <div class="flex items-center justify-between rounded-xl border border-[#d6e0eb] bg-[#f6f9fc] px-4 py-3">
                <div><div class="text-sm font-bold">Rule Status</div><div class="text-xs text-[#5a758d]">{{ draft.active ? 'Active — applied during allocation' : 'Inactive — ignored during allocation' }}</div></div>
                <button type="button" class="sw" [class.on]="draft.active" role="switch" [attr.aria-checked]="draft.active" aria-label="Rule status" (click)="draft.active = !draft.active"></button>
              </div>
            </div>
            <footer class="flex justify-end gap-2 border-t border-[#d6e0eb] p-4">
              <button type="button" class="btn-ghost h-10 cursor-pointer rounded-xl px-4 text-sm" (click)="closeDrawer()">Cancel</button>
              <button type="submit" class="btn-yellow h-10 cursor-pointer rounded-xl px-5 text-sm disabled:opacity-60" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save Rule' }}</button>
            </footer>
          </section>

          <!-- Right: the real yard map, shown from the start -->
          <section class="card p-5 md:sticky md:top-20">
                  <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div><div class="lbl !mb-0">Ground slots on the yard map</div>
                      <p class="text-xs text-[#5a758d]">Choose a block on the left to highlight it here. Each block gets the number of slots you enter for it, empty ones first; click a square to add or remove it yourself.</p></div>
                    <div class="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#5a758d]">
                      <span class="inline-flex items-center gap-1.5"><i class="h-3 w-3 rounded-sm border-2 border-[#0072B2] bg-[#0072B2]/15"></i>Empty</span>
                      <span class="inline-flex items-center gap-1.5"><i class="h-3 w-3 rounded-sm border-2 border-[#ef4444] bg-[#ef4444]/70"></i>Occupied</span>
                      <span class="inline-flex items-center gap-1.5"><i class="h-3 w-3 rounded-sm bg-[#facc15]"></i>Selected</span>
                      <button type="button" class="btn-ghost h-8 cursor-pointer rounded-lg px-3 text-xs" (click)="autoPick()">Auto-select</button>
                    </div>
                  </div>
                  <app-block-map style="--map-h: min(62vh, 620px)" [slots]="yardSlots()" [blocks]="draft.areas" [selected]="draft.grids ?? {}" [taken]="takenByOthers()" (toggled)="toggleCell($event.block, $event.id)" />
                  <div class="mt-2 flex flex-col gap-2">
                    @for (b of draft.areas; track b) {
                      <div class="rounded-lg border border-[#d6e0eb] bg-[#f6f9fc] px-2.5 py-1.5 text-xs text-[#3d5670]">
                        <div class="flex flex-wrap items-center gap-2">
                          <b class="text-[#062746]">Block {{ b }}</b>
                          {{ (draft.grids?.[b] ?? []).length }} selected · {{ emptyIn(b) }} empty · {{ cellsOf()[b].length - emptyIn(b) }} occupied
                          <button type="button" class="font-bold text-[#0d477e] hover:underline" (click)="clearBlock(b)">Clear</button>
                        </div>
                        <!-- Parking locations of the selected slots (sent to the backend with the rule) -->
                        @if (locations(draft.grids?.[b]); as locs) {
                          @if (locs.length) {
                            <div class="mt-1.5 flex flex-wrap gap-1" aria-label="Parking locations">
                              @for (l of locs; track l) {<span class="rounded bg-[#facc15]/30 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#062746]">{{ l }}</span>}
                            </div>
                          }
                        }
                      </div>
                    }
                  </div>
          </section>
        </form>
      </div>
    }

    <!-- Rule details popup -->
    @if (drawer(); as d) {
      @if (d.mode === 'view') {
      <div class="scrim" (click)="closeDrawer()"></div>
      <aside class="drawer narrow" role="dialog" aria-modal="true" [attr.aria-label]="d.mode === 'view' ? 'Rule details' : d.mode === 'edit' ? 'Edit rule' : 'Add rule'">
        <header class="flex items-center justify-between bg-[#062746] px-5 py-4 text-white">
          <h2 class="text-lg font-extrabold">{{ d.mode === 'view' ? 'Rule Details' : d.mode === 'edit' ? 'Edit Rule' : 'Add Rule' }}</h2>
          <button type="button" class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:bg-white/15" aria-label="Close" (click)="closeDrawer()"><span class="material-icons">close</span></button>
        </header>

        @if (d.mode === 'view' && viewing(); as r) {
          <div class="flex-1 space-y-5 overflow-y-auto p-5">
            <div class="flex items-center gap-3">
              <span class="ico" [class]="'t-' + r.tone"><span class="material-icons-outlined ">{{ r.icon }}</span></span>
              <div class="min-w-0 flex-1"><h3 class="text-lg font-extrabold text-[#062746]">{{ r.name }}</h3><p class="text-sm text-[#5a758d]">{{ r.description }}</p></div>
              <span class="pill" [class]="r.active ? 'on' : 'off'">{{ r.active ? 'Active' : 'Inactive' }}</span>
            </div>
            <section><h4 class="lbl">Rule information</h4>
              <dl class="grid grid-cols-2 gap-3 text-sm">
                <div><dt class="text-xs text-[#5a758d]">Rule ID</dt><dd class="font-semibold">{{ r.id }}</dd></div>
                <div><dt class="text-xs text-[#5a758d]">Category</dt><dd class="font-semibold">{{ r.category }}</dd></div>
              </dl>
            </section>
            <section><h4 class="lbl">Container classification conditions</h4>
              <div class="space-y-2 text-sm">
                @for (c of conditions(r); track c.label) {
                  <div class="flex flex-wrap items-center gap-1.5"><span class="w-32 text-xs text-[#5a758d]">{{ c.label }}</span>
                    @for (v of c.values; track v) {<span class="tag">{{ v }}</span>} @empty {<span class="text-[#5a758d]">Any</span>}
                  </div>
                }
              </div>
              <p class="mt-2 text-xs text-[#5a758d]">A container matches when it has all the attributes listed across these rows.</p>
            </section>
            <section><h4 class="lbl">Applicable yard blocks</h4><div class="flex flex-wrap gap-1.5">@for (a of r.areas; track a) {<span class="tag">Block {{ a }}</span>}</div></section>
            @if (gridBlocks(r).length) {
              <section><h4 class="lbl">Ground slots on the block map</h4>
                <app-block-map [slots]="yardSlots()" [blocks]="r.areas" [selected]="r.grids ?? {}" [readonly]="true" />
              </section>
              <section><h4 class="lbl">Parking locations</h4>
                <div class="space-y-2 text-sm">
                  @for (b of gridBlocks(r); track b) {
                    <div class="flex flex-wrap items-center gap-1.5"><span class="w-16 text-xs font-bold text-[#062746]">Block {{ b }}</span>
                      @for (l of locations(r.grids?.[b]); track l) {<span class="tag font-mono">{{ l }}</span>}
                    </div>
                  }
                </div>
              </section>
            }
            <section><h4 class="lbl">Slot allocation</h4>
              <div class="grid grid-cols-2 gap-3">
                <div class="card p-3"><div class="text-2xl font-black text-[#0d477e]">{{ r.slots }}</div><div class="text-xs text-[#5a758d]">Ground slots allotted</div></div>
                <div class="card p-3"><div class="text-2xl font-black text-[#0d477e]">{{ r.areas.length ? (r.slots / r.areas.length).toFixed(0) : 0 }}</div><div class="text-xs text-[#5a758d]">Avg. per block</div></div>
              </div>
            </section>
            <section><h4 class="lbl">Priority</h4><span class="tag">{{ r.priority }}</span></section>
            <section><h4 class="lbl">History</h4>
              <p class="text-sm text-[#3d5670]">Created {{ fmt(r.created) }}</p><p class="text-sm text-[#3d5670]">Last updated {{ fmt(r.updated) }}</p>
            </section>
          </div>
          <footer class="flex justify-end gap-2 border-t border-[#d6e0eb] p-4">
            <button type="button" class="btn-ghost h-10 cursor-pointer rounded-xl px-4 text-sm" (click)="closeDrawer()">Close</button>
            <button type="button" class="btn-navy h-10 cursor-pointer rounded-xl px-5 text-sm" (click)="openEdit(r)">Edit Rule</button>
          </footer>
        }
      </aside>
      }
    }

    <!-- Delete confirmation -->
    @if (deleting(); as r) {
      <div class="scrim flex items-center justify-center p-4" (click)="deleting.set(null)">
        <div class="card w-full max-w-sm p-6" role="alertdialog" aria-modal="true" aria-label="Confirm delete" (click)="$event.stopPropagation()">
          <span class="ico t-red mb-3"><span class="material-icons-outlined">delete</span></span>
          <h2 class="text-lg font-extrabold text-[#062746]">Delete this rule?</h2>
          <p class="mt-1 text-sm text-[#5a758d]">“{{ r.name }}” and its {{ r.slots }} slot allocation will be removed. This can't be undone.</p>
          <div class="mt-5 flex justify-end gap-2">
            <button type="button" class="btn-ghost h-10 cursor-pointer rounded-xl px-4 text-sm" (click)="deleting.set(null)">Cancel</button>
            <button type="button" class="h-10 cursor-pointer rounded-xl bg-[#d23c3c] px-5 text-sm font-bold text-white hover:bg-[#b93030]" (click)="confirmDelete()">Delete</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class RulesComponent {
  readonly store = inject(RulesStore);
  private readonly toast = inject(TaskNotifier);
  private readonly yard = inject(YardMapService);

  constructor() {
    this.store.load();
    this.store.loadOptions();
    this.store.loadBlocks();
  }

  /**
   * Containers really in the yard (completed tasks), the same as the Yard Map. Open drop tasks only reserve a slot; they
   * used to show here as "Occupied" although nothing is there yet.
   */
  readonly yardSlots = this.yard.placedSlots;
  emptyIn = (b: string) => (this.cellsOf()[b] ?? []).filter((c) => !c.occupied).length;

  /** Ground slots of every block, from the yard map (with which ones hold a container now). */
  readonly cellsOf = computed(() => Object.fromEntries(this.store.blocks().map((b) => [b, blockCells(this.yardSlots(), b)])) as Record<string, GridCell[]>);
  /**
   * Slots that another EXISTING rule holds (the rule being edited does not count): the slots saved on each rule, plus
   * GET /rules/slot-allocations entries of rules that still exist. A deleted rule frees its slots, even if the
   * allocation list still has them.
   */
  readonly takenByOthers = computed(() => {
    const self = this.drawer()?.id;
    const others = this.store.rules().filter((r) => r.id !== self);
    const byId = new Map(others.map((r) => [r.id, r.name]));
    const out: Record<string, string> = {};
    for (const [slot, a] of Object.entries(this.store.allotted())) if (byId.has(a.ruleId)) out[slot] = a.ruleName || byId.get(a.ruleId)!;
    for (const r of others) for (const id of Object.values(r.grids ?? {}).flat()) out[id.toUpperCase()] = r.name;
    return out;
  });

  /** Blocks whose every slot another rule already holds: nothing left to give a new rule. */
  readonly fullBlocks = computed(() => {
    const taken = this.takenByOthers();
    const out: Record<string, string> = {};
    for (const [b, cells] of Object.entries(this.cellsOf())) if (cells.length && cells.every((c) => taken[c.id])) out[b] = 'All slots assigned to other rules';
    return out;
  });

  readonly categoryOptions = CATEGORIES.map((c) => ({ value: c, label: c }));
  /** Rule Category picks which one of Container Type / Movement Category / Special Handling can be filled; the others are cleared. */
  setCategory(c: string): void {
    this.draft.category = c as RuleCategory;
    if (c !== 'Container Types') this.draft.containerTypes = [];
    if (c !== 'Movement Categories') this.draft.movements = [];
    if (c !== 'Special Handling') this.draft.handling = [];
  }
  readonly categories = CATEGORIES;
  // Dropdown lists: GET /rules/options and GET /yard/blocks (the built-in lists until those answer).
  get priorityOptions() { return this.store.options().priorities.map((p) => ({ value: p, label: p })); }
  get areas() { return this.store.blocks(); }
  get containerTypes() { return this.store.options().containerTypes; }
  get sizes() { return this.store.options().sizes; }
  get movements() { return this.store.options().movements; }
  get handling() { return this.store.options().handling; }
  readonly tabs: { id: Tab; label: string }[] = [
    { id: 'all', label: 'All Rules' }, { id: 'types', label: 'Container Types' }, { id: 'movements', label: 'Movement Categories' },
    { id: 'handling', label: 'Special Handling' },
  ];

  readonly tab = signal<Tab>('all');
  readonly search = signal('');
  readonly status = signal<'all' | 'active' | 'inactive'>('all');
  readonly area = signal('all');
  readonly view = signal<'grid' | 'list'>('grid');
  readonly menuId = signal('');
  readonly drawer = signal<{ mode: 'add' | 'edit' | 'view'; id?: string } | null>(null);
  readonly deleting = signal<Rule | null>(null);
  readonly errors = signal<Partial<Record<'name' | 'areas' | 'slots', string>>>({});
  readonly saving = signal(false);
  draft: Draft = blank();

  /** 'add' | 'edit' while the form page is open; the list is hidden then. */
  readonly formMode = computed(() => { const m = this.drawer()?.mode; return m === 'add' || m === 'edit' ? m : null; });
  readonly viewing = computed(() => this.store.rules().find((r) => r.id === this.drawer()?.id));

  readonly counts = computed(() => {
    const all = this.store.rules();
    const by = (c: RuleCategory) => all.filter((r) => r.category === c).length;
    return { all: all.length, types: by('Container Types'), movements: by('Movement Categories'), handling: by('Special Handling') } as Record<Tab, number>;
  });

  readonly visible = computed(() => {
    const cat = TAB_CATEGORY[this.tab()];
    const q = this.search().trim().toLowerCase();
    const st = this.status();
    const ar = this.area();
    return this.store.rules().filter((r) =>
      (!cat || r.category === cat) &&
      (st === 'all' || (st === 'active') === r.active) &&
      (ar === 'all' || r.areas.includes(ar)) &&
      (!q || [r.name, r.description, r.category, ...r.containerTypes, ...r.movements, ...r.handling, ...r.areas].join(' ').toLowerCase().includes(q)),
    );
  });

  readonly groups = computed(() => { const v = this.visible(); return v.length ? [{ title: '', rules: v }] : []; });
  readonly showFilters = signal(false);
  readonly filterCount = computed(() => (this.status() !== 'all' ? 1 : 0) + (this.area() !== 'all' ? 1 : 0));

  @HostListener('document:click') closeMenu(): void { this.menuId.set(''); }
  @HostListener('document:keydown.escape') onEsc(): void {
    if (this.deleting()) this.deleting.set(null);
    else this.closeDrawer();
  }

  fmt(iso: string): string {
    const d = new Date(iso && iso.length <= 10 ? iso + 'T00:00:00' : iso);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  }

  conditions(r: Rule): { label: string; values: string[] }[] {
    return [
      { label: 'Container type', values: r.containerTypes }, { label: 'Size', values: r.sizes },
      { label: 'Movement', values: r.movements }, { label: 'Special handling', values: r.handling },
    ];
  }

  reset(): void {
    this.tab.set('all'); this.search.set(''); this.status.set('all'); this.area.set('all');
  }

  // ---- drawer ----
  openAdd(): void {
    this.yard.loadDrops(); // fresh occupancy for the block map
    this.store.loadAllocations();
    this.draft = blank();
    this.errors.set({});
    this.drawer.set({ mode: 'add' });
  }
  private toDraft(r: Rule): Draft {
    const { id, created, updated, ...rest } = r;
    return { ...rest, containerTypes: [...r.containerTypes], sizes: [...r.sizes], movements: [...r.movements], handling: [...r.handling], areas: [...r.areas], grids: structuredClone(r.grids ?? {}) };
  }
  openEdit(r: Rule): void {
    this.menuId.set('');
    this.yard.loadDrops();
    this.store.loadAllocations();
    this.draft = this.toDraft(r);
    this.errors.set({});
    this.drawer.set({ mode: 'edit', id: r.id });
    // The card may not carry the slots: read the full rule, unless the user already started changing the form.
    if (!this.store.demo()) {
      const before = JSON.stringify(this.draft);
      this.store.get(r.id).subscribe({
        next: (full) => {
          this.patchRule(full);
          if (this.drawer()?.mode === 'edit' && this.drawer()?.id === r.id && JSON.stringify(this.draft) === before) this.draft = this.toDraft(full);
        },
        error: () => undefined, // the card's data stays
      });
    }
  }
  openView(r: Rule): void {
    this.menuId.set('');
    this.drawer.set({ mode: 'view', id: r.id });
    if (!this.store.demo()) this.store.get(r.id).subscribe({ next: (full) => this.patchRule(full), error: () => undefined });
  }
  /** Puts a freshly read rule into the list (the details popup reads it from there). */
  private patchRule(full: Rule): void {
    if (full.id) this.store.rules.update((l) => l.map((x) => (x.id === full.id ? full : x)));
  }
  closeDrawer(): void { this.drawer.set(null); }

  // ---- block map ----
  gridBlocks(r: Rule): string[] { return r.areas.filter((b) => r.grids?.[b]?.length); }
  /** Parking locations (F-1-A) of a block's selected slots. */
  readonly locations = parkingLocations;

  /** Blocks added start at 0 slots; a removed block drops its slots. */
  onBlocksChange(): void {
    this.errors.update((e) => ({ ...e, areas: undefined }));
    this.draft.grids = Object.fromEntries(this.draft.areas.map((b) => [b, this.draft.grids?.[b] ?? []]));
    this.syncSlots();
  }

  /** Squares this rule can take in a block: those no other rule already holds. */
  freeIn = (b: string) => (this.cellsOf()[b] ?? []).filter((c) => !this.takenByOthers()[c.id]).length;

  /** Sets one block's slot count: picks that many squares in that block only, empty ones first. */
  pickBlock(b: string, value: unknown): void {
    const cells = (this.cellsOf()[b] ?? []).filter((c) => !this.takenByOthers()[c.id]); // slots another rule holds are left for the user to pick by hand
    const n = Math.min(cells.length, Math.max(0, Math.floor(Number(value) || 0)));
    this.draft.grids = { ...this.draft.grids, [b]: [...cells.filter((c) => !c.occupied), ...cells.filter((c) => c.occupied)].slice(0, n).map((c) => c.id) };
    this.syncSlots();
  }

  /** Auto-select: re-picks every block with its current count, empty squares first (undoes hand picks). */
  autoPick(): void {
    for (const b of this.draft.areas) this.pickBlock(b, (this.draft.grids?.[b] ?? []).length);
  }

  /** Manual pick on the map; the Ground Slots number follows what is selected. */
  toggleCell(block: string, id: string): void {
    const cur = this.draft.grids?.[block] ?? [];
    // a slot another rule holds cannot be added (one already in this rule can still be removed)
    if (this.takenByOthers()[id] && !cur.includes(id)) return;
    this.draft.grids = { ...this.draft.grids, [block]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    this.syncSlots();
  }
  clearBlock(block: string): void {
    this.draft.grids = { ...this.draft.grids, [block]: [] };
    this.syncSlots();
  }
  private syncSlots(): void {
    this.draft.slots = this.draft.areas.reduce((n, b) => n + (this.draft.grids?.[b]?.length ?? 0), 0);
  }

  save(): void {
    const d = this.draft;
    const name = d.name.trim();
    const slots = Number(d.slots);
    const e: ReturnType<typeof this.errors> = {};
    const editId = this.drawer()?.mode === 'edit' ? this.drawer()?.id : undefined;
    if (!name) e.name = 'Rule name is required.';
    else if (this.store.rules().some((r) => r.id !== editId && r.name.toLowerCase() === name.toLowerCase())) e.name = 'A rule with this name already exists.';
    if (!d.areas.length) e.areas = 'Select at least one block.';
    if (!Number.isInteger(slots) || slots < 0) e.slots = 'Enter a whole number, 0 or more.';
    this.errors.set(e);
    if (Object.keys(e).length) return void this.toast.show('Please fix the highlighted fields.', 'error');

    const grids = Object.fromEntries(d.areas.map((b) => [b, d.grids?.[b] ?? []]));
    const clean: Draft = { ...d, name, description: d.description.trim(), slots, grids };
    this.saving.set(true);
    (editId ? this.store.update(editId, clean) : this.store.create(clean)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.show(`Rule “${name}” ${editId ? 'updated' : 'created'}.`);
        this.closeDrawer();
        this.store.load();
      },
      error: (err) => {
        this.saving.set(false);
        const why = apiError(err, 'The rule could not be saved.');
        if (err?.status === 409) this.errors.update((x) => ({ ...x, name: why }));
        this.toast.show(why, 'error');
      },
    });
  }

  // ---- card actions ----
  /** Runs one API call for a card action, then reloads the list. */
  private act(call: ReturnType<RulesStore['remove']>, done: string, kind: 'success' | 'info' = 'success', after?: () => void): void {
    call.subscribe({
      next: () => { this.toast.show(done, kind); after?.(); this.store.load(); this.store.loadAllocations(); }, // a deleted rule frees its slots
      error: (err) => this.toast.show(apiError(err, 'The change could not be saved.'), 'error'),
    });
  }
  duplicate(r: Rule): void {
    this.menuId.set('');
    this.act(this.store.duplicate(r.id), `“${r.name}” duplicated (the copy is inactive).`);
  }
  toggleActive(r: Rule): void {
    this.menuId.set('');
    this.act(this.store.setActive(r.id, !r.active), `“${r.name}” ${r.active ? 'deactivated' : 'activated'}.`, r.active ? 'info' : 'success');
  }
  askDelete(r: Rule): void {
    this.menuId.set('');
    this.deleting.set(r);
  }
  confirmDelete(): void {
    const r = this.deleting();
    if (!r) return;
    this.deleting.set(null);
    this.act(this.store.remove(r.id), `Rule “${r.name}” deleted.`, 'success', () => { if (this.drawer()?.id === r.id) this.closeDrawer(); });
  }
}

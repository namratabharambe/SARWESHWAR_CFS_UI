import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DEMO_SCHEDULES, ScheduledReport } from '../reports-demo.data';
import { downloadCsv } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';

/** Screen 7: Scheduled Reports Management. Schedules are demo rows held in memory until a schedule API exists. */
@Component({
  selector: 'app-report-scheduled',
  standalone: true,
  imports: [FormsModule, RouterLink, RpPageComponent, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Scheduled Reports" [heading]="true" backLink="/reports" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <input class="rp-input" style="width: 220px" type="search" placeholder="Search scheduled reports…" [ngModel]="query()" (ngModelChange)="query.set($event); page.set(1)" aria-label="Search scheduled reports" />
        <select class="rp-select" aria-label="Status filter" [ngModel]="status()" (ngModelChange)="status.set($event); page.set(1)">
          <option value="all">Filter: All</option><option value="active">Active</option><option value="paused">Paused</option>
        </select>
        <a class="rp-btn primary" routerLink="/reports/builder"><span class="material-icons-outlined">add</span>Schedule Report</a>
      </ng-container>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ rows().length }} scheduled dispatches</h3><span class="rp-demo">Demo</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Report Name</th><th>Frequency</th><th>Recipients</th><th>Last Run</th><th>Next Run</th><th>Status</th><th class="ctr">Actions</th></tr></thead>
            <tbody>
              @for (s of paged(); track s.id) {
                <tr>
                  <td class="font-bold">{{ s.name }}</td><td>{{ s.frequency }}</td><td>{{ s.recipients }}</td><td>{{ s.lastRun }}</td><td>{{ s.nextRun }}</td>
                  <td>
                    <button type="button" [class]="'rp-pill cursor-pointer ' + (s.active ? 'green' : 'gray')" (click)="toggle(s)" [title]="s.active ? 'Pause schedule' : 'Resume schedule'">● {{ s.active ? 'Active' : 'Paused' }}</button>
                  </td>
                  <td class="ctr">
                    <button type="button" class="rp-icon-btn" title="Edit" (click)="edit()"><span class="material-icons-outlined">edit</span></button>
                    <button type="button" class="rp-icon-btn danger" title="Delete" (click)="remove(s)"><span class="material-icons-outlined">delete</span></button>
                    <button type="button" class="rp-icon-btn" title="Run now" (click)="run(s)"><span class="material-icons-outlined">play_arrow</span></button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="ctr">No scheduled reports match.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [totalItems]="rows().length" [currentPage]="page()" [pageSize]="size()" itemLabel="schedules" (pageChange)="page.set($event)" (pageSizeChange)="size.set($event); page.set(1)" />
      </section>

      @if (toast()) {
        <div class="rp-toast" role="status"><span class="material-icons-outlined">check_circle</span>{{ toast() }}</div>
      }
    </rp-page>
  `,
})
export class ScheduledComponent {
  private readonly router = inject(Router);

  public readonly all = signal<ScheduledReport[]>(DEMO_SCHEDULES);
  public readonly query = signal('');
  public readonly status = signal<'all' | 'active' | 'paused'>('all');
  public readonly page = signal(1);
  public readonly size = signal(10);
  public readonly toast = signal('');

  public readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    return this.all().filter((s) => (!q || s.name.toLowerCase().includes(q) || s.recipients.toLowerCase().includes(q)) && (st === 'all' || (st === 'active') === s.active));
  });
  public readonly paged = computed(() => this.rows().slice((this.page() - 1) * this.size(), this.page() * this.size()));

  public toggle(s: ScheduledReport): void {
    this.all.update((l) => l.map((x) => (x.id === s.id ? { ...x, active: !x.active } : x)));
  }
  public remove(s: ScheduledReport): void {
    this.all.update((l) => l.filter((x) => x.id !== s.id));
    this.say(`Deleted "${s.name}".`);
  }
  public run(s: ScheduledReport): void {
    this.say(`"${s.name}" triggered. It will be sent to ${s.recipients}.`);
  }
  public edit(): void {
    void this.router.navigate(['/reports/builder']);
  }

  /** Exports every schedule that matches the current search and status filter, not just the visible page. */
  public export(): void {
    downloadCsv('scheduled-reports', 'Scheduled Reports', 'All', [
      {
        title: 'Scheduled Reports (Demo)',
        head: ['Report Name', 'Frequency', 'Recipients', 'Last Run', 'Next Run', 'Status'],
        rows: this.rows().map((s) => [s.name, s.frequency, s.recipients, s.lastRun, s.nextRun, s.active ? 'Active' : 'Paused']),
      },
    ]);
  }

  private say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2500);
  }
}

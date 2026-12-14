import { LOGOUT_WARNING, activeTask, operatorKey } from 'app/features/operator/active-task';
import { OPERATOR } from 'app/features/operator/operator.data';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, HostListener, inject, NgZone, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TaskToastsComponent } from 'app/features/tasks/task-notifier';
import { RealtimeScope, TaskRealtimeService } from 'app/features/tasks/task-realtime.service';
import { environment } from 'environment/environment';
import { ProfileDialogComponent } from './profile-dialog.component';
import { MyProfileService } from 'core/services/my-profile.service';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService, ContextClient } from 'core/services/auth/auth.service';
import { AdminRepository, matchIds } from 'core/services/admin.repository';
import { Site } from 'shared/types/admin/admin.interface';
import { ThemeService } from 'core/services/theme.service';
import { LocalizationService, SupportedLanguage } from 'core/services/localization.service';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';
import { DropdownComponent, DropdownOption } from 'shared/components/molecules/dropdown/dropdown.component';
import { TranslatePipe } from 'shared/pipes';

/** Top-bar tabs per module. `show`: the screens that carry the tabs; `match`: when a tab is the active one. */
const MODULE_TABS: { label: string; show: RegExp; tabs: { label: string; link: string; match: RegExp; q?: string }[] }[] = [
  {
    // Yard Map tabs are one page; the tab is the ?tab= value ('' = overview).
    label: 'SHELL.TAB_GROUP_YARD_MAP', show: /^\/yard-map$/,
    tabs: [
      { label: 'SHELL.TAB_OVERVIEW', link: '/yard-map', match: /^\/yard-map$/, q: '' },
      { label: 'SHELL.TAB_LOCATION_MASTER', link: '/yard-map', match: /^\/yard-map$/, q: 'locations' },
      { label: 'SHELL.TAB_ZONE_CATEGORY', link: '/yard-map', match: /^\/yard-map$/, q: 'zones' },
      { label: 'SHELL.TAB_HEATMAP', link: '/yard-map', match: /^\/yard-map$/, q: 'heatmap' },
      { label: 'SHELL.TAB_SETTINGS', link: '/yard-map', match: /^\/yard-map$/, q: 'settings' },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_EQUIPMENT', show: /^\/equipment(\/(master|sensors(\/stackers)?|gates))?$/,
    tabs: [
      { label: 'SHELL.TAB_EQUIPMENT_MASTER', link: '/equipment/master', match: /^\/equipment(\/master)?$/ },
      { label: 'SHELL.TAB_SENSOR_MASTER', link: '/equipment/sensors', match: /^\/equipment\/sensors/ },
      { label: 'SHELL.TAB_GATE_MASTER', link: '/equipment/gates', match: /^\/equipment\/gates/ },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_TASKS', show: /^\/tasks(\/(list|board|rules|yard-events))?$/,
    tabs: [
      { label: 'NAV.TASKS', link: '/tasks', match: /^\/tasks(\/(list|board))?$/ },
      { label: 'SHELL.TAB_RULES', link: '/tasks/rules', match: /^\/tasks\/rules/ },
      { label: 'SHELL.TAB_YARD_EVENTS', link: '/tasks/yard-events', match: /^\/tasks\/yard-events/ },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_INVENTORY', show: /^\/inventory(\/dwell)?$/,
    tabs: [
      { label: 'SHELL.TAB_CONTAINERS', link: '/inventory', match: /^\/inventory$/ },
      { label: 'SHELL.TAB_DWELL_MONITORING', link: '/inventory/dwell', match: /^\/inventory\/dwell/ },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_GATE_EVENTS', show: /^\/gate-events(?!\/manual)(\/|$)/,
    tabs: [
      { label: 'COMMON.ALL', link: '/gate-events', match: /^\/gate-events$/ },
      { label: 'SHELL.TAB_INBOUND', link: '/gate-events/in', match: /^\/gate-events\/in(\/|$)/ },
      { label: 'SHELL.TAB_OUTBOUND', link: '/gate-events/out', match: /^\/gate-events\/out(\/|$)/ },
      { label: 'SHELL.TAB_GATE_PASS', link: '/gate-events/passes', match: /^\/gate-events\/passes(\/|$)/ },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_ALERTS', show: /^\/alerts(\/|$)/,
    tabs: [
      { label: 'NAV.ALERTS', link: '/alerts/list', match: /^\/alerts(\/(list|grid|dashboard))?$/ },
      { label: 'SHELL.TAB_INBOX', link: '/alerts/inbox', match: /^\/alerts\/(inbox|notification-inbox)/ },
    ],
  },
  {
    label: 'SHELL.TAB_GROUP_REPORTS', show: /^\/reports(\/(builder|scheduled))?$/,
    tabs: [
      { label: 'SHELL.TAB_ALL_REPORTS', link: '/reports', match: /^\/reports$/ },
      { label: 'SHELL.TAB_CUSTOM_REPORTS', link: '/reports/builder', match: /^\/reports\/builder/ },
      { label: 'SHELL.TAB_SCHEDULED', link: '/reports/scheduled', match: /^\/reports\/scheduled/ },
    ],
  },
];

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, TaskToastsComponent, ProfileDialogComponent],
  templateUrl: './shell.component.html',
  styleUrls: ['./shell.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  public readonly auth = inject(AuthService);
  /** Live task notifications (SignalR); connects only after a confirmed context switch. */
  private readonly live = inject(TaskRealtimeService);
  private readonly liveScope = signal<RealtimeScope | null>(null);
  private liveContextRequest = 0;
  public readonly repository = inject(AdminRepository);
  public readonly theme = inject(ThemeService);
  public readonly localization = inject(LocalizationService);
  public readonly dashboardService = inject(DashboardService);
  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private toastTimer?: ReturnType<typeof setTimeout>;

  /** Tablets (landscape or wide portrait) start with the slim sidebar so the dashboard keeps its desktop layout. */
  public readonly collapsed = signal<boolean>(typeof window !== 'undefined' && window.innerWidth > 900 && window.innerWidth <= 1180);
  public readonly mobileOpen = signal<boolean>(false);
  public readonly gateEventsExpanded = signal<boolean>(true);
  public readonly currentUrl = signal<string>(this.router.url);
  /** Stacker Operator screens: sidebar fully hidden at every width, opened only from the ☰ button. */
  public readonly opMode = computed(() => this.currentUrl().startsWith('/stacker-operator'));
  /** Footer open (default) or collapsed to a thin bar; remembered on this device. */
  public readonly footerOpen = signal(typeof localStorage === 'undefined' || localStorage.getItem('cfs.footer') !== 'closed');
  public toggleFooter(): void {
    this.footerOpen.update((o) => !o);
    localStorage.setItem('cfs.footer', this.footerOpen() ? 'open' : 'closed');
  }

  // ---- Stacker Operator top bar (tablet status line)
  public readonly equipment = OPERATOR.equipment;
  /** Network state of this device (browser online / offline events). */
  public readonly online = signal(typeof navigator === 'undefined' || navigator.onLine);
  /** Device battery where the browser reports it (Chrome / Android tablets); null elsewhere, then it is not shown. */
  public readonly battery = signal<{ level: number; charging: boolean } | null>(null);
  /** hh:mm AM/PM, refreshed every 15 s. */
  public readonly clock = signal(this.now());
  private now(): string {
    return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  private readonly deviceStatus = (() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => this.ngZone.run(() => this.online.set(true));
    const onOffline = () => this.ngZone.run(() => this.online.set(false));
    let clockTimer: ReturnType<typeof setInterval> | null = null;
    let batteryRef: { level: number; charging: boolean; addEventListener(e: string, f: () => void): void; removeEventListener?(e: string, f: () => void): void } | null = null;
    let readBattery: (() => void) | null = null;

    this.ngZone.runOutsideAngular(() => {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      clockTimer = setInterval(() => {
        const next = this.now();
        if (next !== this.clock()) {
          this.ngZone.run(() => this.clock.set(next));
        }
      }, 15_000);
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener(e: string, f: () => void): void; removeEventListener?(e: string, f: () => void): void }>;
      };
      nav.getBattery?.()
        .then((b) => {
          batteryRef = b;
          readBattery = () => this.ngZone.run(() => this.battery.set({ level: Math.round(b.level * 100), charging: b.charging }));
          readBattery();
          b.addEventListener('levelchange', readBattery);
          b.addEventListener('chargingchange', readBattery);
        })
        .catch(() => undefined);
    });

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (clockTimer) clearInterval(clockTimer);
      if (batteryRef && readBattery) {
        batteryRef.removeEventListener?.('levelchange', readBattery);
        batteryRef.removeEventListener?.('chargingchange', readBattery);
      }
    });
  })();
  /** Tasks | Rules tabs show in the top bar on the Task tab screens. */
  /** Tabs of the open module for the top bar, or null on screens that have none (Dashboard, Yard Map, full-page forms). */
  public readonly moduleTabs = computed(() => {
    const path = this.currentUrl().split(/[?#]/)[0];
    const mod = MODULE_TABS.find((m) => m.show.test(path));
    const tab = new URLSearchParams(this.currentUrl().split('?')[1]?.split('#')[0] ?? '').get('tab') ?? '';
    return mod
      ? { label: mod.label, tabs: mod.tabs.map((t) => ({ label: t.label, link: t.link, query: t.q === undefined ? null : { tab: t.q || null }, on: t.match.test(path) && (t.q === undefined || t.q === tab) })) }
      : null;
  });
  /** On those screens the top bar shows only the tabs (no map button, no client / site badge). */
  public readonly tabsOnly = computed(() => !!this.moduleTabs());

  public readonly sitesForSelectedClient = this.repository.sitesForSelectedClient;

  public readonly loadingSites = signal<boolean>(false);
  public readonly switchingContext = signal<boolean>(false);
  public readonly contextToast = signal<string>('');

  // Topbar popover menu states
  public readonly locationMenuOpen = signal<boolean>(false);
  public readonly notificationsMenuOpen = signal<boolean>(false);
  public readonly userMenuOpen = signal<boolean>(false);
  public readonly profileOpen = signal<boolean>(false);
  /**
   * The user's record, so the header shows the same full name as the Users list. The service loads it by itself once
   * per signed-in account (GET /users/{id}); nothing here reloads it on token refresh or site changes.
   */
  private readonly myProfile = inject(MyProfileService);

  // Dynamic notification alert count (2 in screenshot)
  public readonly notificationCount = computed<number>(() => {
    const alerts = this.dashboardService.exceptionAlerts();
    return alerts.length > 0 ? alerts.length : 2;
  });

  @HostListener('document:click', ['$event'])
  public onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target) return;
    if (
      target.closest('.location-context-trigger') ||
      target.closest('.location-map-btn') ||
      target.closest('.location-popover') ||
      target.closest('.notification-btn') ||
      target.closest('.notifications-popover') ||
      target.closest('.user-avatar-btn') ||
      target.closest('.user-popover')
    ) {
      return;
    }
    this.closeAllMenus();
  }

  public toggleLocationMenu(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const next = !this.locationMenuOpen();
    this.closeAllMenus();
    this.locationMenuOpen.set(next);
  }

  public toggleNotificationsMenu(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const next = !this.notificationsMenuOpen();
    this.closeAllMenus();
    this.notificationsMenuOpen.set(next);
  }

  public toggleUserMenu(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const next = !this.userMenuOpen();
    this.closeAllMenus();
    this.userMenuOpen.set(next);
  }

  public onHeaderSearch(value: string): void {
    this.dashboardService.setSearchQuery(value);
  }

  public goDashboard(): void {
    if (!this.router.url.startsWith('/dashboard')) void this.router.navigate(['/dashboard']);
  }

  public closeAllMenus(): void {
    this.locationMenuOpen.set(false);
    this.notificationsMenuOpen.set(false);
    this.userMenuOpen.set(false);
  }

  public readonly availableClients = this.repository.availableClients;

  public readonly currentClientName = computed<string>(() => {
    const cid = this.auth.selectedClientId() || this.auth.getActiveClientId();
    if (!cid) return 'Sarveshwar Logistics';

    // 1. Check if client exists in availableClients with a real name
    const found = this.availableClients().find((c) => c.id === cid || matchIds(c.id, cid));
    if (found && found.name && found.name !== 'Primary Client' && found.name !== 'Client' && !found.name.startsWith('Client (')) {
      return found.name;
    }

    // 2. Check repo clients
    const repoClient = this.repository.clients().find((c) => c.id === cid || matchIds(c.id, cid));
    if (repoClient && (repoClient.clientName || repoClient.name)) {
      const name = repoClient.clientName || repoClient.name;
      if (name && name !== 'Primary Client') return name;
    }

    // 3. Check repo sites for client name
    const repoSites = this.repository.sites();
    for (const s of repoSites) {
      if (s.clientId && matchIds(s.clientId, cid)) {
        const anyS = s as any;
        const siteClientName = anyS.clientName || anyS.ClientName || anyS.client?.name || anyS.client?.clientName;
        if (siteClientName && siteClientName !== 'Primary Client') {
          return siteClientName;
        }
      }
    }

    // 4. Check auth claims
    const claims = this.auth.userClaims();
    if (claims) {
      const claimName =
        claims['ClientName'] ?? claims['clientName'] ?? claims['client'] ?? claims['Company'] ?? claims['company'];
      if (claimName && String(claimName) !== 'Primary Client') return String(claimName);
    }

    if (found && found.name && found.name !== 'Primary Client' && !found.name.startsWith('Client (')) {
      return found.name;
    }

    return found?.name || 'Sarveshwar Logistics';
  });

  public readonly currentSiteName = computed<string>(() => {
    const sid = this.effectiveSelectedSiteId();
    if (!sid) return 'Select Site';
    const found = this.sitesForSelectedClient().find((s) => matchIds(s.id, sid) || s.id === sid);
    if (found && found.name && !found.name.startsWith('Site (')) {
      return found.name;
    }
    const repoSite = this.repository.sites().find((s) => matchIds(s.id, sid) || s.id === sid);
    if (repoSite && repoSite.name && !repoSite.name.startsWith('Site (')) {
      return repoSite.name;
    }
    return found ? found.name : sid;
  });

  public readonly effectiveSelectedSiteId = computed<string>(() => {
    const sid = this.auth.selectedSiteId();
    const sites = this.sitesForSelectedClient();
    if (sid && sites.some((s) => matchIds(s.id, sid) || s.id === sid)) {
      return sid;
    }
    return sites.length > 0 ? sites[0].id : '';
  });

  /** Sign Out: an operator with a started, unfinished task is asked first (the task reopens on the next login). */
  public signOut(): void {
    if (activeTask(operatorKey(this.auth)) && !confirm(LOGOUT_WARNING)) return;
    this.resetLiveScope();
    this.auth.logout();
  }

  constructor() {
    this.repository.loadAll();
    if (this.auth.canManageClients()) {
      this.repository.loadClients();
    }


    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        if (this.isGateEventsRoute(event.urlAfterRedirects)) {
          this.gateEventsExpanded.set(true);
        }
      });

    // Automatically trigger initial client & site API calls and context switch on initial login
    let hasAutoSwitchedInitialContext = false;
    effect(() => {
      const clients = this.availableClients();
      const storedCid = this.auth.selectedClientId() || this.auth.getActiveClientId();

      if (!hasAutoSwitchedInitialContext && (clients.length > 0 || storedCid)) {
        hasAutoSwitchedInitialContext = true;
        const initialClientId = storedCid || (clients.length > 0 ? clients[0].id : '');
        if (initialClientId) {
          this.auth.selectedClientId.set(initialClientId);
        }

        // Always query Site API for the client to retrieve actual site names
        this.loadingSites.set(true);
        this.repository.getSitesByClientId(initialClientId).subscribe({
          next: (sites) => {
            this.loadingSites.set(false);
            const availableSites = sites.length > 0 ? sites : this.sitesForSelectedClient();
            const initialSiteId = this.auth.selectedSiteId() || (availableSites.length > 0 ? availableSites[0].id : '');
            if (initialSiteId) {
              this.auth.selectedSiteId.set(initialSiteId);
            }
            if (initialClientId) {
              this.performContextSwitch(initialClientId, initialSiteId);
            }
          },
          error: () => {
            this.loadingSites.set(false);
            const fallbackSites = this.sitesForSelectedClient();
            const fallbackSiteId = this.auth.selectedSiteId() || (fallbackSites.length > 0 ? fallbackSites[0].id : '');
            if (fallbackSiteId) {
              this.auth.selectedSiteId.set(fallbackSiteId);
            }
            if (initialClientId) {
              this.performContextSwitch(initialClientId, fallbackSiteId);
            }
          },
        });
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.liveContextRequest++;
      this.live.setScope(null);
    });
    // The live connection follows the confirmed scope; it drops on session expiry, sign-out or site change.
    effect(() => {
      const s = this.liveScope();
      const authorized =
        this.auth.hasAdminAccess() ||
        (typeof this.auth.hasModuleAccess === 'function' &&
          (this.auth.hasModuleAccess('stacker-operator') || this.auth.hasModuleAccess('tasks')));
      const eligible =
        environment.yardOpsRealtimeEnabled &&
        !!s &&
        this.auth.authenticated() &&
        !this.auth.sessionExpired() &&
        !this.auth.isBypassMode() &&
        authorized &&
        !this.auth.contextLoading() &&
        !this.switchingContext() &&
        !this.loadingSites() &&
        this.auth.selectedClientId() === s.clientId &&
        this.auth.selectedSiteId() === s.siteId &&
        this.auth.getUserId() === s.userId;
      untracked(() => this.live.setScope(eligible ? s : null));
    });
  }

  private resetLiveScope(): void {
    this.liveContextRequest++;
    this.liveScope.set(null);
    this.live.setScope(null);
  }

  public isAdminRoute(url: string = this.currentUrl()): boolean {
    return (
      url === '/admin' ||
      url.startsWith('/admin/') ||
      url.includes('/clients') ||
      url.includes('/sites') ||
      url.includes('/users') ||
      url.includes('/roles')
    );
  }


  public isGateEventsRoute(url: string = this.currentUrl()): boolean {
    return url.includes('/gate-events');
  }

  public toggleGateEvents(): void {
    this.gateEventsExpanded.update((v) => !v);
  }

  public readonly clientDropdownOptions = computed<DropdownOption[]>(() => {
    return this.availableClients().map((c) => ({
      value: c.id,
      label: c.name,
    }));
  });

  public readonly siteDropdownOptions = computed<DropdownOption[]>(() => {
    return this.sitesForSelectedClient().map((s) => ({
      value: s.id,
      label: s.name,
    }));
  });

  public readonly dateRangeOptions: DropdownOption[] = [
    { value: '17 May 2025 - 23 May 2025', label: '17 May 2025 - 23 May 2025' },
    { value: '10 May 2025 - 16 May 2025', label: '10 May 2025 - 16 May 2025' },
    { value: 'Today', label: 'Today' },
  ];

  public onClientSelect(eventOrValue: Event | string): void {
    const clientId = typeof eventOrValue === 'string' ? eventOrValue : (eventOrValue.target as HTMLSelectElement).value;
    if (!clientId) return;
    this.resetLiveScope();

    this.auth.selectedClientId.set(clientId);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('cfs_selected_client_id', clientId);
    }

    // Query Sites API on the basis of selected Client
    this.loadingSites.set(true);
    this.repository.getSitesByClientId(clientId).subscribe({
      next: (sites) => {
        this.loadingSites.set(false);
        const availableSites = sites.length > 0 ? sites : this.sitesForSelectedClient();
        const firstSiteId = availableSites.length > 0 ? availableSites[0].id : '';

        if (firstSiteId) {
          this.auth.selectedSiteId.set(firstSiteId);
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('cfs_selected_site_id', firstSiteId);
          }
          this.performContextSwitch(clientId, firstSiteId);
        } else {
          this.auth.selectedSiteId.set('');
          this.performContextSwitch(clientId, '');
        }
      },
      error: () => {
        this.loadingSites.set(false);
        const localSites = this.sitesForSelectedClient();
        const firstSiteId = localSites.length > 0 ? localSites[0].id : '';

        if (firstSiteId) {
          this.auth.selectedSiteId.set(firstSiteId);
          this.performContextSwitch(clientId, firstSiteId);
        } else {
          this.performContextSwitch(clientId, '');
        }
      },
    });
  }

  public onSiteSelect(eventOrValue: Event | string): void {
    const siteId = typeof eventOrValue === 'string' ? eventOrValue : (eventOrValue.target as HTMLSelectElement).value;
    const clientId = this.auth.getActiveClientId() || this.auth.selectedClientId();

    if (!siteId) return;
    this.resetLiveScope();
    this.auth.selectedSiteId.set(siteId);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('cfs_selected_site_id', siteId);
    }

    if (clientId) {
      this.performContextSwitch(clientId, siteId);
    }
  }

  private performContextSwitch(clientId: string, siteId: string): void {
    this.resetLiveScope();
    const request = this.liveContextRequest;
    this.switchingContext.set(true);
    this.auth.switchContext(clientId, siteId).subscribe({
      next: (contextToken) => {
        this.switchingContext.set(false);
        this.showToast(this.localization.translate('SHELL.CONTEXT_UPDATED_SUCCESS'));
        this.repository.loadAll(clientId, siteId);
        // syncContext() returns '' on failure: only a returned context JWT counts as a confirmed scope.
        if (
          environment.yardOpsRealtimeEnabled &&
          contextToken &&
          request === this.liveContextRequest &&
          this.auth.authenticated() &&
          !this.auth.isBypassMode() &&
          this.auth.selectedClientId() === clientId &&
          this.auth.selectedSiteId() === siteId &&
          clientId &&
          siteId
        ) {
          const userId = this.auth.getUserId();
          if (userId) this.liveScope.set({ clientId, siteId, userId });
        }
      },
      error: () => {
        this.switchingContext.set(false);
        this.showToast(this.localization.translate('SHELL.CONTEXT_UPDATED'));
      },
    });
  }

  private showToast(msg: string): void {
    this.contextToast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      if (this.contextToast() === msg) {
        this.contextToast.set('');
      }
    }, 3000);
  }

  public onLanguageSelect(event: Event): void {
    const target = event.target as HTMLSelectElement;
    if (target && target.value) {
      this.localization.setLanguage(target.value as SupportedLanguage);
    }
  }
}

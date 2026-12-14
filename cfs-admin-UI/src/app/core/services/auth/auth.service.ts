import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, map, Observable, of, shareReplay, Subject, switchMap, tap, throwError } from 'rxjs';
import { ApiUrlService } from 'core/services/api.url.service';
import { ServerStateClient } from 'shared/server-state';
import {
  ContextClient,
  ContextRequest,
  LoginRequest,
  LoginResponse,
  RefreshRequest,
  ChangePasswordRequest,
  UserSiteDto,
  NavigationModuleDto,
} from 'shared/types/auth/auth.interface';

export type { ContextClient, NavigationModuleDto };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiUrlService = inject(ApiUrlService);
  private readonly serverState = inject(ServerStateClient, { optional: true });

  private readonly tokenKey = 'cfs_admin_token';
  private readonly refreshTokenKey = 'cfs_admin_refresh_token';
  private readonly expiresAtKey = 'cfs_admin_expires_at';
  private readonly clientContextKey = 'cfs_selected_client_id';
  private readonly siteContextKey = 'cfs_selected_site_id';
  private readonly explicitLogoutKey = 'cfs_explicit_logout';

  private refreshTimer: any = null;
  private refreshInProgress$: Observable<string> | null = null;
  public readonly contextRefreshed$ = new Subject<{ clientId: string; siteId: string }>();

  public readonly authenticated = signal<boolean>(
    typeof sessionStorage !== 'undefined' ? Boolean(sessionStorage.getItem(this.tokenKey)) : false,
  );
  public readonly loading = signal(false);
  public readonly contextLoading = signal(false);
  public readonly sessionExpired = signal(false);

  public readonly userClaims = signal<any>(this.getDecodedToken());
  public readonly accessibleUserSites = signal<UserSiteDto[]>([]);
  public readonly selectedClientId = signal<string>(
    typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(this.clientContextKey) ?? '') : '',
  );
  public readonly selectedSiteId = signal<string>(
    typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem(this.siteContextKey) ?? '') : '',
  );

  private get apiBaseUrl(): string {
    return this.apiUrlService.apiUrl;
  }

  constructor() {
    this.initContextFromToken();
    if (this.authenticated()) {
      if (this.isTokenExpired() && this.hasRefreshToken()) {
        this.refreshSession().subscribe({
          error: (err) => console.warn('Initial session refresh warning:', err),
        });
      } else {
        this.scheduleProactiveRefresh();
        this.loadMySites();
        this.loadMyModules();
      }
    }
  }

  public readonly sidebarModules = signal<NavigationModuleDto[]>([]);

  public readonly isSystemAdmin = computed<boolean>(() => {
    const claims = this.userClaims();
    if (!claims) return false;
    const roleClaim =
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ??
      claims['role'] ??
      claims['roles'] ??
      claims['Role'] ??
      claims['Roles'];

    if (Array.isArray(roleClaim)) {
      return roleClaim.some((r) => String(r).trim().toLowerCase() === 'systemadmin');
    }
    return (
      String(roleClaim ?? '')
        .trim()
        .toLowerCase() === 'systemadmin'
    );
  });

  public readonly isClientAdmin = computed<boolean>(() => {
    return this.hasRole('ClientAdmin');
  });

  public readonly isSiteAdmin = computed<boolean>(() => {
    return this.hasRole('SiteAdmin');
  });

  /**
   * Customs officer (role "CustomOfficer" / "CustomsOfficer"): sees every operational module except Stacker Operator,
   * can create and release holds, and gets the Customs Holds module and the customs dashboard.
   */
  public readonly isCustomsOfficer = computed<boolean>(() => {
    const claims = this.userClaims();
    if (!claims || this.isSystemAdmin()) return false;
    const raw = claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? claims['role'] ?? claims['roles'] ?? claims['Role'] ?? claims['Roles'];
    const roles = (Array.isArray(raw) ? raw : [raw]).map((r) => String(r ?? '').split('|').pop()!.replace(/[\s_-]+/g, '').toLowerCase());
    return roles.some((r) => r === 'customofficer' || r === 'customsofficer' || r === 'customs' || r === 'custom');
  });

  public readonly isUserRole = computed<boolean>(() => {
    return this.hasRole('User') || (!this.isSystemAdmin() && !this.isClientAdmin() && !this.isSiteAdmin());
  });

  public readonly hasAdminAccess = computed<boolean>(() => {
    return this.isSystemAdmin() || this.isClientAdmin() || this.isSiteAdmin();
  });

  public readonly hasClientsAccess = computed<boolean>(() => {
    return this.isSystemAdmin() || this.isClientAdmin();
  });

  /**
   * Checks whether the active user possesses any of the specified roles.
   * SystemAdmin always passes role checks.
   */
  public hasRole(roles: string | string[]): boolean {
    if (this.isSystemAdmin()) return true;
    const claims = this.userClaims();
    if (!claims) return false;
    const roleClaim =
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ??
      claims['role'] ??
      claims['roles'] ??
      claims['Role'] ??
      claims['Roles'];

    const userRoles = Array.isArray(roleClaim)
      ? roleClaim.map((r) => String(r).trim().toLowerCase())
      : [
          String(roleClaim ?? '')
            .trim()
            .toLowerCase(),
        ];

    const targetRoles = Array.isArray(roles)
      ? roles.map((r) => String(r).trim().toLowerCase())
      : [String(roles).trim().toLowerCase()];

    return targetRoles.some((role) => userRoles.includes(role));
  }

  /**
   * Returns the default landing route based on active user's role permissions.
   * Redirects operators directly to /stacker-operator instead of /dashboard.
   */
  public getDefaultModuleRoute(): string {
    if (!this.authenticated()) return 'login';
    if (this.isSystemAdmin()) return '/super-admin/dashboard';
    if (this.hasModuleAccess('dashboard')) return 'dashboard';
    if (this.hasModuleAccess('stacker-operator')) return 'stacker-operator';
    if (this.hasModuleAccess('gate-events')) return 'gate-events';
    if (this.hasModuleAccess('tasks')) return 'tasks';
    if (this.hasModuleAccess('inventory')) return 'inventory';
    if (this.hasModuleAccess('yard-map')) return 'yard-map';
    if (this.hasModuleAccess('reports')) return 'reports';
    if (this.hasModuleAccess('alerts')) return 'alerts';
    return 'dashboard';
  }

  /**
   * Checks whether the active user has access to a specific sidebar navigation module.
   * SystemAdmin and SiteAdmin have access to all operational modules.
   * Other roles are restricted based on permissions present in their JWT token claims.
   */
  /**
   * May add containers to inventory (Add one / Bulk upload): System, Client and Site admins, customs officers, and any
   * role whose token carries an inventory add / manage permission (yard-inventory.manage, inventory.create, ...).
   */
  public readonly canAddContainers = computed<boolean>(() => {
    if (!this.authenticated()) return false;
    if (this.isSystemAdmin() || this.isClientAdmin() || this.isSiteAdmin() || this.isCustomsOfficer()) return true;
    const claims = this.userClaims();
    if (!claims) return false;
    const raw = claims['permission'] ?? claims['permissions'] ?? claims['Permissions'] ?? [];
    const perms = (Array.isArray(raw) ? raw : [raw]).map((p: unknown) => String(p).toLowerCase());
    return perms.some((p) => /^(yard-)?inventory\.(manage|create|add|edit)$/.test(p));
  });

  public hasModuleAccess(moduleKey: string): boolean {
    if (!this.authenticated()) return false;
    // Customs Holds: customs officers only (System Admin too, to check it).
    if (moduleKey === 'customs-holds') return this.isCustomsOfficer() || this.isSystemAdmin();
    // Equipment (Equipment Master, Gate Master): the screens came from the Yard Map, so whoever may open the Yard Map.
    if (moduleKey === 'equipment') return this.hasModuleAccess('yard-map');
    if (this.isSystemAdmin() || this.isClientAdmin()) return true;
    // Customs officers see everything operational, except the Stacker Operator screens and Admin.
    if (this.isCustomsOfficer()) return moduleKey !== 'stacker-operator' && moduleKey !== 'admin';

    const claims = this.userClaims();
    if (!claims) return false;

    // Check roles
    const roleClaim =
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ??
      claims['role'] ??
      claims['roles'] ??
      claims['Role'] ??
      claims['Roles'];

    const userRoles = Array.isArray(roleClaim)
      ? roleClaim.map((r) => String(r).trim().toLowerCase())
      : [String(roleClaim ?? '').trim().toLowerCase()];

    // SiteAdmin has full access to all site operations
    if (userRoles.includes('siteadmin') || userRoles.includes('admin')) return true;

    // 1. Check custom role permissions if configured in Roles & Permissions (localStorage)
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('cfs_custom_roles');
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            const matchedRole = list.find((r: any) => {
              const rName = String(r.name ?? '').trim().toLowerCase();
              const rApi = String(r.apiName ?? '').trim().toLowerCase();
              const rId = String(r.id ?? '').trim().toLowerCase();
              return userRoles.some(
                (ur) =>
                  ur === rName ||
                  ur === rApi ||
                  ur === rId ||
                  rName.replace(/\s+/g, '') === ur.replace(/\s+/g, '') ||
                  rApi.replace(/\s+/g, '') === ur.replace(/\s+/g, ''),
              );
            });

            if (matchedRole) {
              if (matchedRole.fullAccess) return true;
              const perms = matchedRole.perms || {};

              switch (moduleKey) {
                case 'dashboard':
                  return !!(perms['dashboard.overview'] || perms['dashboard.view'] || perms['dashboard']);

                case 'gate-events':
                  return !!(
                    perms['gate-events.all'] ||
                    perms['gate-events.in'] ||
                    perms['gate-events.out'] ||
                    perms['gate-events.view'] ||
                    perms['gate-events.manage']
                  );

                case 'tasks':
                  return !!(
                    perms['tasks.list'] ||
                    perms['tasks.rules'] ||
                    perms['tasks.view'] ||
                    perms['tasks.manage']
                  );

                case 'inventory':
                  return !!(
                    perms['inventory.containers'] ||
                    perms['inventory.dwell'] ||
                    perms['inventory.view'] ||
                    perms['inventory.edit'] ||
                    perms['inventory.move']
                  );

                case 'yard-map':
                  return !!(
                    perms['yard-map.overview'] ||
                    perms['yard-map.locations'] ||
                    perms['yard-map.zones'] ||
                    perms['yard-map.gates'] ||
                    perms['yard-map.equipment'] ||
                    perms['yard-map.heatmap'] ||
                    perms['yard-map.settings'] ||
                    perms['yard-map.view']
                  );

                case 'reports':
                  return !!(
                    perms['reports.all'] ||
                    perms['reports.builder'] ||
                    perms['reports.scheduled'] ||
                    perms['reports.view']
                  );

                case 'alerts':
                  return !!(
                    perms['alerts.list'] ||
                    perms['alerts.incidents'] ||
                    perms['alerts.alarms'] ||
                    perms['alerts.inbox'] ||
                    perms['alerts.escalation'] ||
                    perms['alerts.view']
                  );

                case 'stacker-operator':
                  return !!(
                    perms['stacker.operator'] ||
                    perms['stacker-operator'] ||
                    perms['spot-requests.view'] ||
                    perms['spot-requests.manage']
                  );

                case 'admin':
                  return this.hasAdminAccess();

                default:
                  return false;
              }
            }
          }
        }
      } catch {
        // Fall back to token-based claims below
      }
    }

    // 2. Read permissions list from claims (e.g. ["spot-requests.manage", "tasks.view"])
    const rawPerms = claims['permission'] ?? claims['permissions'] ?? claims['Permissions'] ?? [];
    const perms: string[] = Array.isArray(rawPerms)
      ? rawPerms.map((p) => String(p).toLowerCase())
      : [String(rawPerms).toLowerCase()];

    const isStackerOp =
      userRoles.includes('stackeroper') ||
      userRoles.includes('operator') ||
      userRoles.includes('stacker-operator');

    switch (moduleKey) {
      case 'dashboard':
        if (isStackerOp) return false;
        return perms.some((p) => p.includes('dashboard'));

      case 'gate-events':
        return (
          perms.some((p) => p.startsWith('gate-events.')) ||
          userRoles.includes('gateoperator') ||
          userRoles.includes('gate-operator')
        );

      case 'tasks':
        if (isStackerOp) return false;
        return (
          perms.some((p) => p.startsWith('tasks.')) ||
          userRoles.includes('yardoperator')
        );

      case 'inventory':
        return (
          perms.some((p) => p.startsWith('yard-inventory.') || p.startsWith('inventory.')) ||
          userRoles.includes('yardoperator')
        );

      case 'yard-map':
        return (
          perms.some((p) => p.startsWith('yard-maps.') || p.startsWith('yard-map.')) ||
          userRoles.includes('yardoperator')
        );

      case 'reports':
        return perms.some((p) => p.startsWith('site-reports.') || p.startsWith('reports.'));

      case 'alerts':
        return perms.some((p) => p.startsWith('damage-claims.') || p.startsWith('alerts.'));

      case 'stacker-operator':
        return (
          perms.some((p) => p.startsWith('spot-requests.')) ||
          isStackerOp
        );

      case 'admin':
        return this.hasAdminAccess();

      default:
        return false;
    }
  }

  /**
   * Evaluates if active user has permission to manage and view all clients (SystemAdmin or ClientAdmin)
   */
  public readonly canManageClients = computed<boolean>(() => {
    return this.isSystemAdmin() || this.hasRole(['SystemAdmin', 'ClientAdmin']);
  });

  /**
   * Extracts available client list from token claims if provided by backend
   */
  public readonly tokenClients = computed<ContextClient[]>(() => {
    const claims = this.userClaims();
    if (!claims) return [];

    const clientMap = new Map<string, ContextClient>();

    // 0. The clients of the sites the user can open (GET /auth/me/sites carries clientId + clientName).
    for (const s of this.accessibleUserSites()) {
      const id = String((s as any).clientId ?? '').trim();
      const name = String((s as any).clientName ?? '').trim();
      if (id && !clientMap.has(id)) clientMap.set(id, { id, name: name || `Client (${id.slice(0, 8)})` });
    }

    const rawClients =
      claims['clients'] ??
      claims['Clients'] ??
      claims['client_list'] ??
      claims['ClientList'] ??
      claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/client'];

    if (rawClients) {
      let parsedList: any[] = [];
      if (typeof rawClients === 'string') {
        try {
          const parsed = JSON.parse(rawClients);
          parsedList = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          parsedList = rawClients.split(',').map((id) => ({ id: id.trim(), name: id.trim() }));
        }
      } else if (Array.isArray(rawClients)) {
        parsedList = rawClients;
      } else if (typeof rawClients === 'object') {
        parsedList = [rawClients];
      }

      parsedList.forEach((item) => {
        if (typeof item === 'string') {
          const id = item.trim();
          if (id) clientMap.set(id, { id, name: id });
        } else if (item && typeof item === 'object') {
          const id = String(item.ClientId ?? item.clientId ?? item.client_ids ?? item.id ?? item.Id ?? '').trim();
          const name = String(item.ClientName ?? item.clientName ?? item.name ?? item.Name ?? (id || 'Client'));
          const code = item.Code ?? item.code;
          if (id) clientMap.set(id, { id, name, code });
        }
      });
    }

    // Check client_role claims (e.g. "01a07f00...|ClientAdmin")
    const rawClientRole = claims['client_role'] ?? claims['ClientRole'];
    if (rawClientRole) {
      const entries = Array.isArray(rawClientRole) ? rawClientRole : String(rawClientRole).split(',');
      entries.forEach((entry: any) => {
        const parts = String(entry).trim().split('|');
        const cid = parts[0]?.trim();
        const role = parts[1]?.trim() || '';
        if (cid && !clientMap.has(cid)) {
          clientMap.set(cid, {
            id: cid,
            name: role ? `Client (${role}) - ${cid.slice(0, 8)}` : `Client (${cid.slice(0, 8)})`,
            code: role,
          });
        }
      });
    }

    // Check client_ids claims
    const rawCids = claims['client_ids'] ?? claims['ClientId'] ?? claims['clientId'] ?? claims['client_id'];
    const singleName = claims['ClientName'] ?? claims['clientName'] ?? claims['client'] ?? '';

    if (rawCids) {
      const ids = Array.isArray(rawCids)
        ? rawCids.map((id) => String(id).trim()).filter(Boolean)
        : String(rawCids)
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean);

      ids.forEach((id, index) => {
        if (!clientMap.has(id)) {
          clientMap.set(id, {
            id,
            name: ids.length === 1 && singleName ? String(singleName) : (singleName || 'Sarveshwar Logistics'),
          });
        }
      });
    }

    return Array.from(clientMap.values());
  });

  /**
   * Extracts available sites list strictly from token claims and accessible sites API.
   * Handles multiple sites from site_ids, site_role, sites, or user_sites claims.
   */
  public readonly tokenSites = computed<UserSiteDto[]>(() => {
    const claims = this.userClaims();
    if (!claims) return [];

    const siteMap = new Map<string, UserSiteDto>();

    // 0. Include accessible sites loaded from /api/auth/me/sites
    for (const s of this.accessibleUserSites()) {
      const id = (s.id || s.siteId || '').trim();
      if (id) {
        siteMap.set(id, { ...s, id, siteId: id });
      }
    }

    const rawCid = claims['client_ids'] ?? claims['ClientId'] ?? claims['clientId'] ?? claims['client_id'] ?? '';
    const primaryCid = Array.isArray(rawCid) ? String(rawCid[0]) : String(rawCid).split(',')[0].trim();

    // 1. Check structured sites claims (e.g. sites array or JSON)
    const rawSites =
      claims['sites'] ??
      claims['Sites'] ??
      claims['site_list'] ??
      claims['SiteList'] ??
      claims['user_sites'] ??
      claims['UserSites'] ??
      claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/site'];

    if (rawSites) {
      let parsedList: any[] = [];
      if (typeof rawSites === 'string') {
        try {
          const parsed = JSON.parse(rawSites);
          parsedList = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          parsedList = rawSites.split(',').map((id) => ({ id: id.trim(), name: id.trim() }));
        }
      } else if (Array.isArray(rawSites)) {
        parsedList = rawSites;
      } else if (typeof rawSites === 'object') {
        parsedList = [rawSites];
      }

      parsedList.forEach((item) => {
        if (typeof item === 'string') {
          const sid = item.trim();
          if (sid && !siteMap.has(sid)) {
            siteMap.set(sid, {
              id: sid,
              siteId: sid,
              name: `Site (${sid.slice(0, 8)})`,
              code: '',
              clientId: primaryCid,
            });
          }
        } else if (item && typeof item === 'object') {
          const id = String(item.SiteId ?? item.siteId ?? item.site_ids ?? item.id ?? item.Id ?? '').trim();
          const name = String(
            item.SiteName ?? item.siteName ?? item.name ?? item.Name ?? (id ? `Site (${id.slice(0, 8)})` : 'Site'),
          );
          const code = String(item.Code ?? item.code ?? item.SiteCode ?? item.siteCode ?? '');
          const clientId = String(item.ClientId ?? item.clientId ?? item.client_ids ?? item.client_id ?? primaryCid);
          if (id) {
            const existing = siteMap.get(id);
            if (!existing) {
              siteMap.set(id, { id, siteId: id, name, code, clientId });
            } else {
              siteMap.set(id, {
                ...existing,
                name: !existing.name || existing.name.startsWith('Site (') ? name : existing.name,
                code: code || existing.code,
                clientId: clientId || existing.clientId,
              });
            }
          }
        }
      });
    }

    // 2. Check site_role claim (e.g. "01a07fd0-d69a-7998-bd0c-48b96d3b8a88|SiteAdmin,01a07fd0-d69a-7998-bd0c-48b96d3b8a89|Operator")
    const rawSiteRole = claims['site_role'] ?? claims['SiteRole'];
    if (rawSiteRole) {
      const entries = Array.isArray(rawSiteRole) ? rawSiteRole : String(rawSiteRole).split(',');

      entries.forEach((entry: any) => {
        const parts = String(entry).trim().split('|');
        const sid = parts[0]?.trim();
        const role = parts[1]?.trim() || '';
        if (sid && !siteMap.has(sid)) {
          siteMap.set(sid, {
            id: sid,
            siteId: sid,
            name: role ? `Site (${role}) - ${sid.slice(0, 8)}` : `Site (${sid.slice(0, 8)})`,
            code: role,
            clientId: primaryCid,
          });
        }
      });
    }

    // 3. Check site_ids claim (e.g. "01a07fd0-d69a-7998-bd0c-48b96d3b8a88,01a07fd0-d69a-7998-bd0c-48b96d3b8a89")
    const rawSiteIds = claims['site_ids'] ?? claims['SiteId'] ?? claims['siteId'] ?? claims['site_id'];
    if (rawSiteIds) {
      const ids = Array.isArray(rawSiteIds)
        ? rawSiteIds.map((id) => String(id).trim()).filter(Boolean)
        : String(rawSiteIds)
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean);

      const singleName = claims['SiteName'] ?? claims['siteName'] ?? claims['site'];

      ids.forEach((id, index) => {
        if (!siteMap.has(id)) {
          siteMap.set(id, {
            id,
            siteId: id,
            name: ids.length === 1 && singleName ? String(singleName) : `Site ${index + 1} (${id.slice(0, 8)})`,
            code: '',
            clientId: primaryCid,
          });
        }
      });
    }

    return Array.from(siteMap.values());
  });

  /**
   * Loads the current user's accessible sites from /api/auth/me/sites
   */
  public loadMySites(): void {
    if (!this.authenticated() || this.isBypassMode()) return;
    this.getMySites()
      .pipe(catchError(() => of([])))
      .subscribe({
        next: (sites) => {
          if (sites && sites.length > 0) {
            this.accessibleUserSites.set(sites);
            if (!this.selectedSiteId()) {
              const firstSite = sites[0];
              const sId = firstSite.siteId || (firstSite as any).id;
              if (sId) {
                this.selectedSiteId.set(sId);
                if (typeof sessionStorage !== 'undefined') {
                  sessionStorage.setItem(this.siteContextKey, sId);
                }
              }
            }
          }
        },
      });
  }

  /** Full name from the user's record (set by MyProfileService), so every screen shows the same name as the Users list. */
  public readonly profileName = signal<string>('');

  public readonly userName = computed<string>(() => {
    if (this.profileName()) return this.profileName();
    const claims = this.userClaims();
    if (!claims) return 'User';
    return (
      claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ??
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/name'] ??
      claims['name'] ??
      claims['unique_name'] ??
      claims['email'] ??
      claims['sub'] ??
      'User'
    );
  });

  public readonly userRoleDisplay = computed<string>(() => {
    const claims = this.userClaims();
    if (!claims) return 'User';
    const role =
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ??
      claims['role'] ??
      claims['Role'] ??
      claims['roles'];
    if (Array.isArray(role)) return role.join(', ');
    return role ? String(role) : 'User';
  });

  public readonly clientName = computed<string>(() => {
    const claims = this.userClaims();
    if (!claims) return 'Sarveshwar Logistics';

    const rawName =
      claims['ClientName'] ??
      claims['clientName'] ??
      claims['client'] ??
      claims['Client'] ??
      claims['Company'] ??
      claims['company'] ??
      claims['org_name'] ??
      claims['OrgName'];
    if (rawName && String(rawName) !== 'Primary Client') return String(rawName);

    const tokenClients = this.tokenClients();
    const selectedCid = this.selectedClientId() || this.getActiveClientId();
    if (selectedCid) {
      const match = tokenClients.find((c) => c.id === selectedCid);
      if (match && match.name && match.name !== 'Primary Client') return match.name;
    }
    const realClient = tokenClients.find((c) => c.name && c.name !== 'Primary Client');
    if (realClient && realClient.name) {
      return realClient.name;
    }

    return 'Sarveshwar Logistics';
  });

  public readonly siteName = computed<string>(() => {
    const claims = this.userClaims();
    if (!claims) return 'Main Terminal';

    const selectedSid = this.selectedSiteId() || this.getActiveSiteId();
    const tokenSites = this.tokenSites();

    if (selectedSid) {
      const match = tokenSites.find((s) => s.id === selectedSid || s.siteId === selectedSid);
      if (match && match.name) return match.name;
    }

    const rawName =
      claims['SiteName'] ??
      claims['siteName'] ??
      claims['site'] ??
      claims['Site'] ??
      claims['location_name'] ??
      claims['LocationName'];
    if (rawName) return String(rawName);

    if (tokenSites.length > 0 && tokenSites[0].name) {
      return tokenSites[0].name;
    }

    return selectedSid ? (selectedSid.length > 8 ? `Site (${selectedSid.slice(0, 8)})` : selectedSid) : 'Main Yard';
  });

  public readonly userInitials = computed<string>(() => {
    const name = this.userName().trim();
    if (!name) return 'US';
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  /**
   * Authenticates user via POST /api/auth/login
   */
  public login(userName: string, password: string): Observable<void> {
    this.loading.set(true);
    const payload: LoginRequest = {
      UserName: userName,
      Password: password,
    };

    return this.http.post<LoginResponse | string>(`${this.apiBaseUrl}/auth/login`, payload).pipe(
      map((response) => {
        let token = '';
        let refreshToken = '';
        let expiresAt = '';

        if (typeof response === 'string') {
          token = response;
        } else if (response && typeof response === 'object') {
          const data = (response as any).data ?? (response as any).result ?? response;
          token =
            data.accessToken ??
            data.token ??
            data.jwtToken ??
            data.AccessToken ??
            data.Token ??
            data.JwtToken ??
            (typeof data === 'string' ? data : '');
          refreshToken = data.refreshToken ?? data.RefreshToken ?? '';
          expiresAt = data.expiresAt ?? data.ExpiresAt ?? '';
        }

        if (!token) {
          throw new Error('Login response did not contain an access token.');
        }

        sessionStorage.setItem(this.tokenKey, token);
        sessionStorage.removeItem(this.explicitLogoutKey);
        if (refreshToken) {
          sessionStorage.setItem(this.refreshTokenKey, refreshToken);
        }
        if (expiresAt) {
          sessionStorage.setItem(this.expiresAtKey, expiresAt);
        }

        this.authenticated.set(true);
        const claims = this.decodeToken(token);
        // A new sign-in: drop the previous account's full name (the profile reloads it for this account)
        this.profileName.set('');
        this.userClaims.set(claims);
        this.initContextFromToken(claims);
        this.loadMySites();
        this.loadMyModules();
        this.scheduleProactiveRefresh(token, expiresAt);
      }),
      map(() => undefined),
      finalize(() => this.loading.set(false)),
    );
  }

  /**
   * Synchronizes context with POST /api/auth/context and reloads live site/client data.
   */
  public syncContext(clientId?: string, siteId?: string, overrideToken?: string): Observable<string> {
    const effectiveCid = clientId || this.getActiveClientId();
    const effectiveSid = siteId || this.getActiveSiteId();

    if (this.isBypassMode()) {
      this.loadMyModules();
      return of('');
    }

    const payload: ContextRequest = {
      ClientId: effectiveCid || null,
      SiteId: effectiveSid || null,
      clientId: effectiveCid || null,
      siteId: effectiveSid || null,
    };

    const token = overrideToken || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.tokenKey) : '');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (effectiveCid) {
      headers['X-Client-Id'] = effectiveCid;
    }
    if (effectiveSid) {
      headers['X-Site-Id'] = effectiveSid;
    }

    return this.http.post<LoginResponse | string>(`${this.apiBaseUrl}/auth/context`, payload, { headers }).pipe(
      map((response) => {
        let contextToken = '';
        if (typeof response === 'string') {
          contextToken = response;
        } else if (response && typeof response === 'object') {
          const data = (response as any).data ?? (response as any).result ?? response;
          contextToken =
            data.accessToken ??
            data.token ??
            data.jwtToken ??
            data.AccessToken ??
            data.Token ??
            data.JwtToken ??
            (typeof data === 'string' ? data : '');
        }

        if (contextToken) {
          sessionStorage.setItem(this.tokenKey, contextToken);
          this.userClaims.set(this.decodeToken(contextToken));
        }

        this.loadMySites();
        this.loadMyModules();
        this.contextRefreshed$.next({ clientId: effectiveCid, siteId: effectiveSid });
        return contextToken;
      }),
      catchError((err) => {
        console.warn('Context API sync warning:', err);
        this.loadMySites();
        this.loadMyModules();
        this.contextRefreshed$.next({ clientId: effectiveCid, siteId: effectiveSid });
        return of('');
      }),
    );
  }

  /**
   * Switches active client/site context via POST /api/auth/context
   * and saves the updated JWT token for all subsequent requests.
   */
  public switchContext(clientId: string, siteId?: string): Observable<string> {
    this.serverState?.invalidate();
    this.contextLoading.set(true);

    if (clientId) {
      sessionStorage.setItem(this.clientContextKey, clientId);
      this.selectedClientId.set(clientId);
    }
    if (siteId) {
      sessionStorage.setItem(this.siteContextKey, siteId);
      this.selectedSiteId.set(siteId);
    } else {
      sessionStorage.removeItem(this.siteContextKey);
      this.selectedSiteId.set('');
    }

    if (this.isBypassMode()) {
      this.contextLoading.set(false);
      this.loadMyModules();
      return of('');
    }

    return this.syncContext(clientId, siteId).pipe(
      finalize(() => this.contextLoading.set(false)),
    );
  }

  /**
   * Retrieves current user profile from GET /api/auth/me
   */
  public getMe(): Observable<any> {
    return this.http.get<any>(`${this.apiBaseUrl}/auth/me`);
  }

  /**
   * Retrieves current user's accessible sites from GET /api/auth/me/sites
   */
  public getMySites(): Observable<UserSiteDto[]> {
    return this.http.get<UserSiteDto[]>(`${this.apiBaseUrl}/auth/me/sites`);
  }

  /**
   * Retrieves current user's permissions from GET /api/auth/me/permissions
   */
  public getMyPermissions(): Observable<string[]> {
    return this.http.get<string[]>(`${this.apiBaseUrl}/auth/me/permissions`);
  }

  /**
   * Retrieves current user's authorized navigation modules from GET /api/auth/me/modules
   */
  public getMyModules(): Observable<NavigationModuleDto[]> {
    return this.http.get<any>(`${this.apiBaseUrl}/auth/me/modules`).pipe(
      map((res) => {
        if (Array.isArray(res)) return res;
        if (res && Array.isArray(res.data)) return res.data;
        if (res && Array.isArray(res.value)) return res.value;
        return this.generateDefaultModules();
      }),
    );
  }

  /**
   * Loads current user's navigation modules into sidebarModules signal with fallback
   */
  public loadMyModules(): void {
    if (!this.authenticated()) return;
    if (this.isBypassMode()) {
      this.sidebarModules.set(this.generateDefaultModules());
      return;
    }
    this.getMyModules()
      .pipe(catchError(() => of(this.generateDefaultModules())))
      .subscribe({
        next: (modules) => {
          if (modules && modules.length > 0) {
            this.sidebarModules.set(modules);
          } else {
            this.sidebarModules.set(this.generateDefaultModules());
          }
        },
      });
  }

  public generateDefaultModules(): NavigationModuleDto[] {
    return this.buildModules(this.isSystemAdmin(), this.isClientAdmin(), this.isSiteAdmin());
  }

  /** Every module of the portal whatever the current user's role (Super Admin Roles & Permissions matrix). */
  public moduleCatalog(): NavigationModuleDto[] {
    return this.buildModules(true, true, false);
  }

  private buildModules(isSys: boolean, isClient: boolean, isSite: boolean): NavigationModuleDto[] {
    const modules: NavigationModuleDto[] = [
      {
        id: 'dashboard',
        title: 'Dashboard',
        transKey: 'NAV.DASHBOARD',
        icon: 'dashboard',
        route: '/dashboard',
        order: 1,
      },
      {
        id: 'gate-events',
        title: 'Gate Events',
        transKey: 'NAV.GATE_EVENTS',
        icon: 'sensor_occupied',
        route: '/gate-events',
        order: 2,
        children: [
          {
            id: 'gate-in',
            title: 'Gate In',
            transKey: 'NAV.GATE_IN',
            icon: 'login',
            route: '/gate-events/in',
            order: 1,
          },
          {
            id: 'gate-out',
            title: 'Gate Out',
            transKey: 'NAV.GATE_OUT',
            icon: 'logout',
            route: '/gate-events/out',
            order: 2,
          },
        ],
      },
      { id: 'tasks', title: 'Tasks', transKey: 'NAV.TASKS', icon: 'task_alt', route: '/tasks', order: 3 },
      {
        id: 'inventory',
        title: 'Inventory',
        transKey: 'NAV.INVENTORY',
        icon: 'inventory_2',
        route: '/inventory',
        order: 4,
      },
      { id: 'reports', title: 'Reports', transKey: 'NAV.REPORTS', icon: 'bar_chart', route: '/reports', order: 5 },
      { id: 'alerts', title: 'Alerts', transKey: 'NAV.ALERTS', icon: 'shield', route: '/alerts', order: 6 },
    ];

    if (isSys || isClient) {
      modules.push({
        id: 'admin',
        title: 'Admin',
        transKey: 'NAV.ADMIN',
        icon: 'settings',
        route: '/admin',
        order: 7,
        children: [
          { id: 'clients', title: 'Clients', transKey: 'NAV.CLIENTS', icon: 'business', route: '/clients', order: 1 },
          { id: 'sites', title: 'Sites', transKey: 'NAV.SITES', icon: 'location_on', route: '/sites', order: 2 },
          { id: 'users', title: 'Users', transKey: 'NAV.USERS', icon: 'people', route: '/users', order: 3 },
          {
            id: 'roles',
            title: 'Roles',
            transKey: 'NAV.ROLES',
            icon: 'admin_panel_settings',
            route: '/roles',
            order: 4,
          },
        ],
      });
    } else if (isSite) {
      modules.push({
        id: 'admin',
        title: 'Admin',
        transKey: 'NAV.ADMIN',
        icon: 'settings',
        route: '/admin',
        order: 7,
        children: [
          { id: 'sites', title: 'Sites', transKey: 'NAV.SITES', icon: 'location_on', route: '/sites', order: 1 },
          { id: 'users', title: 'Users', transKey: 'NAV.USERS', icon: 'people', route: '/users', order: 2 },
          {
            id: 'roles',
            title: 'Roles',
            transKey: 'NAV.ROLES',
            icon: 'admin_panel_settings',
            route: '/roles',
            order: 3,
          },
        ],
      });
    }

    return modules;
  }

  /**
   * The current JWT for the live task connection (SignalR), read fresh on every negotiate / reconnect; '' when there is
   * no valid session. Read-only: refresh stays with refreshSession() and the HTTP interceptor.
   */
  public getRealtimeAccessToken(): string {
    if (!this.authenticated() || this.sessionExpired() || this.isBypassMode() || this.isTokenExpired(0)) {
      return '';
    }
    return typeof sessionStorage === 'undefined' ? '' : (sessionStorage.getItem(this.tokenKey) ?? '');
  }

  public hasRefreshToken(): boolean {
    if (typeof sessionStorage === 'undefined') return false;
    return Boolean(sessionStorage.getItem(this.refreshTokenKey));
  }

  /**
   * Refreshes active JWT token via POST /api/auth/refresh and calls context API simultaneously
   * to ensure continuous session and live site/client data.
   */
  public refreshSession(): Observable<string> {
    if (this.refreshInProgress$) {
      return this.refreshInProgress$;
    }

    const refreshToken = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.refreshTokenKey) : null;
    if (!refreshToken) {
      this.triggerSessionExpired();
      return throwError(() => new Error('No refresh token available.'));
    }

    const currentToken = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.tokenKey) : null;
    const payload: RefreshRequest = {
      RefreshToken: refreshToken,
      refreshToken: refreshToken,
      AccessToken: currentToken || undefined,
      accessToken: currentToken || undefined,
    };

    this.refreshInProgress$ = this.http
      .post<LoginResponse | any>(`${this.apiBaseUrl}/auth/refresh`, payload)
      .pipe(
        map((response) => {
          let token = '';
          let newRefreshToken = '';
          let expiresAt = '';

          if (typeof response === 'string') {
            token = response;
          } else if (response && typeof response === 'object') {
            const data = (response as any).data ?? (response as any).result ?? response;
            token =
              data.accessToken ??
              data.token ??
              data.jwtToken ??
              data.AccessToken ??
              data.Token ??
              data.JwtToken ??
              (typeof data === 'string' ? data : '');
            newRefreshToken = data.refreshToken ?? data.RefreshToken ?? '';
            expiresAt = data.expiresAt ?? data.ExpiresAt ?? '';
          }

          if (!token) {
            throw new Error('Refresh response did not contain an access token.');
          }

          sessionStorage.setItem(this.tokenKey, token);
          sessionStorage.removeItem(this.explicitLogoutKey);
          if (newRefreshToken) {
            sessionStorage.setItem(this.refreshTokenKey, newRefreshToken);
          }
          if (expiresAt) {
            sessionStorage.setItem(this.expiresAtKey, expiresAt);
          }

          const claims = this.decodeToken(token);
          this.userClaims.set(claims);
          this.authenticated.set(true);

          return { token, expiresAt };
        }),
        // Call Context API simultaneously after refresh to keep live site and client data active
        switchMap(({ token, expiresAt }) => {
          const clientId = this.getActiveClientId();
          const siteId = this.getActiveSiteId();

          return this.syncContext(clientId, siteId, token).pipe(
            map((contextToken) => ({ token: contextToken || token, expiresAt })),
            catchError((err) => {
              console.warn('Context API sync after refresh warning:', err);
              return of({ token, expiresAt });
            }),
          );
        }),
        tap(({ token, expiresAt }) => {
          this.scheduleProactiveRefresh(token, expiresAt);
        }),
        map(({ token }) => token),
        catchError((err) => {
          console.error('Session refresh failed:', err);
          this.triggerSessionExpired();
          return throwError(() => err);
        }),
        finalize(() => {
          this.refreshInProgress$ = null;
        }),
        shareReplay(1),
      );

    return this.refreshInProgress$;
  }

  public scheduleProactiveRefresh(token?: string, expiresAt?: string): void {
    if (this.isBypassMode() || typeof window === 'undefined') return;

    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }

    const expStr = expiresAt || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.expiresAtKey) : null);
    let expiryMs = 0;

    if (expStr) {
      const parsed = new Date(expStr).getTime();
      if (!isNaN(parsed) && parsed > 0) {
        expiryMs = parsed;
      }
    }

    if (!expiryMs) {
      const claims = this.userClaims() ?? (token ? this.decodeToken(token) : this.getDecodedToken());
      if (claims && claims.exp) {
        expiryMs = Number(claims.exp) * 1000;
      }
    }

    if (!expiryMs) return;

    const now = Date.now();
    const timeUntilExpiry = expiryMs - now;

    // Schedule proactive refresh 60s before expiry (or earlier if short-lived)
    let delayMs = 1000;
    if (timeUntilExpiry > 30000) {
      const bufferMs = timeUntilExpiry > 120000 ? 60000 : Math.floor(timeUntilExpiry / 2);
      delayMs = timeUntilExpiry - bufferMs;
    }

    this.refreshTimer = setTimeout(() => {
      if (this.authenticated() && !this.isBypassMode() && this.hasRefreshToken()) {
        this.refreshSession().subscribe({
          error: (err) => console.warn('Proactive token refresh attempt error:', err),
        });
      }
    }, delayMs);
  }

  /**
   * Changes user password via POST /api/auth/change-password
   */
  public changePassword(request: ChangePasswordRequest): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/auth/change-password`, request);
  }

  /**
   * Request password reset link / instructions via POST /api/auth/forgot-password
   */
  public forgotPassword(userNameOrEmail: string): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/auth/forgot-password`, {
      userNameOrEmail: userNameOrEmail.trim(),
      UserNameOrEmail: userNameOrEmail.trim(),
    });
  }

  public triggerSessionExpired(): void {
    if (this.authenticated() && !this.isBypassMode()) {
      this.sessionExpired.set(true);
    }
  }

  public handleSessionLogout(): void {
    this.sessionExpired.set(false);
    this.logout();
  }

  public isTokenExpired(bufferSeconds: number = 30): boolean {
    if (this.isBypassMode()) return false;
    if (typeof sessionStorage !== 'undefined') {
      const expStr = sessionStorage.getItem(this.expiresAtKey);
      if (expStr) {
        const expMs = new Date(expStr).getTime();
        if (!isNaN(expMs) && expMs > 0) {
          return Date.now() + bufferSeconds * 1000 >= expMs;
        }
      }
    }
    const claims = this.userClaims() ?? this.getDecodedToken();
    if (!claims || !claims.exp) return false;
    const now = Math.floor(Date.now() / 1000);
    return claims.exp - bufferSeconds <= now;
  }

  public logout(): void {
    this.serverState?.invalidate();
    this.sessionExpired.set(false);
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    // Best effort API notification
    this.http
      .post(`${this.apiBaseUrl}/auth/logout`, {})
      .pipe(catchError(() => of(null)))
      .subscribe();

    sessionStorage.removeItem(this.tokenKey);
    sessionStorage.removeItem(this.refreshTokenKey);
    sessionStorage.removeItem(this.expiresAtKey);
    sessionStorage.removeItem(this.clientContextKey);
    sessionStorage.removeItem(this.siteContextKey);
    sessionStorage.setItem(this.explicitLogoutKey, 'true');
    this.authenticated.set(false);
    this.userClaims.set(null);
    this.selectedClientId.set('');
    this.selectedSiteId.set('');
    // Forget everything about this user, so the next sign-in (maybe another account) never shows their name, sites or menu
    this.profileName.set('');
    this.accessibleUserSites.set([]);
    this.sidebarModules.set([]);
    void this.router.navigate(['/login']);
  }

  public getActiveClientId(): string {
    const selected = this.selectedClientId();
    if (selected) return selected;

    const stored = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.clientContextKey) : null;
    if (stored) return stored;

    const claims = this.userClaims() ?? this.getDecodedToken();
    if (claims) {
      const cid =
        claims['client_ids'] ??
        claims['ClientId'] ??
        claims['clientId'] ??
        claims['client_id'] ??
        claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/client'];
      if (cid) {
        return Array.isArray(cid) ? String(cid[0]) : String(cid).split(',')[0].trim();
      }

      const clients = this.tokenClients();
      if (clients.length > 0 && clients[0].id) {
        return clients[0].id;
      }
    }

    return '';
  }

  public getActiveSiteId(): string {
    const selected = this.selectedSiteId();
    if (selected) return selected;

    const stored = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.siteContextKey) : null;
    if (stored) return stored;

    const claims = this.userClaims() ?? this.getDecodedToken();
    if (claims) {
      const sid =
        claims['site_ids'] ??
        claims['SiteId'] ??
        claims['siteId'] ??
        claims['site_id'] ??
        claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/site'];
      if (sid) {
        return Array.isArray(sid) ? String(sid[0]) : String(sid).split(',')[0].trim();
      }

      const sites = this.tokenSites();
      if (sites.length > 0 && (sites[0].siteId || sites[0].id)) {
        return sites[0].siteId || sites[0].id;
      }
    }

    return '';
  }

  public getUserId(): string {
    const claims = this.userClaims() ?? this.getDecodedToken();
    if (!claims) return '';
    const uid =
      claims['sub'] ??
      claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] ??
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/primarysid'] ??
      claims['nameid'] ??
      claims['user_id'] ??
      claims['userId'] ??
      claims['UserId'] ??
      claims['id'] ??
      claims['Id'];
    return uid ? String(uid).trim() : '';
  }

  public bypassLogin(role: string = 'SystemAdmin'): void {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(this.explicitLogoutKey);
    }

    const mockClaims: Record<string, any> = {
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/name': 'Admin User',
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': role,
      name: 'Admin User',
      role: role,
      roles: [role],
      email: 'admin@prosper.com',
      ClientId: '01a07f00-0000-0000-0000-000000000001',
      ClientName: 'Prosper Logistics Corp',
      SiteId: '01a07f00-0000-0000-0000-000000000011',
      SiteName: 'Nhava Sheva Terminal (JNPT)',
      clients: [
        { id: '01a07f00-0000-0000-0000-000000000001', name: 'Prosper Logistics Corp', code: 'PLC' },
        { id: '01a07f00-0000-0000-0000-000000000002', name: 'Oceanic Freight Systems', code: 'OFS' },
        { id: '01a07f00-0000-0000-0000-000000000003', name: 'Global Port Terminals', code: 'GPT' },
      ],
      sites: [
        {
          id: '01a07f00-0000-0000-0000-000000000011',
          name: 'Nhava Sheva Terminal (JNPT)',
          code: 'JNPT-01',
          clientId: '01a07f00-0000-0000-0000-000000000001',
        },
        {
          id: '01a07f00-0000-0000-0000-000000000012',
          name: 'Mundra CFS Yard',
          code: 'MUN-CFS',
          clientId: '01a07f00-0000-0000-0000-000000000001',
        },
        {
          id: '01a07f00-0000-0000-0000-000000000013',
          name: 'Chennai Port Yard A',
          code: 'MAA-01',
          clientId: '01a07f00-0000-0000-0000-000000000002',
        },
        {
          id: '01a07f00-0000-0000-0000-000000000014',
          name: 'Kolkata Dock Inland',
          code: 'CCU-02',
          clientId: '01a07f00-0000-0000-0000-000000000003',
        },
      ],
      exp: 253402300799,
    };

    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify(mockClaims));
    const mockToken = `${header}.${payload}.mockSignature`;

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(this.tokenKey, mockToken);
      sessionStorage.setItem(this.clientContextKey, '01a07f00-0000-0000-0000-000000000001');
      sessionStorage.setItem(this.siteContextKey, '01a07f00-0000-0000-0000-000000000011');
    }

    this.authenticated.set(true);
    this.userClaims.set(mockClaims);
    this.selectedClientId.set('01a07f00-0000-0000-0000-000000000001');
    this.selectedSiteId.set('01a07f00-0000-0000-0000-000000000011');
    this.loadMyModules();
  }

  public isBypassMode(): boolean {
    const token = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(this.tokenKey) : null;
    return Boolean(token && token.endsWith('.mockSignature'));
  }

  private initContextFromToken(claims: any = this.userClaims()): void {
    if (!claims) return;
    if (!this.selectedClientId()) {
      const cid = claims['client_ids'] ?? claims['ClientId'] ?? claims['clientId'] ?? claims['client_id'];
      let idStr = '';
      if (cid) {
        idStr = Array.isArray(cid) ? String(cid[0]) : String(cid).split(',')[0].trim();
      }
      if (!idStr) {
        const clients = this.tokenClients();
        if (clients.length > 0 && clients[0].id) {
          idStr = clients[0].id;
        }
      }
      if (idStr) {
        this.selectedClientId.set(idStr);
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(this.clientContextKey, idStr);
        }
      }
    }
    if (!this.selectedSiteId()) {
      const sid = claims['site_ids'] ?? claims['SiteId'] ?? claims['siteId'] ?? claims['site_id'];
      let idStr = '';
      if (sid) {
        idStr = Array.isArray(sid) ? String(sid[0]) : String(sid).split(',')[0].trim();
      }
      if (!idStr) {
        const sites = this.tokenSites();
        if (sites.length > 0 && (sites[0].siteId || sites[0].id)) {
          idStr = sites[0].siteId || sites[0].id;
        }
      }
      if (idStr) {
        this.selectedSiteId.set(idStr);
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(this.siteContextKey, idStr);
        }
      }
    }
  }

  private getDecodedToken(): any {
    if (typeof sessionStorage === 'undefined') return null;
    const token = sessionStorage.getItem(this.tokenKey);
    return token ? this.decodeToken(token) : null;
  }

  private decodeToken(token: string): any {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const base64Url = parts[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join(''),
      );
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  }
}

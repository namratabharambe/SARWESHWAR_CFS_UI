import { signal, computed } from '@angular/core';
import { of, Observable } from 'rxjs';

export class MockAuthService {
  public readonly authenticated = signal<boolean>(true);
  public readonly loading = signal<boolean>(false);
  public readonly contextLoading = signal<boolean>(false);
  public readonly sessionExpired = signal<boolean>(false);
  public readonly isSystemAdmin = computed<boolean>(() => true);
  public readonly isCustomsOfficer = computed<boolean>(() => false);
  public readonly canAddContainers = computed<boolean>(() => true);
  public readonly userClaims = signal<any>({ role: 'SystemAdmin' });
  public readonly canManageClients = computed<boolean>(() => true);
  public readonly hasAdminAccess = computed<boolean>(() => true);
  public hasRole(_roles: string | string[]): boolean {
    return true;
  }
  public hasModuleAccess(_moduleKey: string): boolean {
    return true;
  }
  public getDefaultModuleRoute(): string {
    return 'dashboard';
  }
  public readonly tokenClients = computed(() => [{ id: 'mock-client-1', name: 'Mock Client 1' }]);
  public readonly tokenSites = computed(() => [
    { id: 'mock-site-1', siteId: 'mock-site-1', name: 'Mock Site 1', code: 'MS1', clientId: 'mock-client-1' },
  ]);
  public readonly userName = computed(() => 'Test Admin');
  public readonly userRoleDisplay = computed(() => 'SystemAdmin');
  public readonly userInitials = computed(() => 'TA');
  public readonly clientName = computed(() => 'Mock Client 1');
  public readonly siteName = computed(() => 'Mock Site 1');
  public readonly selectedClientId = signal<string>('mock-client-1');
  public readonly selectedSiteId = signal<string>('mock-site-1');

  public login(): Observable<void> {
    this.authenticated.set(true);
    return of(undefined);
  }

  public bypassLogin(_role = 'SystemAdmin'): void {
    this.authenticated.set(true);
  }

  public isBypassMode(): boolean {
    return true;
  }

  public switchContext(clientId: string, siteId: string): Observable<string> {
    this.selectedClientId.set(clientId);
    this.selectedSiteId.set(siteId);
    return of('mock-new-token');
  }

  public logout(): void {
    this.authenticated.set(false);
  }

  public getActiveClientId(): string {
    return this.selectedClientId();
  }

  public getActiveSiteId(): string {
    return this.selectedSiteId();
  }

  public getUserId(): string {
    return 'mock-user-1';
  }

  public hasRefreshToken(): boolean {
    return true;
  }

  public refreshSession(): Observable<string> {
    return of('mock-new-token');
  }

  public isTokenExpired(): boolean {
    return false;
  }

  public triggerSessionExpired(): void {}
  public handleSessionLogout(): void {}
}
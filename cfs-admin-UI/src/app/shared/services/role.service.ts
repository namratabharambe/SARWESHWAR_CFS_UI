import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ServerStateClient, executeServerMutation } from 'shared/server-state';
import { ApiUrlService } from 'core/services/api.url.service';
import { CreateRoleRequest, PermissionGroupDto, Role } from 'shared/types/role/role.interface';

/** Roles & Permissions API (see "Roles, Permissions & Login: API Hand-off"). */
@Injectable({ providedIn: 'root' })
export class RoleService extends BaseApiService<Role[], Role, Role> {
  private readonly serverState = inject(ServerStateClient, { optional: true }) ?? new ServerStateClient();

  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'roles';
  }

  /** GET /roles. Empty list on failure so screens still render. */
  public listRoles(): Observable<Role[]> {
    return this.serverState.query('roles:list', () => this.get().pipe(catchError(() => of([]))), { ttlMs: 30_000 });
  }

  /** GET /permissions. Empty list when the endpoint is missing (older backend). */
  public listPermissions(portal?: 'Admin' | 'Site'): Observable<PermissionGroupDto[]> {
    const base = this.endpointUrl.replace(/\/roles$/, '/permissions');
    return this.serverState.query(
      `roles:permissions:${portal ?? ''}`,
      () => this.http.get<PermissionGroupDto[]>(base, portal ? { params: { portal } } : undefined).pipe(catchError(() => of([]))),
      { ttlMs: 120_000, tenantScoped: false },
    );
  }

  /** POST /roles: create a custom role. */
  public createRole(body: CreateRoleRequest): Observable<Role> {
    return executeServerMutation(this.serverState, this.http.post<Role>(this.endpointUrl, body), {
      invalidatePrefixes: ['roles:'],
    });
  }

  /** PUT /roles/{id}: edit name and description. */
  public updateRole(id: string | number, body: { displayName: string; description: string }): Observable<Role> {
    return executeServerMutation(this.serverState, this.http.put<Role>(`${this.endpointUrl}/${id}`, body), {
      invalidatePrefixes: ['roles:'],
    });
  }

  /** DELETE /roles/{id}. */
  public deleteRole(id: string | number): Observable<void> {
    return executeServerMutation(this.serverState, this.http.delete<void>(`${this.endpointUrl}/${id}`), {
      invalidatePrefixes: ['roles:'],
    });
  }

  /** PUT /roles/{id}/permissions: replaces the role's permissions with this full list. */
  public savePermissions(id: string | number, permissions: string[]): Observable<Role> {
    return executeServerMutation(this.serverState, this.http.put<Role>(`${this.endpointUrl}/${id}/permissions`, { permissions }), {
      invalidatePrefixes: ['roles:'],
    });
  }
}

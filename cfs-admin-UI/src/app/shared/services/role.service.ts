import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { CreateRoleRequest, PermissionGroupDto, Role } from 'shared/types/role/role.interface';

/** Roles & Permissions API (see "Roles, Permissions & Login: API Hand-off"). */
@Injectable({ providedIn: 'root' })
export class RoleService extends BaseApiService<Role[], Role, Role> {
  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'roles';
  }

  /** GET /roles. Empty list on failure so screens still render. */
  public listRoles(): Observable<Role[]> {
    return this.get().pipe(catchError(() => of([])));
  }

  /** GET /permissions. Empty list when the endpoint is missing (older backend). */
  public listPermissions(portal?: 'Admin' | 'Site'): Observable<PermissionGroupDto[]> {
    const base = this.endpointUrl.replace(/\/roles$/, '/permissions');
    return this.http.get<PermissionGroupDto[]>(base, portal ? { params: { portal } } : undefined).pipe(catchError(() => of([])));
  }

  /** POST /roles: create a custom role. */
  public createRole(body: CreateRoleRequest): Observable<Role> {
    return this.http.post<Role>(this.endpointUrl, body);
  }

  /** PUT /roles/{id}: edit name and description. */
  public updateRole(id: string | number, body: { displayName: string; description: string }): Observable<Role> {
    return this.http.put<Role>(`${this.endpointUrl}/${id}`, body);
  }

  /** DELETE /roles/{id}. */
  public deleteRole(id: string | number): Observable<void> {
    return this.http.delete<void>(`${this.endpointUrl}/${id}`);
  }

  /** PUT /roles/{id}/permissions: replaces the role's permissions with this full list. */
  public savePermissions(id: string | number, permissions: string[]): Observable<Role> {
    return this.http.put<Role>(`${this.endpointUrl}/${id}/permissions`, { permissions });
  }
}

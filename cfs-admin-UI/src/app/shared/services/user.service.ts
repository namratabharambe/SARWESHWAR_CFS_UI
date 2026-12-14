import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { BaseApiService } from 'shared/services/base-api.service';
import { ServerStateClient, executeServerMutation } from 'shared/server-state';
import { ApiUrlService } from 'core/services/api.url.service';
import {
  User,
  CreateUserRequest,
  UpdateUserRequest,
  AssignClientRoleRequest,
  AssignSiteRoleRequest,
  InviteUserRequest,
  UserActivityItem,
  UserListItem,
} from 'shared/types/user/user.interface';

@Injectable({ providedIn: 'root' })
export class UserService extends BaseApiService<User[], User, CreateUserRequest | UpdateUserRequest> {
  private readonly serverState = inject(ServerStateClient, { optional: true }) ?? new ServerStateClient();

  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'users';
  }

  public listUsers(clientId?: string, siteId?: string): Observable<User[]> {
    const c = clientId?.trim() ?? '';
    const s = siteId?.trim() ?? '';
    return this.serverState.query(
      `users:list:${c}|${s}`,
      () => {
        let params = new HttpParams();
        if (c.length > 0) {
          params = params.set('ClientId', c);
        }
        if (s.length > 0) {
          params = params.set('SiteId', s);
        }
        const options = params.keys().length > 0 ? { params } : undefined;
        return this.get(options).pipe(
          map((res: any) => (Array.isArray(res) ? res : (res?.items ?? []))),
          catchError(() => of([])),
        );
      },
      { ttlMs: 30_000, tenantScoped: false },
    );
  }

  /** Paged list with role, client and assigned sites. */
  public listDetails(pageSize = 500): Observable<{ items: UserListItem[]; total: number }> {
    return this.serverState.query(
      `users:details:${pageSize}`,
      () => this.http.get<{ items: UserListItem[]; total: number }>(this.endpointUrl, { params: { page: 1, pageSize } }),
      { ttlMs: 30_000, tenantScoped: false },
    );
  }

  public invite(body: InviteUserRequest): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.post(`${this.endpointUrl}/invite`, body), {
      invalidatePrefixes: ['users:', 'clients:details:', 'sites:details:'],
    });
  }

  public updateDetails(id: string, body: { firstName: string; lastName: string; email?: string; mobileNumber?: string | null }): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.put(`${this.endpointUrl}/${id}`, body), {
      invalidatePrefixes: ['users:'],
    });
  }

  public resendInvitation(id: string): Observable<unknown> {
    return this.http.post(`${this.endpointUrl}/${id}/resend-invitation`, {});
  }

  public resetPassword(id: string): Observable<unknown> {
    return this.http.post(`${this.endpointUrl}/${id}/reset-password`, {});
  }

  public unlock(id: string): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.post(`${this.endpointUrl}/${id}/unlock`, {}), {
      invalidatePrefixes: ['users:'],
    });
  }

  public bulkStatus(userIds: string[], status: string): Observable<unknown> {
    return executeServerMutation(this.serverState, this.http.post(`${this.endpointUrl}/bulk-status`, { userIds, status }), {
      invalidatePrefixes: ['users:'],
    });
  }

  public activity(id: string): Observable<UserActivityItem[]> {
    return this.http.get<UserActivityItem[]>(`${this.endpointUrl}/${id}/activity`);
  }

  public getUserById(id: string): Observable<User> {
    return this.serverState.query(`users:byId:${id}`, () => this.getById(id), { ttlMs: 20_000, tenantScoped: false });
  }

  public createUser(request: CreateUserRequest): Observable<User> {
    const payload: any = {
      UserName: request.UserName ?? request.userName,
      Password: request.Password ?? request.password,
      FirstName: request.FirstName ?? request.firstName,
      LastName: request.LastName ?? request.lastName,
      Email: request.Email ?? request.email ?? null,
      MobileNumber: request.MobileNumber ?? request.mobileNumber ?? null,
    };

    const clientId = request.ClientId ?? request.clientId;
    if (clientId) payload.ClientId = clientId;

    const siteId = request.SiteId ?? request.siteId;
    if (siteId) payload.SiteId = siteId;

    const role = request.Role ?? request.role;
    if (role) payload.Role = role;

    const siteRoles = request.SiteRoles ?? request.siteRoles;
    if (siteRoles && siteRoles.length > 0) {
      payload.SiteRoles = siteRoles.map((sr) => ({
        SiteId: sr.SiteId ?? sr.siteId,
        Role: sr.Role ?? sr.role,
      }));
    }

    return executeServerMutation(this.serverState, this.http.post<User>(this.endpointUrl, payload), {
      invalidatePrefixes: ['users:', 'clients:details:', 'sites:details:'],
    });
  }

  public updateUser(id: string, request: UpdateUserRequest): Observable<User> {
    const payload: any = {
      FirstName: request.FirstName ?? request.firstName,
      LastName: request.LastName ?? request.lastName,
      Email: request.Email ?? request.email ?? null,
      MobileNumber: request.MobileNumber ?? request.mobileNumber ?? null,
    };

    const siteRoles = request.SiteRoles ?? request.siteRoles;
    if (siteRoles && siteRoles.length > 0) {
      payload.SiteRoles = siteRoles.map((sr) => ({
        SiteId: sr.SiteId ?? sr.siteId,
        Role: sr.Role ?? sr.role,
      }));
    }

    return executeServerMutation(this.serverState, this.http.put<User>(`${this.endpointUrl}/${id}`, payload), {
      invalidatePrefixes: ['users:'],
    });
  }

  public setActive(userId: string, active: boolean): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${userId}/active/${active}`, {}), {
      invalidatePrefixes: ['users:'],
    });
  }

  public setSystemAdmin(userId: string, active: boolean): Observable<void> {
    return executeServerMutation(this.serverState, this.http.patch<void>(`${this.endpointUrl}/${userId}/system-admin/${active}`, {}), {
      invalidatePrefixes: ['users:'],
    });
  }

  public assignClientRole(userId: string, request: AssignClientRoleRequest): Observable<void> {
    const payload = {
      ClientId: request.ClientId ?? request.clientId,
      Role: request.Role ?? request.role,
    };
    return executeServerMutation(this.serverState, this.http.post<void>(`${this.endpointUrl}/${userId}/client-roles`, payload), {
      invalidatePrefixes: ['users:'],
    });
  }

  public removeClientRole(userId: string, clientId: string, role: string): Observable<void> {
    return executeServerMutation(
      this.serverState,
      this.http.delete<void>(`${this.endpointUrl}/${userId}/client-roles/${clientId}/${encodeURIComponent(role)}`),
      { invalidatePrefixes: ['users:'] },
    );
  }

  public assignSiteRole(userId: string, request: AssignSiteRoleRequest): Observable<void> {
    const payload = {
      SiteId: request.SiteId ?? request.siteId,
      Role: request.Role ?? request.role,
    };
    return executeServerMutation(this.serverState, this.http.post<void>(`${this.endpointUrl}/${userId}/site-roles`, payload), {
      invalidatePrefixes: ['users:'],
    });
  }

  public removeSiteRole(userId: string, siteId: string, role: string): Observable<void> {
    return executeServerMutation(
      this.serverState,
      this.http.delete<void>(`${this.endpointUrl}/${userId}/site-roles/${siteId}/${encodeURIComponent(role)}`),
      { invalidatePrefixes: ['users:'] },
    );
  }
}

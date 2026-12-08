import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UsersComponent } from './users.component';
import { UserFormComponent } from './user-form.component';

const CLIENT = 'c-1', SITE_A = 's-a', SITE_B = 's-b';
const apiUser = (over: object = {}) => ({
  id: 'u-1', userName: 'ravi', fullName: 'Ravi Kumar', firstName: 'Ravi', lastName: 'Kumar', email: 'ravi@x.com', status: 'Active',
  isActive: true, isSystemAdmin: false, clientId: CLIENT, clientName: 'Prosper CFS', roleName: 'GateOperator',
  assignedSites: [{ siteId: SITE_A, siteName: 'Nhava Sheva', role: 'GateOperator' }], twoFactorEnabled: false, createdAt: '2026-11-01', ...over,
});

describe('Super Admin > Users > Edit User: change the role', () => {
  let http: HttpTestingController;
  /** Answers the list loads (first load and the reload after a save). */
  const answerLists = (user: object = apiUser()) => {
    for (const r of http.match((x) => x.method === 'GET')) {
      const u = r.request.url;
      if (u.endsWith('/users')) r.flush({ items: [user], total: 1 });
      else if (u.endsWith('/clients')) r.flush({ items: [{ id: CLIENT, name: 'Prosper CFS', sites: [{ id: SITE_A, name: 'Nhava Sheva' }, { id: SITE_B, name: 'Mundra' }] }], total: 1 });
      else if (u.endsWith('/roles')) r.flush([{ id: 1, name: 'GateOperator' }, { id: 2, name: 'YardOperator' }, { id: 3, name: 'SystemAdmin' }]);
      else r.flush([]);
    }
  };
  const setup = (user = apiUser()) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(UsersComponent);
    http = TestBed.inject(HttpTestingController);
    f.detectChanges();
    answerLists(user);
    f.detectChanges();
    return { f, c: f.componentInstance as any };
  };
  const draft = (over: object) => ({ name: 'Ravi Kumar', firstName: 'Ravi', lastName: 'Kumar', username: 'ravi', email: 'ravi@x.com', phone: '', role: 'GateOperator', tenant: 'Prosper CFS', site: 'Nhava Sheva', invitationExpiry: '', ...over });
  const calls = () => http.match((r) => r.method !== 'GET').map((r) => (r.flush(null), `${r.request.method} ${r.request.url.replace(/^.*\/admin\/api/, '')}`));

  it('the Role field is editable on edit (no longer locked); System Admin is not offered', () => {
    const { f, c } = setup();
    c.form.set({ user: c.users()[0] });
    f.detectChanges();
    const form = f.debugElement.query((d) => d.componentInstance instanceof UserFormComponent).componentInstance as UserFormComponent;
    expect(form.form.controls.role.disabled).toBe(false);
    expect(form.form.controls.site.disabled).toBe(false);
    expect(form.form.controls.tenant.disabled).toBe(true);
    expect(form.roles).toEqual(['GateOperator', 'YardOperator']);
  });

  it('a new role is given first, then the old one is removed', () => {
    const { c } = setup();
    c.form.set({ user: c.users()[0] });
    c.save(draft({ role: 'YardOperator' }));
    const seen = [...calls(), ...calls(), ...calls()];
    expect(seen).toEqual(['PUT /users/u-1', 'POST /users/u-1/site-roles', 'DELETE /users/u-1/site-roles/s-a/GateOperator']);
    answerLists();
  });

  it('a new site keeps the role and moves it there', () => {
    const { c } = setup();
    c.form.set({ user: c.users()[0] });
    c.save(draft({ site: 'Mundra' }));
    const post = http.expectOne((r) => r.method === 'PUT');
    post.flush(null);
    const give = http.expectOne((r) => r.method === 'POST');
    expect(give.request.body).toEqual({ SiteId: SITE_B, Role: 'GateOperator' });
    give.flush(null);
    expect(calls()).toEqual(['DELETE /users/u-1/site-roles/s-a/GateOperator']);
    answerLists();
  });

  it('only the name changed: no role calls', () => {
    const { c } = setup();
    c.form.set({ user: c.users()[0] });
    c.save(draft({ firstName: 'Ravindra' }));
    expect(calls()).toEqual(['PUT /users/u-1']);
    expect(calls()).toEqual([]);
    answerLists();
  });

  it('when the new role cannot be given, the old one is kept (nothing removed)', () => {
    const { c } = setup();
    c.form.set({ user: c.users()[0] });
    c.save(draft({ role: 'YardOperator' }));
    http.expectOne((r) => r.method === 'PUT').flush(null);
    http.expectOne((r) => r.method === 'POST').flush({ message: 'No' }, { status: 400, statusText: 'Bad Request' });
    expect(http.match((r) => r.method === 'DELETE')).toEqual([]);
    answerLists();
  });
});

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';

const ROLE = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

describe('Add containers: who may', () => {
  const as = (roles: string[], permission: string[] = []) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const auth = TestBed.inject(AuthService);
    auth.authenticated.set(true);
    auth.userClaims.set({ [ROLE]: roles, permission });
    return auth.canAddContainers();
  };
  it('customs officer: yes', () => expect(as(['CustomOfficer'], ['yard-inventory.view'])).toBe(true));
  it('site admin: yes', () => expect(as(['SiteAdmin'])).toBe(true));
  it('a role with yard-inventory.manage: yes', () => expect(as(['YardOperator'], ['yard-inventory.manage'])).toBe(true));
  it('a view-only role: no', () => expect(as(['GateOperator'], ['yard-inventory.view', 'gate-events.view'])).toBe(false));

  it('the Add Containers button shows only when allowed', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const auth = TestBed.inject(AuthService);
    auth.authenticated.set(true);
    auth.userClaims.set({ [ROLE]: ['GateOperator'], permission: ['yard-inventory.view'] });
    const { InventoryComponent } = await import('./inventory.component');
    const f = TestBed.createComponent(InventoryComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-add-menu]')).toBeNull();
    auth.userClaims.set({ [ROLE]: ['CustomOfficer'], permission: [] });
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-add-menu]')).toBeTruthy();
  });
});

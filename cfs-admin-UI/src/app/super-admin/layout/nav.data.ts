export interface NavItem {
  label: string;
  slug: string;
  icon: string;
}

export const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard', slug: 'dashboard', icon: 'dashboard' },
  { label: 'Tenants', slug: 'tenants', icon: 'apartment' },
  { label: 'Sites', slug: 'sites', icon: 'location_on' },
  { label: 'Users', slug: 'users', icon: 'group' },
  { label: 'Roles & Permissions', slug: 'roles-permissions', icon: 'admin_panel_settings' },
  { label: 'Subscription Plans', slug: 'subscription-plans', icon: 'workspace_premium' },
];

/** Human label for any slug, used by the placeholder page. */
export const slugLabel = (slug: string): string =>
  ADMIN_NAV.find((n) => n.slug === slug)?.label ??
  slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

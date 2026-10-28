export type TenantStatus = 'Active' | 'Inactive' | 'Suspended' | 'Pending';
export type TenantPlan = 'Enterprise' | 'Pro' | 'Standard';

export interface Tenant {
  id: string;
  name: string;
  code: string;
  domain: string;
  plan: TenantPlan;
  sites: number;
  users: number;
  status: TenantStatus;
  /** ISO dates (yyyy-MM-dd) */
  subscriptionStart: string;
  subscriptionEnd: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  /** Material icon name and colour key for the row avatar */
  icon: string;
  hue: 'blue' | 'teal' | 'amber' | 'purple' | 'red' | 'green';
}

/** Fields collected by the add/edit form. */
export type TenantDraft = Pick<
  Tenant,
  'name' | 'code' | 'domain' | 'plan' | 'sites' | 'subscriptionStart' | 'subscriptionEnd' | 'contactName' | 'contactEmail' | 'contactPhone'
>;

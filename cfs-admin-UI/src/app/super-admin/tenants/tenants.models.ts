export type TenantStatus = 'Active' | 'Inactive' | 'Suspended' | 'Pending';
export type TenantPlan = 'Enterprise' | 'Pro' | 'Standard';

export interface Tenant {
  id: string;
  name: string;
  code: string;
  domain: string;
  /** Empty until a plan is chosen */
  plan: TenantPlan | '';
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
  /** Uploaded logo as a data URL; empty/undefined means the coloured icon is used */
  logo?: string;
  icon: string;
  hue: 'blue' | 'teal' | 'amber' | 'purple' | 'red' | 'green';
}

/** Fields collected by the add/edit form. */
export type TenantDraft = Pick<
  Tenant,
  'name' | 'code' | 'domain' | 'logo' | 'plan' | 'sites' | 'subscriptionStart' | 'subscriptionEnd' | 'contactName' | 'contactEmail' | 'contactPhone'
>;

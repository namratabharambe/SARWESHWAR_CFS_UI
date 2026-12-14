export type BillingCycle = 'Monthly' | 'Quarterly' | 'Yearly';
export type PlanStatus = 'Active' | 'Inactive';

export interface Plan {
  id: string;
  name: string;
  description: string;
  price: number;
  billing: BillingCycle;
  /** null = unlimited */
  maxSites: number | null;
  maxUsers: number | null;
  features: string[];
  status: PlanStatus;
}

/** Fields collected by the create / edit form. */
export type PlanDraft = Omit<Plan, 'id'>;

export const BILLING_CYCLES: BillingCycle[] = ['Monthly', 'Quarterly', 'Yearly'];

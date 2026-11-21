import { request } from "./request"

export type BillingPlanCode = string
export type BillingAction = 'trial' | 'courtesy' | 'cancel' | 'suspend'
export type BillingPlan = {
  code: BillingPlanCode
  name: string
  monthlyCents: number
  annualCents: number
  maxUsers: number
  maxTerminals: number
  locations: number
  features: string[]
  releaseState: 'planned_food'
  version: number
  archived: boolean
}
export type BillingPlanDraft = Pick<BillingPlan,
  'code' | 'name' | 'monthlyCents' | 'annualCents' | 'maxUsers' | 'maxTerminals' | 'locations' | 'features'
>
export type BillingSubscription = {
  planCode: BillingPlanCode | null
  source: 'trial' | 'courtesy' | 'gateway' | null
  status: 'unassigned' | 'trialing' | 'active' | 'past_due' | 'grace' | 'suspended' | 'canceled' | 'company_inactive'
  endsAt: number | null
  graceUntil?: number | null
  contract?: { versionId:number;monthlyCents:number|null;annualCents:number|null;maxUsers:number|null;maxTerminals:number|null;locations:number|null } | null
  canWrite: boolean
}
export type BillingOverview = {
  plans: BillingPlan[]
  summary: {
    totalCompanies: number
    accessibleCompanies: number
    trialing: number
    inRecovery: number
    suspended: number
    paidMrrCents: number
    paymentsConfigured: boolean
  }
  companies: {
    id: string
    name: string
    companyStatus: 'active' | 'inactive'
    subscription: BillingSubscription
  }[]
  total: number
  page: number
  limit: number
  pages: number
}

export const billingClient = {
  listPlans: () => request<{plans:BillingPlan[]}>('/api/admin/billing/plans'),
  overview: (search = '', page = 1) => {
    const params = new URLSearchParams({ page: String(page), limit: '25' })
    if (search.trim()) params.set('search', search.trim())
    return request<BillingOverview>('/api/admin/billing?' + params.toString())
  },
  change: (companyId: string, planCode: BillingPlanCode, action: BillingAction, idempotencyKey: string) =>
    request<{ subscription: BillingSubscription }>('/api/admin/billing/subscriptions',
      { companyId, planCode, action, idempotencyKey }),
  extendGrace: (companyId: string, idempotencyKey: string) =>
    request<{ companyId: string; graceUntil:number }>('/api/admin/billing/recovery/grace',
      { companyId, days: 7, idempotencyKey }),
  savePlan: (plan: BillingPlanDraft, expectedVersion?: number) =>
    request<{ plan: BillingPlan }>(
      expectedVersion === undefined ? '/api/admin/billing/plans' :
        '/api/admin/billing/plans/' + encodeURIComponent(plan.code),
      expectedVersion === undefined ? { ...plan } : { ...plan, expectedVersion },
      expectedVersion === undefined ? 'POST' : 'PATCH'),
  archivePlan: (code: string, expectedVersion: number) =>
    request<{ archived:boolean;code:string }>(
      '/api/admin/billing/plans/' + encodeURIComponent(code) + '/archive',
      { expectedVersion }),
}

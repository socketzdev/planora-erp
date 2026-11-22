import type { BillingSubscription } from "./billing"
import type { TeamRole, WorkspaceStatus } from "./tenants"
import { request } from "./request"

export type CompanyBranding = {
  logo: string | null
  banner: string | null
  description: string
  website: string
}

export type Company = {
  id: string
  name: string
  phone: string
  platform: 'food'
  status: 'active' | 'inactive'
  setupStatus: 'not_configured' | 'ready'
  createdAt: number
}

export type CompanyIsolation = {
  companyId: string
  name: string
  status: 'active' | 'inactive'
  setupStatus: 'not_configured' | 'ready'
  settings: { locale: string | null; currency: string | null; timezone: string | null }
  members: { total: number; owners: number; active: number }
  workspace: WorkspaceStatus
}

export type AdminCompanyDetails = {
  company: Company
  branding: CompanyBranding
  slug: string
  createdByEmail: string
  isolation: CompanyIsolation
  subscription: BillingSubscription
}

export type AdminOverview = {
  summary: {
    totalCompanies: number
    activeCompanies: number
    inactiveCompanies: number
    newThisMonth: number
    notConfiguredCompanies: number
  }
  trend: Array<{ month: string; label: string; total: number; newCompanies: number }>
  weeklyTrend: Array<{ label: string; newCompanies: number }>
  platforms: Array<{ id: string; name: string; companies: number }>
  companies: Company[]
  activity: Array<{ id: string; event: string; companyName: string; createdAt: number; details: { previousStatus?: string; status?: string; setupStatus?: string } | null }>
}

export type CompanyActivity = {
  events: Array<{ id: string; event: string; createdAt: number; actorEmail: string }>
  total: number
  page: number
  pages: number
  limit: number
}

export type CompanyList = {
  companies: Company[]
  total: number
  page: number
  limit: number
  pages: number
}
export type CompanyFilters = {
  search?: string
  status?: 'all' | 'active' | 'inactive'
  page?: number
  limit?: number
}

export type AdminFoodPanelSnapshot = {
  companyId:string;companyName:string;platform:string
  companyStatus:"active"|"inactive";status:"ready"|"needs_setup"
  mode:"admin_read_only";capturedAt:number
  summary:{totalTables:number;occupiedTables:number;openChecks:number;ordersLast24h:number
    pendingOrders:number;pendingPrints:number;lowStock:number;totalProducts:number}
  tables:{number:number;label:string|null;guestName:string|null;openedAt:number|null;occupied:0|1}[]
  orders:{id:string;channel:"table"|"delivery";status:string;customerName:string
    totalCents:number;createdAt:number;tableNumber:number|null}[]
  products:{name:string;priceCents:number;active:0|1;stockTracked:0|1;available:0|1}[]
  stock:{name:string;unit:"g"|"ml"|"un";quantity:number;minimumQuantity:number}[]
  printJobs:{id:string;status:string;station:string;attempts:number
    lastError:string|null;createdAt:number;customerName:string}[]
  cash:{shiftOpen:boolean;openingCashCents:number|null;openedAt:number|null}
}

export const adminClient = {
  overview: () => request<AdminOverview>('/api/admin/overview'),
  createCompany: (name: string, phone: string, idempotencyKey: string,
    owner?: { ownerEmail: string; ownerPhone: string }, planCode?: string) =>
    request<{ company: Company; replayed: boolean; ownerInvitation?: { token: string; email: string; role: TeamRole; expiresAt: number }; initialTrial?: {planCode:string;endsAt:number;status:'trialing'} }>(
      '/api/admin/companies', { name, phone, platform: 'food', idempotencyKey, ...(owner ?? {}), ...(planCode ? {planCode} : {}) },
      'POST', AbortSignal.timeout(45_000)),
  listCompanies: (filters: CompanyFilters = {}) => {
    const params = new URLSearchParams()
    if (filters.search) params.set('search', filters.search)
    if (filters.status && filters.status !== 'all') params.set('status', filters.status)
    params.set('page', String(filters.page ?? 1))
    params.set('limit', String(filters.limit ?? 20))
    return request<CompanyList>('/api/admin/companies?' + params.toString())
  },
  companyDetails: (id: string) =>
    request<{ details: AdminCompanyDetails }>('/api/admin/companies/' + encodeURIComponent(id) + '/details'),
  foodPanel: (id: string) =>
    request<{ panel: AdminFoodPanelSnapshot }>('/api/admin/companies/' + encodeURIComponent(id) + '/food-panel'),
  updateCompanyTimezone: (id: string, timezone: string) =>
    request<{ settings: { companyId: string; timezone: string }; changed: boolean }>(
      '/api/admin/companies/' + encodeURIComponent(id) + '/settings', { timezone }, 'PATCH'),
  companyIsolation: (id: string) =>
    request<{ isolation: CompanyIsolation }>('/api/admin/companies/' + encodeURIComponent(id) + '/isolation'),
  provisionCompany: (id: string) =>
    request<{ workspace: WorkspaceStatus; replayed: boolean }>('/api/admin/companies/' + encodeURIComponent(id) + '/provision', {}),
  updateCompany: (id: string, changes: { name?: string; phone?: string; logo?: string | null; banner?: string | null; description?: string; website?: string }) =>
    request<{ company: Company }>('/api/admin/companies/' + encodeURIComponent(id), changes, 'PATCH'),
  companyActivity: (id: string, page = 1) =>
    request<CompanyActivity>('/api/admin/companies/' + encodeURIComponent(id) + '/activity?page=' + encodeURIComponent(String(page)) + '&limit=6'),
  deleteCompany: (id: string, confirmName: string) =>
    request<{ deleted: true; companyId: string }>(
      '/api/admin/companies/' + encodeURIComponent(id),
      { confirmName }, 'DELETE'),
  setCompanyStatus: (id: string, status: 'active' | 'inactive') =>
    request<{ company: Company }>('/api/admin/companies/' + encodeURIComponent(id), { status }, 'PATCH'),
}

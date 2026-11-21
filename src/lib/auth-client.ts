export type AuthUser = {
  id: string
  email: string
  role: 'user' | 'superadmin'
  platformRole?: PlatformAdminRole | null
  mfaEnabled: boolean
  mfaMandatory?: boolean
  mustEnrollMfa?: boolean
}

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

export type BillingPlanCode = string
export type BillingAction = 'trial' | 'courtesy' | 'cancel'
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

export type NotificationCategory = 'companies' | 'team' | 'billing' | 'security'
export type NotificationFilter = 'all' | 'unread' | 'archived'
export type PlatformNotification = {
  id: string
  category: NotificationCategory
  title: string
  body: string
  href: string | null
  createdAt: number
  readAt: number | null
  archivedAt: number | null
}
export type NotificationPreferences = { companies: boolean; team: boolean; billing: boolean; security: true }
export type NotificationList = {
  notifications: PlatformNotification[]
  total: number
  unread: number
  page: number
  pages: number
  limit: number
  filter: NotificationFilter
  category: NotificationCategory | 'all'
}

export type PlatformAdminRole = 'owner' | 'admin' | 'viewer'
export type PlatformTeamMember = {
  userId: string
  email: string
  role: PlatformAdminRole
  active: boolean
  mfaEnabled: boolean
  createdAt: number
}
export type PlatformInvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked'
export type PlatformInvitation = {
  id: string
  email: string
  role: PlatformAdminRole
  phone: string | null
  status: PlatformInvitationStatus
  createdAt: number
  expiresAt: number
  revokedAt: number | null
  consumedAt: number | null
}
export type PlatformInvitationList = {
  invitations: PlatformInvitation[]
  total: number
  page: number
  pages: number
  pending: number
}
export type PlatformInvitePreview = {
  email: string
  role: PlatformAdminRole
  expiresAt: number
  existingAccount: boolean
  requiresWhatsapp: boolean
  signupAllowed: boolean
  phoneHint: string | null
}

export type PlatformTeamList = {
  members: PlatformTeamMember[]
  total: number
  page: number
  pages: number
  limit: number
  canManage: boolean
  myRole: PlatformAdminRole
  summary: { total: number; owners: number; admins: number; viewers: number }
  activity: Array<{
    id: string
    event: string
    createdAt: number
    actorEmail: string
    targetEmail: string
    details: { role?: PlatformAdminRole; previousRole?: PlatformAdminRole }
  }>
}

export type TeamRole = "owner" | "manager" | "waiter" | "cashier" | "viewer"
export type TeamMember = { userId: string; email: string; role: TeamRole; active: boolean; createdAt: number }
export type TeamInvitation = { id: string; email: string; role: Exclude<TeamRole, "viewer">; createdAt: number; expiresAt: number }
export type TeamList = { members: TeamMember[]; invitations: TeamInvitation[] }
export type InvitePreview = { email: string; role: TeamRole; companyName: string; expiresAt: number; selfRegistrationAllowed: boolean; requiresWhatsappVerification: boolean }
export type TeamScope = "admin" | "tenant"

export type TenantSettings = {
  companyId: string
  locale: string
  currency: string
  timezone: string
}

export type TenantCompany = {
  id: string
  name: string
  setupStatus: 'not_configured' | 'ready'
  permission: 'owner' | 'member'
  role: TeamRole
}

export type WorkspaceStatus = {
  companyId: string
  companyActive: boolean
  status: 'pending' | 'provisioning' | 'ready' | 'failed'
  schemaVersion: number | null
  attempts: number
  readyAt: number | null
  errorCode: string | null
  counts: { categories: number; tables: number }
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

type ErrorPayload = { code?: string; message?: string; mfaRequired?: boolean }

export class AuthApiError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AuthApiError'
    this.code = code
  }
}

async function request<T>(path: string, body?: Record<string, unknown>, mutationMethod: 'POST' | 'PATCH' | 'DELETE' = 'POST',
  signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : mutationMethod,
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (reason) {
    if (reason instanceof Error && ['TimeoutError', 'AbortError'].includes(reason.name)) {
      throw new AuthApiError('TIMEOUT', 'O servidor demorou a responder. A empresa pode ter sido criada; repita a solicitação usando a mesma chave.')
    }
    throw new AuthApiError('NETWORK', 'Não foi possível acessar o servidor. Verifique se a API está ligada.')
  }
  if (response.status === 204) return undefined as T
  let payload: unknown
  try { payload = await response.json() }
  catch { throw new AuthApiError('INVALID_RESPONSE', 'Resposta inesperada do servidor.') }
  if (!response.ok) {
    const details = payload as ErrorPayload | null
    throw new AuthApiError(details?.code ?? 'REQUEST_FAILED', details?.message ?? 'Não foi possível concluir a solicitação.')
  }
  return payload as T
}

export const authClient = {

  whatsappAvailability: () => request<{ enabled: boolean }>('/api/auth/whatsapp/availability'),
  whatsappStatus: () => request<{ enabled: boolean; phone: string | null }>('/api/auth/whatsapp/status'),
  whatsappLoginStart: (phone: string) =>
    request<{ message: string }>('/api/auth/whatsapp/login/start', { phone }),
  whatsappLoginVerify: (phone: string, code: string, mfaCode?: string) =>
    request<{ user: AuthUser }>('/api/auth/whatsapp/login/verify',
      { phone, code, ...(mfaCode ? { mfaCode } : {}) }),
  whatsappLinkStart: (phone: string, password: string, code?: string) =>
    request<{ message: string }>('/api/auth/whatsapp/link/start',
      { phone, password, ...(code ? { code } : {}) }),
  whatsappLinkVerify: (phone: string, code: string) =>
    request<{ phone: string }>('/api/auth/whatsapp/link/verify', { phone, code }),
  whatsappUnlink: (password: string, code?: string) =>
    request<{ phone: null }>('/api/auth/whatsapp/unlink',
      { password, ...(code ? { code } : {}) }),
  current: () => request<{ user: AuthUser }>('/api/auth/me'),
  login: (email: string, password: string, code?: string) =>
    request<{ user: AuthUser }>('/api/auth/login', { email, password, ...(code ? { code } : {}) }),
  logout: () => request<void>('/api/auth/logout', {}),
  logoutAll: (password: string, code?: string) =>
    request<void>('/api/auth/logout-all', { password, ...(code ? { code } : {}) }),
  mfaStatus: () => request<{ mfaEnabled: boolean; remainingRecoveryCodes: number }>('/api/auth/mfa/status'),
  mfaStart: (password: string) =>
    request<{ secret: string; otpauthUrl: string; expiresInSeconds: number }>('/api/auth/mfa/start', { password }),
  mfaConfirm: (code: string) =>
    request<{ recoveryCodes: string[] }>('/api/auth/mfa/confirm', { code }),
  mfaRotate: (password: string, code: string) =>
    request<{ recoveryCodes: string[] }>('/api/auth/mfa/recovery/rotate', { password, code }),
  mfaDisable: (password: string, code: string) =>
    request<{ mfaEnabled: boolean }>('/api/auth/mfa/disable', { password, code }),
  changePassword: (password: string, newPassword: string, code: string) =>
    request<void>('/api/auth/change-password', { password, newPassword, ...(code ? { code } : {}) }),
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

/** Future Food frontend may only use these APIs after explicit membership onboarding. */
export const tenantClient = {
  companies: () => request<{ companies: TenantCompany[] }>('/api/tenants'),
  workspace: (companyId: string) =>
    request<{ workspace: WorkspaceStatus }>('/api/tenants/' + encodeURIComponent(companyId) + '/workspace'),
  settings: (companyId: string) =>
    request<{ settings: TenantSettings }>('/api/tenants/' + encodeURIComponent(companyId) + '/settings'),
  updateTimezone: (companyId: string, timezone: string) =>
    request<{ settings: TenantSettings }>('/api/tenants/' + encodeURIComponent(companyId) + '/settings', { timezone }, 'PATCH'),
}

async function teamRequest<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: object): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AuthApiError("NETWORK", "Não foi possível acessar o servidor.")
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const error = payload as ErrorPayload | null
    throw new AuthApiError(error?.code ?? "REQUEST_FAILED", error?.message ?? "Não foi possível concluir a operação.")
  }
  return payload as T
}

function teamBase(companyId: string, scope: TeamScope) {
  return (scope === "admin" ? "/api/admin/companies/" : "/api/tenants/") +
    encodeURIComponent(companyId) + "/team"
}

export const teamClient = {
  list: (companyId: string, scope: TeamScope) =>
    teamRequest<TeamList>(teamBase(companyId, scope)),
  invite: (companyId: string, scope: TeamScope, email: string, role: string, phone?: string) =>
    teamRequest<{ invitation: { token: string; email: string; role: TeamRole; expiresAt: number } }>(
      teamBase(companyId,scope), "POST", { email, role, ...(phone ? { phone } : {}) }),
  changeRole: (companyId: string, scope: TeamScope, userId: string, role: TeamRole) =>
    teamRequest<{ changed: boolean }>(teamBase(companyId,scope) + "/members/" + encodeURIComponent(userId), "PATCH", { role }),
  remove: (companyId: string, scope: TeamScope, userId: string) =>
    teamRequest<{ changed: boolean }>(teamBase(companyId,scope) + "/members/" + encodeURIComponent(userId), "DELETE"),
  revokeInvite: (companyId: string, scope: TeamScope, id: string) =>
    teamRequest<{ revoked: boolean }>(teamBase(companyId,scope) + "/invitations/" + encodeURIComponent(id), "DELETE"),
  preview: (token: string) =>
    teamRequest<{ invitation: InvitePreview }>("/api/team/invitations/preview", "POST", { token }),
  startOwnerOtp: (token: string) =>
    teamRequest<{ message: string }>("/api/team/invitations/otp/start", "POST", { token }),
  accept: (token: string, password?: string, code?: string) =>
    teamRequest<{ membership: { companyId: string; role: TeamRole; email: string; registered: boolean } }>(
      "/api/team/invitations/accept", "POST",
      password === undefined ? { token } : { token, password, ...(code ? {code} : {}) }),
}

/** Personal inbox for authenticated Superadmins, scoped server-side to the session. */
export const notificationClient = {
  count: () => teamRequest<{unread:number}>('/api/admin/notifications/count'),
  list: (filter:NotificationFilter='all',category:NotificationCategory|'all'='all',page=1) =>
    teamRequest<NotificationList>('/api/admin/notifications?filter='+encodeURIComponent(filter)+
      '&category='+encodeURIComponent(category)+'&page='+encodeURIComponent(String(page))+'&limit=20'),
  preferences: () => teamRequest<{preferences:NotificationPreferences}>('/api/admin/notifications/preferences'),
  savePreferences: (settings: Pick<NotificationPreferences, 'companies'|'team'|'billing'>) =>
    teamRequest<{preferences:NotificationPreferences}>('/api/admin/notifications/preferences','PATCH',settings),
  update: (id:string, action:'read'|'archive'|'restore') =>
    teamRequest<{updated:boolean;unread:number}>('/api/admin/notifications/'+encodeURIComponent(id),'PATCH',{action}),
  bulk: (action:'read_all'|'archive_read') =>
    teamRequest<{updated:number;unread:number}>('/api/admin/notifications/bulk','POST',{action}),
}

/** The platform team is NOT a tenant team. Mutations require fresh password and MFA. */
export const platformTeamClient = {
  list: (page = 1, search = '') =>
    teamRequest<PlatformTeamList>('/api/admin/team?page=' + page + '&limit=20&search=' + encodeURIComponent(search)),
  grant: (email: string, role: PlatformAdminRole, password: string, code?: string) =>
    teamRequest<{changed:boolean}>('/api/admin/team','POST',{email,role,password,...(code ? {code} : {})}),
  changeRole: (id: string, role: PlatformAdminRole, password: string, code?: string) =>
    teamRequest<{changed:boolean}>('/api/admin/team/' + encodeURIComponent(id),'PATCH',{role,password,...(code ? {code} : {})}),
  revoke: (id: string, password: string, code?: string) =>
    teamRequest<{changed:boolean}>('/api/admin/team/' + encodeURIComponent(id),'DELETE',{password,...(code ? {code} : {})}),
}

/** Secret invite links are carried only in the URL fragment; network requests use JSON. */
export const platformInvitationClient = {
  list: (page = 1, status: PlatformInvitationStatus | 'all' = 'all', search = '') =>
    teamRequest<PlatformInvitationList>(
      '/api/admin/team/invitations?page=' + encodeURIComponent(String(page)) +
      '&status=' + encodeURIComponent(status) + '&search=' + encodeURIComponent(search)),
  create: (email: string, role: PlatformAdminRole, phone: string, password: string, code?: string) =>
    teamRequest<{invitation: {token:string;email:string;role:PlatformAdminRole;expiresAt:number;requiresWhatsapp:boolean}}>(
      '/api/admin/team/invitations', 'POST',
      {email,role,password,...(phone.trim() ? {phone:phone.trim()} : {}),...(code ? {code} : {})}),
  revoke: (id: string, password: string, code?: string) =>
    teamRequest<{revoked:boolean}>('/api/admin/team/invitations/' + encodeURIComponent(id),
      'DELETE',{password,...(code ? {code} : {})}),
  preview: (token: string) =>
    teamRequest<{invitation:PlatformInvitePreview}>('/api/platform/invitations/preview','POST',{token}),
  startOtp: (token: string) =>
    teamRequest<{message:string}>('/api/platform/invitations/otp/start','POST',{token}),
  accept: (token: string,password: string,code?: string) =>
    teamRequest<{accepted:{role:PlatformAdminRole;registered:boolean};user:AuthUser}>(
      '/api/platform/invitations/accept','POST',{token,password,...(code ? {code} : {})}),
}

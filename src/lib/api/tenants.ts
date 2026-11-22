import { request, requestWithMethod } from "./request"

export type TeamRole = "owner" | "manager" | "waiter" | "cashier" | "courier" | "viewer"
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

function teamBase(companyId: string, scope: TeamScope) {
  return (scope === "admin" ? "/api/admin/companies/" : "/api/tenants/") +
    encodeURIComponent(companyId) + "/team"
}

export const teamClient = {
  list: (companyId: string, scope: TeamScope) =>
    requestWithMethod<TeamList>(teamBase(companyId, scope)),
  invite: (companyId: string, scope: TeamScope, email: string, role: string, phone?: string) =>
    requestWithMethod<{ invitation: { token: string; email: string; role: TeamRole; expiresAt: number } }>(
      teamBase(companyId,scope), "POST", { email, role, ...(phone ? { phone } : {}) }),
  changeRole: (companyId: string, scope: TeamScope, userId: string, role: TeamRole) =>
    requestWithMethod<{ changed: boolean }>(teamBase(companyId,scope) + "/members/" + encodeURIComponent(userId), "PATCH", { role }),
  remove: (companyId: string, scope: TeamScope, userId: string) =>
    requestWithMethod<{ changed: boolean }>(teamBase(companyId,scope) + "/members/" + encodeURIComponent(userId), "DELETE"),
  revokeInvite: (companyId: string, scope: TeamScope, id: string) =>
    requestWithMethod<{ revoked: boolean }>(teamBase(companyId,scope) + "/invitations/" + encodeURIComponent(id), "DELETE"),
  preview: (token: string) =>
    requestWithMethod<{ invitation: InvitePreview }>("/api/team/invitations/preview", "POST", { token }),
  startOwnerOtp: (token: string) =>
    requestWithMethod<{ message: string }>("/api/team/invitations/otp/start", "POST", { token }),
  accept: (token: string, password?: string, code?: string) =>
    requestWithMethod<{ membership: { companyId: string; role: TeamRole; email: string; registered: boolean } }>(
      "/api/team/invitations/accept", "POST",
      password === undefined ? { token } : { token, password, ...(code ? {code} : {}) }),
}

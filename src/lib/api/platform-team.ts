import type { AuthUser } from "./auth"
import { requestWithMethod } from "./request"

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

/** The platform team is NOT a tenant team. Mutations require fresh password and MFA. */
export const platformTeamClient = {
  list: (page = 1, search = '') =>
    requestWithMethod<PlatformTeamList>('/api/admin/team?page=' + page + '&limit=20&search=' + encodeURIComponent(search)),
  grant: (email: string, role: PlatformAdminRole, password: string, code?: string) =>
    requestWithMethod<{changed:boolean}>('/api/admin/team','POST',{email,role,password,...(code ? {code} : {})}),
  changeRole: (id: string, role: PlatformAdminRole, password: string, code?: string) =>
    requestWithMethod<{changed:boolean}>('/api/admin/team/' + encodeURIComponent(id),'PATCH',{role,password,...(code ? {code} : {})}),
  revoke: (id: string, password: string, code?: string) =>
    requestWithMethod<{changed:boolean}>('/api/admin/team/' + encodeURIComponent(id),'DELETE',{password,...(code ? {code} : {})}),
}

/** Secret invite links are carried only in the URL fragment; network requests use JSON. */
export const platformInvitationClient = {
  list: (page = 1, status: PlatformInvitationStatus | 'all' = 'all', search = '') =>
    requestWithMethod<PlatformInvitationList>(
      '/api/admin/team/invitations?page=' + encodeURIComponent(String(page)) +
      '&status=' + encodeURIComponent(status) + '&search=' + encodeURIComponent(search)),
  create: (email: string, role: PlatformAdminRole, phone: string, password: string, code?: string) =>
    requestWithMethod<{invitation: {token:string;email:string;role:PlatformAdminRole;expiresAt:number;requiresWhatsapp:boolean}}>(
      '/api/admin/team/invitations', 'POST',
      {email,role,password,...(phone.trim() ? {phone:phone.trim()} : {}),...(code ? {code} : {})}),
  revoke: (id: string, password: string, code?: string) =>
    requestWithMethod<{revoked:boolean}>('/api/admin/team/invitations/' + encodeURIComponent(id),
      'DELETE',{password,...(code ? {code} : {})}),
  preview: (token: string) =>
    requestWithMethod<{invitation:PlatformInvitePreview}>('/api/platform/invitations/preview','POST',{token}),
  startOtp: (token: string) =>
    requestWithMethod<{message:string}>('/api/platform/invitations/otp/start','POST',{token}),
  accept: (token: string,password: string,code?: string) =>
    requestWithMethod<{accepted:{role:PlatformAdminRole;registered:boolean};user:AuthUser}>(
      '/api/platform/invitations/accept','POST',{token,password,...(code ? {code} : {})}),
}

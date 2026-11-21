import type { PlatformAdminRole } from "./platform-team"
import { request } from "./request"

export type AuthUser = {
  id: string
  email: string
  role: 'user' | 'superadmin'
  platformRole?: PlatformAdminRole | null
  mfaEnabled: boolean
  mfaMandatory?: boolean
  mustEnrollMfa?: boolean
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

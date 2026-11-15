export type AuthUser = {
  id: string
  email: string
  mfaEnabled: boolean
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

async function request<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AuthApiError('NETWORK', 'Servidor de autenticação indisponível. Confira se a API está ligada.')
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
  current: () => request<{ user: AuthUser }>('/api/auth/me'),
  login: (email: string, password: string, code?: string) =>
    request<{ user: AuthUser }>('/api/auth/login', { email, password, ...(code ? { code } : {}) }),
  logout: () => request<void>('/api/auth/logout', {}),
}

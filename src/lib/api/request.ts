type ErrorPayload = { code?: string; message?: string; mfaRequired?: boolean }

export class AuthApiError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'AuthApiError'
    this.code = code
    this.status = status
  }
}

export async function request<T>(path: string, body?: Record<string, unknown>, mutationMethod: 'POST' | 'PATCH' | 'DELETE' = 'POST',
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
      throw new AuthApiError('TIMEOUT', 'A solicitação demorou a responder. Confira se a operação foi concluída antes de tentar novamente.')
    }
    throw new AuthApiError('NETWORK', 'Não foi possível acessar o servidor. Verifique se a API está ligada.')
  }
  if (response.status === 204) return undefined as T
  let payload: unknown
  try { payload = await response.json() }
  catch { throw new AuthApiError('INVALID_RESPONSE', 'Resposta inesperada do servidor.') }
  if (!response.ok) {
    const details = payload as ErrorPayload | null
    throw new AuthApiError(details?.code ?? 'REQUEST_FAILED', details?.message ?? 'Não foi possível concluir a solicitação.', response.status)
  }
  return payload as T
}

export async function requestWithMethod<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: object, extraHeaders?: Record<string,string>): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AuthApiError("NETWORK", "Não foi possível acessar o servidor.")
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const error = payload as ErrorPayload | null
    throw new AuthApiError(error?.code ?? "REQUEST_FAILED", error?.message ?? "Não foi possível concluir a operação.", response.status)
  }
  return payload as T
}

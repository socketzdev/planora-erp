import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { acceptInvitation, getInvitation } from './invitations';
import { clientIp } from './request-security';

type Request = IncomingMessage & { params: { token: string } };
const respond = (res: ServerResponse, status: number, value: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value));
};
async function allowed(pool: Pool, req: IncomingMessage): Promise<boolean> {
  const address = clientIp(req.socket.remoteAddress, req.headers['x-planora-client-ip'], process.env.PLANORA_TRUSTED_PROXY_IP);
  if (!address) throw new Error('IP do cliente indisponível');
  const key = createHash('sha256').update(address).digest('hex');
  const result = await pool.query<{count: number}>(`INSERT INTO public.planora_invitation_rate (key, count, window_start) VALUES ($1, 1, now())
    ON CONFLICT (key) DO UPDATE SET count = CASE WHEN planora_invitation_rate.window_start < now() - interval '1 minute' THEN 1 ELSE planora_invitation_rate.count + 1 END,
    window_start = CASE WHEN planora_invitation_rate.window_start < now() - interval '1 minute' THEN now() ELSE planora_invitation_rate.window_start END RETURNING count`, [key]);
  return result.rows[0].count <= 20;
}
async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('invalid');
  let size = 0; const chunks: Buffer[] = [];
  for await (const chunk of req) { const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += data.length; if (size > 4096) throw new Error('invalid'); chunks.push(data); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
export async function invitationInfo(req: Request, res: ServerResponse, pool: Pool): Promise<void> {
  try {
    if (!await allowed(pool, req)) return respond(res, 429, { message: 'Muitas tentativas. Tente novamente em instantes.' });
    const invitation = await getInvitation(pool, req.params.token);
    if (!invitation) return respond(res, 404, { message: 'Convite inválido ou expirado.' });
    return respond(res, 200, invitation);
  } catch { return respond(res, 503, { message: 'Serviço temporariamente indisponível.' }); }
}
export async function invitationAccept(req: Request, res: ServerResponse, pool: Pool, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) return respond(res, 403, { message: 'Origem não autorizada.' });
  try {
    if (!await allowed(pool, req)) return respond(res, 429, { message: 'Muitas tentativas. Tente novamente em instantes.' });
    const data = await readJson(req);
    if (!data || typeof data !== 'object' || !('name' in data) || !('password' in data) || typeof data.name !== 'string' || typeof data.password !== 'string') return respond(res, 400, { message: 'Dados inválidos.' });
    await acceptInvitation(pool, req.params.token, data.name, data.password);
    return respond(res, 200, { message: 'Conta criada. Faça login para continuar.' });
  } catch { return respond(res, 400, { message: 'Não foi possível aceitar o convite. Verifique os dados e tente novamente.' }); }
}

import { isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';

const maxAuthBody = 16 * 1024;

export function clientIp(peer: string | undefined, forwarded: string | string[] | undefined, trustedProxy: string | undefined): string {
  const normalize = (value: string) => value.startsWith('::ffff:') ? value.slice(7) : value;
  const direct = normalize(peer ?? '');
  const proxy = normalize(trustedProxy ?? '');
  if (proxy && isIP(proxy) && direct === proxy) return typeof forwarded === 'string' && isIP(forwarded) ? forwarded : '';
  return isIP(direct) ? direct : '';
}

// Better Auth's node adapter can consume a pre-read body. Bound both bytes and read time first.
export async function prepareAuthBody(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxAuthBody) {
    res.writeHead(413, { connection: 'close' }).end(); req.resume(); return false;
  }
  return new Promise<boolean>(resolve => {
    const chunks: Buffer[] = []; let size = 0; let finished = false;
    const cleanup = () => { clearTimeout(timer); req.off('data', onData); req.off('end', onEnd); req.off('error', onError); req.off('aborted', onAborted); };
    const finish = (status: number | null) => {
      if (finished) return;
      finished = true; cleanup();
      if (status !== null) { if (!res.headersSent) res.writeHead(status, { connection: 'close' }).end(); req.resume(); resolve(false); return; }
      (req as IncomingMessage & { body: string }).body = Buffer.concat(chunks).toString('utf8');
      resolve(true);
    };
    const onData = (chunk: Buffer | string) => { const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += data.length; if (size > maxAuthBody) return finish(413); chunks.push(data); };
    const onEnd = () => finish(null);
    const onError = () => finish(400);
    const onAborted = () => finish(400);
    const timer = setTimeout(() => finish(408), 10000);
    req.on('data', onData); req.once('end', onEnd); req.once('error', onError); req.once('aborted', onAborted);
  });
}

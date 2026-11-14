import { betterAuth } from 'better-auth';
import { passkey } from '@better-auth/passkey';
import { twoFactor } from 'better-auth/plugins';
import { Pool } from 'pg';
import { isIP } from 'node:net';
import nodemailer from 'nodemailer';
import { browserSessionPrivacy } from './browser-session-privacy';
import {identityDatabaseUrlAllowed} from './identity-database';

// Never turn a failed SMTP delivery into a successful password-reset request.
// Do not log the provider error: SMTP failures may contain credentials or reset links.
export async function deliverPasswordResetEmail(
  send: (mail: { from: string; to: string; subject: string; text: string }) => Promise<unknown>,
  from: string,
  to: string,
  resetUrl: string,
): Promise<void> {
  try {
    await send({
      from, to,
      subject: 'Redefinição de senha — Planora',
      text: `Use o link para redefinir sua senha: ${resetUrl}\nSe não foi você, ignore esta mensagem.`,
    });
  } catch {
    console.error('Falha no envio de mensagem de recuperação.');
    throw new Error('PASSWORD_RESET_DELIVERY_FAILED');
  }
}

export function authOriginPolicy(baseURL: string, webOrigin: string, production: boolean): { secure: boolean } | null {
  let url: URL; let origin: URL;
  try { url = new URL(baseURL); origin = new URL(webOrigin); } catch { return null; }
  const local = (value: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(value.hostname);
  if (!['http:', 'https:'].includes(url.protocol) || !['http:', 'https:'].includes(origin.protocol)) return null;
  if (url.origin !== baseURL || origin.origin !== webOrigin || url.hostname !== origin.hostname) return null;
  if ((url.protocol === 'http:' && (production || !local(url))) || (origin.protocol === 'http:' && (production || !local(origin)))) return null;
  return { secure: url.protocol === 'https:' || origin.protocol === 'https:' };
}

export function createAuth(connectionString: string, identityConnectionString=process.env.IDENTITY_DATABASE_URL) {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  const webOrigin = process.env.WEB_ORIGIN;
  if (!secret || secret.length < 32 || !baseURL || !webOrigin || !identityConnectionString
      || !identityDatabaseUrlAllowed(connectionString,identityConnectionString)) return null;
  const policy = authOriginPolicy(baseURL, webOrigin, process.env.NODE_ENV === 'production');
  if (!policy) return null;
  if (process.env.NODE_ENV === 'production' && !isIP(process.env.PLANORA_TRUSTED_PROXY_IP ?? '')) return null;
  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_FROM && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
  const smtpPort = Number(process.env.SMTP_PORT);
  if (smtpConfigured && (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)) return null;
  const transporter = smtpConfigured ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: smtpPort, secure: smtpPort === 465, requireTLS: smtpPort !== 465, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }) : null;
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const identityPool = new Pool({ connectionString: identityConnectionString, connectionTimeoutMillis: 5000, max: 10 });
  const passkeysConfigured = process.env.PLANORA_PASSKEY_ENABLED === 'true';
  const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const auth = betterAuth({
    appName: 'Planora', baseURL, secret, database: identityPool, trustedOrigins: [webOrigin],
    plugins: [twoFactor({ issuer: 'Planora' }),browserSessionPrivacy,...(passkeysConfigured ? [passkey({ rpID: new URL(webOrigin).hostname, rpName: 'Planora', origin: [webOrigin,baseURL], authenticatorSelection: { userVerification: 'required' } })] : [])],
    socialProviders: googleConfigured ? { google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!, disableSignUp: true } } : {},
    emailAndPassword: {
      enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, url: resetUrl }) => {
        if (!transporter) throw new Error('SMTP não configurado');
        await deliverPasswordResetEmail(mail => transporter.sendMail(mail), process.env.SMTP_FROM!, user.email, resetUrl);
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    advanced: { ipAddress: { ipAddressHeaders: ['x-planora-peer-ip'] }, useSecureCookies: policy.secure, defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: policy.secure } },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 30 },
  });
  return { auth, pool, identityPool, smtpConfigured, googleConfigured, passkeysConfigured, sendInvitation: async (email: string, token: string) => { if (!transporter) throw new Error('SMTP não configurado'); const link = new URL('/convite', webOrigin); link.searchParams.set('token', token); await transporter.sendMail({ from: process.env.SMTP_FROM, to: email, subject: 'Seu convite para o Planora', text: `Você recebeu um convite para criar sua conta. Acesse: ${link.href}\nO convite expira em 24 horas.` }); }, verifyMail: async () => { if (!transporter) return false; try { await transporter.verify(); return true; } catch { return false; } } };
}

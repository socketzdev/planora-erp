import { createAuthClient } from 'better-auth/client';
import { passkeyClient } from '@better-auth/passkey/client';

// Same-origin cookies, with backend routing /api/auth to the dedicated identity writer.
export const passkeyAuth=createAuthClient({
  baseURL: window.location.origin,
  basePath: '/api/auth',
  plugins: [passkeyClient()],
  fetchOptions: { credentials:'include' },
});

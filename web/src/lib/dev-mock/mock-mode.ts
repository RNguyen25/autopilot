import { DEV_TOOLS } from '../dev-tools';

/**
 * Mock accounts for trying the signed-in features before Supabase is set up.
 * On only in dev builds (or NEXT_PUBLIC_DEV_TOOLS=1) while NEXT_PUBLIC_SUPABASE_URL
 * is empty. Setting the Supabase variables switches every request to the real
 * API with no other change; NEXT_PUBLIC_MOCK_ACCOUNTS=0 turns the mock off.
 */
export const MOCK_MODE = DEV_TOOLS && !process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_MOCK_ACCOUNTS !== '0';
// Real authentication can be used with local demo data in next dev only.
export const LOCAL_DATA_MODE = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_LOCAL_DATA === '1';
export const MOCK_DATA_MODE = MOCK_MODE || LOCAL_DATA_MODE;

export type MockInit = { method?: string; json?: unknown; form?: FormData };

/** Answers an account or social API request from the in-browser mock, with a little latency. */
export async function mockRequest<T>(path: string, token: string, init: MockInit, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  // Loaded on demand so the mock never ships in a production bundle.
  const { handleMock } = await import('./mock-server');
  await new Promise((resolve) => setTimeout(resolve, 90 + Math.random() * 140));
  signal.throwIfAborted();
  let localToken = token;
  if (!MOCK_MODE) {
    const { AccountError } = await import('../account-api');
    if (LOCAL_DATA_MODE && token.startsWith('mock.')) {
      // Demo groups remain available without signing in to the cloud account.
      const { mockAuth } = await import('./mock-auth');
      signal.throwIfAborted();
      if (mockAuth.current()?.access_token !== token) throw new AccountError('Choose a group participant again.', 401);
    } else {
      const { getAuthClient } = await import('../../hooks/use-account');
      const client = getAuthClient();
      const session = client ? (await client.auth.getSession()).data.session : null;
      signal.throwIfAborted();
      if (!session || session.access_token !== token) throw new AccountError('Sign in again to use account storage.', 401);
      localToken = `local.${session.user.id}`;
    }
  }
  return handleMock(path, localToken, init, signal) as Promise<T>;
}

/** Internal identity marker, created only after checking the active session. */
export function localUserId(token: string): string {
  const id = token.startsWith('local.') ? token.slice(6) : '';
  return LOCAL_DATA_MODE && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : '';
}

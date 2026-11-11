import { DEV_TOOLS } from '../dev-tools';

/**
 * Mock accounts for trying the signed-in features before Supabase is set up.
 * On only in dev builds (or NEXT_PUBLIC_DEV_TOOLS=1) while NEXT_PUBLIC_SUPABASE_URL
 * is empty. Setting the Supabase variables switches every request to the real
 * API with no other change; NEXT_PUBLIC_MOCK_ACCOUNTS=0 turns the mock off.
 */
export const MOCK_MODE = DEV_TOOLS && !process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_MOCK_ACCOUNTS !== '0';

export type MockInit = { method?: string; json?: unknown; form?: FormData };

/** Answers an account or social API request from the in-browser mock, with a little latency. */
export async function mockRequest<T>(path: string, token: string, init: MockInit): Promise<T> {
  // Loaded on demand so the mock never ships in a production bundle.
  const { handleMock } = await import('./mock-server');
  await new Promise((resolve) => setTimeout(resolve, 90 + Math.random() * 140));
  return handleMock(path, token, init) as Promise<T>;
}

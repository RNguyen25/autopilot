import type { Me, Preferences, SavedPlan, Session } from './product-types';
import { MOCK_DATA_MODE, mockRequest } from './dev-mock/mock-mode';
export const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
export class AccountError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function accountRequest<T>(path: string, token: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
  // Local-data mode keeps personal account features in this browser.
  if (MOCK_DATA_MODE) return mockRequest<T>(path, token, { method, json: body }, signal);
  return remoteAccountRequest<T>(path, token, signal, method, body);
}

/** Cloud requests retain Supabase's user token and database access rules. */
export async function remoteAccountRequest<T>(path: string, token: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
  const timeout = AbortSignal.timeout(20000);
  let response: Response;
  try { response = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.any([signal, timeout]), cache: 'no-store' }); }
  catch (error) { if (signal.aborted) throw error; throw new AccountError('Account service could not be reached. Your unsaved changes are retained; retry when connected.', 0); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new AccountError(response.status === 409 ? 'Saved data changed elsewhere. Your unsaved changes are retained.' : typeof data.error === 'string' ? data.error : 'Account request failed. Your unsaved changes are retained.', response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}
export const loadMe = (token: string, signal: AbortSignal) => accountRequest<Me>('/me', token, signal);
export const updateMe = (token: string, signal: AbortSignal, revision: number, change: {preferences?: Preferences; personalization_enabled?: boolean; display_name?: string}) => accountRequest<Me>('/me', token, signal, 'PATCH', { expected_revision: revision, ...change });
export const listPlans = (token: string, signal: AbortSignal) => accountRequest<{plans: SavedPlan[]}>('/saved-plans', token, signal);
export const createSavedPlan = (session: Session, token: string, signal: AbortSignal) => accountRequest<SavedPlan>('/saved-plans', token, signal, 'POST', { id: session.id, schema_version: 1, session });
export const updateSavedPlan = (session: Session, revision: number, token: string, signal: AbortSignal) => accountRequest<SavedPlan>(`/saved-plans/${session.id}`, token, signal, 'PUT', { expected_revision: revision, schema_version: 1, session });

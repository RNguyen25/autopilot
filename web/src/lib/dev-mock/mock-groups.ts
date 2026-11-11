import { AccountError } from '../account-api';
import { groupSummary, type Group, type GroupResult } from '../group-api';
import { timeToMinutes } from '../local-planner';
import type { Session } from '../product-types';
import { MOCK_USERS } from './mock-data';
import { localUserId } from './mock-mode';

const KEY = 'autopilot-local-groups-v1';
type Invite = { token: string; expires: string };
type Store = { groups: Record<string, Group>; invites: Record<string, Invite> };
const fail = (status: number, message: string): never => { throw new AccountError(message, status); };
const result = (group: Group | null, invite?: Invite): GroupResult => ({ group, invite_token: invite?.token ?? '', expires_at: invite?.expires ?? null });
function invitation(): Invite {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return { token: btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), expires: new Date(Date.now() + 7 * 86400000).toISOString() };
}
function title(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, 'Enter a name within the allowed length.');
  return (value as string).trim();
}
function schedule(value: unknown): Session {
  const session = value as Session;
  if (!session?.items?.length || session.items.length > 100) fail(400, 'Add activities to the schedule.');
  let cursor = timeToMinutes(session.start);
  const duration = timeToMinutes(session.end) - cursor;
  if (!Number.isFinite(duration) || duration < 15 || duration > 480) fail(400, 'Choose a schedule between 15 minutes and 8 hours.');
  const ids = new Set<string>();
  for (const item of session.items) {
    title(item.title, 120); title(item.description, 2000);
    const end = timeToMinutes(item.end_time);
    if (!item.id || ids.has(item.id) || timeToMinutes(item.start_time) !== cursor || !Number.isFinite(end) || end <= cursor || !['pending', 'done', 'skipped'].includes(item.status)) fail(400, 'Activities must have unique IDs and continuous times.');
    ids.add(item.id); cursor = end;
  }
  if (cursor !== timeToMinutes(session.end)) fail(400, 'The last activity must finish at the schedule end.');
  return structuredClone(session);
}
export function resetLocalGroups() { localStorage.removeItem(KEY); }

/** Working local groups, shared by mock accounts and tabs in this browser. */
export function handleMockGroups(path: string, token: string, method: string, body: Record<string, unknown>): unknown {
  const localId = localUserId(token);
  const uid = localId || (token.startsWith('mock.') ? token.slice(5) : '');
  if (!localId && !MOCK_USERS.some(user => user.id === uid)) fail(401, 'Choose an account to use groups.');
  // Read on every request so other tabs and account switches see the latest save.
  const raw = localStorage.getItem(KEY);
  const store: Store = raw ? JSON.parse(raw) : { groups: {}, invites: {} };
  const parts = new URL(path, window.location.origin).pathname.split('/').filter(Boolean);
  const member = (group: Group) => group.members?.some(person => person.user_id === uid);
  const touch = (group: Group) => { group.revision++; group.updated_at = new Date().toISOString(); };
  const persist = (value: unknown) => { localStorage.setItem(KEY, JSON.stringify(store)); return structuredClone(value); };
  if (parts.length === 1 && method === 'GET') return { groups: Object.values(store.groups).filter(member).sort((a,b) => b.updated_at.localeCompare(a.updated_at)).map(groupSummary) };
  if (parts.length === 1 && method === 'POST') {
    const now = new Date().toISOString();
    const group: Group = { id: crypto.randomUUID(), owner_id: uid, name: title(body.name, 120), session: schedule(body.session), assignments: {}, revision: 1, created_at: now, updated_at: now, members: [{ user_id: uid, display_name: title(body.display_name, 80) }] };
    store.groups[group.id] = group; store.invites[group.id] = invitation();
    return persist(result(group, store.invites[group.id]));
  }
  if (parts[1] === 'join' && method === 'POST') {
    const entry = Object.entries(store.invites).find(([, invite]) => invite.token === body.invite_token && Date.parse(invite.expires) > Date.now());
    const group = entry && store.groups[entry[0]];
    if (!group) return fail(404, 'Invitation expired or revoked. Ask the owner for a new link.');
    const display_name = title(body.display_name, 80);
    if (!member(group)) {
      if ((group.members?.length ?? 0) >= 100) fail(400, 'This group has reached 100 members.');
      group.members!.push({ user_id: uid, display_name }); touch(group);
    }
    return persist(result(group));
  }
  const group = store.groups[parts[1]];
  if (!group || !member(group)) return fail(404, 'Group unavailable. Join with an invitation first.');
  if (parts.length === 2 && method === 'GET') return structuredClone(group);
  if (parts.length === 2 && method === 'PUT') {
    if (body.expected_revision !== group.revision) fail(409, 'Someone updated this schedule. Your unsaved changes are retained.');
    const session = schedule(body.session);
    const assignments = body.assignments as Group['assignments'];
    if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments) || Object.entries(assignments).some(([id, users]) => !session.items.some(item => item.id === id) || !Array.isArray(users) || new Set(users).size !== users.length || users.some(user => !group.members?.some(person => person.user_id === user)))) fail(400, 'Assign current members to existing activities.');
    group.name = title(body.name, 120); group.session = session; group.assignments = structuredClone(assignments); touch(group);
    return persist(result(group));
  }
  if (parts[2] === 'leave' && method === 'POST') {
    if (group.owner_id === uid) fail(403, 'The owner must delete the group instead of leaving.');
    group.members = group.members!.filter(person => person.user_id !== uid);
    for (const id of Object.keys(group.assignments)) group.assignments[id] = group.assignments[id].filter(user => user !== uid);
    touch(group); return persist(result(null));
  }
  if (group.owner_id !== uid) fail(403, 'Only the owner can manage invitations or delete this group.');
  if (parts[2] === 'invite' && method === 'POST') {
    if (body.revoke) { delete store.invites[group.id]; return persist(result(group)); }
    store.invites[group.id] = invitation(); return persist(result(group, store.invites[group.id]));
  }
  if (parts.length === 2 && method === 'DELETE') {
    if (body.expected_revision !== group.revision) fail(409, 'The group changed. Refresh before deleting.');
    delete store.groups[group.id]; delete store.invites[group.id]; return persist(result(null));
  }
  return fail(404, 'Group action not found.');
}

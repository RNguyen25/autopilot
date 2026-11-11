import { accountRequest, remoteAccountRequest } from './account-api';
import type { Session } from './product-types';
// Only group data uses the cloud in login-and-groups mode. Other demo features stay local.
function groupRequest<T>(path:string,token:string,signal:AbortSignal,method='GET',body?:unknown):Promise<T> {
  return token.startsWith('mock.') ? accountRequest<T>(path,token,signal,method,body) : remoteAccountRequest<T>(path,token,signal,method,body);
}
export type GroupMember = {user_id: string; display_name: string};
export type Group = {id: string; owner_id: string; name: string; session: Session; assignments: Record<string,string[]>; revision: number; created_at: string; updated_at: string; members?: GroupMember[]};
export type GroupSummary = Pick<Group,'id'|'owner_id'|'name'|'revision'|'created_at'|'updated_at'> & {start:string;end:string};
export const groupSummary=(group:Group):GroupSummary=>({id:group.id,owner_id:group.owner_id,name:group.name,revision:group.revision,created_at:group.created_at,updated_at:group.updated_at,start:group.session.start,end:group.session.end});
export type GroupResult = {group: Group | null; invite_token: string; expires_at: string | null};
export const listGroups = (token:string,signal:AbortSignal) => groupRequest<{groups:GroupSummary[]}>('/groups',token,signal);
export const loadGroup = (id:string,token:string,signal:AbortSignal) => groupRequest<Group>(`/groups/${id}`,token,signal);
export const createGroup = (name:string,display_name:string,session:Session,token:string,signal:AbortSignal) => groupRequest<GroupResult>('/groups',token,signal,'POST',{name,display_name,session});
export const joinGroup = (invite_token:string,display_name:string,token:string,signal:AbortSignal) => groupRequest<GroupResult>('/groups/join',token,signal,'POST',{invite_token,display_name});
export const saveGroup = (group:Group,revision:number,token:string,signal:AbortSignal) => groupRequest<GroupResult>(`/groups/${group.id}`,token,signal,'PUT',{name:group.name,session:group.session,assignments:group.assignments,expected_revision:revision});
export const groupAction = (id:string,action:'invite'|'leave'|'delete',token:string,signal:AbortSignal,body:unknown={}) => groupRequest<GroupResult>(`/groups/${id}${action==='delete'?'':'/'+action}`,token,signal,action==='delete'?'DELETE':'POST',body);
export const GROUP_SHARE_KEY = 'autopilot:group-share:';
export const GROUP_INVITE_KEY = 'autopilot:pending-group-invite';
export function sharedCopy(session:Session):Session {
  // Shared schedules have their own identity and progress; personal timers and
  // check-ins never become group state.
  const {feedback,activeItemId,timerStartedAt,timerElapsedMs,reminders,...copy}=session;
  void feedback; void activeItemId; void timerStartedAt; void timerElapsedMs; void reminders;
  return {...copy,id:crypto.randomUUID(),phase:'review',createdAt:Date.now(),updatedAt:Date.now(),items:session.items.map(item=>({...item,status:'pending'}))};
}

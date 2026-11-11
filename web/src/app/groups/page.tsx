'use client';
import Link from 'next/link';
import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import AccountPanel from '@/components/AccountPanel';
import { MOCK_USERS } from '@/lib/dev-mock/mock-data';
import { LOCAL_DATA_MODE, MOCK_MODE } from '@/lib/dev-mock/mock-mode';
const MockAccountPanel=lazy(()=>import('@/components/MockAccountPanel'));
import { BrandMark } from '@/components/site-chrome';
import { DisplayText } from '@/components/brut/display-text';
import { useAccount } from '@/hooks/use-account';
import { AccountError } from '@/lib/account-api';
import { createGroup, groupAction, joinGroup, listGroups, loadGroup, saveGroup, sharedCopy, GROUP_INVITE_KEY, GROUP_SHARE_KEY, groupSummary, type Group, type GroupSummary, type GroupResult } from '@/lib/group-api';
import { formatTime, generateLocalPlan, MODES, timeToMinutes, type DayMode } from '@/lib/local-planner';
import type { Item, Session } from '@/lib/product-types';

const message = (error:unknown) => error instanceof Error ? error.message : 'Request failed. Your unsaved changes are retained.';
const inviteLink = (token:string) => new URL('/groups#invite='+encodeURIComponent(token),window.location.origin).href;

export default function GroupsPage() {
  const account=useAccount();
  const [invite,setInvite]=useState('');
  useEffect(()=>{
    if(account.ready&&account.mock&&!account.auth){
      void import('@/lib/dev-mock/mock-auth').then(({mockAuth})=>{if(!mockAuth.current())mockAuth.signIn('d0c0ffee-0000-4000-8000-000000000001');});
    }
  },[account.ready,account.mock,account.auth]);
  useEffect(()=>{
    const readInvite=()=>{
    const value=new URLSearchParams(window.location.hash.slice(1)).get('invite');
    let pending=value ?? '';
    try {if(value)sessionStorage.setItem(GROUP_INVITE_KEY,value);else pending=sessionStorage.getItem(GROUP_INVITE_KEY)??'';}catch{/* An open invite remains usable without browser storage. */}
    if(value)window.history.replaceState(null,'',window.location.pathname+window.location.search);
    queueMicrotask(()=>setInvite(pending));
    };
    readInvite();
    window.addEventListener('hashchange',readInvite);
    return ()=>window.removeEventListener('hashchange',readInvite);
  },[]);
  function clearInvite(){setInvite('');try{sessionStorage.removeItem(GROUP_INVITE_KEY);}catch{}}
  return <>{MOCK_MODE?<Suspense fallback={<div className="account-shell"/>}><MockAccountPanel account={account}/></Suspense>:<AccountPanel account={account}/>}<div className="app-shell groups-shell"><header className="site-header"><Link className="brand" href="/plan"><BrandMark className="brand-icon"/>autopilot<span className="brand-dot">.</span></Link><nav aria-label="Main navigation"><Link href="/plan">Plan</Link><Link href="/groups" aria-current="page" className="active">Groups</Link></nav><span className="header-status"><i/> Better together</span></header><main className="groups-main"><div className="groups-heading"><p className="eyebrow">MAKE ROOM FOR YOUR PEOPLE</p><DisplayText lines={[{text:"Good days,",solid:true},"together."]}/><p>One shared schedule. Everyone can shape it.</p></div>{!account.ready?<p role="status">Loading your account…</p>:account.mock&&!account.auth?<p role="status">Opening your local groups…</p>:account.auth?<GroupsWorkspace key={account.auth.user.id} uid={account.auth.user.id} token={account.auth.access_token} invite={invite} clearInvite={clearInvite}/>:LOCAL_DATA_MODE?<LocalGroupDemo invite={invite} clearInvite={clearInvite}/>:null}</main><footer className="group-footer">A shared plan, with room for everyone.</footer></div></>;
}

function LocalGroupDemo({invite,clearInvite}:{invite:string;clearInvite:()=>void}) {
  const [person,setPerson]=useState<{user:{id:string};access_token:string}|null>(null);
  useEffect(()=>{
    let active=true;
    let unsubscribe=()=>{};
    void import('@/lib/dev-mock/mock-auth').then(({mockAuth})=>{
      if(!active)return;
      unsubscribe=mockAuth.subscribe(value=>setPerson(value));
      const current=mockAuth.current();
      if(current)setPerson(current);
      else mockAuth.signIn(MOCK_USERS[0].id);
    });
    return()=>{active=false;unsubscribe();};
  },[]);
  if(!person)return <p role="status">Opening your groups…</p>;
  return <><label className="group-demo-person">Planning as<select aria-label="Planning as" value={person.user.id} onChange={event=>{const id=event.target.value;void import('@/lib/dev-mock/mock-auth').then(({mockAuth})=>mockAuth.signIn(id));}}>{MOCK_USERS.map(user=><option key={user.id} value={user.id}>{user.display_name||user.email}</option>)}</select></label><GroupsWorkspace key={person.user.id} uid={person.user.id} token={person.access_token} invite={invite} clearInvite={clearInvite}/></>;
}

function GroupsWorkspace({uid,token,invite,clearInvite}:{uid:string;token:string;invite:string;clearInvite:()=>void}) {
  const [groups,setGroups]=useState<GroupSummary[]>([]);
  const [selected,setSelected]=useState<Group|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [displayName,setDisplayName]=useState('');
  const [name,setName]=useState('');
  const [mode,setMode]=useState<DayMode>('social');
  const [start,setStart]=useState('14:00');const [end,setEnd]=useState('16:00');
  const [shared,setShared]=useState<Session|null>(null);
  const [link,setLink]=useState('');const [expires,setExpires]=useState('');
  const controllers=useRef(new Set<AbortController>());
  const refreshVersion=useRef(0);
  const mutationActive=useRef(false);
  const selectedID=selected?.id??'';
  useEffect(()=>{const active=controllers.current;queueMicrotask(()=>setBusy(false));return()=>{for(const controller of active)controller.abort();active.clear();};},[token]);
  useEffect(()=>{
    try{const raw=sessionStorage.getItem(GROUP_SHARE_KEY+uid) ?? sessionStorage.getItem(GROUP_SHARE_KEY+'pending');if(raw){const value=JSON.parse(raw) as Session;if(value?.items?.length)queueMicrotask(()=>{setShared(value);setName('Our '+(MODES.find(item=>item.id===value.mode)?.name.toLowerCase()??'day'));});}}catch{/* The planner can always share a fresh copy. */}
  },[uid]);
  const refresh=useCallback(async()=>{
    if(mutationActive.current)return;
    const controller=new AbortController();controllers.current.add(controller);const version=++refreshVersion.current;
    try {
      const [list,detail]=await Promise.all([listGroups(token,controller.signal),selectedID?loadGroup(selectedID,token,controller.signal):Promise.resolve(null)]);
      if(controller.signal.aborted||version!==refreshVersion.current)return;
      setGroups(list.groups);if(detail)setSelected(detail);setLoaded(true);setError('');
    }catch(cause){if(controller.signal.aborted||version!==refreshVersion.current)return;setError(message(cause));setLoaded(true);if(cause instanceof AccountError&&(cause.status===404||cause.status===401)){setSelected(null);setLink('');}}
    finally{controllers.current.delete(controller);}
  },[token,selectedID]);
  useEffect(()=>{let alive=true;queueMicrotask(()=>{if(alive)void refresh();});const interval=window.setInterval(()=>void refresh(),8000);return()=>{alive=false;window.clearInterval(interval);};},[refresh]);
  async function run<T>(action:(signal:AbortSignal)=>Promise<T>):Promise<T|undefined>{
    const controller=new AbortController();controllers.current.add(controller);++refreshVersion.current;mutationActive.current=true;
    setBusy(true);setError('');setNotice('');
    try{const value=await action(controller.signal);if(!controller.signal.aborted)return value;}
    catch(cause){if(!controller.signal.aborted){setError(message(cause));if(cause instanceof AccountError&&cause.status===409)queueMicrotask(()=>void refresh());if(cause instanceof AccountError&&(cause.status===404||cause.status===401)){setSelected(null);setLink('');}}}
    finally{controllers.current.delete(controller);mutationActive.current=false;if(!controller.signal.aborted)setBusy(false);}
  }
  function accept(result:GroupResult){
    ++refreshVersion.current;
    if(result.group){setSelected(result.group);setGroups(current=>[groupSummary(result.group!),...current.filter(item=>item.id!==result.group!.id)]);}
    if(result.invite_token){setLink(inviteLink(result.invite_token));setExpires(result.expires_at??'');}
  }
  async function create(event:FormEvent){event.preventDefault();await run(async signal=>{
    const session=shared?sharedCopy(shared):(()=>{const now=Date.now();return {id:crypto.randomUUID(),createdAt:now,mode,start,end,source:'curated' as const,phase:'review' as const,priorities:'',budget:'free' as const,energy:'low' as const,place:'anywhere' as const,items:generateLocalPlan({mode,startTime:start,endTime:end,seed:now,budget:'free',energy:'low',place:'anywhere'}).map(item=>({...item,id:crypto.randomUUID(),locked:false,status:'pending' as const}))};})();
    const result=await createGroup(name.trim(),displayName.trim(),session,token,signal);if(signal.aborted)return;accept(result);setShared(null);try{sessionStorage.removeItem(GROUP_SHARE_KEY+uid);sessionStorage.removeItem(GROUP_SHARE_KEY+'pending');}catch{}setNotice('Group created. Copy the invitation below to bring your people in.');
  });}
  async function join(event:FormEvent){event.preventDefault();await run(async signal=>{const result=await joinGroup(invite,displayName.trim(),token,signal);if(signal.aborted)return;accept(result);clearInvite();setNotice('You joined the group. Make this day yours, together.');});}
  async function open(group:GroupSummary){await run(async signal=>{const detail=await loadGroup(group.id,token,signal);if(!signal.aborted){setSelected(detail);setLink('');}});}
  async function save(draft:Group,revision:number,overwrite:boolean){
    const result=await run(async signal=>{const expected=overwrite?(await loadGroup(draft.id,token,signal)).revision:revision;const result=await saveGroup(draft,expected,token,signal);if(signal.aborted)return null;accept(result);setShared(null);try{sessionStorage.removeItem(GROUP_SHARE_KEY+uid);sessionStorage.removeItem(GROUP_SHARE_KEY+'pending');}catch{}setNotice('Shared schedule saved.');return result.group;});
    return result??null;
  }
  async function manage(action:'invite'|'revoke'|'leave'|'delete'){
    if(!selected)return;
    if(action==='delete'&&!window.confirm('Delete this group and its shared schedule for everyone?'))return;
    if(action==='leave'&&!window.confirm('Leave this group? You will need a new invitation to return.'))return;
    await run(async signal=>{
      const result=await groupAction(selected.id,action==='revoke'?'invite':action,token,signal,action==='invite'||action==='revoke'?{revoke:action==='revoke'}:action==='delete'?{expected_revision:selected.revision}:{});
      if(signal.aborted)return;
      if(action==='leave'||action==='delete'){setGroups(current=>current.filter(item=>item.id!==selected.id));setSelected(null);setLink('');setNotice(action==='leave'?'You left the group.':'Group deleted.');}
      else {accept(result);if(action==='revoke'){setLink('');setNotice('Invitation revoked. Existing members keep their access.');}else setNotice('New invitation ready. Earlier invitation links no longer work.');}
    });
  }
  const minutes=timeToMinutes(end)-timeToMinutes(start);
  return <>
    {error&&<div className="sync-banner group-error" role="alert">{error}<button type="button" onClick={()=>void refresh()}>Refresh</button></div>}
    {notice&&<p role="status" className="sr-only">{notice}</p>}
    {invite&&<section className="group-card group-invitation"><p className="eyebrow">YOU’RE INVITED</p><h2>A day to share.</h2><p>Joining shares your chosen display name with the group. Every member can edit the schedule.</p><form onSubmit={join}><label>Your display name<input required maxLength={80} value={displayName} onChange={event=>setDisplayName(event.target.value)} autoComplete="nickname"/></label><div className="group-actions"><button className="button dark" disabled={busy||!displayName.trim()} type="submit">Join group</button><button className="button light" type="button" disabled={busy} onClick={clearInvite}>Dismiss invitation</button></div></form></section>}
    {selected?<><div className="group-toolbar"><button className="button light" type="button" disabled={busy} onClick={()=>{if(window.confirm('Return to your groups? Any unsaved schedule changes will be discarded.')){++refreshVersion.current;setSelected(null);setLink('');setError('');}}}>← Your groups</button><button className="button light" type="button" disabled={busy} onClick={()=>void refresh()}>Refresh schedule</button></div><GroupEditor key={selected.id} group={selected} uid={uid} busy={busy} onSave={save} sharedDraft={shared}/><section className="group-card group-sharing"><div><p className="eyebrow">BRING YOUR PEOPLE</p><h2>{selected.owner_id===uid?'An invitation to join.':'A plan for all of you.'}</h2><p>{selected.owner_id===uid?'Anyone with your invitation can join for seven days. Share it with people you trust. Up to 100 members.':'The group owner can create invitations. All members can edit and assign schedule blocks.'}</p></div>{selected.owner_id===uid?<><div className="group-actions"><button className="button light" type="button" disabled={busy} onClick={()=>void manage('invite')}>Create new invitation</button><button className="group-text-button" type="button" disabled={busy} onClick={()=>void manage('revoke')}>Revoke invitation</button></div>{link&&<InviteCopy key={link} link={link} expires={expires}/>}<details className="group-danger"><summary>Manage group</summary><p>Deleting removes the shared schedule and everyone’s access.</p><button type="button" className="button light" disabled={busy} onClick={()=>void manage('delete')}>Delete group</button></details></>:<button className="button light" disabled={busy} type="button" onClick={()=>void manage('leave')}>Leave group</button>}</section></>:!invite?<div className="groups-grid"><section className="group-card"><p className="eyebrow">START SOMETHING GOOD</p><h2>{shared?'Bring your plan along.':'Make a group plan.'}</h2><p>{shared?'We’ll make a separate shared copy. Choose a name, then invite your people.':'Pick a pace and a time. We’ll start you with a few ideas to shape together.'}</p><form onSubmit={create}><label>Group name<input required maxLength={120} placeholder="Saturday with friends" value={name} onChange={event=>setName(event.target.value)}/></label><label>Your display name<input required maxLength={80} autoComplete="nickname" value={displayName} onChange={event=>setDisplayName(event.target.value)}/></label>{shared?<div className="group-source"><strong>{MODES.find(item=>item.id===shared.mode)?.name}</strong><span>{formatTime(shared.start)} – {formatTime(shared.end)} · {shared.items.length} activities</span><button type="button" className="group-text-button" onClick={()=>{setShared(null);try{sessionStorage.removeItem(GROUP_SHARE_KEY+uid);sessionStorage.removeItem(GROUP_SHARE_KEY+'pending');}catch{}}}>Start with a fresh schedule instead</button></div>:<><div><span className="group-field-title">PICK YOUR PACE</span><div className="mode-grid group-mode-grid" role="group" aria-label="Choose a day mode">{MODES.map(item=><button type="button" key={item.id} aria-pressed={mode===item.id} className={"mode-card tone-"+item.tone+(mode===item.id?" selected":"")} onClick={()=>setMode(item.id)}><span className="mode-top"><span className="mode-symbol">{item.symbol}</span><span className="mode-check">{mode===item.id?"✓":""}</span></span><strong>{item.name}</strong><small>{item.short}</small></button>)}</div></div><div className="group-time-grid"><label>From<input type="time" required value={start} onChange={event=>setStart(event.target.value)}/></label><label>Until<input type="time" required value={end} onChange={event=>setEnd(event.target.value)}/></label></div>{(!Number.isFinite(minutes)||minutes<30||minutes>480)&&<p role="status">Choose a same-day block between 30 minutes and 8 hours.</p>}</>}<button type="submit" className="button dark" disabled={busy||!name.trim()||!displayName.trim()||(!shared&&(!Number.isFinite(minutes)||minutes<30||minutes>480))}>{busy?'Working…':'Create group'}</button></form></section><section className="group-list"><div className="group-list-heading"><h2>Your groups<span>{groups.length}</span></h2><button className="group-text-button" type="button" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>{shared&&groups.length>0&&<p className="group-share-hint">Or choose an existing group to review replacing its schedule with your plan.</p>}{!loaded?<p role="status">Loading your groups…</p>:groups.length?groups.map(group=><button className="group-list-item" key={group.id} type="button" disabled={busy} onClick={()=>void open(group)}><span className="group-symbol" aria-hidden="true">✺</span><span><strong>{group.name}</strong><small>{formatTime(group.start)} – {formatTime(group.end)} · {group.owner_id===uid?'Created by you':'Shared with you'}</small></span><span aria-hidden="true">↗</span></button>):<div className="group-empty"><span aria-hidden="true">✳</span><h3>Your people, your pace.</h3><p>Create your first group or open an invitation. Your shared plans will be waiting here.</p></div>}</section></div>:null}
  </>;
}

function InviteCopy({link,expires}:{link:string;expires:string}){
  const [copied,setCopied]=useState(false);
  return <div className="group-invite-copy"><label>Invitation link<input readOnly value={link} onFocus={event=>event.target.select()}/></label><button className="button dark" type="button" onClick={()=>{void navigator.clipboard.writeText(link).then(()=>setCopied(true)).catch(()=>setCopied(false));}}>{copied?'Copied!':'Copy invitation'}</button><small>{expires?'Expires '+new Date(expires).toLocaleString()+'. ':''}Keep this link private. You can revoke it at any time.</small></div>;
}

type EditorState={base:Group;draft:Group;dirty:boolean};
type EditorAction={type:'receive'|'saved'|'reload';group:Group}|{type:'edit';edit:(group:Group)=>Group};
const content=(group:Group)=>JSON.stringify([group.name,group.session,group.assignments]);
function editorReducer(state:EditorState,action:EditorAction):EditorState{
  if(action.type==='edit'){const draft=action.edit(state.draft);return {...state,draft,dirty:content(draft)!==content(state.base)};}
  if(action.type==='receive'&&state.dirty)return state;
  // Ignore a poll response that was started before a more recent successful save.
  if(action.type==='receive'&&action.group.revision<state.base.revision)return state;
  return {base:action.group,draft:action.group,dirty:false};
}
function GroupEditor({group,uid,busy,onSave,sharedDraft}:{group:Group;uid:string;busy:boolean;onSave:(draft:Group,revision:number,overwrite:boolean)=>Promise<Group|null>;sharedDraft:Session|null}){
  const [state,dispatch]=useReducer(editorReducer, {group,sharedDraft}, ({group:initial,sharedDraft:source}):EditorState=>{const copied=source?{...sharedCopy(source),id:initial.session.id}:null;return {base:initial,draft:copied?{...initial,session:copied,assignments:{}}:initial,dirty:Boolean(copied)};});
  const [reviewingCopy,setReviewingCopy]=useState(Boolean(sharedDraft));
  const {base,draft,dirty}=state;
  const [validation,setValidation]=useState('');
  useEffect(()=>{dispatch({type:'receive',group});},[group]);
  useEffect(()=>{if(!dirty)return;const before=(event:BeforeUnloadEvent)=>event.preventDefault();window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[dirty]);
  const conflict=group.revision>base.revision;
  function edit(change:(value:Group)=>Group){dispatch({type:'edit',edit:change});setValidation('');}
  function itemEdit(id:string,change:Partial<Item>){edit(value=>({...value,session:{...value.session,items:value.session.items.map(item=>item.id===id?{...item,...change}:item)}}));}
  async function save(overwrite=false){
    const items=draft.session.items;
    let cursor=timeToMinutes(draft.session.start);
    if(!draft.name.trim()||items.some(item=>{const start=timeToMinutes(item.start_time),end=timeToMinutes(item.end_time);const bad=!item.title.trim()||!item.description.trim()||!Number.isFinite(start)||!Number.isFinite(end)||start!==cursor||end<=start;cursor=end;return bad;})||cursor!==timeToMinutes(draft.session.end)){setValidation('Give every activity a title and details. Times must run continuously from the first start to the last end, with no gaps or overlaps.');return;}
    const result=await onSave(draft,base.revision,overwrite);if(result){dispatch({type:'saved',group:result});setReviewingCopy(false);setValidation('');}
  }
  const members=group.members??[];
  return <section className="group-card group-editor" aria-label="Shared schedule"><div className="group-editor-heading"><div><p className="eyebrow">YOUR SHARED SCHEDULE</p><h2>{group.name}</h2><p>{members.length} {members.length===1?'person':'people'} · {formatTime(draft.session.start)} – {formatTime(draft.session.end)}</p></div><span className={'group-save-state'+(dirty?' dirty':'')} role="status">{busy?'Working…':dirty?'Unsaved changes':'Up to date'}</span></div><div className="group-members" aria-label="Group members">{members.map(member=><span key={member.user_id}>{member.display_name}{member.user_id===uid?' (you)':''}{member.user_id===group.owner_id?' · owner':''}</span>)}</div>{conflict&&dirty&&<div className="group-conflict" role="alert"><strong>Someone updated this schedule.</strong><p>Your draft is still here. Load the latest schedule to discard your draft, or intentionally save your version over the latest. Another change during saving will still be caught.</p><div className="group-actions"><button className="button light" disabled={busy} type="button" onClick={()=>{dispatch({type:'reload',group});setReviewingCopy(false);setValidation('');}}>Discard draft and load latest</button><button className="button light" disabled={busy} type="button" onClick={()=>void save(true)}>Save my version over latest</button></div></div>}{reviewingCopy&&<div className="group-source group-replace-note"><strong>Review your copied plan</strong><span>Saving replaces this group’s schedule and clears its activity assignments and progress. The group name and members stay the same. Your personal plan stays separate.</span></div>}<form onSubmit={event=>{event.preventDefault();void save();}}><fieldset disabled={busy}><label>Shared group name<input required maxLength={120} value={draft.name} onChange={event=>edit(value=>({...value,name:event.target.value}))}/></label><p className="group-time-hint">Edit each activity’s times below. The schedule must stay continuous; the first and last time set the group’s window (15 minutes to 8 hours).</p><div className="group-blocks">{draft.session.items.map((item,index)=><article className="group-block" key={item.id}><div className="group-block-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</div><div className="group-block-fields"><label>Activity {index+1}<input required maxLength={120} value={item.title} onChange={event=>itemEdit(item.id,{title:event.target.value})}/></label><label>Details for activity {index+1}<textarea aria-label={`Details for activity ${index+1}`} required maxLength={2000} rows={2} value={item.description} onChange={event=>itemEdit(item.id,{description:event.target.value})}/></label><div className="group-block-controls"><label>Start for activity {index+1}<input type="time" required value={item.start_time} onChange={event=>edit(value=>({...value,session:{...value.session,...(index===0?{start:event.target.value}:{}),items:value.session.items.map(other=>other.id===item.id?{...other,start_time:event.target.value}:other)}}))}/></label><label>End for activity {index+1}<input type="time" required value={item.end_time} onChange={event=>edit(value=>({...value,session:{...value.session,...(index===value.session.items.length-1?{end:event.target.value}:{}),items:value.session.items.map(other=>other.id===item.id?{...other,end_time:event.target.value}:other)}}))}/></label><label>Status for activity {index+1}<select aria-label={`Status for activity ${index+1}`} value={item.status} onChange={event=>itemEdit(item.id,{status:event.target.value as Item['status']})}><option value="pending">To do</option><option value="done">Done</option><option value="skipped">Skipped</option></select></label></div><fieldset className="group-assignees"><legend>Who’s joining activity {index+1}?</legend>{members.map(member=><label key={member.user_id}><input type="checkbox" checked={(draft.assignments[item.id]??[]).includes(member.user_id)} onChange={event=>edit(value=>{const ids=value.assignments[item.id]??[];return {...value,assignments:{...value.assignments,[item.id]:event.target.checked?[...ids,member.user_id]:ids.filter(id=>id!==member.user_id)}};})}/>{member.display_name}{member.user_id===uid?' (you)':''}</label>)}{(draft.assignments[item.id]??[]).some(id=>!members.some(member=>member.user_id===id))&&<p>A previously assigned member has left. Clear assignments and choose current members before saving.</p>}<button className="group-text-button" type="button" onClick={()=>edit(value=>({...value,assignments:{...value.assignments,[item.id]:[]}}))}>Clear assignments for activity {index+1}</button></fieldset></div></article>)}</div></fieldset>{validation&&<p role="alert" className="group-validation">{validation}</p>}<div className="group-save-bar"><p>{dirty?'Your draft stays here while this page is open. Save to share your changes.':'Everyone in this group can edit. Changes refresh every 8 seconds.'}</p><button className="button dark" type="submit" disabled={busy||!dirty||conflict}>{busy?'Saving…':'Save shared schedule'}</button></div></form></section>;
}

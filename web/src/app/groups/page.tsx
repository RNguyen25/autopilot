'use client';
import Link from 'next/link';
import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import AccountPanel from '@/components/AccountPanel';
import { MOCK_MODE } from '@/lib/dev-mock/mock-mode';
const MockAccountPanel=lazy(()=>import('@/components/MockAccountPanel'));
import { BrandMark } from '@/components/site-chrome';
import { useAccount } from '@/hooks/use-account';
import { AccountError } from '@/lib/account-api';
import { createGroup, groupAction, joinGroup, listGroups, loadGroup, saveGroup, sharedCopy, GROUP_INVITE_KEY, GROUP_SHARE_KEY, groupSummary, type Group, type GroupSummary, type GroupResult } from '@/lib/group-api';
import { generatePlan } from '@/lib/plans';
import { formatTime, generateLocalPlan, minutesToTime, MODES, normalizeActivityTitle, parsePriorities, timeToMinutes, type DayMode } from '@/lib/local-planner';
import type { Item, MustDo, Session } from '@/lib/product-types';

const message = (error:unknown) => error instanceof Error ? error.message : 'Request failed. Your unsaved changes are retained.';
const inviteLink = (token:string) => new URL('/groups#invite='+encodeURIComponent(token),window.location.origin).href;

export default function GroupsPage() {
  const account=useAccount();
  const [invite,setInvite]=useState('');
  useEffect(()=>{
    const value=new URLSearchParams(window.location.hash.slice(1)).get('invite');
    let pending=value ?? '';
    try {if(value)sessionStorage.setItem(GROUP_INVITE_KEY,value);else pending=sessionStorage.getItem(GROUP_INVITE_KEY)??'';}catch{/* An open invite remains usable without browser storage. */}
    if(value)window.history.replaceState(null,'',window.location.pathname+window.location.search);
    queueMicrotask(()=>setInvite(pending));
  },[]);
  function clearInvite(){setInvite('');try{sessionStorage.removeItem(GROUP_INVITE_KEY);}catch{}}
  return <>{MOCK_MODE?<Suspense fallback={<div className="account-shell"/>}><MockAccountPanel account={account}/></Suspense>:<AccountPanel account={account}/>}<div className="app-shell groups-shell"><header className="site-header"><Link className="brand" href="/plan"><BrandMark className="brand-icon"/>autopilot<span className="brand-dot">.</span></Link><nav aria-label="Main navigation"><Link href="/plan">Plan</Link><Link href="/groups" aria-current="page" className="active">Groups</Link></nav><span className="header-status"><i/> Better together</span></header><main className="groups-main"><div className="groups-heading"><p className="eyebrow">MAKE ROOM FOR YOUR PEOPLE</p><h1>Good days, together<span>.</span></h1><p>One shared schedule. Everyone can shape it.</p></div>{!account.ready?<p role="status">Loading your account…</p>:account.mock?<section className="group-card group-welcome"><h2>Groups need a connected account.</h2><p>Shared schedules are available after Supabase accounts are configured. Local demo accounts work in the planner.</p><Link className="button light" href="/plan">Back to planner</Link></section>:account.auth?<GroupsWorkspace key={account.auth.user.id} uid={account.auth.user.id} token={account.auth.access_token} invite={invite} clearInvite={clearInvite}/>:<section className="group-card group-welcome"><span className="group-symbol" aria-hidden="true">✺</span><h2>{invite?'You have a group invitation.':'A little planning. More time together.'}</h2><p>{invite?'Sign in above, then choose a display name and join. Your invitation will be waiting here.':'Sign in above to create a group or open an invitation from a friend. Shared schedules stay with your account.'}</p><Link className="button light" href="/plan">Make a personal plan</Link></section>}</main><footer className="group-footer">A shared plan, with room for everyone.</footer></div></>;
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
    try{const raw=sessionStorage.getItem(GROUP_SHARE_KEY+uid);if(raw){const value=JSON.parse(raw) as Session;if(value?.items?.length)queueMicrotask(()=>{setShared(value);setName('Our '+(MODES.find(item=>item.id===value.mode)?.name.toLowerCase()??'day'));});}}catch{/* The planner can always share a fresh copy. */}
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
    const result=await createGroup(name.trim(),displayName.trim(),session,token,signal);if(signal.aborted)return;accept(result);setShared(null);try{sessionStorage.removeItem(GROUP_SHARE_KEY+uid);}catch{}setNotice('Group created. Copy the invitation below to bring your people in.');
  });}
  async function join(event:FormEvent){event.preventDefault();await run(async signal=>{const result=await joinGroup(invite,displayName.trim(),token,signal);if(signal.aborted)return;accept(result);clearInvite();setNotice('You joined the group. Make this day yours, together.');});}
  async function open(group:GroupSummary){await run(async signal=>{const detail=await loadGroup(group.id,token,signal);if(!signal.aborted){setSelected(detail);setLink('');}});}
  async function save(draft:Group,revision:number,overwrite:boolean){
    const result=await run(async signal=>{const expected=overwrite?(await loadGroup(draft.id,token,signal)).revision:revision;const result=await saveGroup(draft,expected,token,signal);if(signal.aborted)return null;accept(result);setNotice('Shared schedule saved.');return result.group;});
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
    {notice&&<p role="status" className="group-notice">{notice}</p>}
    {invite&&<section className="group-card group-invitation"><p className="eyebrow">YOU’RE INVITED</p><h2>A day to share.</h2><p>Joining shares your chosen display name with the group. Every member can edit the schedule.</p><form onSubmit={join}><label>Your display name<input required maxLength={80} value={displayName} onChange={event=>setDisplayName(event.target.value)} autoComplete="nickname"/></label><div className="group-actions"><button className="button dark" disabled={busy||!displayName.trim()} type="submit">Join group</button><button className="button light" type="button" disabled={busy} onClick={clearInvite}>Dismiss invitation</button></div></form></section>}
    {selected?<><div className="group-toolbar"><button className="button light" type="button" disabled={busy} onClick={()=>{if(window.confirm('Return to your groups? Any unsaved schedule changes will be discarded.')){++refreshVersion.current;setSelected(null);setLink('');setError('');}}}>← Your groups</button><button className="button light" type="button" disabled={busy} onClick={()=>void refresh()}>Refresh schedule</button></div><GroupEditor key={selected.id} group={selected} uid={uid} busy={busy} onSave={save}/><section className="group-card group-sharing"><div><p className="eyebrow">BRING YOUR PEOPLE</p><h2>{selected.owner_id===uid?'An invitation to join.':'A plan for all of you.'}</h2><p>{selected.owner_id===uid?'Anyone with your invitation can join for seven days. Share it with people you trust. Up to 100 members.':'The group owner can create invitations. All members can edit and assign schedule blocks.'}</p></div>{selected.owner_id===uid?<><div className="group-actions"><button className="button light" type="button" disabled={busy} onClick={()=>void manage('invite')}>Create new invitation</button><button className="group-text-button" type="button" disabled={busy} onClick={()=>void manage('revoke')}>Revoke invitation</button></div>{link&&<InviteCopy key={link} link={link} expires={expires}/>}<details className="group-danger"><summary>Manage group</summary><p>Deleting removes the shared schedule and everyone’s access.</p><button type="button" className="button light" disabled={busy} onClick={()=>void manage('delete')}>Delete group</button></details></>:<button className="button light" disabled={busy} type="button" onClick={()=>void manage('leave')}>Leave group</button>}</section></>:!invite?<div className="groups-grid"><section className="group-card"><p className="eyebrow">START SOMETHING GOOD</p><h2>{shared?'Bring your plan along.':'Make a group plan.'}</h2><p>{shared?'We’ll make a separate shared copy. Choose a name, then invite your people.':'Pick a pace and a time. We’ll start you with a few ideas to shape together.'}</p><form onSubmit={create}><label>Group name<input required maxLength={120} placeholder="Saturday with friends" value={name} onChange={event=>setName(event.target.value)}/></label><label>Your display name<input required maxLength={80} autoComplete="nickname" value={displayName} onChange={event=>setDisplayName(event.target.value)}/></label>{shared?<div className="group-source"><strong>{MODES.find(item=>item.id===shared.mode)?.name}</strong><span>{formatTime(shared.start)} – {formatTime(shared.end)} · {shared.items.length} activities</span><button type="button" className="group-text-button" onClick={()=>{setShared(null);try{sessionStorage.removeItem(GROUP_SHARE_KEY+uid);}catch{}}}>Start with a fresh schedule instead</button></div>:<><label>Day type<select aria-label="Day type" value={mode} onChange={event=>setMode(event.target.value as DayMode)}>{MODES.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="group-time-grid"><label>From<input type="time" required value={start} onChange={event=>setStart(event.target.value)}/></label><label>Until<input type="time" required value={end} onChange={event=>setEnd(event.target.value)}/></label></div>{(!Number.isFinite(minutes)||minutes<30||minutes>480)&&<p role="status">Choose a same-day block between 30 minutes and 8 hours.</p>}</>}<button type="submit" className="button dark" disabled={busy||!name.trim()||!displayName.trim()||(!shared&&(!Number.isFinite(minutes)||minutes<30||minutes>480))}>{busy?'Working…':'Create group'}</button></form></section><section className="group-list"><div className="group-list-heading"><h2>Your groups<span>{groups.length}</span></h2><button className="group-text-button" type="button" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>{!loaded?<p role="status">Loading your groups…</p>:groups.length?groups.map(group=><button className="group-list-item" key={group.id} type="button" disabled={busy} onClick={()=>void open(group)}><span className="group-symbol" aria-hidden="true">✺</span><span><strong>{group.name}</strong><small>{formatTime(group.start)} – {formatTime(group.end)} · {group.owner_id===uid?'Created by you':'Shared with you'}</small></span><span aria-hidden="true">↗</span></button>):<div className="group-empty"><span aria-hidden="true">✳</span><h3>Your people, your pace.</h3><p>Create your first group or open an invitation. Your shared plans will be waiting here.</p></div>}</section></div>:null}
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
const titleKey=normalizeActivityTitle;
const itemDuration=(item:Pick<Item,'start_time'|'end_time'>)=>timeToMinutes(item.end_time)-timeToMinutes(item.start_time);
const activityKey=(item:Pick<Item,'title'|'description'|'start_time'|'end_time'>)=>JSON.stringify([item.title,item.description,item.start_time,item.end_time]);
const sessionMustDos=(session:Session):MustDo[]=>session.mustDos??parsePriorities(session.priorities).map(title=>({title,duration_minutes:15}));
function validMustDoTitle(title:string){const value=title.trim();return Array.from(value).length>=1&&Array.from(value).length<=120&&!/\p{Cc}/u.test(value)&&titleKey(value)!=='';}
function GroupEditor({group,uid,busy,onSave}:{group:Group;uid:string;busy:boolean;onSave:(draft:Group,revision:number,overwrite:boolean)=>Promise<Group|null>}){
  const [state,dispatch]=useReducer(editorReducer,{base:group,draft:group,dirty:false});
  const {base,draft,dirty}=state;
  const [validation,setValidation]=useState('');
  const [regenerating,setRegenerating]=useState(false);
  useEffect(()=>{dispatch({type:'receive',group});},[group]);
  useEffect(()=>{if(!dirty)return;const before=(event:BeforeUnloadEvent)=>event.preventDefault();window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[dirty]);
  const conflict=group.revision>base.revision;
  function edit(change:(value:Group)=>Group){dispatch({type:'edit',edit:change});setValidation('');}
  function itemEdit(id:string,change:Partial<Item>){edit(value=>{
    const original=value.session.items.find(item=>item.id===id);
    const nextTitle=change.title;
    const session={...value.session,items:value.session.items.map(item=>item.id===id?{...item,...change}:item)};
    if(typeof nextTitle==='string'&&original){
      const mustDos=sessionMustDos(value.session).map(item=>titleKey(item.title)===titleKey(original.title)?{...item,title:nextTitle}:item);
      session.mustDos=mustDos;session.priorities=mustDos.map(item=>item.title).join('\n');
    }
    return {...value,session};
  });}
  const items=draft.session.items;
  const mustDos=sessionMustDos(draft.session);
  const mustDoKeys=new Set<string>();
  const mustDosValid=mustDos.length<=4&&mustDos.every(item=>{
    const key=titleKey(item.title);
    const valid=validMustDoTitle(item.title)&&!mustDoKeys.has(key)&&Number.isInteger(item.duration_minutes)&&item.duration_minutes>=1&&item.duration_minutes<=480;
    mustDoKeys.add(key);
    return valid;
  });
  const blockMinutes=timeToMinutes(draft.session.end)-timeToMinutes(draft.session.start);
  const mustDosFit=mustDos.reduce((sum,item)=>sum+(Number.isInteger(item.duration_minutes)?item.duration_minutes:0),0)<=blockMinutes;
  const isRequired=(item:Item)=>mustDos.some(required=>titleKey(required.title)===titleKey(item.title));
  function updateMustDos(next:MustDo[]){edit(value=>({...value,session:{...value.session,mustDos:next,priorities:next.map(item=>item.title).join('\n')}}));}
  function canMove(index:number,direction:-1|1){
    const current=items[index],neighbor=items[index+direction];
    return Boolean(current&&neighbor&&!current.locked&&current.status==='pending'&&!neighbor.locked&&neighbor.status==='pending');
  }
  function canRemove(index:number){
    const current=items[index];
    if(!current||current.locked||current.status!=='pending')return false;
    return [items[index-1],items[index+1]].some(item=>item&&!item.locked&&item.status==='pending');
  }
  const canAdd=items.some(item=>!item.locked&&item.status==='pending'&&!isRequired(item)&&itemDuration(item)>15);
  function addActivity(){
    const candidate=[...items].map((item,index)=>({item,index})).filter(({item})=>!item.locked&&item.status==='pending'&&!isRequired(item)&&itemDuration(item)>15).sort((a,b)=>itemDuration(b.item)-itemDuration(a.item))[0];
    if(!candidate){setValidation('Unlock or shorten an unfinished activity before adding another activity.');return;}
    const original=candidate.item;
    const splitAt=minutesToTime(timeToMinutes(original.end_time)-15);
    const added:Item={id:crypto.randomUUID(),title:'New activity',description:'Add details for this shared activity.',start_time:splitAt,end_time:original.end_time,locked:false,status:'pending'};
    edit(value=>{
      const current=value.session.items.find(item=>item.id===original.id);
      if(!current)return value;
      const next=value.session.items.map(item=>item.id===original.id?{...item,end_time:splitAt}:item);
      next.splice(candidate.index+1,0,added);
      return {...value,session:{...value.session,items:next}};
    });
  }
  function removeActivity(index:number){
    const removed=items[index],neighborIndex=items[index-1]?.status==='pending'&&!items[index-1]?.locked?index-1:items[index+1]?.status==='pending'&&!items[index+1]?.locked?index+1:-1;
    if(!removed||neighborIndex<0)return;
    const neighbor=items[neighborIndex],duration=itemDuration(removed);
    edit(value=>{
      const nextItems=value.session.items.filter(item=>item.id!==removed.id).map(item=>item.id===neighbor.id
        ? neighborIndex<index?{...item,end_time:removed.end_time}:{...item,start_time:removed.start_time}
        : item);
      let nextMustDos=sessionMustDos(value.session).filter(item=>titleKey(item.title)!==titleKey(removed.title));
      nextMustDos=nextMustDos.map(item=>titleKey(item.title)===titleKey(neighbor.title)?{...item,duration_minutes:item.duration_minutes+duration}:item);
      const assignments=Object.fromEntries(Object.entries(value.assignments).filter(([id])=>id!==removed.id));
      return {...value,assignments,session:{...value.session,items:nextItems,mustDos:nextMustDos,priorities:nextMustDos.map(item=>item.title).join('\n')}};
    });
  }
  function moveActivity(index:number,direction:-1|1){
    if(!canMove(index,direction))return;
    edit(value=>{
      const from=index,to=index+direction,next=[...value.session.items];
      const durations=new Map(next.map(item=>[item.id,itemDuration(item)]));
      [next[from],next[to]]=[next[to],next[from]];
      const firstIndex=Math.min(from,to),first=next[firstIndex],second=next[firstIndex+1];
      const cursor=timeToMinutes(value.session.items[firstIndex].start_time);
      const firstEnd=cursor+(durations.get(first.id)??0);
      next[firstIndex]={...first,start_time:minutesToTime(cursor),end_time:minutesToTime(firstEnd)};
      next[firstIndex+1]={...second,start_time:minutesToTime(firstEnd),end_time:minutesToTime(firstEnd+(durations.get(second.id)??0))};
      return {...value,session:{...value.session,items:next}};
    });
  }
  async function regenerate(){
    if(regenerating||!mustDosValid||!mustDosFit){
      if(!mustDosValid)setValidation('Add up to four valid must-dos with unique titles and durations from 1 to 480 minutes.');
      else if(!mustDosFit)setValidation('Your must-dos need more time than this group schedule.');
      return;
    }
    const session=draft.session;
    const fixed=session.items.filter(item=>item.locked||item.status==='done');
    const lockedActivities=fixed.map(({title,description,start_time,end_time})=>({title,description,start_time,end_time}));
    const previousTitles=session.items.filter(item=>!fixed.includes(item)).map(item=>item.title);
    for(const required of mustDos){
      const retained=fixed.find(item=>titleKey(item.title)===titleKey(required.title));
      if(retained&&itemDuration(retained)!==required.duration_minutes){setValidation(`The fixed duration for “${required.title}” differs from its must-do duration. Unlock it or adjust the duration.`);return;}
    }
    setRegenerating(true);
    setValidation('');
    try{
      const result=session.source==='ai'
        ? await generatePlan({startTime:session.start,endTime:session.end,lockedActivities,excludedTitles:session.excludedTitles??[],previousTitles,mode:'ai',dayType:session.mode,preferences:{energy:session.energy,budget:session.budget,place:session.place??'anywhere',must_dos:mustDos}})
        : {activities:generateLocalPlan({mode:session.mode,startTime:session.start,endTime:session.end,seed:Date.now(),lockedActivities,excludedTitles:session.excludedTitles??[],previousTitles,mustDos,budget:session.budget,energy:session.energy,place:session.place??'anywhere'}),source:'demo' as const};
      const preserved=new Map(fixed.map(item=>[activityKey(item),item]));
      const nextItems:Item[]=result.activities.map(activity=>preserved.get(activityKey(activity))??{...activity,id:crypto.randomUUID(),locked:false,status:'pending'});
      const ids=new Set(nextItems.map(item=>item.id));
      edit(value=>({...value,assignments:Object.fromEntries(Object.entries(value.assignments).filter(([id])=>ids.has(id))),session:{...value.session,items:nextItems,mustDos,priorities:mustDos.map(item=>item.title).join('\n'),source:result.source==='ai'?'ai':'curated',updatedAt:Date.now()}}));
    }catch(cause){setValidation(message(cause));}
    finally{setRegenerating(false);}
  }
  async function save(overwrite=false){
    let cursor=timeToMinutes(draft.session.start);
    if(!draft.name.trim()||items.length<1||items.length>64||items.some(item=>{const start=timeToMinutes(item.start_time),end=timeToMinutes(item.end_time);const bad=!item.title.trim()||!item.description.trim()||!Number.isFinite(start)||!Number.isFinite(end)||start!==cursor||end<=start;cursor=end;return bad;})||cursor!==timeToMinutes(draft.session.end)){setValidation('Give every activity a title and details. Times must run continuously from the first start to the last end, with no gaps or overlaps.');return;}
    if(!mustDosValid){setValidation('Add up to four valid must-dos with unique titles and durations from 1 to 480 minutes.');return;}
    if(!mustDosFit){setValidation('Your must-dos need more time than this group schedule.');return;}
    const result=await onSave(draft,base.revision,overwrite);if(result){dispatch({type:'saved',group:result});setValidation('');}
  }
  const members=group.members??[];
  return <section className="group-card group-editor" aria-label="Shared schedule">
    <div className="group-editor-heading"><div><p className="eyebrow">YOUR SHARED SCHEDULE</p><h2>{group.name}</h2><p>{members.length} {members.length===1?'person':'people'} · {formatTime(draft.session.start)} – {formatTime(draft.session.end)}</p></div><span className={'group-save-state'+(dirty?' dirty':'')} role="status">{busy?'Working…':regenerating?'Regenerating…':dirty?'Unsaved changes':'Up to date'}</span></div>
    <div className="group-members" aria-label="Group members">{members.map(member=><span key={member.user_id}>{member.display_name}{member.user_id===uid?' (you)':''}{member.user_id===group.owner_id?' · owner':''}</span>)}</div>
    {conflict&&dirty&&<div className="group-conflict" role="alert"><strong>Someone updated this schedule.</strong><p>Your draft is still here. Load the latest schedule to discard your draft, or intentionally save your version over the latest. Another change during saving will still be caught.</p><div className="group-actions"><button className="button light" disabled={busy||regenerating} type="button" onClick={()=>{dispatch({type:'reload',group});setValidation('');}}>Discard draft and load latest</button><button className="button light" disabled={busy||regenerating} type="button" onClick={()=>void save(true)}>Save my version over latest</button></div></div>}
    <form onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={busy||regenerating}>
        <label>Shared group name<input required maxLength={120} value={draft.name} onChange={event=>edit(value=>({...value,name:event.target.value}))}/></label>
        <div className="group-planning-controls">
          <div className="group-plan-heading"><div><h3>Must-dos</h3><p>Required activities are included when you regenerate.</p></div><button className="group-text-button" type="button" disabled={mustDos.length>=4} onClick={()=>updateMustDos([...mustDos,{title:'',duration_minutes:15}])}>+ Add a must-do</button></div>
          {mustDos.map((item,index)=><div className="group-must-do" key={index}>
            <label>Must-do {index+1}<input aria-label={`Must-do ${index+1}`} maxLength={120} value={item.title} onChange={event=>updateMustDos(mustDos.map((current,currentIndex)=>currentIndex===index?{...current,title:event.target.value}:current))}/></label>
            <label>Minutes<input aria-label={`Duration for must-do ${index+1} in minutes`} type="number" min={1} max={480} step={1} value={Number.isFinite(item.duration_minutes)?item.duration_minutes:''} onChange={event=>updateMustDos(mustDos.map((current,currentIndex)=>currentIndex===index?{...current,duration_minutes:event.target.value===''?Number.NaN:Number(event.target.value)}:current))}/></label>
            <button type="button" className="group-text-button" aria-label={`Remove must-do ${index+1}`} onClick={()=>updateMustDos(mustDos.filter((_,currentIndex)=>currentIndex!==index))}>Remove</button>
          </div>)}
          {!mustDosValid&&<p className="group-validation">Add up to four must-dos with unique titles and durations from 1 to 480 minutes.</p>}
          {mustDosValid&&!mustDosFit&&<p className="group-validation">Your must-dos need more time than this group schedule.</p>}
          <div className="group-planning-actions"><button className="button light" type="button" disabled={!canAdd||items.length>=64} onClick={addActivity}>+ Add activity</button><button className="button light" type="button" disabled={!mustDosValid||!mustDosFit||regenerating} onClick={()=>void regenerate()}>{regenerating?'Regenerating…':'Regenerate unlocked'}</button></div>
          <p className="group-time-hint">Locked and completed activities stay in place when you regenerate.</p>
        </div>
        <p className="group-time-hint">Edit each activity’s times below. The schedule must stay continuous; the first and last time set the group’s window (15 minutes to 8 hours).</p>
        <div className="group-blocks">{items.map((item,index)=><article className="group-block" key={item.id}>
          <div className="group-block-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</div>
          <div className="group-block-fields">
            <label>Activity {index+1}<input required maxLength={120} value={item.title} onChange={event=>itemEdit(item.id,{title:event.target.value})}/></label>
            <label>Details for activity {index+1}<textarea aria-label={`Details for activity ${index+1}`} required maxLength={2000} rows={2} value={item.description} onChange={event=>itemEdit(item.id,{description:event.target.value})}/></label>
            <div className="group-block-controls">
              <label>Start for activity {index+1}<input type="time" required value={item.start_time} onChange={event=>edit(value=>({...value,session:{...value.session,...(index===0?{start:event.target.value}:{}),items:value.session.items.map(other=>other.id===item.id?{...other,start_time:event.target.value}:other)}}))}/></label>
              <label>End for activity {index+1}<input type="time" required value={item.end_time} onChange={event=>edit(value=>({...value,session:{...value.session,...(index===value.session.items.length-1?{end:event.target.value}:{}),items:value.session.items.map(other=>other.id===item.id?{...other,end_time:event.target.value}:other)}}))}/></label>
              <label>Status for activity {index+1}<select aria-label={`Status for activity ${index+1}`} value={item.status} onChange={event=>itemEdit(item.id,{status:event.target.value as Item['status']})}><option value="pending">To do</option><option value="done">Done</option><option value="skipped">Skipped</option></select></label>
            </div>
            <div className="group-planning-actions">
              <button className="group-text-button" type="button" aria-label={`Move activity ${index+1} up`} disabled={!canMove(index,-1)} onClick={()=>moveActivity(index,-1)}>Move up</button>
              <button className="group-text-button" type="button" aria-label={`Move activity ${index+1} down`} disabled={!canMove(index,1)} onClick={()=>moveActivity(index,1)}>Move down</button>
              <button className="group-text-button" type="button" aria-label={`${item.locked?'Unlock':'Lock'} activity ${index+1}`} onClick={()=>itemEdit(item.id,{locked:!item.locked})}>{item.locked?'Unlock':'Lock'}</button>
              <button className="group-text-button" type="button" aria-label={`Remove activity ${index+1}`} disabled={!canRemove(index)} onClick={()=>removeActivity(index)}>Remove</button>
            </div>
            <fieldset className="group-assignees"><legend>Who’s joining activity {index+1}?</legend>{members.map(member=><label key={member.user_id}><input type="checkbox" checked={(draft.assignments[item.id]??[]).includes(member.user_id)} onChange={event=>edit(value=>{const ids=value.assignments[item.id]??[];return {...value,assignments:{...value.assignments,[item.id]:event.target.checked?[...ids,member.user_id]:ids.filter(id=>id!==member.user_id)}};})}/>{member.display_name}{member.user_id===uid?' (you)':''}</label>)}{(draft.assignments[item.id]??[]).some(id=>!members.some(member=>member.user_id===id))&&<p>A previously assigned member has left. Clear assignments and choose current members before saving.</p>}<button className="group-text-button" type="button" onClick={()=>edit(value=>({...value,assignments:{...value.assignments,[item.id]:[]}}))}>Clear assignments for activity {index+1}</button></fieldset>
          </div>
        </article>)}</div>
      </fieldset>
      {validation&&<p role="alert" className="group-validation">{validation}</p>}
      <div className="group-save-bar"><p>{dirty?'Your draft stays here while this page is open. Save to share your changes.':'Everyone in this group can edit. Changes refresh every 8 seconds.'}</p><button className="button dark" type="submit" disabled={busy||regenerating||!dirty||conflict}>{busy?'Saving…':'Save shared schedule'}</button></div>
    </form>
  </section>;
}

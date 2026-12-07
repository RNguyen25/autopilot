import { expect, test, type Page } from '@playwright/test';
import type { Group, GroupResult, GroupSummary } from '../src/lib/group-api';
import { groupSummary } from '../src/lib/group-api';
import type { SocialProfile } from '../src/lib/social-api';
import { activityAlternatives } from '../src/lib/local-planner';
const authURL=process.env.NEXT_PUBLIC_SUPABASE_URL;
test.skip(!process.env.E2E_AUTH||!authURL,'Build with the documented mocked Supabase configuration for group scenarios.');
const userA='11111111-1111-4111-8111-111111111111',userB='22222222-2222-4222-8222-222222222222';
const API=`http://127.0.0.1:${process.env.E2E_API_PORT??'8080'}`;
const headers={'access-control-allow-origin':`http://127.0.0.1:${process.env.E2E_WEB_PORT??'3003'}`,'access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version','content-type':'application/json'};
function backend(){
 const profiles=new Map<string,SocialProfile>([[userA,{user_id:userA,handle:'alex',display_name:'Alex'}],[userB,{user_id:userB,handle:'blair',display_name:'Blair'}]]);
 const groups=new Map<string,Group>();const invites=new Map<string,string>();let failSave=false;let held:Promise<void>|null=null;let entered:(()=>void)|null=null;let count=0;
 const requests:{method:string;owner:string;path:string}[]=[];
 async function install(page:Page){
  await page.route(`${authURL}/auth/v1/**`,route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(route.request().url().includes('/logout'))return route.fulfill({status:204,headers});
   if(route.request().url().includes('/signup')||route.request().url().includes('/recover'))return route.fulfill({headers,body:JSON.stringify({user:{id:userA},session:null})});
   const body=route.request().postDataJSON();const uid=body?.email?.startsWith('b@')?userB:userA;const user={id:uid,email:body?.email??'a@example.com',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
   const access_token=[Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),Buffer.from(JSON.stringify({sub:uid,email:user.email,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url'),'mock-signature'].join('.');
   return route.fulfill({headers,body:JSON.stringify({access_token,refresh_token:'mock-refresh',expires_in:3600,token_type:'bearer',user})});
  });
  await page.route(`${API}/health`,route=>route.fulfill({headers,body:JSON.stringify({status:'ok',source:'demo',ai_available:false})}));
  await page.route(`${API}/me**`,route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   const token=route.request().headers().authorization?.split(' ')[1];const uid=token?JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).sub:userA;
   return route.fulfill({headers,body:JSON.stringify({profile:{user_id:uid,display_name:'',preferences:{day_type:'social',energy:'low',budget:'free',place:'anywhere',must_dos:[]},personalization_enabled:true,revision:1,updated_at:new Date().toISOString(),learning_reset_at:null},personalization:{favorite_titles:[],avoided_titles:[],feedback_notes:[],preferred_day_type:null,feedback_count:0}})});
  });
  await page.route(`${API}/saved-plans**`,route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(route.request().method()==='GET')return route.fulfill({headers,body:'{"plans":[]}'});
   const body=route.request().postDataJSON();return route.fulfill({headers,body:JSON.stringify({id:body.id,schema_version:1,session:body.session,revision:1,created_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
  });
  await page.route(`${API}/social/me`,route=>{
   const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const token=req.headers().authorization?.split(' ')[1];const uid=token?JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).sub:'';
   if(req.method()==='PUT'){
    const body=req.postDataJSON();
    if([...profiles.values()].some(profile=>profile.user_id!==uid&&profile.handle===body.handle))return route.fulfill({headers,status:409,body:JSON.stringify({error:'That handle is taken.'})});
    profiles.set(uid,{user_id:uid,handle:body.handle,display_name:body.display_name});
   }
   return route.fulfill({headers,body:JSON.stringify({profile:profiles.get(uid)??null})});
  });
  await page.route(`${API}/groups**`,async route=>{
   const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const token=req.headers().authorization?.split(' ')[1];const owner=token?JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).sub:'';const path=new URL(req.url()).pathname;requests.push({method:req.method(),owner,path});
   const parts=path.split('/');const id=parts[2];const action=parts[3];const body=req.method()==='GET'?null:req.postDataJSON();
   const send=(value:unknown,status=200)=>route.fulfill({headers,status,body:JSON.stringify(value)});
   if(!owner)return send({error:'Sign in required'},401);
   if(path==='/groups'&&req.method()==='GET')return send({groups:[...groups.values()].filter(g=>g.members?.some(m=>m.user_id===owner)).map(groupSummary)} satisfies {groups:GroupSummary[]});
   if(path==='/groups'&&req.method()==='POST'){
    const now=new Date().toISOString();const gid=`77777777-7777-4777-8777-${String(++count).padStart(12,'0')}`;
    const group:Group={id:gid,owner_id:owner,name:body.name,session:body.session,assignments:{},revision:1,created_at:now,updated_at:now,members:[{user_id:owner,display_name:body.display_name}]};groups.set(gid,group);const secret='a'.repeat(42)+String(count);invites.set(secret,gid);return send({group,invite_token:secret,expires_at:new Date(Date.now()+7*86400000).toISOString()} satisfies GroupResult,201);
   }
   if(path==='/groups/join'){
    const group=groups.get(invites.get(body.invite_token)??'');if(!group)return send({error:'Invitation expired or revoked'},404);
    if(!group.members!.some(m=>m.user_id===owner))group.members!.push({user_id:owner,display_name:body.display_name});return send({group,invite_token:'',expires_at:null});
   }
   const group=groups.get(id);if(!group||!group.members!.some(m=>m.user_id===owner))return send({error:'Group unavailable'},404);
   if(req.method()==='GET')return send(group);
   if(req.method()==='PUT'){
    entered?.();if(held)await held;
    if(failSave)return route.abort('failed');
    if(body.expected_revision!==group.revision)return send({error:'Revision conflict'},409);
    Object.assign(group,{name:body.name,session:body.session,assignments:body.assignments,revision:group.revision+1});return send({group,invite_token:'',expires_at:null}).catch(()=>{});
   }
   if(action==='invite'){
    if(owner!==group.owner_id)return send({error:'Owner required'},403);
    for(const [secret,gid]of invites)if(gid===id)invites.delete(secret);
    const secret=body.revoke?'':'r'.repeat(42)+String(++count);if(secret)invites.set(secret,id);return send({group,invite_token:secret,expires_at:secret?new Date(Date.now()+7*86400000).toISOString():null});
   }
   if(action==='leave'){group.members=group.members!.filter(member=>member.user_id!==owner);for(const block of Object.keys(group.assignments))group.assignments[block]=group.assignments[block].filter(uid=>uid!==owner);group.revision++;return send({group:null,invite_token:'',expires_at:null});}
   if(req.method()==='DELETE'){if(owner!==group.owner_id)return send({error:'Owner required'},403);groups.delete(id);return send({group:null,invite_token:'',expires_at:null});}
   return send({error:'Unknown route'},404);
  });
 }
 return {groups,profiles,requests,install,fail:(value:boolean)=>{failSave=value;},hold:()=>{let release!:()=>void;held=new Promise<void>(resolve=>{release=resolve;});const started=new Promise<void>(resolve=>{entered=resolve;});return{started,release:()=>{held=null;release();}};}};
}
async function login(page:Page,email='a@example.com'){
 await page.getByRole('button',{name:'Account / sign in'}).waitFor();if(!await page.getByLabel('Email',{exact:true}).isVisible())await page.getByRole('button',{name:'Account / sign in'}).click();await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill('test-password');await page.getByRole('button',{name:'Sign in',exact:true}).last().click();await expect(page.getByText('Signed in as '+email,{exact:true})).toBeVisible();
}
async function create(page:Page){await page.getByLabel('Group name',{exact:true}).fill('Saturday together');await page.getByRole('button',{name:'Create group',exact:true}).click();await expect(page.getByRole('region',{name:'Shared schedule'})).toBeVisible();}

test('signed-out Groups action opens sign in on the same page and stays in Groups after login',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');
 await page.getByRole('button',{name:'Sign in to use Groups',exact:true}).click();
 await expect(page).toHaveURL(/\/groups$/);await expect(page.getByLabel('Email',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Make a personal plan',exact:true})).toHaveCount(0);
 await login(page);await expect(page.getByLabel('Group name',{exact:true})).toBeVisible();await expect(page).toHaveURL(/\/groups$/);
});

test('group setup uses day cards and a single duration picker, with consistent status controls',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);
 await page.getByLabel('Group name',{exact:true}).fill('A relaxed afternoon');
 await page.getByRole('button',{name:/Lazy day Chill and relax/}).click();
 await expect(page.getByRole('button',{name:/Lazy day Chill and relax/})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.group-mode-description')).toContainText('low-pressure');
 await page.getByRole('button',{name:'90 min',exact:true}).click();await expect(page.getByLabel('Custom length',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Custom',exact:true}).click();await page.getByLabel('Custom length',{exact:true}).fill('75');
 await expect(page.getByLabel('Until',{exact:true})).toHaveValue('03:15');
 await page.getByRole('button',{name:'90 min',exact:true}).click();await expect(page.getByLabel('Custom length',{exact:true})).toHaveCount(0);
 await page.screenshot({path:test.info().outputPath('group-creation-desktop.png'),fullPage:true});
 await page.getByRole('button',{name:'Create group',exact:true}).click();await expect(page.getByRole('region',{name:'Shared schedule'})).toBeVisible();
 expect([...api.groups.values()][0].session).toMatchObject({mode:'lazy',start:'14:00',end:'15:30'});
 await expect(page.locator('.group-editor select')).toHaveCount(0);
 await page.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true}).click();
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 expect([...api.groups.values()][0].session.items[0].status).toBe('done');
 await page.setViewportSize({width:390,height:844});await page.locator('.group-block').first().scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('group-editor-mobile.png'),fullPage:false});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('two accounts join a copied invitation and edit a shared schedule, assignments and statuses on mobile',async({browser,baseURL})=>{
 const api=backend();const a=await browser.newContext({baseURL,permissions:['clipboard-read','clipboard-write']});const b=await browser.newContext({baseURL,viewport:{width:390,height:844}});a.setDefaultTimeout(5000);b.setDefaultTimeout(5000);
 try{
  const first=await a.newPage();const second=await b.newPage();await api.install(first);await api.install(second);
  await first.goto('/groups');await login(first);await create(first);await first.getByRole('button',{name:'Copy invitation',exact:true}).click();const link=await first.evaluate(()=>navigator.clipboard.readText());expect(link).toContain('/groups#invite=');
  await second.goto(link);await expect(second.getByRole('heading',{name:'You have a group invitation.'})).toBeVisible();expect(api.groups.values().next().value?.members).toHaveLength(1);await login(second,'b@example.com');await second.getByRole('button',{name:'Join group',exact:true}).click();await expect(second.locator('.group-members')).toContainText('Alex');await expect(second.locator('.group-members')).toContainText('Blair (you)');
  await second.bringToFront();await second.getByLabel('Activity 1',{exact:true}).fill('Walk by the river');await second.getByLabel('Details for activity 1',{exact:true}).fill('Meet by the old bridge.');await second.locator('.group-assignees').first().getByLabel('Alex',{exact:true}).check();await second.locator('.group-assignees').first().getByLabel('Blair (you)',{exact:true}).check();await second.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true}).click();await second.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(second.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
  await first.bringToFront();await first.getByRole('button',{name:'Refresh schedule',exact:true}).click();await expect(first.getByLabel('Activity 1',{exact:true})).toHaveValue('Walk by the river');await expect(first.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true})).toHaveAttribute('aria-pressed','true');await expect(first.locator('.group-assignees').first().getByLabel('Blair',{exact:true})).toBeChecked();
  await second.bringToFront();await second.locator('.group-assignees').first().getByRole('button',{name:'Clear assignments for activity 1',exact:true}).click();await second.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(second.locator('.group-assignees').first().getByLabel('Alex',{exact:true})).not.toBeChecked();
  await second.screenshot({path:test.info().outputPath('mobile-shared-schedule.png'),fullPage:false});expect(await second.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await first.bringToFront();await first.getByRole('button',{name:'Create new invitation',exact:true}).click();await expect(first.getByRole('button',{name:'Copy invitation',exact:true})).toBeVisible();await expect(first.getByRole('button',{name:'Copied!',exact:true})).toHaveCount(0);
 }finally{await Promise.all([a.close(),b.close()]);}
});

test('dirty concurrent edits survive polling, stale-save conflict and network failure with explicit choices',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 await page.getByLabel('Activity 1',{exact:true}).fill('My retained draft');const group=[...api.groups.values()][0];group.revision++;group.session.items[0].title='Someone else’s edit';
 await page.getByRole('button',{name:'Refresh schedule',exact:true}).click();await expect(page.getByText('Someone updated this schedule.',{exact:true})).toBeVisible();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('My retained draft');await page.getByRole('button',{name:'Save my version over latest',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();expect(group.session.items[0].title).toBe('My retained draft');
 await page.getByLabel('Activity 1',{exact:true}).fill('A draft before a stale save');group.revision++;group.session.items[0].title='The newest server edit';await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByRole('button',{name:'Discard draft and load latest',exact:true})).toBeVisible();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('A draft before a stale save');await page.getByRole('button',{name:'Discard draft and load latest',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('The newest server edit');
 api.fail(true);await page.getByLabel('Activity 1',{exact:true}).fill('Keep this while offline');await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.locator('.group-error[role=alert]')).toContainText('could not be reached');await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('Keep this while offline');api.fail(false);await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();expect(group.session.items[0].title).toBe('Keep this while offline');
});

test('guest invitation survives account confirmation navigation and membership requires explicit join',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups#invite='+('z'.repeat(43)));await expect(page.getByRole('heading',{name:'You have a group invitation.'})).toBeVisible();expect(api.requests).toHaveLength(0);
 await page.getByRole('button',{name:'Account / sign in'}).click();await page.getByRole('button',{name:'Create account',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('a@example.com');await page.getByLabel('Password',{exact:true}).fill('test-password');await page.getByRole('button',{name:'Create account',exact:true}).last().click();await expect(page.getByText(/Check your email to confirm/)).toBeVisible();
 await page.goto('/plan');await page.getByRole('link',{name:'Groups',exact:true}).click();await expect(page.getByRole('heading',{name:'You have a group invitation.'})).toBeVisible();await login(page);await expect(page.getByRole('button',{name:'Join group',exact:true})).toBeEnabled();expect(api.requests.some(r=>r.path==='/groups/join')).toBe(false);await page.getByRole('button',{name:'Join group',exact:true}).click();await expect(page.locator('.group-error[role=alert]')).toContainText('Invitation expired or revoked');
});

test('signout aborts pending group save and the next identity sees no group draft',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);await page.getByLabel('Activity 1',{exact:true}).fill('Private account A draft');const hold=api.hold();await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await hold.started;await page.getByRole('button',{name:'Sign out',exact:true}).click();hold.release();await expect(page.getByRole('region',{name:'Shared schedule'})).toHaveCount(0);await login(page,'b@example.com');await expect(page.locator('.group-empty')).toBeVisible();await expect(page.locator('input[value="Private account A draft"]')).toHaveCount(0);
});

test('planner makes an independent group copy and saved groups reopen after reload',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/plan');await login(page);await page.getByLabel('From',{exact:true}).fill('14:00');await page.getByLabel('Until',{exact:true}).fill('15:00');await page.getByRole('button',{name:'Make my plan',exact:true}).click();await page.getByRole('button',{name:'Make a group from this plan',exact:false}).click();await expect(page.getByRole('heading',{name:'Bring your plan along.'})).toBeVisible();await page.getByRole('button',{name:'Create group',exact:true}).click();await expect(page.getByRole('region',{name:'Shared schedule'})).toBeVisible();const group=[...api.groups.values()][0];expect(group.session.phase).toBe('review');expect(group.session.feedback).toBeUndefined();expect(group.session.timerStartedAt).toBeUndefined();await page.reload();await expect(page.getByRole('button',{name:/Our social/})).toBeVisible();await page.getByRole('button',{name:/Our social/}).click();await expect(page.getByRole('region',{name:'Shared schedule'})).toBeVisible();
});

test('AI group plans regenerate open activities with AI, keep locked work and can switch to curated ideas',async({page})=>{
 const api=backend();await api.install(page);
 type Planned={title:string;description:string;start_time:string;end_time:string};const requests:{mode:string;day_type:string;locked_activities:Planned[]}[]=[];
 await page.route(`${API}/health`,route=>route.fulfill({headers,body:JSON.stringify({status:'ok',source:'ai',ai_available:true,client_ai_keys:false})}));
 await page.route(`${API}/plans/generate`,route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const body=route.request().postDataJSON();requests.push(body);const round=requests.length;
  const slots=[['14:00','14:20'],['14:20','14:40'],['14:40','15:00']];
  const activities=slots.map(([start,end],index)=>body.locked_activities.find((item:Planned)=>item.start_time===start)??{title:`Round ${round} idea ${index+1}`,description:'An AI idea for the group.',start_time:start,end_time:end});
  return route.fulfill({headers,body:JSON.stringify({activities,source:'ai'})});
 });
 await page.goto('/plan');await login(page);await page.getByLabel('From',{exact:true}).fill('14:00');await page.getByLabel('Until',{exact:true}).fill('15:00');
 const aiButton=page.getByRole('button',{name:/AI ideas/});await expect(aiButton).toBeEnabled();await aiButton.click();
 await page.getByRole('button',{name:'Make my plan',exact:true}).click();await page.getByRole('button',{name:'Make a group from this plan',exact:false}).click();
 await page.getByRole('button',{name:'Create group',exact:true}).click();await expect(page.getByRole('region',{name:'Shared schedule'})).toBeVisible();
 await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue('Round 1 idea 2');
 await page.getByRole('button',{name:'Lock activity 1',exact:true}).click();await page.getByRole('button',{name:'Regenerate open activities with AI',exact:true}).click();
 await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue('Round 2 idea 2');await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('Round 1 idea 1');
 expect(requests[1].mode).toBe('ai');expect(requests[1].locked_activities).toEqual([{title:'Round 1 idea 1',description:'An AI idea for the group.',start_time:'14:00',end_time:'14:20'}]);
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 expect([...api.groups.values()][0].session.source).toBe('ai');
 await page.getByRole('button',{name:'Use curated ideas instead',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('Round 1 idea 1');
 await expect(page.getByRole('button',{name:'Regenerate open activities',exact:true})).toBeVisible();expect(requests).toHaveLength(2);
});

test('profile setup keeps the invitation through retries and reload, then joins with the handle fallback',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 const group=[...api.groups.values()][0], invite=await page.getByLabel('Invitation link',{exact:true}).inputValue();
 await page.getByRole('button',{name:'Sign out',exact:true}).click();api.profiles.delete(userB);
 await page.goto(invite);await login(page,'b@example.com');
 await expect(page.getByRole('heading',{name:'Create your social profile',exact:true})).toBeVisible();
 expect(group.members).toHaveLength(1);expect(api.requests.some(r=>r.path==='/groups/join')).toBe(false);
 await page.reload();await expect(page.getByRole('heading',{name:'Create your social profile',exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'Handle',exact:true}).fill('alex');await page.getByRole('button',{name:'Claim handle'}).click();await expect(page.locator('.handle-form').getByRole('alert')).toContainText('That handle is taken.');
 await page.getByRole('textbox',{name:'Handle',exact:true}).fill('blair.handle');await page.getByRole('button',{name:'Claim handle'}).click();
 await expect(page.getByRole('button',{name:'Join group',exact:true})).toBeEnabled();await expect(page.locator('.group-invitation')).toContainText('You’ll join as blair.handle');
 expect(api.requests.some(r=>r.path==='/groups/join')).toBe(false);
 await page.getByRole('button',{name:'Join group',exact:true}).click();await expect(page.locator('.group-members')).toContainText('blair.handle (you)');
 expect(await page.evaluate(()=>sessionStorage.getItem('autopilot:pending-group-invite'))).toBeNull();
});

test('group controls add, reorder, remove, lock, regenerate and persist required tasks without touching completed work',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 await page.getByRole('button',{name:'Add activity',exact:true}).click();await page.getByLabel('New activity title',{exact:true}).fill('Bring snacks');await page.getByLabel('New activity details',{exact:true}).fill('Pack enough for everyone.');await page.getByLabel('Minutes for new activity',{exact:true}).fill('10');await page.getByRole('button',{name:'Insert activity',exact:true}).click();
 await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue('Bring snacks');
 await page.getByRole('button',{name:'Move activity 2 up',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue('Bring snacks');
 await page.getByRole('button',{name:'Remove activity 1',exact:true}).click();await expect(page.locator('.group-block')).toHaveCount(4);
 await page.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true}).click();await page.getByRole('button',{name:'Lock activity 2',exact:true}).click();
 const blocks=page.locator('.group-block');const first=await page.getByLabel('Activity 1',{exact:true}).inputValue();const locked=await page.getByLabel('Activity 2',{exact:true}).inputValue();
 await blocks.nth(0).getByLabel('Alex (you)',{exact:true}).check();await blocks.nth(1).getByLabel('Alex (you)',{exact:true}).check();
 await page.getByRole('button',{name:'Add must do',exact:true}).click();await page.getByLabel('Must do 1',{exact:true}).fill('Book tickets');await page.getByLabel('Minutes for must do 1',{exact:true}).fill('15');await page.getByRole('button',{name:'Apply must dos',exact:true}).click();
 await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue(first);await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue(locked);await expect(page.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('button',{name:'Unlock activity 2',exact:true})).toBeVisible();
 await expect(page.locator('input[value="Book tickets"]')).toHaveCount(2);
 await page.getByRole('button',{name:'Regenerate open activities',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue(first);await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue(locked);
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 const saved=structuredClone([...api.groups.values()][0]);expect(saved.session.mustDos).toEqual([{title:'Book tickets',duration_minutes:15}]);expect(saved.assignments[saved.session.items[0].id]).toEqual([userA]);expect(saved.assignments[saved.session.items[1].id]).toEqual([userA]);
 await page.reload();await page.getByRole('button',{name:/Saturday together/}).click();await expect(page.getByLabel('Must do 1',{exact:true})).toHaveValue('Book tickets');await expect(page.getByRole('group',{name:'Status for activity 1',exact:true}).getByRole('button',{name:'Done',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('button',{name:'Unlock activity 2',exact:true})).toBeVisible();
});

test('inserted activities save without overlaps and activity 3 assignments can be cleared',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 const original=structuredClone([...api.groups.values()][0]);const first=original.session.items[0];
 const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
 await page.getByRole('button',{name:'Add activity',exact:true}).click();
 await page.getByLabel('New activity title',{exact:true}).fill('A quick coffee');
 await page.getByLabel('New activity details',{exact:true}).fill('Meet at the cafe.');
 await page.getByLabel('Minutes for new activity',{exact:true}).fill(String(minutes(first.end_time)-minutes(first.start_time)));
 await page.getByRole('button',{name:'Insert activity',exact:true}).click();
 await expect(page.getByText('Choose fewer minutes than the activity you are taking time from.',{exact:true})).toBeVisible();
 await expect(page.locator('.group-block')).toHaveCount(original.session.items.length);
 await expect(page.getByLabel('New activity title',{exact:true})).toHaveValue('A quick coffee');
 await page.getByLabel('Minutes for new activity',{exact:true}).fill('5');
 await page.getByRole('button',{name:'Insert activity',exact:true}).click();
 await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue('A quick coffee');
 const third=page.locator('.group-assignees').nth(2);await third.getByLabel('Alex (you)',{exact:true}).check();
 const clear=page.getByRole('button',{name:'Clear assignments for activity 3',exact:true});await expect(clear).toHaveClass('button light');await clear.click();
 await expect(third.getByLabel('Alex (you)',{exact:true})).not.toBeChecked();
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 const saved=[...api.groups.values()][0];let cursor=saved.session.start;
 for(const item of saved.session.items){expect(item.start_time).toBe(cursor);expect(minutes(item.end_time)).toBeGreaterThan(minutes(item.start_time));cursor=item.end_time;}
 expect(cursor).toBe(saved.session.end);expect(saved.session.end).toBe(original.session.end);expect(saved.session.items.slice(2)).toEqual(original.session.items.slice(1));
 await page.reload();await page.getByRole('button',{name:/Saturday together/}).click();await expect(page.getByLabel('Activity 2',{exact:true})).toHaveValue('A quick coffee');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Edit activity 1',exact:true}).scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('group members choose start, end, 60 or 90 minutes and a custom duration, then reopen the saved times',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 await page.getByLabel('Group start time',{exact:true}).fill('06:45');await page.getByRole('button',{name:'Group start time AM',exact:true}).click();await page.getByLabel('Group end time',{exact:true}).fill('08:45');await page.getByRole('button',{name:'Group end time AM',exact:true}).click();await page.getByRole('button',{name:'Apply group times',exact:true}).click();await expect(page.getByLabel('Start for activity 1',{exact:true})).toHaveValue('06:45');
 await page.getByRole('button',{name:'60 min',exact:true}).click();await page.getByRole('button',{name:'Apply group times',exact:true}).click();await expect(page.getByLabel('Group end time',{exact:true})).toHaveValue('07:45');
 await page.getByRole('button',{name:'90 min',exact:true}).click();await page.getByRole('button',{name:'Apply group times',exact:true}).click();await expect(page.getByLabel('Group end time',{exact:true})).toHaveValue('08:15');
 await page.getByRole('button',{name:'Custom',exact:true}).click();await page.getByLabel('Custom length',{exact:true}).fill('77');await page.getByRole('button',{name:'Apply group times',exact:true}).click();await expect(page.getByLabel('Group end time',{exact:true})).toHaveValue('08:02');
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 expect([...api.groups.values()][0].session).toMatchObject({start:'06:45',end:'08:02'});
 await page.reload();await page.getByRole('button',{name:/Saturday together/}).click();await expect(page.getByLabel('Custom length',{exact:true})).toHaveValue('77');await expect(page.getByLabel('Group start time',{exact:true})).toHaveValue('06:45');
});

test('rapid group swaps cycle back and Edit and Lock remain usable without changing the rest of the plan',async({page})=>{
 const api=backend();await api.install(page);await page.goto('/groups');await login(page);await create(page);
 const before=structuredClone([...api.groups.values()][0]);const item=before.session.items[0];const count=activityAlternatives(before.session,item,before.session.items.slice(1).map(value=>value.title)).length;
 await page.getByRole('button',{name:'Swap activity 1',exact:true}).evaluate((button,count)=>{for(let i=0;i<count*20;i++)(button as HTMLButtonElement).click();},count);
 await expect(page.getByLabel('Activity 1',{exact:true})).toHaveValue(item.title);
 await page.getByRole('button',{name:'Lock activity 1',exact:true}).click();await expect(page.getByRole('button',{name:'Swap activity 1',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Unlock activity 1',exact:true}).click();await expect(page.getByRole('button',{name:'Swap activity 1',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Edit activity 1',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).toBeFocused();await page.getByLabel('Activity 1',{exact:true}).fill('Our own activity');await expect(page.getByRole('button',{name:'Swap activity 1',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Unlock activity 1',exact:true}).click();await page.getByRole('button',{name:'Swap activity 1',exact:true}).click();await expect(page.getByLabel('Activity 1',{exact:true})).not.toHaveValue('Our own activity');
 await page.getByRole('button',{name:'Save shared schedule',exact:true}).click();await expect(page.getByText('Shared schedule saved.',{exact:true})).toBeVisible();
 const after=[...api.groups.values()][0];expect(after.session.id).toBe(before.session.id);expect(after.session.items.slice(1)).toEqual(before.session.items.slice(1));expect(after.session.items[0].id).toBe(item.id);expect(after.session.items[0].start_time).toBe(item.start_time);expect(after.session.items[0].end_time).toBe(item.end_time);
});

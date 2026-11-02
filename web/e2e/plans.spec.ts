import { pauseImported, prepareGuestImport } from '../src/lib/import-snapshots';
import type { Session } from '../src/lib/product-types';
import { generateLocalPlan } from '../src/lib/local-planner';
import { fitRemaining } from '../src/lib/adaptive-plan';
import { expect, test, type Page } from '@playwright/test';
const WEB_PORT = process.env.E2E_WEB_PORT ?? '3003';
const API_PORT = process.env.E2E_API_PORT ?? '8080';
const headers = {'access-control-allow-origin':`http://127.0.0.1:${WEB_PORT}`,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type','content-type':'application/json'};
async function health(page:Page) { await page.route('**/health', route => route.fulfill({headers,body:JSON.stringify({status:'ok',source:'demo',ai_available:true})})); }
async function times(page:Page) { await page.getByText('Until',{exact:true}).waitFor(); await page.locator('input[type=time]').nth(0).fill('14:00'); await page.locator('input[type=time]').nth(1).fill('16:00'); }
async function plan(page:Page) { await page.goto('/plan'); await times(page); await page.getByRole('button',{name:'Make my plan'}).click(); await expect(page.getByRole('heading',{name:'Here’s your plan.'})).toBeVisible(); }
test('guest curated planning works without API and persists after reload',async({page}) => {
 await page.route('**/health',route => route.abort()); await plan(page); const title=await page.locator('.activity-card h3').first().textContent(); await page.reload(); await expect(page.locator('.activity-card h3').first()).toHaveText(title!);
});
test('editing preserves times and locks survive regeneration and swapping',async({page}) => {
 await plan(page); const rows=page.locator('.activity-row'); const start=await rows.first().locator('time').getAttribute('datetime'); await rows.first().getByRole('button',{name:'Edit'}).click(); await page.getByLabel('Activity',{exact:true}).fill('My chosen pause'); await page.getByRole('textbox',{name:'Details',exact:true}).fill('Read slowly.'); await page.getByRole('button',{name:'Save changes'}).click(); await page.getByRole('button',{name:'Regenerate unlocked'}).click(); await expect(rows.first().getByRole('heading')).toHaveText('My chosen pause'); await expect(rows.first().locator('time')).toHaveAttribute('datetime',start!); await rows.nth(1).getByRole('button',{name:'Swap'}).click(); await expect(rows.first().getByRole('heading')).toHaveText('My chosen pause');
});
test('all day types and preferences reach explicit AI requests; provider errors do not fall back',async({page}) => {
 await health(page); const requests:Record<string,unknown>[]=[]; await page.route('**/plans/generate',route => {if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers}); requests.push(route.request().postDataJSON()); return route.fulfill({status:502,headers,body:JSON.stringify({error:'Provider unavailable'})});}); await page.goto('/plan'); await times(page);await page.getByText('More preferences',{exact:false}).click();await page.getByRole('button',{name:'high',exact:true}).click();await page.getByRole('button',{name:'under $25',exact:true}).click();await page.getByRole('button',{name:'outside',exact:true}).click(); await page.getByRole('button',{name:'+ Add a must-do'}).click(); await page.getByLabel('Must-do 1',{exact:true}).fill('Read outside'); await page.getByLabel('Duration for must-do 1 in minutes').fill('25');
 for(const [name,day] of [['Lazy day','lazy'],['Goal grind','focus'],['Recovery','recovery'],['Social','social'],['Errand blitz','errands'],['Active recovery','active']]) {
  await page.getByRole('button',{name:new RegExp(name),exact:false}).filter({has:page.locator('.mode-top')}).click(); await page.getByRole('button',{name:/AI ideas/}).click(); await page.getByRole('button',{name:'Make my plan'}).click(); await expect(page.locator('.error[role=alert]')).toContainText('Provider unavailable'); expect(requests.at(-1)).toMatchObject({mode:'ai',day_type:day,preferences:{energy:'high',budget:'low',place:'outside',must_dos:[{title:'Read outside',duration_minutes:25}]}}); await expect(page.locator('.activity-row')).toHaveCount(0);
 }
});
test('must-do durations are exact and impossible plans explain the fit problem',async({page}) => {
 await page.goto('/plan');await times(page);await page.getByRole('button',{name:'+ Add a must-do'}).click();await page.getByLabel('Must-do 1',{exact:true}).fill('Call Sam');await page.getByLabel('Duration for must-do 1 in minutes').fill('80');await page.getByRole('button',{name:'+ Add a must-do'}).click();await page.getByLabel('Must-do 2',{exact:true}).fill('Read');await page.getByLabel('Duration for must-do 2 in minutes').fill('50');await expect(page.getByRole('button',{name:'Make my plan'})).toBeDisabled();await expect(page.locator('.must-do-note.invalid')).toContainText('need more time');await page.getByLabel('Duration for must-do 2 in minutes').fill('25');await page.getByRole('button',{name:'Make my plan'}).click();await expect(page.locator('.activity-card').filter({has:page.getByRole('heading',{name:'Call Sam',exact:true})})).toContainText('1 hr 20 min');await page.getByRole('button',{name:'Regenerate unlocked'}).click();await expect(page.locator('.activity-card').filter({has:page.getByRole('heading',{name:'Read',exact:true})})).toContainText('25 min');
});
test('timer focus controls, reset, check-in, history, and reset learning preserve plans',async({page}) => {
 await plan(page);await page.getByRole('button',{name:'Start this block'}).click();await page.getByRole('button',{name:'Open focus view'}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('button',{name:'Close focus view'}).click();await expect(page.getByRole('button',{name:'Resume timer'})).toBeVisible();await page.getByRole('button',{name:'Finish this block'}).click(); await page.locator('.completion-list input').first().check();await page.getByRole('button',{name:'Fit 5 out of 5'}).click();await page.getByRole('button',{name:'Energy 4 out of 5'}).click();await page.getByRole('button',{name:'Yes',exact:true}).click();await page.getByLabel('What would you change next time?').fill('More fresh air');await page.getByRole('button',{name:'Save check-in'}).click();await expect(page.getByText('Feedback saved')).toBeVisible();await page.getByText('Personalization on this device',{exact:true}).click();await expect(page.locator('.learning-panel')).toContainText('1 check-ins');await page.getByRole('button',{name:'Reset learning',exact:true}).click();await expect(page.locator('.learning-panel')).toContainText('0 check-ins');await page.getByRole('button',{name:'Your days'}).click();await expect(page.locator('.history-card')).toHaveCount(1);await page.locator('.history-card').click();await expect(page.getByText('Feedback saved')).toBeVisible();await page.getByRole('button',{name:'Reset',exact:true}).click();await expect(page.locator('.wellbeing-view').first()).toBeVisible();
});
test('check-in can be skipped and mobile layout remains usable',async({page}) => {
 await page.setViewportSize({width:390,height:844});await plan(page);await page.screenshot({path:test.info().outputPath('mobile-plan.png'),fullPage:true});await page.getByRole('button',{name:'Start this block'}).click();await page.getByRole('button',{name:'Finish this block'}).click();await page.getByRole('button',{name:'Skip check-in'}).click();await expect(page.getByRole('heading',{name:'How did it feel?'})).toHaveCount(0);expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('real local API generates a demo plan',async({request})=>{
 test.skip(!process.env.E2E_REAL_API,'Opt in with E2E_REAL_API=1 and Go installed.');
 const response=await request.post(`http://127.0.0.1:${API_PORT}/plans/generate`,{data:{start_time:'14:00',end_time:'16:00',locked_activities:[],excluded_titles:[],previous_titles:[],mode:'demo'}});expect(response.ok()).toBe(true);const result=await response.json();expect(result.source).toBe('demo');expect(result.activities[0].start_time).toBe('14:00');expect(result.activities.at(-1).end_time).toBe('16:00');
});
test('AI response timeout also covers a stalled response body',async({page})=>{
 await health(page);await page.route('**/plans/generate',route=>route.fulfill({headers,body:JSON.stringify({source:'ai',activities:[]})}));
 await page.addInitScript(()=>{const nativeTimeout=window.setTimeout.bind(window);window.setTimeout=((handler:TimerHandler,timeout?:number,...args:unknown[])=>nativeTimeout(handler,timeout===30000?100:timeout,...args)) as typeof window.setTimeout;const nativeFetch=window.fetch.bind(window);window.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{const response=await nativeFetch(input,init);const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;if(!url.endsWith('/plans/generate'))return response;return new Response(new ReadableStream({start(controller){const abort=()=>controller.error(new DOMException('aborted','AbortError'));if(init?.signal?.aborted)abort();else init?.signal?.addEventListener('abort',abort,{once:true});}}),{status:response.status,headers:{'content-type':'application/json'}});};});await page.goto('/plan');await times(page);await page.getByRole('button',{name:'AI ideas'}).click();await page.getByRole('button',{name:'Make my plan'}).click();await expect(page.locator('.error[role=alert]')).toContainText('too long');await expect(page.locator('.activity-row')).toHaveCount(0);
});

test('must-dos fit globally across locked gaps and learned hints never remove explicit choices',()=>{
 const fixed={title:'Locked pause',description:'Keep this time',start_time:'14:20',end_time:'14:30'};
 const mustDos=[{title:'Long task',duration_minutes:30},{title:'Short task',duration_minutes:20}];
 const activities=generateLocalPlan({mode:'focus',startTime:'14:00',endTime:'15:00',seed:1,lockedActivities:[fixed],mustDos,avoidedTitles:['Long task','Short task','Locked pause']});
 expect(activities).toEqual([{title:'Short task',description:'Make room for what matters to you.',start_time:'14:00',end_time:'14:20'},fixed,{title:'Long task',description:'Make room for what matters to you.',start_time:'14:30',end_time:'15:00'}]);
 const items=activities.map((activity,index)=>({...activity,id:String(index),status:'pending' as const,locked:activity.title==='Locked pause'}));
 expect(()=>fitRemaining(items,'14:00',30,mustDos.map(item=>item.title),mustDos)).toThrow('too short');
});
test('successful AI generation keeps locked activity content and sends replacement context',async({page})=>{
 await health(page);const requests:{start_time:string;end_time:string;locked_activities:{title:string;description:string;start_time:string;end_time:string}[];excluded_titles:string[];previous_titles:string[];mode:string}[]=[];
 await page.route('**/plans/generate',route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});const body=route.request().postDataJSON();requests.push(body);const locked=body.locked_activities;const activities=locked.length?[...locked,{title:'Fresh AI idea',description:'A new suggestion',start_time:locked.at(-1).end_time,end_time:body.end_time}]:[{title:'First AI idea',description:'Keep this one',start_time:body.start_time,end_time:'15:00'},{title:'Second AI idea',description:'Replace this one',start_time:'15:00',end_time:body.end_time}];return route.fulfill({headers,body:JSON.stringify({source:'ai',activities})});});
 await page.goto('/plan');await times(page);await page.getByRole('button',{name:'AI ideas'}).click();await page.getByRole('button',{name:'Make my plan'}).click();await expect(page.getByRole('heading',{name:'First AI idea'})).toBeVisible();await page.locator('.activity-row').first().getByRole('button',{name:'Lock'}).click();await page.getByRole('button',{name:'Regenerate unlocked'}).click();await expect(page.getByRole('heading',{name:'Fresh AI idea'})).toBeVisible();expect(requests[1]).toMatchObject({mode:'ai',previous_titles:['Second AI idea'],locked_activities:[{title:'First AI idea',description:'Keep this one',start_time:'14:00',end_time:'15:00'}]});await expect(page.locator('.activity-row').first().getByRole('button',{name:'Locked'})).toBeVisible();
});

test('adaptive duration includes completed activities and stays within 15 minutes to 8 hours',()=>{
 const items = (completedEnd: string) => [
  {id:'done',title:'Completed work',description:'Keep completed work',start_time:'09:00',end_time:completedEnd,locked:false,status:'done' as const},
  {id:'pending',title:'One step',description:'Continue',start_time:completedEnd,end_time:'17:00',locked:false,status:'pending' as const},
 ];
 const overLimit = items('16:50');
 expect(() => fitRemaining(overLimit,'09:00',15,[])).toThrow('longer than 8 hours');
 expect(overLimit[1].end_time).toBe('17:00');
 const exactLimit = fitRemaining(items('16:45'),'09:00',15,[]);
 expect(exactLimit.end).toBe('17:00');
 expect(exactLimit.items[0].status).toBe('done');
 const minimum = fitRemaining([{...items('16:45')[1],start_time:'09:00',end_time:'09:30'}],'09:00',15,[]);
 expect(minimum.end).toBe('09:15');
});

test('import snapshots stay stable before timer saturation and are scoped to each owner',()=>{
 const values = new Map<string,string>();
 const storage = {getItem:(key:string)=>values.get(key) ?? null,setItem:(key:string,value:string)=>{values.set(key,value);}};
 const value: Session = {id:'import-id',createdAt:1,mode:'lazy',start:'14:00',end:'14:30',source:'curated',phase:'running',priorities:'',budget:'free',energy:'low',timerStartedAt:90000,timerElapsedMs:1000,reminders:true,activeItemId:'active',items:[{id:'active',title:'Read',description:'A chosen activity',start_time:'14:00',end_time:'14:30',locked:false,status:'pending'}]};
 const first = prepareGuestImport('owner-a',value,100000,storage);
 expect(first.timerElapsedMs).toBe(11000);
 expect(prepareGuestImport('owner-a',value,120000,storage)).toEqual(JSON.parse(JSON.stringify(first)));
 expect(prepareGuestImport('owner-b',value,120000,storage).timerElapsedMs).toBe(31000);
 expect(pauseImported({...value,timerStartedAt:1,timerElapsedMs:7*24*60*60000},Date.now()).timerElapsedMs).toBe(30*60000);
 expect(values.size).toBe(2);
});

test('local contracts reject hard vetoes, normalized duplicate must-dos and more than 64 activities',()=>{
 const options = {mode:'lazy' as const,startTime:'09:00',endTime:'17:00',seed:0,mustDos:[{title:'Read',duration_minutes:15}]};
 expect(()=>generateLocalPlan({...options,excludedTitles:[' read ']})).toThrow('is excluded');
 expect(()=>generateLocalPlan({...options,mustDos:[{title:'Read',duration_minutes:15},{title:' read ',duration_minutes:20}]})).toThrow('only once');
 expect(generateLocalPlan({...options,avoidedTitles:['Read']}).some(item=>item.title==='Read')).toBe(true);
 const time = (minute:number)=>String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
 const manyLocked = Array.from({length:32},(_,index)=>({title:'Locked '+index,description:'A fixed step',start_time:time(9*60+1+index*2),end_time:time(9*60+2+index*2)}));
 expect(()=>generateLocalPlan({...options,mustDos:[],lockedActivities:manyLocked})).toThrow('more than 64 activities');
 const legacyLock = {title:'Locked outdoor idea',description:'Preserve content',start_time:'09:00',end_time:'09:30',place:'outside',cost:'low',energy:'high'};
 const exact = generateLocalPlan({...options,endTime:'10:00',mustDos:[],lockedActivities:[legacyLock]});
 for(const item of exact)expect(Object.keys(item).sort()).toEqual(['description','end_time','start_time','title']);
 const active = generateLocalPlan({...options,mode:'active',mustDos:[],energy:'high',place:'outside',favoriteTitles:['Try a relaxed ride']});
 expect(active.some(item=>item.title==='Try a relaxed ride')).toBe(true);
 for(const item of active)expect(Object.keys(item).sort()).toEqual(['description','end_time','start_time','title']);
});

'use client';

import { useEffect, useRef, useState } from 'react';
import type { Group } from '@/lib/group-api';
import { addGroupItem, fixedGroupItem, regenerateGroup, regenerateGroupWithAI, requiredGroupItem } from '@/lib/group-planner';
import type { MustDo } from '@/lib/product-types';
import { minutesToTime, timeToMinutes } from '@/lib/local-planner';
import GroupTimeControls from './GroupTimeControls';

export default function GroupPlanningControls({ group, onChange, onError }: {
  group: Group; onChange: (group: Group) => void; onError: (message: string) => void;
}) {
  const [mustDos, setMustDos] = useState<MustDo[]>(group.session.mustDos ?? []);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(''), [description, setDescription] = useState('');
  const [minutes, setMinutes] = useState(15), [after, setAfter] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const latest = useRef(group);
  const request = useRef<AbortController | null>(null);
  useEffect(() => { latest.current = group; }, [group]);
  useEffect(() => () => request.current?.abort(), []);
  const ai = group.session.source === 'ai';
  const candidates = group.session.items.filter(item => !fixedGroupItem(item) && !requiredGroupItem(group, item) && timeToMinutes(item.end_time) - timeToMinutes(item.start_time) > 1);
  const afterID=candidates.some(item=>item.id===after)?after:candidates[0]?.id??'';
  const source = candidates.find(item => item.id === afterID);
  const available = source ? timeToMinutes(source.end_time) - timeToMinutes(source.start_time) - 1 : 0;
  const fits = Number.isInteger(minutes) && minutes > 0 && minutes <= available;
  function apply(action: () => Group) {
    try { onChange(action()); return true; }
    catch (cause) { onError(cause instanceof Error ? cause.message : 'This change could not be applied.'); return false; }
  }
  /** AI groups ask the API again; curated groups (or an explicit curated choice) stay on this device. */
  async function regenerate(tasks?: MustDo[], curated = false) {
    if (!ai || curated) { apply(() => regenerateGroup(group, tasks)); return; }
    const started = group, controller = new AbortController();
    request.current = controller;
    setRegenerating(true);
    try {
      const next = await regenerateGroupWithAI(group, tasks, controller.signal);
      if (controller.signal.aborted) return;
      if (latest.current !== started) { onError('The schedule changed while new ideas were loading. Regenerate again to use them.'); return; }
      onChange(next);
    } catch (cause) {
      if (!controller.signal.aborted) onError(cause instanceof Error ? cause.message : 'AI ideas are unavailable right now. Try again or use curated ideas.');
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setRegenerating(false);
    }
  }
  return <div className="group-planning-controls">
    <GroupTimeControls key={group.session.start+':'+group.session.end} group={group} onChange={onChange} onError={onError}/>
    <fieldset className="group-must-dos" disabled={regenerating}><legend>Group must dos</legend>
      <p>Add up to four activities that must stay in the plan.</p>
      {mustDos.map((task, index) => <div className="group-must-do-row" key={index}>
        <label>Must do {index + 1}<input maxLength={120} value={task.title} onChange={event => setMustDos(current => current.map((value, i) => i === index ? { ...value, title: event.target.value } : value))} /></label>
        <label>Minutes for must do {index + 1}<input type="number" min={1} max={480} value={task.duration_minutes} onChange={event => setMustDos(current => current.map((value, i) => i === index ? { ...value, duration_minutes: Number(event.target.value) } : value))} /></label>
        <button className="button light" type="button" onClick={() => setMustDos(current => current.filter((_, i) => i !== index))}>Remove must do {index + 1}</button>
      </div>)}
      <div className="group-actions"><button className="button light" type="button" disabled={mustDos.length >= 4} onClick={() => setMustDos(current => [...current, { title: '', duration_minutes: 15 }])}>Add must do</button>
        <button className="button light" type="button" onClick={() => void regenerate(mustDos.map(task => ({ ...task, title: task.title.trim() })))}>Apply must dos</button></div>
      <small>Apply your choices, then save the shared schedule.</small>
    </fieldset>
    <div className="group-actions"><button className="button light" type="button" disabled={regenerating} onClick={() => void regenerate()}>{regenerating ? 'Getting AI ideas…' : ai ? 'Regenerate open activities with AI' : 'Regenerate open activities'}</button>
      {ai && <button className="button light" type="button" disabled={regenerating} onClick={() => void regenerate(undefined, true)}>Use curated ideas instead</button>}
      <button className="button light" type="button" aria-expanded={adding} disabled={regenerating} onClick={() => setAdding(value => !value)}>Add activity</button></div>

    {adding && <fieldset className="group-add-activity"><legend>New activity</legend>
      <label>New activity title<input maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>New activity details<textarea maxLength={2000} rows={2} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <div className="group-time-grid"><label>Minutes for new activity<input type="number" min={1} max={available || 1} value={minutes} onChange={event => setMinutes(Number(event.target.value))} /></label>
        <fieldset><legend>Take time from</legend><div className="group-source-choices" role="group" aria-label="Take time from">{!candidates.length&&<p>No editable activities</p>}{candidates.map(item=><button className="group-choice" type="button" key={item.id} aria-pressed={afterID===item.id} onClick={()=>setAfter(item.id)}>{item.title} · {timeToMinutes(item.end_time) - timeToMinutes(item.start_time)} min</button>)}</div></fieldset></div>
      <p>The new activity uses part of the selected activity’s time. The rest of your schedule stays in place.</p>
      {source && <p className="group-insert-preview" role="status">{fits ? `${source.title}: ${source.start_time} to ${minutesToTime(timeToMinutes(source.end_time) - minutes)}. New activity: ${minutesToTime(timeToMinutes(source.end_time) - minutes)} to ${source.end_time}.` : `Choose 1 to ${available} minutes so both activities have their own time.`}</p>}
      <button className="button light" type="button" disabled={!candidates.length} onClick={() => { if (apply(() => addGroupItem(group, afterID, { title, duration_minutes: minutes }, description))) { setAdding(false); setTitle(''); setDescription(''); } }}>Insert activity</button>
    </fieldset>}
  </div>;
}

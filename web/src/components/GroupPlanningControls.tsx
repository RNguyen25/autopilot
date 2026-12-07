'use client';

import { useState } from 'react';
import type { Group } from '@/lib/group-api';
import { addGroupItem, fixedGroupItem, regenerateGroup, requiredGroupItem } from '@/lib/group-planner';
import type { MustDo } from '@/lib/product-types';
import GroupTimeControls from './GroupTimeControls';

export default function GroupPlanningControls({ group, onChange, onError }: {
  group: Group; onChange: (group: Group) => void; onError: (message: string) => void;
}) {
  const [mustDos, setMustDos] = useState<MustDo[]>(group.session.mustDos ?? []);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(''), [description, setDescription] = useState('');
  const [minutes, setMinutes] = useState(15), [after, setAfter] = useState('');
  const candidates = group.session.items.filter(item => !fixedGroupItem(item) && !requiredGroupItem(group, item));
  function apply(action: () => Group) {
    try { onChange(action()); return true; }
    catch (cause) { onError(cause instanceof Error ? cause.message : 'This change could not be applied.'); return false; }
  }
  return <div className="group-planning-controls">
    <GroupTimeControls key={group.session.start+':'+group.session.end} group={group} onChange={onChange} onError={onError}/>
    <fieldset className="group-must-dos"><legend>Group must dos</legend>
      <p>Set up to four required activities. Applying these choices makes new curated suggestions for the open time. Locked and completed activities stay in place.</p>
      {mustDos.map((task, index) => <div className="group-must-do-row" key={index}>
        <label>Must do {index + 1}<input maxLength={120} value={task.title} onChange={event => setMustDos(current => current.map((value, i) => i === index ? { ...value, title: event.target.value } : value))} /></label>
        <label>Minutes for must do {index + 1}<input type="number" min={1} max={480} value={task.duration_minutes} onChange={event => setMustDos(current => current.map((value, i) => i === index ? { ...value, duration_minutes: Number(event.target.value) } : value))} /></label>
        <button className="group-text-button" type="button" onClick={() => setMustDos(current => current.filter((_, i) => i !== index))}>Remove must do {index + 1}</button>
      </div>)}
      <div className="group-actions"><button className="button light" type="button" disabled={mustDos.length >= 4} onClick={() => setMustDos(current => [...current, { title: '', duration_minutes: 15 }])}>Add must do</button>
        <button className="button light" type="button" onClick={() => apply(() => regenerateGroup(group, mustDos.map(task => ({ ...task, title: task.title.trim() }))))}>Apply must dos</button></div>
      <small>Apply these choices before saving the shared schedule.</small>
    </fieldset>
    <div className="group-actions"><button className="button light" type="button" onClick={() => apply(() => regenerateGroup(group))}>Regenerate open activities</button>
      <button className="button light" type="button" aria-expanded={adding} onClick={() => setAdding(value => !value)}>Add activity</button></div>
    <p>Regeneration keeps locked and completed activities, their times and their assignments. Save when you are ready to share the changes.</p>
    {adding && <fieldset className="group-add-activity"><legend>New activity</legend>
      <label>New activity title<input maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>New activity details<textarea maxLength={2000} rows={2} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <div className="group-time-grid"><label>Minutes for new activity<input type="number" min={1} max={480} value={minutes} onChange={event => setMinutes(Number(event.target.value))} /></label>
        <label>Take time from<select value={after || candidates[0]?.id || ''} onChange={event => setAfter(event.target.value)}>{!candidates.length && <option value="">No editable activities</option>}{candidates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div>
      <p>The new activity goes after this one and uses part of its time.</p>
      <button className="button light" type="button" disabled={!candidates.length} onClick={() => { if (apply(() => addGroupItem(group, after || candidates[0]?.id || '', { title, duration_minutes: minutes }, description))) { setAdding(false); setTitle(''); setDescription(''); } }}>Insert activity</button>
    </fieldset>}
  </div>;
}

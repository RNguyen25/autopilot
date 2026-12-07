'use client';
import { useState } from 'react';
import TimeInput from './TimeInput';
import type { Group } from '@/lib/group-api';
import { changeGroupWindow } from '@/lib/group-planner';
import { minutesToTime, timeToMinutes } from '@/lib/local-planner';

export default function GroupTimeControls({ group, onChange, onError }: {
  group: Group; onChange: (group: Group) => void; onError: (message: string) => void;
}) {
  const [start, setStart] = useState(group.session.start), [end, setEnd] = useState(group.session.end);
  const duration = timeToMinutes(end) - timeToMinutes(start);
  const [durationText, setDurationText] = useState(String(duration));
  function setDuration(minutes: number) {
    const from = timeToMinutes(start);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 480 || from + minutes >= 1440) { onError('Choose 15 to 480 minutes, ending before midnight.'); return; }
    setEnd(minutesToTime(from + minutes)); setDurationText(String(minutes));
  }
  return <fieldset className="group-plan-times"><legend>Group plan times</legend>
    <div className="group-time-grid"><TimeInput label="Group start time" value={start} onChange={value => { setStart(value); setDurationText(String(timeToMinutes(end)-timeToMinutes(value))); }}/><TimeInput label="Group end time" value={end} onChange={value => { setEnd(value); setDurationText(String(timeToMinutes(value)-timeToMinutes(start))); }}/></div>
    <label>Group duration in minutes<input type="number" min={15} max={480} value={durationText} onChange={event => { const value=event.target.value; setDurationText(value); const minutes=Number(value),from=timeToMinutes(start); if(Number.isInteger(minutes)&&minutes>=15&&minutes<=480&&from+minutes<1440)setEnd(minutesToTime(from+minutes)); }} /></label>
    <div className="group-actions">{[60, 90, 120].map(minutes => <button className="button light" type="button" key={minutes} aria-pressed={duration === minutes} onClick={() => setDuration(minutes)}>{minutes} min</button>)}<button className="button light" type="button" onClick={event => { if(!Array.from(event.currentTarget.closest('fieldset')!.querySelectorAll('input')).every(input=>input.reportValidity()))return; try { if(!Number.isInteger(Number(durationText))||Number(durationText)!==duration)throw new Error('Choose a duration from 15 to 480 minutes.'); onChange(changeGroupWindow(group, start, end)); } catch (cause) { onError(cause instanceof Error ? cause.message : 'These times could not be applied.'); } }}>Apply group times</button></div>
    <p>Choose a duration or enter your own times. Open activities adjust to fit. Locked and completed activities keep their times. Save to share the new schedule.</p>
  </fieldset>;
}

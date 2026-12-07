'use client';
import { useState } from 'react';
import TimeInput from './TimeInput';
import GroupDurationPicker from './GroupDurationPicker';
import type { Group } from '@/lib/group-api';
import { changeGroupWindow } from '@/lib/group-planner';
import { formatDuration, minutesToTime, timeToMinutes } from '@/lib/local-planner';

export default function GroupTimeControls({ group, onChange, onError }: {
  group: Group; onChange: (group: Group) => void; onError: (message: string) => void;
}) {
  const [start, setStart] = useState(group.session.start), [end, setEnd] = useState(group.session.end);
  const duration = timeToMinutes(end) - timeToMinutes(start);
  function setDuration(minutes: number) {
    const from = timeToMinutes(start);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 480 || from + minutes >= 1440) { onError('Choose 15 to 480 minutes, ending before midnight.'); return; }
    setEnd(minutesToTime(from + minutes));
  }
  return <fieldset className="group-plan-times"><legend>Group plan times</legend>
    <div className="group-time-grid"><TimeInput label="Group start time" value={start} onChange={setStart}/><TimeInput label="Group end time" value={end} onChange={setEnd}/></div>
    <GroupDurationPicker minutes={duration} onChange={setDuration}/>
    <div className="group-time-apply"><span className="group-duration-summary">{Number.isFinite(duration)&&duration>0?formatDuration(duration)+' together':'Choose your times'}</span><button className="button light" type="button" onClick={event => { if(!Array.from(event.currentTarget.closest('fieldset')!.querySelectorAll('input')).every(input=>input.reportValidity()))return; try { onChange(changeGroupWindow(group, start, end)); } catch (cause) { onError(cause instanceof Error ? cause.message : 'These times could not be applied.'); } }}>Apply group times</button></div>
    <p>Open activities adjust to fit. Locked and completed activities keep their times.</p>
  </fieldset>;
}

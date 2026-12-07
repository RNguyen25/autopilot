'use client';

import { useId, useState } from 'react';
import { minutesToTime, timeToMinutes } from '@/lib/local-planner';

/** Inline clock entry avoids the browser's oversized, platform-specific picker. */
export default function TimeInput({ label, value, onChange, required = true }: {
  label: string; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  const id = useId();
  const hour = Number(value.slice(0, 2)), period = hour >= 12 ? 'PM' : 'AM';
  const display = Number.isFinite(timeToMinutes(value)) ? `${String(hour % 12 || 12).padStart(2, '0')}:${value.slice(3)}` : '';
  const [draft, setDraft] = useState({ source: value, text: display });
  const text = draft.source === value ? draft.text : display;
  const valid = /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(text);
  const [touched, setTouched] = useState(false);
  function change(text: string) {
    setDraft({ source: value, text });
    const match = /^(\d{1,2}):([0-5]\d)$/.exec(text);
    if (!match || Number(match[1]) > 23) return;
    const hours = Number(match[1]);
    const next = hours > 12 || hours === 0 ? hours : hours % 12 + (period === 'PM' ? 12 : 0);
    onChange(`${String(next).padStart(2, '0')}:${match[2]}`);
  }
  return <div className="time-control">
    <label htmlFor={id}>{label}</label>
    <div className="time-entry">
      <input id={id} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} required={required}
        pattern="(?:[01]?\d|2[0-3]):[0-5]\d" maxLength={5} placeholder="6:45" value={text}
        aria-describedby={id+'-hint'} aria-invalid={touched && !valid || undefined}
        onFocus={event => event.target.select()} onBlur={() => setTouched(true)} onChange={event => change(event.target.value)}
        onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); const minutes = timeToMinutes(value); if (Number.isFinite(minutes)) onChange(minutesToTime(Math.max(0, Math.min(1439, minutes + (event.key === 'ArrowUp' ? 15 : -15))))); } }} />
      <div className="time-period" role="group" aria-label={label+' period'}>{(['AM', 'PM'] as const).map(option => <button key={option} type="button" aria-label={label+' '+option} aria-pressed={period === option} onClick={() => { if (Number.isFinite(hour)) onChange(`${String(hour % 12 + (option === 'PM' ? 12 : 0)).padStart(2, '0')}:${value.slice(3)}`); }}>{option}</button>)}</div>
    </div>
    <span id={id+'-hint'} className="time-entry-hint">{touched && !valid ? 'Enter a time like 6:45' : 'Hour : minute'}</span>
  </div>;
}

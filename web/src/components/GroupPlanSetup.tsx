'use client';
import { useState } from 'react';
import { Check, Coffee, Focus, Heart, Users, ListChecks, Leaf } from 'lucide-react';
import { MODES, formatDuration, minutesToTime, timeToMinutes, type DayMode } from '@/lib/local-planner';
import TimeInput from './TimeInput';
import GroupDurationPicker from './GroupDurationPicker';

const icons={lazy:Coffee,focus:Focus,recovery:Heart,social:Users,errands:ListChecks,active:Leaf};
const hints={lazy:'Chill and relax',focus:'Find your focus',recovery:'Rest and recharge',social:'Time together',errands:'Get things done',active:'Move gently'};
export default function GroupPlanSetup({mode,onMode,start,end,onStart,onEnd}:{mode:DayMode;onMode:(mode:DayMode)=>void;start:string;end:string;onStart:(time:string)=>void;onEnd:(time:string)=>void}){
 const [error,setError]=useState('');
 const minutes=timeToMinutes(end)-timeToMinutes(start);
 return <div className="group-plan-setup">
  <fieldset><legend>What kind of day?</legend><div className="group-mode-grid" role="group" aria-label="Choose a group day mode">
   {MODES.map(option=>{const Icon=icons[option.id];return <button className={'group-mode-card'+(mode===option.id?' selected':'')} key={option.id} type="button" aria-pressed={mode===option.id} onClick={()=>onMode(option.id)}><span className={'group-mode-icon '+option.id}><Icon size={19} aria-hidden="true"/></span><strong>{option.name}</strong><small>{hints[option.id]}</small>{mode===option.id&&<Check className="group-mode-check" size={16} aria-hidden="true"/>}</button>;})}
  </div><p className="group-mode-description">{MODES.find(option=>option.id===mode)?.description}</p></fieldset>
  <fieldset><legend>When are you free?</legend><div className="group-time-grid"><TimeInput label="From" value={start} onChange={value=>{onStart(value);setError('');}}/><TimeInput label="Until" value={end} onChange={value=>{onEnd(value);setError('');}}/></div></fieldset>
  <GroupDurationPicker minutes={minutes} onChange={value=>{const from=timeToMinutes(start);if(!Number.isFinite(from)||from+value>=1440){setError('Choose a start time that lets your group finish before midnight.');return;}onEnd(minutesToTime(from+value));setError('');}}/>
  {error?<p role="alert" className="group-validation">{error}</p>:<p className="group-duration-summary">{Number.isFinite(minutes)&&minutes>0?formatDuration(minutes)+' together':'Choose your start and end times'}</p>}
 </div>;
}

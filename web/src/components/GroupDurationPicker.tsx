'use client';
import { useState } from 'react';

const presets=[60,90,120];
export default function GroupDurationPicker({minutes,onChange}:{minutes:number;onChange:(minutes:number)=>void}){
 const [custom,setCustom]=useState(false);
 const [draft,setDraft]=useState({source:minutes,text:String(minutes)});
 const customActive=custom||!presets.includes(minutes);
 const text=draft.source===minutes?draft.text:String(minutes);
 return <div className="group-duration-picker">
  <span className="group-field-label">How long?</span>
  <div className="group-segments" role="group" aria-label="Group duration">
   {presets.map(value=><button type="button" key={value} aria-pressed={!customActive&&minutes===value} onClick={()=>{setCustom(false);onChange(value);}}>{value} min</button>)}
   <button type="button" aria-pressed={customActive} onClick={()=>setCustom(true)}>Custom</button>
  </div>
  {customActive&&<label className="group-custom-duration">Custom length<div><input aria-label="Custom length" type="number" min={15} max={480} required value={Number.isFinite(minutes)||draft.source===minutes?text:''} onChange={event=>{const value=event.target.value;setDraft({source:minutes,text:value});const number=Number(value);if(Number.isInteger(number)&&number>=15&&number<=480)onChange(number);}}/><span>min</span></div></label>}
 </div>;
}

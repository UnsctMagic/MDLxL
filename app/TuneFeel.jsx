import React, { useMemo } from 'react';
import { Section, RangeField } from './Fields.jsx';
import { FEEL_ROWS } from '../src/tune-feel.js';
import { motionRig } from '../src/motion-rig.js';
import { suggestFeelBones } from '../src/anim-feel.js';

export default function TuneFeel({ model, sequence, revision, tune, writeTune, endDrag, time }) {
  const available = useMemo(() => {
    const { heavyIds, looseIds } = suggestFeelBones(model), rig = motionRig(model,sequence);
    return { heavy: !!heavyIds.length, loose: !!looseIds.length, steps: !!rig.feet.length, weight: rig.body != null };
  },[model,sequence,revision]);
  const { on = {}, feel = {} } = tune;
  const set = (key,value,live) => writeTune({...tune,feel:{...feel,[key]:value}},live);
  const mark = key => set(key,[...new Set([...(feel[key] || []),time])].sort((a,b)=>a-b));
  // The row's checkbox already names a single slider, so only THUNK / Flinch repeat a label (the
  // 58 px label column cut "Follow-through" to "Follow-t…"). The number shows as on every other slider.
  const slider = (key,label,start,tip,named = false) => <div key={key} className="xf-slider" onDoubleClick={()=>set(key,start)}>
    <RangeField label={named ? label : ''} aria-label={label} output={shown => String(Math.round(shown))} title={tip} inputProps={{ 'data-field':key, title:tip }} min={0} max={100} step={1} value={feel[key] ?? start}
      onDraft={value => value == null ? endDrag() : set(key,value,true)} onCommit={value => set(key,value)}/>
  </div>;
  return <Section className="xf-timing" title="Feel" defaultOpen={false}>{FEEL_ROWS.map(([key,label,start,tip]) => {
    const keys = key === 'hits' ? ['thunk','flinch'] : [key], disabled = available[key] === false;
    const toggle = checked => {
      const values = {...feel};
      if (checked) for (const name of keys) values[name] ??= start;
      writeTune({...tune,on:{...on,[key]:checked},feel:values});
    };
    return <React.Fragment key={key}><label className="xf-check" title={disabled ? 'This model has nothing for this.' : tip}>
      <input type="checkbox" data-feel={key} data-hotkey={'transfer:feel-'+key} data-hotkey-manual data-hotkey-label={label} disabled={disabled} checked={!!on[key]} onChange={event=>toggle(event.target.checked)}/> {label}
    </label>{on[key] && (key === 'hits' ? <>{slider('thunk','THUNK',start,tip,true)}{slider('flinch','Flinch',start,tip,true)}<div className="xf-row-buttons">
      <button data-hotkey="transfer:thunk-here" data-hotkey-manual data-hotkey-label="THUNK here" onClick={()=>mark('thunks')}>THUNK here</button>
      <button data-hotkey="transfer:flinch-here" data-hotkey-manual data-hotkey-label="Flinch here" onClick={()=>mark('flinches')}>Flinch here</button>
    </div></> : slider(key,label,start,tip))}</React.Fragment>;
  })}</Section>;
}

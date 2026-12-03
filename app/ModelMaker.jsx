import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BODY_DETAILS, BODY_PARAMS, BODY_PARTS } from '../src/model-maker-params.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { buildBody } from '../src/model-maker-body.js';
import { normalizeRecipe, setBodyParam, sliderValues } from '../src/model-maker-recipe.js';
import { RangeField } from './Fields.jsx';
import { createFrameCoalescer } from './viewport-performance.js';
import useStoredState from './useStoredState.js';
import Dialog from './Dialog.jsx';
import ToolWindow from './ToolWindow.jsx';
import ModelMakerStage from './ModelMakerStage.jsx';
import './resource-editors.css';
import './model-maker.css';

const initialRecipe = normalizeRecipe();
const manual = (id, label) => ({ 'data-hotkey': 'model-maker:' + id, 'data-hotkey-manual': '', 'data-hotkey-label': label });
const detailTip = "How many points the body has. Low matches Blizzard's own units.";
const showNumber = n => Number(n.toFixed(2));

function BodySlider({ field, recipe, height, preview, commit }) {
  const part = BODY_PARTS.find(item => item.id === field.part).name;
  const label = part + ' ' + field.label;
  // RangeField owns its step buttons. Give those same buttons bindable IDs
  // once at mount, keeping their step, repeat and keyboard behaviour shared.
  const steps = React.useCallback(row => {
    if (!row) return;
    for (const [direction, word] of [['down','Decrease'],['up','Increase']]) {
      const button = row.querySelector('.range-step-' + direction);
      const attrs = manual(field.key + '-' + direction, word + ' ' + label);
      for (const [key,value] of Object.entries(attrs)) button.setAttribute(key,value);
    }
  }, [field, label]);
  return <div ref={steps}>
    <RangeField {...sliderValues(recipe,field,height)} label={field.label} title={field.tooltip}
      output={showNumber} inputProps={manual('slider-' + field.key, label)}
      onDraft={value => preview(field.key,value)} onCommit={value => commit(field.key,value)}/>
  </div>;
}

export default function ModelMaker({preferences, onClose, onCreate}) {
  const [recipe,setRecipe] = useStoredState('mdlxl-model-maker-recipe',initialRecipe,normalizeRecipe);
  const [draft,setDraft] = useState(null), [part,setPart] = useState('body'), [replace,setReplace] = useState(null);
  const opened = useRef(recipe), pending = useRef(null), frame = useRef(null);
  const active = draft || recipe;
  const body = useMemo(() => buildBody(active),[active]);
  const measured = useRef(body.height), lastPreview = useRef(null);
  if (!draft) measured.current = body.height;
  const height = measured.current;
  if (!frame.current) frame.current = createFrameCoalescer(() => {
    const change = pending.current;
    if (!change) { setDraft(null); return; }
    const last = lastPreview.current;
    const same = last?.recipe === change.recipe && last.key === change.key && last.value === change.value;
    const next = same ? last.next : setBodyParam(change.recipe,change.key,change.value,change.height);
    lastPreview.current = { ...change, next };
    // A release of the displayed value adopts the very same recipe. The
    // body memo and Viewport do no second geometry update for that release.
    if (change.commit) { setRecipe(next); setDraft(null); }
    else setDraft(next);
  });
  useEffect(() => () => frame.current.cancel(),[]);
  function preview(key,value) {
    pending.current = value == null ? null : { recipe, key, value, height };
    frame.current.schedule();
  }
  function commit(key,value) {
    pending.current = { recipe, key, value, height, commit: true };
    frame.current.schedule();
    frame.current.flush();
  }
  const mold = BODY_MOLDS.find(item => item.name === recipe.name);
  function chooseMold(next) {
    if (recipe.scale !== 1 || recipe.sculpt || !mold || BODY_PARAMS.some(({key}) => recipe.params[key] !== mold.params[key]))
      setReplace(next);
    else acceptMold(next);
  }
  function acceptMold(next) {
    frame.current.cancel(); setDraft(null); setRecipe(normalizeRecipe(next));
    setPart('body'); setReplace(null);
  }

  return <ToolWindow title="Model Maker" className="re-window model-maker-window" headerClass="re-caption" closeClass="re-caption-close"
    overlayClass="resource-editor model-maker" onClose={onClose}
    unapplied={JSON.stringify(recipe) !== JSON.stringify(opened.current)}
    after={replace && <Dialog title="Replace the current body?" overlayClass="model-maker-confirm"
      onClose={() => setReplace(null)} onSubmit={() => acceptMold(replace)}/>}>
    <div className="model-maker-detail">
      <span title={detailTip}>Detail</span>
      {Object.entries(BODY_DETAILS).map(([id,{name}]) =>
        <button key={id} {...manual('detail-' + id,name)} title={detailTip} aria-pressed={recipe.detail === id}
          onClick={() => setRecipe(previous => previous.detail === id ? previous : {...previous,detail:id})}>{name}</button>)}
      <span className="model-maker-counts">{body.counts.triangles} <span>triangles</span> · {body.counts.vertices} <span>vertices</span></span>
    </div>
    <div className="model-maker-body">
      <div className="model-maker-molds">
        {BODY_MOLDS.map(item => <button key={item.id} {...manual('mold-' + item.id,item.name)}
          aria-pressed={recipe.name === item.name} onClick={() => chooseMold(item)}>{item.name}</button>)}
      </div>
      <ModelMakerStage body={body} preferences={preferences}/>
      <div className="model-maker-controls">
        <div className="model-maker-parts">
          {BODY_PARTS.map(({id,name}) => <button key={id} {...manual('part-' + id,name)} aria-pressed={part === id}
            onClick={() => setPart(id)}>{name}</button>)}
        </div>
        <h3>{BODY_PARTS.find(item => item.id === part).name}</h3>
        {BODY_PARAMS.filter(field => field.part === part).map(field => <BodySlider key={field.key} field={field}
          recipe={recipe} height={height} preview={preview} commit={commit}/>)}
      </div>
    </div>
    <footer className="model-maker-footer">
      <button data-hotkey="model-maker:cancel" data-hotkey-manual data-hotkey-label="Cancel" onClick={onClose}>Cancel</button>
      <button data-hotkey="model-maker:create" data-hotkey-manual data-hotkey-label="Create" onClick={() => onCreate(active,body)}>Create</button>
    </footer>
  </ToolWindow>;
}

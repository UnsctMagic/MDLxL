import { usePaintedWork } from './painted-work.js';
import BusyLabel from './BusyLabel.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { individualFields } from '../src/model-maker-digits.js';
import { BODY_DETAILS, BODY_PARAMS, bodySliderHotkeyLabel } from '../src/model-maker-params.js';
import { copyPart, copySection, panelSections, sectionNote, sectionOpen, showsMouthTest } from '../src/model-maker-panel.js';
import { PanelHeading, PanelSection, PartsMap, PiecesMap } from './ModelMakerPanel.jsx';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { bodyFeatures, bodyNormals, closedMouthRecipe, mouthSeam, mouthTestModel } from '../src/model-maker-body.js';
import { MOUTH_TEXTURE, bodyToModel, modelPieces, stagePieceColours } from '../src/model-maker-commit.js';
import { clearSculpt } from '../src/model-maker-sculpt.js';
import { bodyPieces } from '../src/model-maker-pieces.js';
import { pieceTriangles, simplifyPieces } from '../src/model-maker-simplify.js';
import { makeBody } from '../src/model-maker-make.js';
import { readStored } from '../src/local-store.js';
import { createRecipeHistory, handPoseIs, normalizeRecipe, partChanged, partParams, resetPart, setHandPose, setPartMirror, setBodyChoice, normalizedCuts, polygonStep, pullTogether, sculptMesh, setBodyParam, setPolygonStep, sliderValues } from '../src/model-maker-recipe.js';
import { windowCommandActions } from '../src/commands.js';
import { useWindowHotkeys, useWindowKeyClaim } from './Hotkeys.jsx';
import { parsePieceId, pieceOnBody, pieceSide } from '../src/model-maker-piece-edit.js';
import { RangeField } from './Fields.jsx';
import { createFrameCoalescer } from './viewport-performance.js';
import useStoredState from './useStoredState.js';
import Dialog from './Dialog.jsx';
import ToolWindow from './ToolWindow.jsx';
import TextureLibrary from './TextureLibrary.jsx';
import { previewAssets } from './GameFileBrowser.jsx';
import { resolveGameFiles } from './desktop.js';
import { gamePathKey } from '../src/game-path.js';
import ModelMakerStage, { useStageBodyModel } from './ModelMakerStage.jsx';
import TransferLibraryPicker from './TransferLibraryPicker.jsx';
import { useBodyAnimations } from './model-maker-animations.js';
import './resource-editors.css';
import './model-maker.css';

const recipeKey = 'mdlxl-model-maker-recipe-3';
const initialRecipe = readStored(recipeKey,null) == null
  ? readStored('mdlxl-model-maker-recipe-2', normalizeRecipe(), normalizeRecipe) : normalizeRecipe();
const polygonTip = 'Adds points to this part so it can hold more shape. Each step turns one triangle into four.';
const polygonField = { key:'polygons', part:'body', label:'Polygons', tooltip:polygonTip };
// The face starts plain. Its first step brings the fine face, about twice the triangles.
const facePolygonField = { ...polygonField, tooltip:'Adds points to the face. The first step brings the fine face; each further step turns one triangle into four.' };
const faceTimes = step => '×' + (step ? 2*4**(step-1) : 1);
const tools = {
  Parts:'Click a body part, then drag its handles or sliders.',
  Outline:'Click points along an edge, then drag a marked point. The lines to its neighbors follow.',
  Pull:'Drag the surface to move it.', Bulge:'Rub the surface to raise it.',
  Dent:'Rub the surface to press it in.', Smooth:'Rub the surface to even it out.',
  Cut:'Click a ring to cut the body into separate pieces there, or to join them again.',
};
const textureRepeatField={key:'texture-repeat',label:'Repeat',tooltip:'How many times the picture goes around the part. At 1 the whole picture lies on it once.'};
const simplifyField={key:'simplify',label:'Simplify',tooltip:'Removes triangles where the shape barely changes. The body is created that way; here it stays whole, so it can still be shaped.'};
const editUVTip="Finishes shaping and opens this piece in the UV Wrapper.";
const finishTip='Makes the body a model and opens it in Vertices, with every vertex tool. The sliders do not come with it.';
const sizeField={key:'size',label:'Size',tooltip:'How wide the brush reaches.'};
const strengthField={key:'strength',label:'Strength',tooltip:'How much each rub changes.'};
const percent=value=>value+'%';
const manual = (id, label) => ({ 'data-hotkey': 'model-maker:' + id, 'data-hotkey-manual': '', 'data-hotkey-label': label });
const detailTip = "How many points the body has. Low matches Blizzard's own units.";
const pullTip = 'While this is on, a part you size takes the parts joined to it along, less the further away they are. Only moves made while it is on pull; turning it on or off changes nothing.';
const smoothTip = 'Makes the upper arm meet the chest, and the thigh meet the hips, halfway, so there is no step at the armpit or the hip.';
const faceTip = 'Gives the head a real face to shape: brow, eyes, nose, cheeks, mouth.';
const mouthTip = 'Gives the face a mouth: a lip line that a jaw bone opens, for talking portraits. The model is made with the lips shut.';
// Starting points for the hand: each only sets the hand's sliders, which stay free to move.
const handPoses = [
  ['Open','Open hand','Sets the hand sliders to an open hand.'],
  ['Grip','Grip','Sets the hand sliders to hold a weapon handle.'],
  ['Fist','Fist','Sets the hand sliders to a closed fist.'],
  ['Claw','Claw','Sets the hand sliders to a raking claw.'],
];
const testMouthTip = 'Opens and shuts the mouth on the body, to show which parts move with the jaw.';
const mouthPeekField = { key:'mouth-peek', label:'Open', tooltip:'Opens the mouth here only, so you can see the lips and the inside while you shape them. The model is always made with the mouth shut; its jaw bone opens it.' };
const partResetTip = "Puts this part's sliders back to how the body type starts them, both sides the same. Other parts and pieces stay.";
const placementTip = 'These move every copy together, mirrored. To move just one, click it on the body and use the tools in the corner.';
const STAND = Symbol('stand');
const playTip = 'Shows the body moving with the chosen animations. Shaping on the body waits until Animation is Still.';
const showNumber = n => Number(n.toFixed(2));
// A body's frame is another word than an animation's in most languages: its own catalog entry.
const shownLabel = { frame: 'body\u0004Frame' };

// Keep the shaped body available for Create while an explicitly open mouth is tested from rest.
function useSimplifiedBody(body,recipe,percent,resting) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if(!body || !percent || !resting) return undefined;
    let cancelled=false;
    const timer=setTimeout(()=>simplifyPieces(modelPieces(body,recipe,true),body.groups,percent,body.height).then(pieces=>{
      if(!cancelled) setResult({body,recipe,percent,pieces});
    },()=>{}),120);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[body,recipe,percent,resting]);
  const current=result && result.body===body && result.recipe===recipe ? result : null;
  return [current,setResult];
}

function BodySlider({ field, shown, recipe, height, body, preview, commit, range, output = showNumber }) {
  const label = bodySliderHotkeyLabel(field);
  // RangeField owns its step buttons. Give those same buttons bindable IDs
  // once at mount, keeping their step, repeat and keyboard behaviour shared.
  const steps = React.useCallback(row => {
    if (!row) return;
    for (const [direction, word] of [['down','Decrease'],['up','Increase']]) {
      const button = row.querySelector('.range-step-' + direction);
      const attrs = manual(field.key + '-' + direction, word + ' ' + label);
      for (const [key,value] of Object.entries(attrs)) if(button.getAttribute(key)!==value) button.setAttribute(key,value);
    }
  }, [field.key, label]);
  return <div ref={steps}>
    <RangeField {...(range || sliderValues(recipe,field,height,body))} label={shown || shownLabel[field.key] || field.label} aria-label={shownLabel[field.key] || field.label} title={field.tooltip}
      output={output} inputProps={manual('slider-' + field.key, label)}
      onDraft={value => preview(field.key,value)} onCommit={value => commit(field.key,value)}/>
  </div>;
}

// A picture goes on the picked part alone, which makes it a piece of its own; with the whole
// body picked it goes on every part.
function textureParts(recipe,part) {
  return part ? [part] : bodyPieces({...recipe,textures:{}}).flatMap(p=>p.parts);
}
function pickedTexture(recipe,part) {
  if(part) return recipe.textures[part];
  const parts=textureParts(recipe,null), first=recipe.textures[parts[0]];
  return first && parts.every(id=>recipe.textures[id]?.path===first.path && recipe.textures[id]?.repeat===first.repeat) ? first : null;
}
function withTexture(recipe,part,texture) {
  const textures={...recipe.textures};
  for(const id of textureParts(recipe,part)) {
    if(texture) textures[id]=texture;
    else delete textures[id];
  }
  return {...recipe,textures};
}

export default function ModelMaker({preferences, modelPath, onClose, onCreate}) {
  // The key carries the recipe version: a body saved by the first build has other proportions.
  const work=usePaintedWork();
  const [recipe,storeRecipe] = useStoredState(recipeKey,initialRecipe,normalizeRecipe);
  // No part picked shows the whole-body sliders. A part is picked by clicking it on the body.
  const [draft,setDraft] = useState(null), [part,setPart] = useState(null), [replace,setReplace] = useState(null);
  // A newly chosen mold is a new body to look at: the stage fits it, from the angle the user left.
  const [sides,setSides]=useState({}), [pickedDigit,setPickedDigit]=useState(null);
  // A horn, tusk or ear copy picked on the stage has its own Move, Rotate and Size tools there.
  const [piece,setPiece]=useState(null), [pieceTool,setPieceTool]=useState('Move');
  const [pieceMirror,setPieceMirror]=useStoredState('mdlxl-model-maker-piece-mirror',true);
  // Which panel sections are open, per part ("hand/claws"), as the user last left them.
  const [folds,setFolds]=useStoredState('mdlxl-model-maker-sections',{});
  const [reveal,setReveal]=useState(null), controls=useRef(null);
  function openSection(owner,id) {
    const key=owner+'/'+id;
    setFolds(previous=>previous[key] ? previous : {...previous,[key]:true});
    setReveal({id,at:Date.now()});
  }
  function pickPart(part,digit=null,copy=null) {
    // A claw is a piece of its own: it opens the hand's or foot's Claws, not its finger's panel.
    const kind=parsePieceId(copy)?.kind;
    if(copy && kind!=='finger' && kind!=='toe') digit=null;
    // A piece's section lives on one part's panel: a spike picks the chest, a mane tuft the neck.
    if(copy) part=copyPart(copy,part);
    setPart(part); setPickedDigit(digit); setPiece(copy);
    if(digit) setSides(previous=>({...previous,[part]:digit.side}));
    if(pieceSide(copy)) setSides(previous=>({...previous,[part]:pieceSide(copy)}));
    // A piece clicked on the body opens its section in the panel.
    if(part && copySection(copy)) openSection(part,copySection(copy));
  }
  // An opened section is scrolled into the panel's view; nothing else moves.
  useEffect(()=>{
    const box=controls.current, section=reveal && box?.querySelector('[data-section="'+reveal.id+'"]');
    if(!section) return;
    const at=section.getBoundingClientRect(), view=box.getBoundingClientRect();
    if(at.top<view.top || at.bottom>view.bottom) box.scrollTop+=at.top-view.top-4;
  },[reveal]);
  const side=recipe.mirror?.[part]===false ? sides[part] || 'L' : 'L';
  const [fit,setFit] = useState(0);
  const history = useRef(null);
  if (!history.current) history.current = createRecipeHistory(recipe);
  // Every finished change is one Undo step; Undo and Redo never touch the open model.
  const current = useRef(recipe);
  current.current = recipe;
  const setRecipe = next => {
    const value = typeof next === 'function' ? next(current.current) : next;
    if (value === current.current) return;
    history.current.push(value); current.current = value; storeRecipe(value);
  };
  const step = name => { frame.current.cancel(); pending.current = null; setDraft(null); storeRecipe(history.current[name]()); };
  useWindowHotkeys('model-maker',windowCommandActions('model-maker','Model Maker',{ undo: () => step('undo'), redo: () => step('redo') }));
  const opened = useRef(recipe), pending = useRef(null), frame = useRef(null), handled = useRef(false);
  const [tool,setTool]=useState('Parts');
  const [outlineKey,setOutlineKey]=useState(0), [outlinePoints,setOutlinePoints]=useState(0);
  const [size,setSize]=useStoredState('mdlxl-model-maker-brush-size',12);
  const [strength,setStrength]=useStoredState('mdlxl-model-maker-brush-strength',50);
  const [mirror,setMirror]=useStoredState('mdlxl-model-maker-brush-mirror',true);
  // Pull together is a way of moving, not part of the body: what a move pulled stays in its sliders.
  const [pull,setPull]=useStoredState('mdlxl-model-maker-pull',false);
  const [strokeBody,setStrokeBody]=useState(null);
  const active = draft || recipe;
  const built = useMemo(() => makeBody(active),[active.detail,active.scale,active.params,active.sides,active.joined,active.polygons,active.sculpt,active.pieces]);
  const body = strokeBody || built;
  const committedBody = useRef(body);
  if (!draft) committedBody.current = built;
  const [playing,setPlaying]=useState(false), [clip,setClip]=useState(null);
  const [testingMouth,setTestingMouth]=useState(false), [mouthPeek,setMouthPeek]=useState(0);
  const wanted=clip!=null && playing;
  const hasOpening=bodyFeatures(active.params).mouth && !wanted && tool==='Parts';
  // Test mouth works where its button shows: on the face's Mouth section, and on the stage beside the
  // mouth whenever the head or the face is picked. Both buttons toggle this one state.
  const mouthShown=showsMouthTest(part,{mouth:hasOpening});
  const mouthPreview=testingMouth && mouthShown;
  useEffect(()=>{ if(!mouthPreview) setTestingMouth(false); },[mouthPreview]);
  const testMouth=()=>{still();setTestingMouth(value=>!value);};
  // The body is always made with the lips shut. Open shows it opened on the stage alone; Test
  // mouth plays the jaw on the shut body. Editing, saving and Create keep the shut body.
  const peek=hasOpening && part==='face' && !mouthPreview ? mouthPeek : 0;
  const stageRecipe=useMemo(()=>peek ? {...active,params:{...active.params,mouthOpen:peek/100}} : active,[peek,active]);
  const stageBody=useMemo(()=>stageRecipe===active ? body : makeBody(stageRecipe),[active,body,stageRecipe]);
  const stageModel=useStageBodyModel(stageBody,stageRecipe,preferences.newModelVersion);
  // The lip line shows on the head and the face, so it is clear the mouth is there while it is shut.
  // Test mouth on the stage sits beside it, wherever the mouth is now.
  const mouthLine=useMemo(()=>mouthShown ? mouthSeam(stageBody).map(v=>Array.from(stageBody.positions.subarray(3*v,3*v+3))) : null,[mouthShown,stageBody]);
  const seam=mouthPreview ? null : mouthLine;
  const mouthTest=useMemo(()=>mouthLine?.length ? {line:mouthLine,testing:mouthPreview,onTest:testMouth,tip:testMouthTip} : null,[mouthLine,mouthPreview]);
  // Simplify: the body as Create will make it, worked out a moment after the body comes to rest.
  // The stage shows that look; a slider or a brush in use shows the whole body again.
  const [simplifyDraft,setSimplifyDraft]=useState(null);
  const simplify=simplifyDraft ?? recipe.simplify, resting=!draft && !strokeBody;
  const [settled,setSimple]=useSimplifiedBody(committedBody.current,recipe,simplify,resting);
  const [closed]=useSimplifiedBody(stageRecipe===active ? null : stageBody,stageRecipe,simplify,resting);
  const createPieces=recipe.simplify>0 && settled?.percent===recipe.simplify ? settled.pieces : null;
  const stagePieces=stageRecipe===active ? settled : closed;
  const look=resting && simplify>0 && stagePieces?.percent===simplify ? stagePieces : null;
  const simpleModel=useMemo(()=>{
    if(!look) return null;
    const model=bodyToModel(look.body,{version:preferences.newModelVersion,recipe:look.recipe,mouthInside:true,pieces:look.pieces});
    const colours=stagePieceColours(look.body,look.pieces);
    model.Geosets.forEach((g,i)=>{g.workingColours=colours[i];});
    return model;
  },[look,preferences.newModelVersion]);
  const [images,setImages]=useState(()=>new Map());
  const [pickingImage,setPickingImage]=useState(false);
  const [textureAssets,setTextureAssets]=useState(null);
  useEffect(()=>{
    const preview=previewAssets([...images.values()]);
    setTextureAssets(preview.assets);
    return preview.release;
  },[images]);
  // Game pictures the body names: its saved textures, and the dark inside of a mouth that opens.
  const hasMouth=bodyFeatures(recipe.params).mouth;
  useEffect(()=>{
    let closed=false;
    const paths=[...new Set([...Object.values(opened.current.textures).map(t=>t.path),...(hasMouth ? [MOUTH_TEXTURE] : [])])];
    if(paths.length) resolveGameFiles(paths,modelPath).then(records=>{
      if(closed) return;
      setImages(previous=>{
        const next=new Map(previous);
        for(const record of records) {
          const name=record.logicalName || record.texturePath || record.name, key=gamePathKey(name);
          if(record.bytes && !next.has(key)) next.set(key,{name,bytes:record.bytes});
        }
        return next.size===previous.size ? previous : next;
      });
    }).catch(()=>{}); // Unavailable saved pictures keep their path and use the viewport checker.
    return ()=>{closed=true;};
  },[modelPath,hasMouth]);
  function pickTexture(asset) {
    const name=asset.name, record={name,bytes:asset.bytes};
    setImages(previous=>new Map(previous).set(gamePathKey(name),record));
    setRecipe(previous=>withTexture(previous,part,{path:name,repeat:pickedTexture(previous,part)?.repeat || 1}));
    setPickingImage(false);
  }
  const createWithTextures=(r,b,extras)=>{
    const paths=new Set(Object.values(r.textures).map(t=>gamePathKey(t.path)));
    if(bodyFeatures(r.params).mouth) paths.add(gamePathKey(MOUTH_TEXTURE));
    const assets=[...images].filter(([key])=>paths.has(key)).map(([,record])=>record);
    onCreate(r,b,{...extras,assets,pieces:createPieces});
  };
  const animations = useBodyAnimations(recipe,committedBody.current,preferences.newModelVersion,createWithTextures,createPieces);
  const [picker,setPicker] = useState(false);
  // No chosen animation is Still: the body in the pose it is shaped in, with its handles. A chosen
  // one shows on the body, moving while Play is on and held on its frame while it is paused.
  // Play from Still asks for the Stand animation, by this mark: the animations may still be on
  // their way (a donor just chosen, a slider just moved), and the body starts moving when they arrive.
  const animatedStage=useMemo(()=>{
    const animated=animations.ready?.model;
    if(!animated) return null;
    const source=(simpleModel || stageModel).Geosets;
    return {...animated,Geosets:animated.Geosets.map((g,i)=>{
      const colours=source[i]?.workingColours;
      return colours && colours.length*3===g.Vertices.length ? {...g,workingColours:colours} : g;
    })};
  },[animations.ready?.model,simpleModel,stageModel]);
  const sequences = animations.ready?.model?.Sequences || [];
  const stand = Math.max(0,sequences.findIndex(seq => seq.Name.toLowerCase() === 'stand'));
  const sequenceIndex = clip == null || !sequences.length ? -1 : clip === STAND ? stand : sequences.findIndex(seq => seq.Name === clip);
  const shown = sequenceIndex >= 0;
  const still = () => { setPlaying(false); setClip(null); };
  const clearAnimations = () => { animations.clear(); still(); };
  // Another unit's animations start Still: the animation picked before may not exist among them.
  useEffect(still,[animations.donor]);
  function togglePlay() {
    if (clip != null) setPlaying(value => !value);
    else { setClip(STAND); setPlaying(true); }
  }
  const panelRecipe=side==='R' ? {...active,params:partParams(active,side)} : active;
  const features = bodyFeatures(panelRecipe.params);
  const mouthModel=useMemo(()=>mouthPreview ? mouthTestModel(simpleModel || stageModel) : null,
    [mouthPreview,simpleModel,stageModel]);
  const toeTotal=(features.toes?panelRecipe.params.toeCount:0)+(features.talon?panelRecipe.params.backToe:0);
  const digit=pickedDigit && part===pickedDigit.part && pickedDigit.index<=(part==='foot'?toeTotal:features.fingers?panelRecipe.params.fingerCount:0) ? pickedDigit : null;
  const digitLabel=digit?.kind==='toe' ? 'Toe '+digit.index : digit?.index===panelRecipe.params.fingerCount ? 'Thumb' : 'Finger '+digit?.index;
  const faceDetail = on => {
    setRecipe(previous => ({ ...previous, cuts:normalizedCuts(previous.cuts,on), params: { ...previous.params, face: on ? 1 : 0 } }));
    if (!on && part === 'face') setPart('head');
  };
  const measured = useRef(body.height), lastPreview = useRef(null);
  if (!draft) measured.current = body.height;
  const height = measured.current;
  if (!frame.current) frame.current = createFrameCoalescer(() => {
    const change = pending.current;
    if (!change) { setDraft(null); return; }
    if (change.stroke) {
      const positions=change.stroke.positions().slice();
      setStrokeBody({...change.body,positions,brushHit:change.hit,normals:bodyNormals(positions,change.body.faces,change.body.twin)});
      return;
    }
    const last = lastPreview.current;
    const same = last?.recipe === change.recipe && last.key === change.key && last.part === change.part && last.side === change.side && last.value === change.value && last.pull === change.pull;
    let next;
    if (same) next = last.next;
    else if(change.key==='texture-repeat') next=withTexture(change.recipe,change.part,{...pickedTexture(change.recipe,change.part),repeat:change.value});
    else if (change.key === 'polygons') next = setPolygonStep(change.recipe,change.part,change.value);
    else {
      next = setBodyParam(change.recipe,change.key,change.value,change.height,change.side,change.part);
      // Worked from the body as it was before this move, so a drag pulls once, however long it is.
      if (change.pull) next = pullTogether(change.recipe,next,change.key,change.side);
    }
    lastPreview.current = { ...change, next };
    // A release of the displayed value adopts the very same recipe. The
    // body memo and Viewport do no second geometry update for that release.
    if (change.commit) { setRecipe(next); setDraft(null); }
    else setDraft(next);
  });
  useEffect(() => () => frame.current.cancel(),[]);
  function preview(key,value) {
    pending.current = value == null ? null : { recipe, key, value, height, part, side, pull };
    if(key==='polygons') {
      work.run('polygons',()=>{if(pending.current?.recipe===current.current){frame.current.schedule();frame.current.flush();}});
    } else frame.current.schedule();
  }
  function commit(key,value) {
    pending.current = { recipe, key, value, height, part, side, pull, commit: true };
    if(key==='polygons') {
      work.run('polygons',()=>{if(pending.current?.recipe===current.current){frame.current.schedule();frame.current.flush();}});
    } else {frame.current.schedule();frame.current.flush();}
  }
  function previewStroke(body,stroke,hit) {
    pending.current={body,stroke,hit}; frame.current.schedule();
  }
  function endStroke(stroke) {
    frame.current.cancel(); pending.current=null; setStrokeBody(null);
    if (!stroke || stroke.positions().every((n,i)=>n===built.positions[i])) return;
    setRecipe(normalizeRecipe({...recipe,sculpt:{...sculptMesh(recipe),deltas:stroke.deltas()}}));
  }
  // A handle on the body is a second view of a slider: while one is dragged its slider follows it.
  const handle = {
    preview: (key,value) => { handled.current = value != null; preview(key,value); },
    commit: (key,value) => { handled.current = false; commit(key,value); },
  };
  // The piece tools show while the picked piece is on the body.
  const pickedPiece=tool==='Parts' && part && piece && pieceOnBody(body,piece) ? piece : null;
  const pieceTools={recipe,tool:pieceTool,setTool:setPieceTool,mirror:pieceMirror,setMirror:setPieceMirror,
    // A piece drag shows its draft once per frame (the tools coalesce it) and is one Undo step at release.
    draft:next=>{frame.current.cancel(); pending.current=null; setDraft(next);},
    commit:next=>{frame.current.cancel(); pending.current=null; setDraft(null); setRecipe(normalizeRecipe(next));}};
  useWindowKeyClaim(({event})=>{
    if(event.key!=='Escape' || !pickedPiece || pickingImage || picker || replace) return false;
    setPiece(null); return true;
  },5);
  const texture=useMemo(()=>pickedTexture(recipe,part),[recipe,part]);
  // Edit UV finishes shaping: the body becomes a model and this piece opens in the UV Wrapper.
  const uvPieceName=texture && part ? bodyPieces(recipe,body).find(piece=>piece.parts.includes(part))?.name : null;
  const following = handled.current && draft;
  function toggleCut(id) {
    setRecipe(previous=>{
      const face=previous.params.face>0, ring=normalizedCuts([id],face);
      const old=normalizedCuts(previous.cuts,face);
      const cuts=old.includes(id)?old.filter(seam=>!ring.includes(seam)):[...old,...ring];
      return {...previous,cuts:normalizedCuts(cuts,face)};
    });
  }
  const mold = BODY_MOLDS.find(item => item.name === recipe.name);
  function chooseMold(next) {
    if (recipe.joined || recipe.pieces || Object.values(recipe.mirror || {}).includes(false) || recipe.scale !== 1 || recipe.sculpt || recipe.simplify || Object.values(recipe.polygons).some(Boolean) || recipe.cuts.length || Object.keys(recipe.textures).length || !mold || [...BODY_PARAMS,{key:'face'},{key:'mouth'}].some(({key}) => recipe.params[key] !== mold.params[key]))
      setReplace(next);
    else acceptMold(next);
  }
  function acceptMold(next) {
    frame.current.cancel(); setDraft(null); setRecipe(normalizeRecipe(next));
    pickPart(null); setReplace(null); still(); setFit(count => count + 1);
  }

  // The right panel is sorted the same way on every part: heading, Polygons, the type buttons, then
  // Shape, Pose, one section per piece and Texture. src/model-maker-panel.js says which slider goes where.
  const foldPart=digit ? digit.kind : part || 'body';
  const panel=panelSections(digit ? digit.kind : part,features,digit ? {fields:individualFields(digit.kind,digit.index)} : undefined);
  const rowRecipe=side==='R' ? {...(following || recipe),params:partParams(following || recipe,side)} : following || recipe;
  const textureName=texture?.path.split(/[\\/]/).at(-1).replace(/\.[^.]+$/,'');
  const section=(id,title,initial,note,children)=><PanelSection key={id} id={id} title={title} note={note}
    open={sectionOpen(folds,foldPart+'/'+id,initial)} onToggle={open=>setFolds(previous=>({...previous,[foldPart+'/'+id]:open}))}>{children}</PanelSection>;
  const choice=(label,values,prefix,key,value)=><div key={prefix} className="model-maker-type"><span>{label}</span> {values.map(item=>
    <button key={item} {...manual(prefix+'-'+item.toLowerCase(),item)} aria-pressed={value===item}
      onClick={()=>setRecipe(setBodyChoice(recipe,key,item))}>{item}</button>)}</div>;
  function sectionRows(item) {
    const rows=[];
    // The hand's starting poses only set its Pose sliders, so they sit above them.
    if(item.kind==='pose' && part==='hand' && !digit && panelRecipe.params.handType==='Fingers') rows.push(
      <div key="hand-pose" className="model-maker-type">{handPoses.map(([name,label,tip])=>
        <button key={name} {...manual('hand-pose-'+name.toLowerCase(),label)} title={tip} aria-pressed={handPoseIs(active,name,side)}
          onClick={()=>setRecipe(setHandPose(recipe,name,side))}>{label}</button>)}</div>);
    item.rows.forEach((row,index)=>{
      if(row.place && !item.rows[index-1]?.place) rows.push(<div key="placement" className="model-maker-placement" title={placementTip}>Placement (both sides)</div>);
      rows.push(<BodySlider key={row.field.key} field={row.field} shown={row.label} recipe={rowRecipe} height={following ? body.height : height} body={body} preview={preview} commit={commit}/>);
      // A piece's own choice sits right under the slider that adds it.
      if(index===0 && item.piece==='beard' && features.beard) rows.push(choice('Style',['Full','Pointed','Forked'],'beard','beardStyle',recipe.params.beardStyle));
      if(index===0 && item.piece==='tail' && features.tail) rows.push(choice('maker\u0004End',['Point','Spade','Tuft','Club'],'tail-end','tailEnd',recipe.params.tailEnd));
    });
    // A setting of the body itself: ticking it changes the body, and it is saved with it.
    if(!part && item.id==='shape') rows.push(<div key="smooth-joins" className="model-maker-type">
      <label title={smoothTip}><input type="checkbox" {...manual('smooth-joins','Smooth armpits and hips')}
        checked={recipe.joined} onChange={event=>setRecipe({...recipe,joined:event.target.checked})}/>Smooth armpits and hips</label></div>);
    if(item.piece==='mouth' && part==='face' && features.mouth) rows.push(
      <BodySlider key="mouth-peek" field={mouthPeekField} range={{min:0,max:100,step:5,value:mouthPeek}} output={percent}
        preview={(_,value)=>{if(value!=null) setMouthPeek(value);}} commit={(_,value)=>setMouthPeek(value)}/>,
      <div key="test-mouth" className="model-maker-type"><button {...manual('test-mouth','Test mouth')} aria-pressed={mouthPreview}
        title={testMouthTip} onClick={testMouth}>Test mouth</button></div>);
    return rows;
  }

  return <ToolWindow title="Model Maker" className="re-window model-maker-window" headerClass="re-caption" closeClass="re-caption-close"
    overlayClass="resource-editor model-maker" onClose={onClose} sectionProps={{ 'data-hotkey-scope': 'model-maker', 'aria-busy':!!work.busy }}
    unapplied={JSON.stringify(recipe) !== JSON.stringify(opened.current)}
    after={pickingImage ? <TextureLibrary model={stageModel} modelPath={modelPath} onClose={()=>setPickingImage(false)} onSelectTexture={pickTexture} selectLabel="Use texture"/> : picker ? <TransferLibraryPicker onPick={animations.pick} onClose={() => setPicker(false)}/> : replace && <Dialog title="Replace the current body?" overlayClass="model-maker-confirm"
      onClose={() => setReplace(null)} onSubmit={() => acceptMold(replace)}/>}>
    <div className="model-maker-detail">
      <span title={detailTip}>Detail</span>
      {Object.entries(BODY_DETAILS).map(([id,{name}]) =>
        <button key={id} {...manual('detail-' + id,name)} title={detailTip} aria-pressed={recipe.detail === id}
          disabled={!!work.busy} onClick={() => {if(recipe.detail!==id) work.run('detail-'+id,()=>setRecipe(previous=>({...previous,detail:id})));}}><BusyLabel busy={work.busy==='detail-'+id} idle={name}/></button>)}
      {/* A way of moving, like Mirror for the brushes: it never changes with the picked part, and
          ticking it changes nothing on the body. */}
      <label className="model-maker-joined" title={pullTip}><input type="checkbox" {...manual('joined','Pull together')}
        checked={pull} onChange={event=>setPull(event.target.checked)}/>Pull together</label>
      <span>Tool</span>
      {Object.entries(tools).map(([name,tip])=><button key={name} {...manual('tool-'+name.toLowerCase(),name)}
        aria-pressed={tool===name} title={tip} onClick={()=>setTool(name)}>{name}</button>)}
      {/* A shaping tool's own controls sit up here, next to the tool, where the eye already is. Their
          room is kept for every tool, so choosing one never moves the stage. */}
      {tool==='Parts' || tool==='Cut' ? <span className="model-maker-tool-options" aria-hidden="true" style={{visibility:'hidden'}}/>
      : <span className="model-maker-tool-options">
        {tool==='Outline' ? <>
          <span className="model-maker-tool-hint" role="status">{outlinePoints ? 'Click more points, or drag a gold point.' : 'Click points along an edge.'}</span>
          <button {...manual('new-outline','New outline')} disabled={!outlinePoints} title="Starts a new outline. What you shaped stays."
            onClick={()=>setOutlineKey(key=>key+1)}>New outline</button>
        </> : <BodySlider field={sizeField} range={{min:2,max:40,step:1,value:size}} output={percent}
          preview={()=>{}} commit={(_,value)=>setSize(value)}/>}
        {tool!=='Pull' && tool!=='Outline' && <BodySlider field={strengthField} range={{min:5,max:100,step:5,value:strength}} output={percent}
          preview={()=>{}} commit={(_,value)=>setStrength(value)}/>}
        <label title="Does the same on the other side of the body."><input type="checkbox" {...manual('mirror','Mirror')}
          checked={mirror} onChange={event=>setMirror(event.target.checked)}/>Mirror</label>
        <button {...manual('clear-shaping','Clear shaping')} title="Removes everything shaped by hand. Sliders stay."
          disabled={!recipe.sculpt} onClick={()=>setRecipe(clearSculpt(recipe))}>Clear shaping</button>
      </span>}
      {animations.donor && <>
        <button {...manual('play','Play')} aria-pressed={wanted} onClick={togglePlay}
          title={playTip}>{wanted ? 'Pause' : 'Play'}</button>
        <select {...manual('animation','Animation')} aria-label="Animation" title={playTip} value={shown ? sequences[sequenceIndex].Name : ''}
          onChange={event => { if (event.target.value) { setClip(event.target.value); setPlaying(true); } else still(); }}>
          <option value="">Still</option>
          {sequences.map((seq,i) => <option key={i} value={seq.Name}>{seq.Name}</option>)}
        </select>
      </>}
      {work.busy==='polygons' && <span className="busy-delay" role="status">Working…</span>}
      <span className="model-maker-counts">{body.counts.triangles} <span>triangles</span> · {body.counts.vertices} <span>vertices</span></span>
    </div>
    <div className="model-maker-body">
      <div className="model-maker-molds">
        {BODY_MOLDS.map(item => <button key={item.id} {...manual('mold-' + item.id,item.name)}
          aria-pressed={recipe.name === item.name} onClick={() => chooseMold(item)}>{item.name}</button>)}
        <span>Animations</span>
        {animations.donor && <button {...manual('animations-chosen','Animations')} aria-pressed="true">{animations.donor.name.replace(/\.(mdx|mdl)$/i,'')}</button>}
        <button {...manual('animations-none','None')} aria-pressed={!animations.donor} onClick={clearAnimations}
          title="A still body with its own bones.">None</button>
        <button {...manual('animations-library','Library...')} aria-pressed="false" onClick={() => setPicker(true)}
          title="Use the skeleton and animations of a Warcraft III unit.">Library...</button>
        <button {...manual('animations-open','Open file...')} aria-pressed="false" onClick={animations.open}
          title="Use the skeleton and animations of a model file.">Open file...</button>
      </div>
      <ModelMakerStage piece={pickedPiece} pieceTools={pieceTools} mouthTest={mouthTest} seam={seam} outlineKey={outlineKey} onOutline={setOutlinePoints} model={tool==='Outline' ? stageModel : simpleModel || stageModel} textureAssets={textureAssets} toggleCut={toggleCut} tool={tool} brush={{size,strength,mirror}} previewStroke={previewStroke} endStroke={endStroke} still={clip==null} play={mouthPreview || shown} playing={mouthPreview || playing} animatedModel={mouthModel || animatedStage} sequenceIndex={mouthPreview ? 0 : sequenceIndex} body={body} recipe={recipe} height={height} part={part} digit={digit} side={side} onPart={pickPart} fit={fit}
        preview={handle.preview} commit={handle.commit} preferences={preferences}/>
      <div className="model-maker-controls" ref={controls} data-part={part || 'body'}>
        {tool==='Cut' ? <><h3>Cut</h3>{bodyPieces(active,body).map(piece=><div key={piece.name} data-piece={piece.name}>{piece.name}</div>)}</> : tool!=='Parts' ? <>
          <h3>{tool}</h3>
          <p>{tools[tool]}</p>
        </> : <>
        <PanelHeading part={part} digit={digit} digitLabel={digitLabel} features={features} onPart={pickPart}>
          {part && <span className="model-maker-mirror">
            <label title="Does the same on the other side of the body."><input type="checkbox" {...manual('mirror-'+part,'Mirror')}
              checked={recipe.mirror?.[part]!==false} onChange={event=>setRecipe(setPartMirror(recipe,part,event.target.checked))}/>Mirror</label>
            {recipe.mirror?.[part]===false && [['L','Left'],['R','Right']].map(([id,label])=>
              <button key={id} {...manual('side-'+part+'-'+id,label)} aria-pressed={side===id}
                onClick={()=>setSides(previous=>({...previous,[part]:id}))}>{label}</button>)}
            {!digit && <button {...manual('reset-'+part,'Reset')} title={partResetTip} disabled={!partChanged(recipe,part)}
              onClick={()=>setRecipe(resetPart(recipe,part))}>Reset</button>}
          </span>}
        </PanelHeading>
        {!digit && <BodySlider field={part === 'face' ? facePolygonField : polygonField}
          range={{min:0,max:3,step:1,value:polygonStep(recipe,part)}}
          output={part === 'face' ? faceTimes : level => '×' + 4**level} preview={preview} commit={commit}/>}
        {/* The choices that change which sliders there are: one row, never folded. */}
        {(part === 'head' || part === 'face') && <div className="model-maker-type">
          <button className="model-maker-face" {...manual('face-detail','Face detail')}
            title={faceTip} aria-pressed={features.face} onClick={() => faceDetail(!features.face)}>Face detail</button>
          {features.face && <button className="model-maker-face" {...manual('mouth','Mouth')}
            title={mouthTip} aria-pressed={features.mouth}
            onClick={() => {
              setRecipe(previous => features.mouth ? {...previous,params:{...previous.params,mouth:0}} : closedMouthRecipe(previous));
              // Its sliders are in the face's Mouth section.
              if (!features.mouth) setPart('face');
            }}>Mouth</button>}
        </div>}
        {part==='hand' && !digit && <div className="model-maker-type"><span>Hand</span> {['Fist','Fingers'].map(type=>
          <button key={type} {...manual('hand-'+type.toLowerCase(),type)} aria-pressed={panelRecipe.params.handType===type}
            onClick={()=>setRecipe(setBodyChoice(recipe,'handType',type,side))}>{type}</button>)}</div>}
        {part==='foot' && !digit && <div className="model-maker-type"><span>Foot</span> {['Block','Toes','Talon'].map(type=>
          <button key={type} {...manual('foot-'+type.toLowerCase(),type)} aria-pressed={panelRecipe.params.footType===type}
            onClick={()=>setRecipe(setBodyChoice(recipe,'footType',type,side))}>{type}</button>)}</div>}
        {panel.map(item=>section(item.id,item.title,item.defaultOpen,sectionNote(item,panelRecipe.params),sectionRows(item)))}
        {!part && section('parts','Parts',false,null,<PartsMap features={features} onPart={pickPart}/>)}
        {!part && section('pieces','Pieces',true,null,<PiecesMap features={features} onPiece={(owner,id)=>{pickPart(owner); openSection(owner,id);}}/>)}
        {!digit && section('texture','Texture',false,texture ? textureName : 'clay',<>
          <div className="model-maker-type"><button {...manual('texture-choose','Texture')} onClick={()=>setPickingImage(true)}
            title="Pick a picture for this piece from the model's own or the game's textures.">{texture ? textureName : 'Choose...'}</button>
            {texture && <button {...manual('texture-clear','Clear')} title="Back to clay." onClick={()=>setRecipe(withTexture(recipe,part,null))}>Clear</button>}
            {uvPieceName && <button {...manual('edit-uv','Edit UV')} title={editUVTip} disabled={animations.waiting || (recipe.simplify>0 && !createPieces)}
              onClick={()=>work.run('edit-uv',()=>animations.create({uvPiece:uvPieceName}))}><BusyLabel busy={work.busy==='edit-uv'} idle="Edit UV"/></button>}
          </div>
          {texture && <BodySlider field={textureRepeatField} range={{min:1,max:8,step:1,value:texture.repeat}}
            preview={preview} commit={commit}/>}
        </>)}
        </>}
      </div>
    </div>
    <footer className="model-maker-footer">
      <div className="model-maker-simplify">
        <BodySlider field={simplifyField} range={{min:0,max:100,step:5,value:recipe.simplify}} output={percent}
          preview={(_,value)=>setSimplifyDraft(value)} commit={(_,value)=>{
            // What was worked out while the slider moved is the same body: it stays on the stage.
            const next={...recipe,simplify:value};
            setSimple(previous=>previous && previous.recipe===recipe && previous.percent===value ? {...previous,recipe:next} : previous);
            setSimplifyDraft(null); setRecipe(next);
          }}/>
        {simplify>0 && <span className="model-maker-simplified" role="status">{look ? pieceTriangles(look.pieces) : '…'} <span>triangles</span></span>}
      </div>
      {animations.message && <span role="status">{animations.message}</span>}
      <button disabled={animations.waiting} data-hotkey="model-maker:cancel" data-hotkey-manual data-hotkey-label="Cancel" onClick={onClose}>Cancel</button>
      <button data-hotkey="model-maker:create" data-hotkey-manual data-hotkey-label="Create" title={finishTip}
        disabled={animations.waiting || (recipe.simplify>0 && !createPieces)} onClick={()=>work.run('finish',()=>animations.create())}><BusyLabel busy={work.busy==='finish'} idle="Finish shaping"/></button>
    </footer>
  </ToolWindow>;
}

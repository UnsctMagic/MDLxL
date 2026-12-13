import React from 'react';
import { getLanguage, translate } from '../src/localization.js';
const textProps=['title','aria-label','aria-description','placeholder','alt','data-hotkey-label'];
function textChildren(value){return typeof value==='string'?translate(value):Array.isArray(value)?value.map(textChildren):value;}
const CONTEXT='\u0004';
function hasContext(value){return typeof value==='string'?value.includes(CONTEXT):Array.isArray(value)&&value.some(hasContext);}
/** English shows the written text as is, except "context\u0004Text" labels, which still lose their context. */
function needsTranslation(props,children){
  if(getLanguage()!=='en')return true;
  if(props){for(const key of textProps)if(hasContext(props[key]))return true;if(hasContext(props.label)||hasContext(props.value)||hasContext(props.children))return true;}
  return hasContext(children);
}
/** JSX presentation adapter. Preserve original values, event handlers, IDs and refs. */
export function localizedCreateElement(type, props, ...children) {
  // Every element of every redraw passes here: in English, skip the copies when nothing needs changing.
  // Options keep their full path: they always need their implicit value fixed to the English label.
  if(typeof type!=='string' || props?.translate==='no' || (type!=='option' && !needsTranslation(props,children)))return React.createElement(type,props,...children);
  const next={...props};for(const key of textProps)if(typeof next[key]==='string')next[key]=translate(next[key]);
  // An option's implicit value must not change when its visible label changes.
  if(type==='option' && next.value===undefined && children.length===1 && typeof children[0]==='string')next.value=children[0];
  if(type==='optgroup' && typeof next.label==='string')next.label=translate(next.label);
  if(type==='input' && ['button','submit','reset'].includes(next.type))next.value=translate(next.value);
  if(next.children!==undefined)next.children=textChildren(next.children);
  return React.createElement(type,next,...(['textarea','script','style','code','pre'].includes(type)?children:children.map(textChildren)));
}

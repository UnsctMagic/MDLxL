import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEEL_ROWS } from '../src/tune-feel.js';
import { buildManifest } from '../scripts/hotkey-manifest.mjs';
const catalog = locale => JSON.parse(readFileSync(new URL('../src/locales/'+locale+'.json',import.meta.url), 'utf8'));
test('every Tune label and tooltip is available in all five catalogs',()=>{
  const keys = ["Tune","Edit an animation","Change one of this model's animations and save over it","Edited","From {0}","Use own motion","Drop the taken movement and go back to this animation's own","Motion","How much this part moves. Under 100% calmer, over 100% bigger. 0% holds its average pose.","Bend {0}","Elbow","Knee","Folds the joint further (plus) or opens it (minus).","Reset part","Remove every change to this part","Save over {0}. Undo brings the old one back.","Saved","Cancel","Save","Feel","THUNK","Flinch","THUNK here","Flinch here","This model has nothing for this."].concat(FEEL_ROWS.flatMap(([,label,,tip])=>[label,tip]));
  for (const locale of ['es','ru','zh','fr','de']) for (const key of keys) assert.ok(catalogs[locale][key],locale+' '+key);
});
const catalogs = Object.fromEntries(['es','ru','zh','fr','de'].map(k=>[k,catalog(k)]));
test('Tune mode, actions, hits, part rows and Feel rows appear in the bindable manifest',()=>{
  const ids = new Set(buildManifest().map(entry=>entry.id));
  const names = ['mode-tune','tune-save','tune-cancel','reset-part','use-own-motion','thunk-here','flinch-here','hit-thunks','hit-flinches','tune-part-armR',...FEEL_ROWS.map(([k])=>'feel-'+k)];
  for (const name of names) assert.ok(ids.has('transfer:'+name),name);
});

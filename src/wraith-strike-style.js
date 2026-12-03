import {RIBBON_SWEEPS,sweepEmitters,sweepRibbonStyle} from './ribbon-sweeps.js';
import {RIBBON_TEXTURE,STARTER_TEXTURE} from './particle-starters.js';

// Wraith Strike variations: the same strike in the elements of Add ribbon's sweeps.
// Everything is stock Warcraft III art. Spirit is the original teal strike and
// writes exactly the native data it always did.
const T='Textures\\';
export const SHELL_BASE=T+'Ice3b.blp';
// The tint is multiplied by the picture under it. Ice is blue, so under it a tint led by
// red turns green: those tints get plain white, which shows the tint as chosen.
export const SHELL_WARM=T+'white.blp';
export const SHELL_BASES=[SHELL_BASE,SHELL_WARM];
const shellBase=tint=>tint[0]>Math.max(tint[1],tint[2])?SHELL_WARM:SHELL_BASE;
export const SHELL_ARC='Doodads\\Cinematic\\Lightningbolt\\Lightning4b.blp';
const PUFFS='ReplaceableTextures\\Weather\\Clouds8x8.blp';
// Black cannot be added as light: it is drawn over the scene with a picture that fades out at its edges.
const BLOT=T+'Shadow.blp',BLACKS=[[.1,.1,.1],[.04,.04,.04],[0,0,0]],INK=[220,130,0];

// What a variation adds to its sweep: the shell tint (the ribbon colour unless given)
// and the cloud puffs. `extras` are the weapon particles and the hit burst.
// A variation of its own (no sweep of Add ribbon) names the `sweep` it starts from and its `label`.
const OWN={
 spirit:{tint:[.28,1,.5],extras:false,clouds:{colors:[[.22,.95,.5],[.08,.65,.42],[0,.22,.2]]}},
 fire:{clouds:{texture:T+'Clouds8x8Fire.blp',colors:[[1,.72,.22],[1,.4,.05],[.5,.1,0]],gravity:-60}},
 frost:{clouds:{colors:[[.78,.92,1],[.42,.72,1],[.2,.45,1]],gravity:20}},
 lightning:{base:SHELL_WARM,clouds:{colors:[[.75,.85,1],[.4,.6,1],[.15,.25,.8]]}},
 fel:{clouds:{colors:[[.9,1,.5],[.3,.95,.05],[.04,.4,0]],gravity:-40}},
 shadow:{clouds:{texture:T+'Clouds8x8Black.blp',filter:0,colors:[[.51,.51,.51],[.29,.29,.29],[.13,.13,.13]],alpha:[150,70,0]}},
 // Ice is half see-through; the black body is drawn solid, over plain white.
 dark:{label:'Dark shadow',sweep:'shadow',tint:[0,0,0],base:SHELL_WARM,ribbon:{Color:[0,0,0],Alpha:.7},trail:{texture:BLOT,filter:2},
  flash:{texture:BLOT,filter:0,colors:[[0,0,0],[0,0,0],[0,0,0]]},
  // Only the sweep's smoke, in black.
  emitters:list=>list.filter(emitter=>emitter.FilterMode===0).map(emitter=>({...emitter,colors:BLACKS,Alpha:INK})),
  clouds:{texture:T+'Clouds8x8Black.blp',filter:0,colors:BLACKS,alpha:INK}},
 holy:{clouds:{colors:[[1,.9,.5],[1,.75,.25],[.6,.35,.05]],gravity:-30}},
 arcane:{clouds:{colors:[[1,.55,.9],[.9,.3,.8],[.4,.2,.7]]}},
 blood:{clouds:{colors:[[.9,.06,.05],[.72,.04,.04],[.4,.02,.05]],gravity:30}},
};

/** [id, name] for the Variation choice. Spirit, the original, comes first. */
const sweepOf=variation=>OWN[variation].sweep??variation;
const named=id=>[id,OWN[id].label??RIBBON_SWEEPS.find(([sweep])=>sweep===id)[1]];
export const WRAITH_VARIATIONS=[named('spirit'),...Object.keys(OWN).filter(id=>id!=='spirit').map(named)];
/** [id, name] of the parts of a strike, each with its own on/off switch. `vanish` is the body's own disappearing. */
export const WRAITH_LAYERS=[['vanish','Disappearing'],['shell','Body glow'],['clouds','Clouds'],['trail','Weapon trail'],['particles','Weapon particles'],['burst','Hit burst']];
/** Slider ranges as [min, max, step]. */
export const WRAITH_BOUNDS={glow:[.2,1.5,.05],thickness:[0,5,.1],clouds:[.2,2,.05],trail:[.05,1.5,.05],particles:[.2,2,.05],burst:[.5,3,.1]};

const plain=values=>Array.from(values,value=>Math.round(value*1e4)/1e4);
const mix=(colour,white,keep)=>colour.map(value=>(value*keep+white*(1-keep)));
// Born light, the chosen colour halfway, dark at the end.
const ramp=colour=>[mix(colour,1,.5),[...colour],mix(colour,0,.3)];

/** The colour a variation starts with: its shell tint. */
export function wraithTint(variation){
 if(!OWN[variation])throw Error('Unknown variation.');
 return OWN[variation].tint??plain(sweepRibbonStyle(sweepOf(variation)).Color);
}
/** A variation's starting settings. `tint` null keeps the variation's own colours. */
export function wraithSettings(variation='spirit'){
 if(!OWN[variation])throw Error('Unknown variation.');
 const extras=OWN[variation].extras!==false;
 return {variation,tint:null,layers:{vanish:true,shell:true,clouds:true,trail:true,particles:extras,burst:extras},
  glow:1,thickness:1,clouds:1,trail:plain([sweepRibbonStyle(sweepOf(variation)).LifeSpan])[0],particles:1,burst:1};
}
/** Settings as native looks: what each part of the strike is drawn with. */
export function wraithStyle(settings){
 const start=wraithSettings(settings?.variation),s={...start,...settings,layers:{...start.layers,...settings?.layers}};
 const own=OWN[s.variation],custom=s.tint?ramp(s.tint):null,tint=s.tint?[...s.tint]:wraithTint(s.variation);
 const ribbon=Object.assign(sweepRibbonStyle(sweepOf(s.variation)),own.ribbon&&{...own.ribbon,Color:new Float32Array(own.ribbon.Color)});
 ribbon.LifeSpan=s.trail;
 if(s.tint)ribbon.Color=new Float32Array(s.tint);
 const listed=sweepEmitters(sweepOf(s.variation)),emitters=(own.emitters?own.emitters(listed):listed).map(emitter=>custom?{...emitter,colors:custom}:emitter);
 return {variation:s.variation,tint,
  // The untouched original: older hand-made strikes are recognised and reused only for it.
  original:s.variation==='spirit'&&!s.tint&&s.clouds===1,
  vanish:{on:s.layers.vanish},
  shell:{on:s.layers.shell,glow:s.glow,thickness:s.thickness,base:own.base&&!s.tint?own.base:shellBase(tint),arc:SHELL_ARC},
  clouds:{on:s.layers.clouds,amount:s.clouds,texture:own.clouds.texture??PUFFS,filter:own.clouds.filter??1,
   gravity:own.clouds.gravity??-8,alpha:own.clouds.alpha??[50,110,0],colors:custom??own.clouds.colors},
  trail:{on:s.layers.trail,ribbon,texture:own.trail?.texture??RIBBON_TEXTURE,filter:own.trail?.filter??null},
  particles:{on:s.layers.particles,amount:s.particles,emitters},
  burst:{on:s.layers.burst,size:s.burst,colors:own.flash?.colors??[mix(tint,1,.55),tint,mix(tint,0,.4)],sparks:emitters.at(-1),
   flash:{texture:own.flash?.texture??STARTER_TEXTURE,filter:own.flash?.filter??1}},
 };
}
/** Every stock picture a variation can draw with, for the preview to load. */
export function wraithTextures(variation='spirit'){
 const style=wraithStyle({variation});
 return [...new Set([...SHELL_BASES,style.shell.arc,style.clouds.texture,style.trail.texture,style.burst.flash.texture,...style.particles.emitters.map(emitter=>emitter.texture)])];
}

// Experimental looks (owner, 1 December 2026): kinds of skin layering. Each is one native picture with gaps, laid
// over the part's own skin, so the skin shows through. Same data format as the library, so every FX control edits them.
// Round 2 (owner, same day): Feathers and Frost lace left; Blood splatter and Chains gained variations (other native
// pictures of the same kind); Terrain patches lays the corner pieces of a terrain sheet over the skin, as he does by
// hand with Basalt; every repeating picture shows Density in its main controls.
import {vary} from './fx-technique-looks.js';
const tex=name=>'Textures\\'+name+'.blp';
const splat=name=>'ReplaceableTextures\\Splats\\'+name+'.blp';
// A still picture over the skin, drawn see-through so its own gaps stay open (the Blend the owner's dragon overlays use).
// even: the picture keeps one size all over the part (repeats across the square root of the part's surface).
const pattern=(label,image,even,extra={})=>({type:'Moving skin',label,image,bodyUV:true,fixed:true,filter:2,even,strength:1,tint:[1,1,1],...extra});
// The corner pieces of a terrain sheet (its left square: sixteen cells whose edges are see-through). Every piece of the
// part gets the left half of them, so about half of it is covered, with the sheet's own ragged edge. wide: a sheet
// twice as wide as tall keeps its corner pieces in the left half.
const patch=(label,path,wide=false)=>({type:'Moving skin',label,image:'TerrainArt\\'+path+'.blp',atlasRect:wide?[0,0,.25,1]:[0,0,.5,1],bodyUV:true,fixed:true,base:true,filter:2,strength:1,tint:[1,1,1]});
const make=(id,name,...layers)=>({id:'exp-'+id,name,group:'Experimental',loop:3000,palette:'native',asOverlay:true,layers});
const CHAIN='UI\\Glues\\SinglePlayer\\HumanCampaign3D\\Chains.blp',SILVER='UI\\Glues\\MainMenu\\MainMenu3d_exp\\Chains_silver.blp';

export const EXPERIMENTAL_LOOKS=[
 // Woven mesh: a knotted rope net.
 make('netting','Netting',pattern('Rope net',tex('ensnare'),[5,2.5])),
 // Strands: the Web spell's sticky web.
 make('webbing','Webbing',pattern('Web','Abilities\\Spells\\Undead\\Web\\Web.blp',[1.4,2.8],{upright:true})),
 // Wrapped bands: rows of chain links, and other bindings.
 vary(make('chains','Chains'),[
  {id:'iron',name:'Iron chains',layers:[pattern('Chain links',CHAIN,[5.5,11],{upright:true})]},
  {id:'silver',name:'Silver chains',layers:[pattern('Silver links',SILVER,[5.5,11],{upright:true})]},
  {id:'mail',name:'Chain mail',layers:[pattern('Mail links',SILVER,[13,26],{upright:true})]},
  {id:'ropes',name:'Ropes',layers:[pattern('Rope loops','Doodads\\LordaeronSummer\\Structures\\BridgeLog\\Bridge_Rope.blp',[2.5,10],{upright:true})]},
 ]),
 // Hanging growth: vines hang down the part; the roots are offered, off.
 make('hanging-vines','Hanging vines',
  pattern('Vines',tex('RuinsVines'),2.6,{upright:true}),
  pattern('Roots','UI\\Glues\\SinglePlayer\\NightElfCampaign3D\\AzsharaTreeVine01.blp',[3.4,1.7],{upright:true,enabled:false})),
 // Scattered objects: shells and starfish; coral is offered, off.
 make('shells','Shells',
  pattern('Shells',tex('Ruins_shells'),3.4),
  pattern('Coral',tex('Coral_Formations'),3,{enabled:false})),
 // Dark line work: fracture lines.
 make('cracks','Cracks',pattern('Cracks',splat('ThunderClapUbersplat'),3.2)),
 // Soft blotches: burn patches.
 make('scorch-marks','Scorch marks',pattern('Scorch',splat('ScorchedUberSplat'),1.8,{strength:.85})),
 // Blood. Smears is the owner's Khorne basher: the blood trail picture, see-through at three quarters.
 vary(make('blood-splatter','Blood splatter'),[
  {id:'smears',name:'Smears',layers:[pattern('Blood smears',tex('OrcBloodTailParticle0'),4,{strength:.75})]},
  {id:'drops',name:'Drops',layers:[pattern('Blood drops',tex('BloodSplash'),2.4)]},
  {id:'fine',name:'Fine drops',layers:[pattern('Fine blood drops','Units\\Creeps\\ForgottenOne\\BloodSplash16.blp',2)]},
  {id:'splashes',name:'Splashes',layers:[pattern('Blood splashes',tex('BloodSput'),3)]},
  {id:'spray',name:'Spray',layers:[pattern('Blood spray',tex('BloodBlobs1'),3)]},
 ]),
 // Part stone, part skin: the corner pieces of a terrain sheet (the owner's Basalt technique).
 vary(make('terrain-patches','Terrain patches'),[
  {id:'dark-rock',name:'Dark rock',layers:[patch('Dark rock','Dungeon\\Cave_DarkRocks')]},
  {id:'grey-stone',name:'Grey stone',layers:[patch('Grey stone','Dungeon\\Cave_GreyStones',true)]},
  {id:'lava',name:'Lava',layers:[patch('Lava patches','Dungeon\\Cave_Lava')]},
  {id:'lava-cracks',name:'Lava cracks',layers:[patch('Lava crack patches','Dungeon\\Cave_LavaCracks',true)]},
  {id:'ice',name:'Cracked ice',layers:[patch('Ice patches','Icecrown\\Ice_Cracks')]},
  {id:'snow',name:'Snow',layers:[patch('Snow patches','Northrend\\North_Snow',true)]},
  {id:'vines',name:'Vine mat',layers:[patch('Vine patches','Ashenvale\\Ashen_Vines')]},
  {id:'poison',name:'Poison',layers:[patch('Poison patches','Felwood\\Felwood_Poison',true)]},
 ]),
];

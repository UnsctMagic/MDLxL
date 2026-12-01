// Experimental looks (owner, 1 December 2026): kinds of skin layering. Each is one native picture with gaps, laid
// over the part's own skin, so the skin shows through. Same data format as the library, so every FX control edits them.
// Round 2 (owner, same day): Feathers and Frost lace left; Blood splatter and Chains gained variations (other native
// pictures of the same kind); Terrain patches lays the corner pieces of a terrain sheet over the skin, as he does by
// hand with Basalt; every repeating picture shows Density in its main controls.
// Same day the owner had them filed into the existing folders; LIBRARY in global-animation-looks.js places them.
import {vary} from './fx-technique-looks.js';
const tex=name=>'Textures\\'+name+'.blp';
const splat=name=>'ReplaceableTextures\\Splats\\'+name+'.blp';
// A still picture over the skin, drawn see-through so its own gaps stay open (the Blend the owner's dragon overlays use).
// even: the picture keeps one size all over the part (repeats across the square root of the part's surface).
const pattern=(label,image,even,extra={})=>({type:'Moving skin',label,image,bodyUV:true,fixed:true,filter:2,even,strength:1,tint:[1,1,1],...extra});
// One corner piece of a terrain sheet, as Basalt's Black stone uses it: half of one of the sheet's sixteen corner cells
// (24 x 47 texels reach the part), so every piece of the part shows a few large stones and one ragged gap. area: the
// half cell on that sheet covered most like Basalt's piece of Cave_DarkRocks (73%), measured on the game's own sheets.
// Round 3 (owner: the first patches were "nothing like the screenshot"): those took eight whole cells, so the stones
// came out as fine gravel in large blobs with straight cuts between cells.
const patch=(label,path,area)=>({type:'Moving skin',label,image:'TerrainArt\\'+path+'.blp',atlasRect:area,bodyUV:true,fixed:true,base:true,filter:2,strength:1,tint:[1,1,1]});
const make=(id,name,...layers)=>({id:'exp-'+id,name,group:'',loop:3000,palette:'native',asOverlay:true,layers});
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
 // Part stone, part skin: one corner piece of a terrain sheet (the owner's Basalt). Dark rock is Basalt's own piece.
 vary(make('terrain-patches','Terrain patches'),[
  {id:'dark-rock',name:'Dark rock',layers:[patch('Dark rock','Dungeon\\Cave_DarkRocks',[.625,.25,.125,.25])]},
  {id:'grey-stone',name:'Grey stone',layers:[patch('Grey stone','Dungeon\\Cave_GreyStones',[.0625,.75,.0625,.25])]},
  {id:'lava',name:'Lava',layers:[patch('Lava patches','Dungeon\\Cave_Lava',[.875,0,.125,.25])]},
  {id:'lava-cracks',name:'Lava cracks',layers:[patch('Lava crack patches','Dungeon\\Cave_LavaCracks',[.29688,.25,.0625,.25])]},
  {id:'ice',name:'Cracked ice',layers:[patch('Ice patches','Icecrown\\Ice_Cracks',[.84375,.5,.125,.25])]},
  {id:'snow',name:'Snow',layers:[patch('Snow patches','Northrend\\North_Snow',[.40625,.25,.0625,.25])]},
  {id:'vines',name:'Vine mat',layers:[patch('Vine patches','Ashenvale\\Ashen_Vines',[.375,.5,.125,.25])]},
  {id:'poison',name:'Poison',layers:[patch('Poison patches','Felwood\\Felwood_Poison',[.29688,.25,.0625,.25])]},
 ]),
];

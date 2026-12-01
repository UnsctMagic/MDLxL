// Experimental looks (owner, 1 December 2026): ten kinds of skin layering. Each is one native picture with gaps,
// laid over the part's own skin, so the skin shows through. One started layer per look; a second is offered, off.
// Same data format as the library, so every FX control edits them unchanged.
const tex=name=>'Textures\\'+name+'.blp';
const splat=name=>'ReplaceableTextures\\Splats\\'+name+'.blp';
// A still picture over the skin, drawn see-through so its own gaps stay open (the Blend the owner's dragon overlays use).
// even: the picture keeps one size all over the part (repeats across the square root of the part's surface).
const pattern=(label,image,even,extra={})=>({type:'Moving skin',label,image,bodyUV:true,fixed:true,filter:2,even,strength:1,tint:[1,1,1],...extra});
const make=(id,name,...layers)=>({id:'exp-'+id,name,group:'Experimental',loop:3000,palette:'native',asOverlay:true,layers});

export const EXPERIMENTAL_LOOKS=[
 // Woven mesh: a knotted rope net.
 make('netting','Netting',pattern('Rope net',tex('ensnare'),[5,2.5])),
 // Strands: the Web spell's sticky web.
 make('webbing','Webbing',pattern('Web','Abilities\\Spells\\Undead\\Web\\Web.blp',[1.4,2.8],{upright:true})),
 // Wrapped bands: rows of iron chain links.
 make('chains','Chains',pattern('Chain links','UI\\Glues\\SinglePlayer\\HumanCampaign3D\\Chains.blp',[5.5,11],{upright:true})),
 // Hanging growth: vines hang down the part; the roots are offered, off.
 make('hanging-vines','Hanging vines',
  pattern('Vines',tex('RuinsVines'),2.6,{upright:true}),
  pattern('Roots','UI\\Glues\\SinglePlayer\\NightElfCampaign3D\\AzsharaTreeVine01.blp',[3.4,1.7],{upright:true,enabled:false})),
 // Overlapping pieces: rows of feathers, tips down.
 make('feathers','Feathers',pattern('Feathers',tex('Feather'),[13,6.5],{upright:true})),
 // Scattered objects: shells and starfish; coral is offered, off.
 make('shells','Shells',
  pattern('Shells',tex('Ruins_shells'),3.4),
  pattern('Coral',tex('Coral_Formations'),3,{enabled:false})),
 // Dark line work: fracture lines.
 make('cracks','Cracks',pattern('Cracks',splat('ThunderClapUbersplat'),3.2)),
 // Soft blotches: burn patches, one to a piece of the part.
 make('scorch-marks','Scorch marks',pattern('Scorch',splat('ScorchedUberSplat'),1.8,{strength:.85})),
 // A pattern of light: snowflakes, added to the skin through the picture's own gaps (Add alpha), with a shallow swell
 // on the look's clock.
 make('frost-lace','Frost lace',pattern('Snowflakes','Doodads\\Cinematic\\ArthasIllidanFight\\snowflake4.blp',6,{filter:4,strength:.7,tint:[.8,.92,1],pulse:'crystal'})),
 // Splatter: blood.
 make('blood-splatter','Blood splatter',pattern('Blood',tex('BloodSplash'),2.4)),
];

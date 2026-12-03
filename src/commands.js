import { coreHotkeyDefaults } from './hotkey-defaults.js';

// Stable command IDs shared by the renderer, Settings and the native menu.
const group = (category, rows) => rows.map(([id, label, ...defaultKeys]) => ({ id, label, category, defaultKeys, scope: 'editor' }));
export const COMMANDS = coreHotkeyDefaults([
  ...group('Shape', [['Bend','Shift+B'],['Warp','Shift+W'],['Dome','Shift+O'],['Wrap','Shift+R'],['Taper','Shift+T']].map(([name,key])=>['shape:'+name.toLowerCase(),name,key])),
  ...group('Modules', [['forge','Forge','F7'],['modelMaker','Model Maker'],['pressedKeys','Show pressed keys','Shift+K'],['learn','Learn mode','Ctrl+J'],['captureSettings','Recording and screenshots','Ctrl+5']]),
  ...group('File', [['new','New model','Ctrl+N'],['open','Open model','Ctrl+O'],['save','Save model','Ctrl+S'],['saveAs','Save model as','F12'],['recovery','Recovery','Alt+R'],['gameData','Game data folder','Ctrl+G'],['importTextures','Load texture files','Shift+S'],['textureFolder','Resolve textures from folder','Ctrl+R']]),
  ...group('Edit', [['undo','Undo','Ctrl+Z'],['redo','Redo','Ctrl+Y'],['copy','Copy selection','Ctrl+C'],['paste','Paste selection','Ctrl+V','Ctrl+P'],['pasteSpecial','Special paste','Shift+V'],['selectAll','Select all vertices','Ctrl+A'],['clear','Clear vertex selection','Escape'],['invertSelection','Invert vertex selection','Ctrl+I'],['history','Undo cache settings','Ctrl+U']]),
  ...group('Tools', [['select','Selection tool','A'],['translate','Move vertices','M','Q'],['rotate','Rotate vertices','R'],['scale','Resize vertices','Z'],['normalRotate','Rotate normals dialog','Shift+A'],['Delete vertices','Delete vertices','Delete'],['Create triangle','Create triangle','T'],['cut','Cut tool','I'],['Delete triangles','Delete selected triangles','Shift+Delete'],['Uncouple','Uncouple vertices','U'],['Collapse','Collapse selected vertices','C'],['Weld','Weld selected vertices','B'],['Mirror','Mirror in workplane','Shift+M'],['Extrude','Extrude selected faces','E'],['Detach','Detach selected faces','Shift+D'],['Reverse normals','Reverse selected normals','Shift+N'],['Smooth normals','Average selected normals','Ctrl+M'],['Restore normals','Recalculate geoset normals','Alt+N']]),
  ...group('View', [['vertices','Vertex editor','F1'],['uv','UV editor','F2'],['animation','Movement editor','F3'],['cameraToggle','Toggle work / camera rotation','W'],['camera:work','Work mode','Shift+Q'],['camera:zoom','Zoom tool','Shift+Z'],['camera:rotate','Camera rotation','Shift+E'],['camera:move','Move camera','Shift+X'],['frame','Textured View','F','`'],['frameSelection','Surface','S'],['fit','Fit model','Home'],['fitSelection','Fit selection','Shift+Home'],['grid','Toggle grid visibility','Shift+G'],['shaded','Toggle lighting','Shift+L'],['showVertices','Toggle vertex overlay','Shift+C'],...[['perspective','5'],['front','2'],['back','Shift+2'],['right','3'],['left','Shift+3'],['top','7'],['bottom','Shift+7']].map(([v,key])=>[v,`${v[0].toUpperCase()+v.slice(1)} view`,key]),...[['xy','8'],['xz','9'],['yz','0']].map(([v,key])=>[`plane:${v}`,`${v.toUpperCase()} workplane`,key])]),
  ...group('Geosets', [['geosetsAll','Check all geosets','Alt+A'],['geosetsClear','Uncheck all geosets','Alt+Z'],['geosetsInvert','Invert checked geosets','Alt+I'],['showAllGeosets','Toggle showing unchecked geosets','Alt+S'],['nextGeoset','Next geoset','Alt+ArrowDown'],['previousGeoset','Previous geoset','Alt+ArrowUp']]),
  ...group('UV', [['uv:flip-u','Flip UV horizontally','X'],['uv:flip-v','Flip UV vertically','Y'],['uv:rotate','Rotate UV 90 degrees','Alt+9'],['uv:fold','Fold selected UV vertices','G'],['uv:select-connected','Select connected UV vertices','Ctrl+E'],['uv:select-invert','Invert UV selection','Ctrl+T'],['nextUV','Next UV coordinate set','Alt+U']]),
  ...group('Animation', [['play','Play / stop animation','Space'],['nextSequence','Next sequence','Alt+ArrowRight'],['previousSequence','Previous sequence','Alt+ArrowLeft'],['firstFrame','Go to sequence start','Ctrl+ArrowLeft'],['lastFrame','Go to sequence end','Ctrl+ArrowRight'],['nextFrame','Advance one frame','.'],['previousFrame','Go back one frame',',']]),
  ...group('Resources', [['Materials','Alt+M'],['Textures','Alt+T'],['Nodes','Alt+O'],['Geosets','Alt+G'],['Sequences','Alt+Q'],['TextureAnims','Alt+X'],['GlobalSequences','Alt+L']].map(([id,key])=>[id,({Nodes:'Object Manager',TextureAnims:'Texture Animation',GlobalSequences:'Global Sequence'})[id] || id.replace(/s$/,'')+' Manager',key])),
  ...group('Settings', [['settings','Mouse and general settings','Ctrl+,'],['hotkeys','Keyboard Shortcuts','Ctrl+K'],['graphics','Graphical settings','Ctrl+4'],['appearanceSettings','Appearance settings','Ctrl+6'],['configurationSettings','Configuration settings','Ctrl+1'],['gridSettings','Grid settings','Ctrl+7'],['gameDataSettings','Warcraft III settings','Ctrl+8'],['sensitivityUp','Increase scroll sensitivity','='],['sensitivityDown','Decrease scroll sensitivity','-']]),
  ...group('File', [['exit','Exit MDLxL','Alt+F4']]),
  ...group('Help', [['help','Help','Ctrl+F1'],['about','About MDLxL','Ctrl+F3']]),
  ...group('Mouse', [['wheel:rotate','Normal wheel zoom / middle-button camera rotation','Shift+U'],['wheel:scroll','Peon: wheel adjusts scroll sensitivity','Shift+P'],['wheel:pointer','Wisp: left click + wheel activates and adjusts mouse DPI','Shift+I'],['pointerUp','Increase mouse DPI','Alt+='],['pointerDown','Decrease mouse DPI','Alt+-']]),
  ...group('File', [['game-data-rescan','Search for Warcraft III game archives again','Alt+W']]),
  ...group('Modules', [['animations','Animations: visibility and RGB','F5'],['textureLibrary','Material and Texture Library','L']]),
  ...group('Frames', [['keyframe:copy','Copy keyframes','Alt+C'],['keyframe:copyPose','Copy Frame','Alt+P'],['keyframe:paste','Paste keyframes','Alt+V'],['keyframe:delete','Delete keyframes','Alt+Delete'],['keyframe:clear','Clear keyframes','Ctrl+D']]),
  // Append new actions so established generated core shortcut codes stay stable.
  ...group('Modules', [['bitsAndParts','BitsAndParts','P'],['particles','Particle Editor','F8'],['convertVersion','Convert MDX800 / MDX1000','Ctrl+F12']]),
  ...group('View', [['normals','Show normals','N'],['orthographic','Orthographic view','Shift+5']]),
  ...group('Resources', [['GeosetAnims','Geoset Animation Manager','Alt+H']]),
  ...group('View', [['bones','Bones rest-pose workspace','F4'],['grid:small','Small grid','Alt+1'],['grid:xz','XZ-grid','Alt+3'],['grid:yz','YZ-grid','Alt+4'],['grid:xy','XY-grid','Alt+2'],['axes','Axis guides','Shift+9'],['wireframe','Wireframe','Shift+F'],['workplaneEnabled','Constrain to workplane','Shift+8']]),
  ...group('Modules', [['optimizeModel','OptimizeXL','O'],['animXL','AnimXL','F9'],['surfaceEffects','Surface Effects','Alt+K']]),
  ...group('Tools', [['anchorSelect','Choose Zoom anchor','1'],['alignSelect','Choose Zoom align','Shift+1']]),
  ...group('Modules', [['paint','Citadel Paint','F6']]),
  ...group('Citadel Paint', [['paint:select','Select geoset or light','Q'],['paint:draw','Paint / draw','B']]),
  ...group('Bones', [['bone:detach','Detach from parent bone','D'],['bone:detachVertices','Detach selected vertices from bone','V'],['bone:wiggle','Wiggle selected bones in the preview','J']]),
  ...group('MDLxL FORGE', [
    ['forge:shape:add','Forge: Add shape','G'],
    ['forge:shape:mode:Shape','Forge: Shape control points','1'],
    ['forge:shape:mode:Edges','Forge: Edge control points','2'],
    ['forge:shape:mode:Vertices','Forge: Vertex control points','3'],
    ['forge:shape:extrude','Forge: Extrude','E'],
    ['forge:shape:inset','Forge: Inset','X'],
    ['forge:shape:duplicate','Forge: Duplicate shape','D'],
    ['forge:shape:commit','Forge: Commit shape','Enter'],
    ['forge:shape:add-model','Forge: Add to model','Ctrl+Enter'],
    ['forge:shape:cut','Forge: Cut','C'],
    ['forge:shape:mold:Bend','Forge: Bend','4'],
    ['forge:shape:mold:Bulge','Forge: Bulge / Pinch','V'],
    ['forge:shape:mold:Taper','Forge: Taper','T'],
    ['forge:shape:mold:Bevel','Forge: Bevel','B'],
    ['forge:shape:mold:Twist','Forge: Twist','5'],
    ['forge:shape:mirror','Forge: Mirror detail','O'],
    ['forge:shape:blend','Forge: Blend faces','L'],
  ]),
  // Photoshop's interface-brightness keys.
  ...group('Settings', [['theme:dark','Darker interface','Shift+F1'],['theme:light','Lighter interface','Shift+F2']]),
  // The launcher and the toolbar's menu routes; handlers live in App.jsx.
  ...group('Modules', [['launcher','Search commands','Ctrl+F2'],['showcase','Showcase'],['autoCorpse','Auto Corpse']]),
  ...group('Settings', [['toolbarCycle','Next toolbar style','Shift+F3'],['visToggle','VIS look']]),
  ...group('View', [['vertexAnimated','Animated','Shift+Space']]),
  ...group('Modules', [['transfer','Transfer','F11']]),
  ...group('Help', [['reportProblem','Report a problem']]),
]).map(action=>action.id.startsWith('paint:')?{...action,scope:'paint'}:action.id.startsWith('forge:shape:')?{...action,scope:'forge-shapes'}:action);

/** A window keeps the user's Undo/Redo/Play keys, with its own history and playback. */
export function windowCommandActions(scope, title, handlers, extra = {}) {
  return Object.entries(handlers).map(([command, run]) => ({
    id: scope + ':' + command, category: title, label: COMMANDS.find(action => action.id === command).label,
    bindingCommand: command, run, ...extra,
  }));
}

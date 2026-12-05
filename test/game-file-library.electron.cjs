const { appTarget } = require('./helpers/app.cjs');
const { gameFolder } = require('./helpers/fixtures.cjs');
const { launchApp, closeApp } = require('./helpers/app.cjs');
// Wait for the rendered subject and camera to settle, not a fixed delay.
const settlePage=page=>page.evaluate(()=>new Promise(resolve=>{let last,stable=0;const check=()=>{const host=document.querySelector('.gf-stage .game-preview-root'),runtime=host&&mdlxlProbe(host).runtime,busy=!!document.querySelector('.gf-stage-busy');const value=JSON.stringify([runtime?.controls?.object.position.toArray().map(v=>Math.round(v*1e6)),runtime?.controls?.target.toArray().map(v=>Math.round(v*1e6)),busy]);stable=value===last&&!busy&&(!runtime||runtime.captureApi?.isReady)?stable+1:0;last=value;if(stable>=3)resolve();else requestAnimationFrame(check);};check();}));
const nextFrame=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
// The Library button browses every installed game file; texture pickers stay texture-only.
// Needs an installed Warcraft III 1.30+ (MDLVIS_GAME_DATA, else gameFolder()).
// MDLXL_TEST_EXE runs a packaged MDLxL.exe instead of the source checkout.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'out/game-file-library'+(process.env.MDLXL_LIBRARY_EXISTING_ONLY?'-existing':'')),checks=[];
(async()=>{
  fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
  const {createDemoDocument}=await import('../src/editor-document.js');
  const document=createDemoDocument(),model=document.model;
  model.Textures.push({Image:'Textures\\Footman.blp',ReplaceableId:0,Flags:3});
  model.Materials[model.Geosets[0].MaterialID].Layers[0].TextureID=model.Textures.length-1;
  const fixture=path.join(out,'demo.mdx');fs.writeFileSync(fixture,document.serialize('mdx'));
  fs.mkdirSync(path.join(out,'profile'),{recursive:true});fs.writeFileSync(path.join(out,'profile','settings.json'),JSON.stringify({preferences:{graphics:{pauseWhenHidden:false},...(process.env.MDLXL_TEST_THEME?{theme:process.env.MDLXL_TEST_THEME}:{})}}));
  const packaged=appTarget().packaged,flags=['--disable-gpu-vsync','--disable-frame-rate-limit'];
  const { app, page } = await launchApp({ out: out, profile: path.join(out,'profile'), args: [...flags], env: { MDLVIS_HEADLESS:'1', MDLVIS_GAME_DATA:process.env.MDLVIS_GAME_DATA||await gameFolder() }, timeout: 90000, fixture: fixture , pageTimeout: 45000, bounds: { x: -3000, y: 0, width: 1440, height: 980 }, show: 'hide' });
  const shot=async(_page,name)=>{const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64'));fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(png,'base64'));};
  try{

    await page.getByRole('tab',{name:'demo.mdx',exact:true}).waitFor();
    if(!process.env.MDLXL_LIBRARY_EXISTING_ONLY)await require('./library-textures-contract.cjs')(page,out,checks,name=>shot(page,name));
    if(process.env.MDLXL_TEXTURES_ONLY){console.log('PASS:\n- '+checks.join('\n- '));return;}
    // The UV Wrapper's library is the unchanged texture picker: no tabs, same title.
    await page.locator('[data-hotkey="geosetsClear"]').click();
    await page.getByRole('checkbox',{name:'Select geoset 0',exact:true}).check();await page.keyboard.press('ControlOrMeta+a');
    assert.equal(await page.evaluate(()=>window.__mdlxl.selection().activeGeoset),0,'the no-op reuse check targets the geoset already showing Footman');
    const beforeUV=await page.evaluate(()=>JSON.stringify(window.__mdlxl.model()));
    await page.locator('[data-hotkey="uv"]').click();await page.locator('.uv-tab-window .uv-editor canvas').waitFor();
    await page.getByRole('button',{name:'Replace Texture…',exact:true}).click();
    const picker=page.locator('[aria-modal="true"][aria-label="Material and Texture Library"]');await picker.waitFor();
    const footmanNative=page.locator('.tl-tile').filter({has:page.locator('.tl-tile-name',{hasText:/^Footman$/})}).first();
    assert.equal(await page.locator('.tl-tabs').count(),0);assert.equal(await picker.locator('h2').innerText(),'Material & Texture Library');
    await page.getByRole('button',{name:'World Editor Style',exact:true}).click();
    await page.getByRole('searchbox',{name:'Search textures'}).fill('footman');
    await page.locator('.gf-row').filter({hasText:'Footman'}).first().click();
    await footmanNative.waitFor();
    await footmanNative.click();
    assert.match(await page.locator('.tl-details>code').innerText(),/^Textures\\Footman\.blp$/i,'the selected file is the native Footman texture');
    const preview=page.getByRole('button',{name:'Preview Texture in Editor',exact:true});await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.tl-actions button')].find(b=>b.textContent==='Preview Texture in Editor');return b&&!b.disabled;});
    await preview.click();
    // The choice is a small popup: one button per material that shows the texture, one click decides.
    const choice=page.getByRole('dialog',{name:'Texture already in the model'});await choice.waitFor();
    const format=picker.getByRole('combobox',{name:'Texture save format',exact:true});
    assert.deepEqual(await format.locator('option').allInnerTexts(),['DDS','BLP','PNG']);
    assert.equal(await picker.locator('.tl-details select').count(),1,'the save format is the only dropdown in the details column');
    const existingMaterial=choice.getByRole('button',{name:/^Material \d+ · geoset 1$/});
    assert.equal(await existingMaterial.count(),1);
    await shot(page,'uv-picker-material-choice');
    await existingMaterial.click();
    await picker.waitFor({state:'hidden'});
    checks.push('UV Replace Texture opens the unchanged texture picker; a texture already in the model pops up one-click material buttons');
    await page.getByRole('button',{name:'Save texture',exact:true}).click();
    // b2365c65 and both new layouts keep the model unchanged without the old toast.
    // Check the user-visible draft ending and the complete model-data invariant.
    await page.getByRole('button',{name:'Save texture',exact:true}).waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__mdlxl.model())),beforeUV,'saving this material reuse leaves model data unchanged');
    checks.push('Saving a preview that reuses the existing material ends the temporary preview');
    await page.getByRole('button',{name:'Close UV Wrapper',exact:true}).click().catch(()=>{});
    checks.push('T9 UV Replace Texture → World Editor Style → Footman → Preview → existing material → Save texture');
    // The toolbar Library button is the full viewer.
    await page.locator('[data-hotkey="textureLibrary"]').click();
    const library=page.locator('[aria-modal="true"][aria-label="Warcraft III Library"]');await library.waitFor();
    assert.deepEqual(await page.locator('.tl-tabs [role="tab"]').allInnerTexts(),['Textures','Models','Sounds','All files']);
    await page.getByRole('button',{name:'Standard',exact:true}).click();
    await page.getByRole('searchbox',{name:'Search textures'}).fill('painting');
    await page.waitForFunction(()=>/^\d[\d,]* textures/.test(document.querySelector('.tl-result-status')?.textContent||'')&&document.querySelectorAll('.tl-tile').length>0);
    const paintings=await page.locator('.tl-tile').evaluateAll(tiles=>tiles.map(tile=>tile.title));
    assert.ok(paintings.length>=20,'painting search finds artwork');
    assert.ok(paintings.every(title=>/loading|keyart|campaignselect|concept|scorescreen|backgrounds|victoryscreen|timeindicator|day-indicator|splash|blizzcon|homescreen|definitive|sketch/i.test(title)),paintings.filter(t=>!/loading|keyart|campaignselect|concept|scorescreen|backgrounds/i.test(t)).slice(0,5).join(', '));
    await settlePage(page, 1500);await shot(page,'painting-search');
    checks.push(`Vibe search "painting" lists ${paintings.length} illustrations only`);
    // Material prompt from the Library's Add button, making a new material.
    await page.getByRole('searchbox',{name:'Search textures'}).fill('footman');
    await page.waitForFunction(()=>[...document.querySelectorAll('.tl-tile')].some(tile=>/textures\\footman\.(blp|dds)$/i.test(tile.title)));
    await footmanNative.click();
    assert.match(await page.locator('.tl-details>code').innerText(),/^Textures\\Footman\.blp$/i,'the selected file is the native Footman texture');
    const add=page.getByRole('button',{name:'Texture already in model…',exact:true});await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.tl-actions button')].find(b=>b.textContent==='Texture already in model…');return b&&!b.disabled;});
    const beforeAdd=await page.evaluate(()=>{const m=window.__mdlxl.model();return {materials:m.Materials.length,textures:m.Textures.length,geosets:m.Geosets.map(g=>g.MaterialID)};});
    await add.click();await choice.waitFor();await choice.getByRole('button',{name:'New material',exact:true}).click();
    await page.getByText('Added a new material.',{exact:true}).waitFor();
    // Info messages are quiet on b2365c65 too; verify the authored material itself.
    await page.waitForFunction(count=>window.__mdlxl.model().Materials.length===count+1,beforeAdd.materials);
    const afterAdd=await page.evaluate(()=>{const m=window.__mdlxl.model();return {textures:m.Textures.length,geosets:m.Geosets.map(g=>g.MaterialID),image:m.Textures[m.Materials.at(-1).Layers[0].TextureID].Image};});
    assert.equal(afterAdd.textures,beforeAdd.textures,'an existing texture is reused');assert.deepEqual(afterAdd.geosets,beforeAdd.geosets,'Add does not reassign geosets');assert.match(afterAdd.image,/^Textures\\Footman\.blp$/i);
    checks.push('Add texture on an existing texture pops up the choice and "New material" adds one');
    // Models, World Editor Style: races with icons, one central view that glides between models.
    const row=name=>page.locator('.gf-row').filter({has:page.locator('.gf-name',{hasText:new RegExp('^'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')})}).first();
    const stageClip=async()=>{const box=await page.locator('.gf-stage').boundingBox();return {x:Math.round(box.x),y:Math.round(box.y),width:Math.round(box.width),height:Math.round(box.height)};};
    const stageShot=async clip=>Buffer.from(await app.evaluate(async({BrowserWindow},clip)=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(clip,{stayHidden:true,stayAwake:true})).toPNG().toString('base64'),clip),'base64');
    const waitModel=name=>page.waitForFunction(value=>document.querySelector('.gf-info h3')?.textContent===value&&!document.querySelector('.gf-stage-busy')&&document.querySelector('[aria-label="Model animation"]'),name,{timeout:45000});
    await page.getByRole('tab',{name:'Models',exact:true}).click();
    await page.getByRole('button',{name:'World Editor Style',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'World Editor Style',exact:true}).getAttribute('aria-pressed'),'true');
    await row('Human').waitFor();
    assert.deepEqual((await page.locator('.gf-row[aria-level="1"] .gf-name').allInnerTexts()).slice(0,9),['Human','Orc','Night Elf','Undead','Naga','Neutral Hostile','Neutral Passive','Items','Doodads']);
    await row('Human').click();await row('Units').click();await row('Normal').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('.gf-row img.gf-icon')].filter(img=>img.naturalWidth>0).length>=8,null,{timeout:45000});
    await row('Footman').click();await waitModel('Footman');
    await page.getByRole('button',{name:'Pause',exact:true}).click();await settlePage(page, 2500);
    const clip=await stageClip(),shownFootman=await stageShot(clip);
    await row('Heroes').click();await row('Units').click();await row('Buildings').click();await row('Normal').click();await settlePage(page, 1500);
    assert.ok(shownFootman.equals(await stageShot(clip)),'opening folders leaves the central view alone');
    await shot(page,'we-tree');
    checks.push('World Editor Style: Human … Items, Doodads with game icons; opening folders leaves the view unchanged');
    const box=await page.locator('.gf-stage canvas').first().boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+140,box.y+box.height/2+40,{steps:12});await page.mouse.up();
    await settlePage(page, 2000);
    assert.ok(!shownFootman.equals(await stageShot(clip)),'a mouse drag turns the camera');
    checks.push('A real mouse drag turns the camera in the central view');
    // A much larger model: the camera keeps its turned angle and glides out to frame it.
    await row('Altar of Kings').click();
    const frames=[];for(let i=0;i<8;i++){frames.push(await stageShot(clip));await nextFrame(page);}
    await waitModel('Altar of Kings');await page.getByRole('button',{name:'Pause',exact:true}).click();await settlePage(page, 2000);
    frames.forEach((frame,i)=>fs.writeFileSync(path.join(out,`glide-${i}.png`),frame));await shot(page,'glide-end');
    checks.push('Choosing another model keeps the turned angle and glides to frame it (frames saved)');
    // Spells, doodads and items through World Editor search.
    const search=page.getByRole('searchbox',{name:'Search game files'});
    for(const [query,name,detail] of [['holy light','Holy Light',/Human › Spells › Heroes/],['mushrooms','Mushrooms',/Doodads › Ashenvale › Environment/],['crown of kings','Crown of Kings +5',/Items › /]]){
      await search.fill(query);await page.waitForFunction(()=>/match/.test(document.querySelector('.gf-tree-status')?.textContent||''));
      await page.locator('.gf-row').filter({hasText:detail}).filter({hasText:name}).first().click();await waitModel(name);
      await page.waitForFunction(()=>document.querySelector('.gf-row.selected img.gf-icon')?.naturalWidth>0,null,{timeout:15000}).catch(()=>{throw Error(name+' shows no icon in the list');});
      assert.equal(await page.locator('.gf-stage img, .gf-info img').count(),0,'icons stay in the folder list, never in the preview');
    }
    const cameraDistance=()=>page.evaluate(()=>{const host=document.querySelector('.gf-stage .game-preview-root');
      { const state = mdlxlProbe(host?.closest('.game-preview-root') || null).runtime; if (state?.native&&state?.controls) return Math.round(state.controls.object.position.distanceTo(state.controls.target)); }
return null;});
    await settlePage(page, 2000);const chestDistance=await cameraDistance();
    assert.ok(chestDistance>150&&chestDistance<320,'the camera settles on the small treasure chest, not on the previous model or hidden geometry: '+chestDistance);
    await shot(page,'we-item');await search.fill('');
    checks.push('Spell (Holy Light effect), doodad (Ashenvale Mushrooms) and item (Crown of Kings) open from World Editor search');
    // Standard: the game's own folders, still with unit icons on model files.
    await page.getByRole('button',{name:'Standard',exact:true}).click();
    await row('Units').click();await row('Human').click();await row('Footman').click();
    await row('Footman.mdx').click();await waitModel('Footman.mdx');
    await page.waitForFunction(()=>[...document.querySelectorAll('.gf-row img.gf-icon')].some(img=>img.naturalWidth>0));
    await shot(page,'standard-tree');
    checks.push('Standard: Units › Human › Footman › Footman.mdx with its unit icon');
    await page.getByRole('button',{name:'World Editor Style',exact:true}).click();
    await row('Human').click();await row('Units').click();await row('Normal').click();
    await row('Footman').click();await waitModel('Footman');await row('Footman').dblclick();
    await library.waitFor({state:'hidden'});await page.getByRole('tab',{name:'Footman.mdx',exact:true}).waitFor();
    await settlePage(page, 2500);await shot(page,'opened-in-editor');
    checks.push('Double-clicking Footman opens it in the editor as a new tab');
    // Geoset box: pick geosets of a model, split them, import them, open only them.
    const editorModel=()=>page.evaluate(() => { const model=findFiberProps('.classic-view > .viewport',p=>p.model?.Geosets)?.model; return model ? {version:model.Version,geosets:model.Geosets.length,dummy:(model.Bones||[]).filter(bone=>bone.Name==='DummyBone').length} : null; });
    // Import into the MDX 800 model, while the game's classic models use a newer format.
    await page.getByRole('tab',{name:'demo.mdx',exact:true}).click();await settlePage(page, 800);
    const before=await editorModel();
    await page.locator('[data-hotkey="textureLibrary"]').click();await library.waitFor();
    await row('Human').click();await row('Units').click();await row('Normal').click();await row('Footman').click();await waitModel('Footman');
    const boxes=page.getByRole('listbox',{name:'Library geosets'}).getByRole('checkbox');
    const footmanGeosets=await boxes.count();assert.ok(footmanGeosets>=3,'the geoset box lists the model geosets');
    assert.equal(await page.locator('.gf-geosets .classic-geoset-count').innerText(),`${footmanGeosets} of ${footmanGeosets} selected`);
    await page.getByRole('button',{name:'Pause',exact:true}).click();await settlePage(page, 1500);
    // Highlight Geoset (on by default) works like the vertex editor: hover in the preview or in the list.
    assert.equal(await page.locator('.gf-geosets').getByLabel('Highlight Geoset',{exact:true}).isChecked(),true);
    const stageBox=await page.locator('.gf-stage canvas').first().boundingBox();
    let hoveredRow=null;
    for(const [dx,dy] of [[0,0],[0,-.08],[0,.08],[-.05,0],[.05,0],[0,-.15],[0,.15]]){
      await page.mouse.move(stageBox.x+stageBox.width*(.5+dx),stageBox.y+stageBox.height*(.5+dy),{steps:4});await settlePage(page, 600);
      hoveredRow=await page.locator('.gf-geosets .geoset-row.hovered').count();if(hoveredRow)break;
    }
    assert.ok(hoveredRow,'hovering the model in the preview highlights its geoset in the list');
    await shot(page,'geosets-hover-preview');
    await page.mouse.move(5,5);await settlePage(page, 800);
    const plain=await stageShot(clip);
    await page.locator('.gf-geosets .geoset-row').nth(0).hover();await settlePage(page, 800);
    assert.ok(!plain.equals(await stageShot(clip)),'hovering a geoset in the list highlights it in the preview');
    await page.mouse.move(5,5);await settlePage(page, 500);
    checks.push('Highlight Geoset is on by default and highlights the hovered geoset in the preview and the list');
    const fullView=await stageShot(clip);
    await page.locator('.gf-geosets').getByRole('button',{name:'Clear',exact:true}).click();await boxes.nth(0).check();
    await page.getByLabel('View selected only',{exact:true}).check();await settlePage(page, 1500);
    assert.ok(!fullView.equals(await stageShot(clip)),'View selected only hides the other geosets');
    await shot(page,'geosets-selected-only');
    await page.getByLabel('View selected only',{exact:true}).uncheck();
    await page.locator('.gf-geosets').getByRole('button',{name:'All',exact:true}).click();
    await page.locator('.gf-geosets').getByRole('button',{name:'Seperate by Loose parts',exact:true}).click();
    await page.waitForFunction(count=>document.querySelectorAll('[aria-label="Library geosets"] input').length>count,footmanGeosets);
    const split=await boxes.count();
    checks.push(`Geoset box: ${footmanGeosets} Footman geosets, View selected only, Seperate by Loose parts → ${split} geosets without selecting vertices`);
    await page.locator('.gf-geosets').getByRole('button',{name:'Nuclear Seperation',exact:true}).click();await settlePage(page, 800);
    await page.locator('.gf-geosets').getByRole('button',{name:'Clear',exact:true}).click();await boxes.nth(0).check();await boxes.nth(1).check({modifiers:['Control']});
    assert.equal(await page.locator('.gf-geosets .classic-geoset-count').innerText(),`2 of ${await boxes.count()} selected`);
    await page.locator('.gf-geosets').getByRole('button',{name:'Import to current',exact:true}).click();
    await page.getByText(/^Imported 2 geosets into /).waitFor({timeout:20000}).catch(async error=>{await shot(page,'import-failure');console.error('INFO:',await page.locator('.gf-info').innerText());throw error;});
    await shot(page,'geosets-imported');
    await page.locator('.gf-geosets').getByRole('button',{name:'Open in editor',exact:true}).click();
    await library.waitFor({state:'hidden'});await settlePage(page, 1500);
    const opened=await editorModel();assert.equal(opened.geosets,2,'Open in editor keeps only the checked geosets');
    await page.getByRole('tab',{name:'Footman.mdx',exact:true}).first().waitFor();
    await page.getByRole('tab',{name:'demo.mdx',exact:true}).click();await settlePage(page, 1000);
    const imported=await editorModel();
    assert.equal(before.version,800);assert.equal(imported.version,800,'the edited MDX 800 model keeps its format');assert.equal(imported.geosets,before.geosets+2,'two geosets were imported into the model being edited');assert.ok(imported.dummy>=1,'imported geosets hang on DummyBone');
    await shot(page,'geosets-after-import');
    checks.push('Import to current adds the 2 checked geosets of a newer-format game model to an MDX 800 model on DummyBone; Open in editor opens a tab with only those 2 geosets');
    // Sounds: search, play, arrow keys.
    await page.locator('[data-hotkey="textureLibrary"]').click();await library.waitFor();
    await page.getByRole('tab',{name:'Sounds',exact:true}).click();
    await search.fill('footmanyes');
    await page.waitForFunction(()=>/\d+ match/.test(document.querySelector('.gf-tree-status')?.textContent||'')&&document.querySelector('.gf-row'));
    await page.locator('.gf-row').first().click();
    await page.waitForFunction(()=>{const audio=document.querySelector('.gf-audio');return audio&&audio.duration>0&&!audio.error;});
    const audio=await page.evaluate(()=>document.querySelector('.gf-audio').duration);assert.ok(audio>0.2);
    checks.push(`Sounds tab: a Footman voice line decodes and plays (${audio.toFixed(2)} s)`);
    const firstSound=await page.locator('.gf-row').first().getAttribute('data-row');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(first=>{const row=document.querySelector('.gf-row[aria-selected="true"]');return row&&row.dataset.row!==first;},firstSound);
    checks.push('Arrow keys move through the list after clicking a row');
    // All files: text files show their contents.
    await page.getByRole('tab',{name:'All files',exact:true}).click();
    await page.getByLabel('File type',{exact:true}).selectOption('text');
    await search.fill('unitui.slk');
    await page.waitForFunction(()=>/match/.test(document.querySelector('.gf-tree-status')?.textContent||'')&&/^Unitui\.slk/i.test(document.querySelector('.gf-row .gf-name')?.textContent||''));await page.locator('.gf-row').first().click();
    await page.waitForFunction(()=>/ID;/.test(document.querySelector('.gf-text')?.textContent||''),null,{timeout:20000});
    await shot(page,'text-file');
    checks.push('All files tab: a game data table opens as text');
    await page.keyboard.press('Escape');
    await library.waitFor({state:'hidden',timeout:5000});
    checks.push('Escape closes the Library while the file list has focus');
    // MDLXL_TEST_THEME=dark repeats the whole flow with the dark palette.
    await page.locator('[data-hotkey="textureLibrary"]').click();await library.waitFor();
    await page.getByRole('tab',{name:'Models',exact:true}).click();
    await row('Orc').click();await row('Units').click();await row('Heroes').click();await row('Blademaster').click();await waitModel('Blademaster');await settlePage(page, 2000);
    await shot(page,'theme-'+(process.env.MDLXL_TEST_THEME||'light'));
    // Folder keys after the user clicks a row (no .focus()): clicking Heroes closes it, Right opens it, Left closes it again.
    const heroes=row('Heroes'),expandedOf=locator=>locator.getAttribute('aria-expanded');
    await heroes.click();await settlePage(page, 300);assert.equal(await expandedOf(heroes),'false','clicking an open folder closes it');
    await page.keyboard.press('ArrowRight');await settlePage(page, 300);assert.equal(await expandedOf(heroes),'true','Right opens the clicked folder');
    await row('Blademaster').waitFor();
    await page.keyboard.press('ArrowLeft');await settlePage(page, 300);assert.equal(await expandedOf(heroes),'false','Left closes the clicked folder');
    assert.equal(await row('Blademaster').count(),0,'its models are hidden again');
    // Enter on a folder opens it too.
    await page.keyboard.press('Enter');await settlePage(page, 300);assert.equal(await expandedOf(heroes),'true','Enter opens the clicked folder');
    checks.push('Folder list: after clicking a folder, Right opens it, Left closes it, Enter opens it');
    // "Enter opens": click a model in the list, then press Enter; it opens in the editor as a new tab.
    const tabs=await page.locator('.model-tabs [role="tab"]').count();
    await row('Blademaster').click();await waitModel('Blademaster');
    await page.keyboard.press('Enter');
    await library.waitFor({state:'hidden',timeout:15000}).catch(()=>{throw Error('Enter after clicking a model row did not open it in the editor');});
    await page.waitForFunction(count=>document.querySelectorAll('.model-tabs [role="tab"]').length>count,tabs,{timeout:20000});
    checks.push('Click a model in the list, Enter opens it in the editor as a new tab');
    checks.push('T11 existing Models tree/icons/search, real mouse rotation, double-click/Enter opening and geoset tools unchanged');
    console.log('PASS:\n- '+checks.join('\n- '));
  }catch(error){await shot(page,'failure').catch(()=>{});console.error('COMPLETED',checks);console.error('FAILURE',error.message);await page.locator('.tl-dialog').count().then(count=>count?page.locator('.tl-dialog').innerText():'closed').then(text=>console.error('LIBRARY',text)).catch(()=>{});throw error;}finally{await closeApp(app).catch(()=>{});}
})().catch(error=>{console.error(error);process.exitCode=1;});

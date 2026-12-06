// Rebound window keys, actual buttons, Escape claims and Learn in a disposable packaged app.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launchApp,closeApp}=require('./helpers/app.cjs');
(async()=>{
  const out=path.resolve('out/window-hotkeys');fs.mkdirSync(out,{recursive:true});
  const {createDemoDocument}=await import('../src/editor-document.js'),doc=createDemoDocument();
  const fixture=path.join(out,'WindowKeys.mdx');fs.writeFileSync(fixture,doc.serialize('mdx'));
  const {app,page,errors}=await launchApp({ fixture: fixture, out: out, settings: {preferences:{hotkeys:{undo:['Ctrl+F9'],redo:['Ctrl+F10'],play:['F11'],'paint-key:E':['F12']},learn:{enabled:true},showHotkeys:true}} });
  const checks=[];
  try{
    await page.evaluate(()=>{window.windowKeyUses=[];window.addEventListener('mdlxl-hotkey-used',event=>window.windowKeyUses.push({id:event.detail.id,chord:event.detail.chord}));});
    await page.waitForFunction(()=>document.querySelector('.model-tabs')?.textContent.includes('WindowKeys.mdx'));
    await page.locator('[data-hotkey="animation"]:visible').first().click();
    // ANIM is switched off (owner, 26 Nov 2026): no icon, and its F9 key opens nothing.
    assert.equal(await page.locator('.animxl-tool').count(),0,'the ANIM icon is gone');
    await page.keyboard.press('F9');await page.waitForTimeout(300);
    assert.equal(await page.getByRole('dialog',{name:'AnimXL',exact:true}).count(),0,'F9 opens no AnimXL window');
    checks.push('ANIM switched off: no icon, F9 opens nothing');
    await page.getByRole('button',{name:'Showcase',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.showcase-record')&&!document.querySelector('.showcase-record').disabled);
    const showcasePlay=page.locator('[data-hotkey="showcase:play"]');
    await page.waitForFunction(()=>document.querySelector('[data-hotkey="showcase:play"]')?.getAttribute('data-hotkey-shortcuts')==='F11');
    await page.waitForFunction(()=>findFiberState('.showcase-workspace',value=>value?.travel&&value.undo)?.present && document.querySelector('.showcase-fields') && !document.querySelector('.showcase-fields').disabled);
    // Showcase ignores history and play keys while a restore is still running (its fields are disabled then).
    const showcaseReady=()=>page.waitForFunction(()=>[...document.querySelectorAll('.showcase-fields')].every(fields=>!fields.disabled));
    const light=page.getByLabel('Light',{exact:true}),original=await light.inputValue();
    await light.selectOption('none');await page.waitForTimeout(100);await showcaseReady();await page.keyboard.press('Control+F9');
    await page.waitForFunction(value=>document.querySelector('[aria-label="Light"]')?.value===value,original);
    await showcaseReady();await page.keyboard.press('Control+F10');await page.waitForFunction(()=>document.querySelector('[aria-label="Light"]')?.value==='none');
    await showcaseReady();const pressed=await showcasePlay.getAttribute('aria-pressed');await showcasePlay.focus();await page.keyboard.press('F11');
    await page.waitForFunction(value=>document.querySelector('[data-hotkey="showcase:play"]')?.getAttribute('aria-pressed')!==value,pressed);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mdlxl-learn-keycaps-v1')).keys['showcase:undo'].uses),1);
    checks.push('Showcase: rebound history/playback, button badge, Learn');
    await page.locator('.showcase-sidebar button[title="Add an animation"]').click();
    const dialog=page.getByRole('dialog',{name:'Add animation',exact:true});await dialog.waitFor();
    const loops=dialog.getByLabel('Loops',{exact:true}),old=await loops.inputValue();await loops.fill('3');await loops.blur();await page.waitForTimeout(80);await page.keyboard.press('Control+F9');
    await page.waitForFunction(value=>document.querySelector('[aria-label="Loops"]')?.value===value,old);
    assert.equal(await loops.inputValue(),old);await dialog.locator('[data-hotkey="close"]').focus();await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    checks.push('Showcase animation form: local rebound Undo and Escape');
    await page.keyboard.press('Control+k');await page.locator('.hotkeys-table').waitFor();
    assert.equal(await page.locator('.hotkeys-table [title="animxl:undo"]').count(),0,'removed ANIM keys are not listed');
    assert.equal(await page.locator('.hotkeys-table [title="showcase:undo"]').count(),1);
    checks.push('Closed windows keep their shortcut entries in Settings');
    // Recording a shortcut: click "Assign shortcut" (the recorder takes focus itself), start a Ctrl+Alt+Space code,
    // then Esc cancels the code and keeps the recorder open; nothing is assigned.
    const settingsWindow=page.getByRole('dialog',{name:'Settings',exact:true}),undoChips=()=>page.locator('.hotkeys-table tr',{has:page.locator('[title="showcase:undo"]')}).locator('.hotkeys-chip kbd').allInnerTexts();
    await page.getByLabel('Search Hotkeys',{exact:true}).fill('showcase:undo');const chipsBefore=await undoChips();
    await settingsWindow.getByRole('button',{name:/^Assign shortcut to /}).first().click();
    const capture=settingsWindow.getByLabel('Press a key combination',{exact:true});await capture.waitFor();
    await page.keyboard.press('Control+Alt+Space');await page.keyboard.press('a');
    await capture.locator('kbd').filter({hasText:/>\s*A/}).waitFor({timeout:3000});
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('.hotkeys-capture kbd'),null,{timeout:3000}).catch(()=>{throw Error('Esc does not cancel the typed Ctrl+Alt+Space code in the recorder');});
    assert.equal(await capture.count(),1,'Esc cancels only the code; the recorder stays open');assert.equal(await settingsWindow.count(),1,'Settings stays open');
    // The user clicks the recorder's heading (focus leaves the capture box), then Esc cancels the recording itself.
    await settingsWindow.locator('.hotkeys-recorder strong').click();await page.keyboard.press('Escape');
    await capture.waitFor({state:'detached',timeout:3000}).catch(()=>{throw Error('Esc outside the capture box does not cancel recording');});
    assert.equal(await settingsWindow.count(),1,'Esc cancels the recording before it closes Settings');
    assert.deepEqual(await undoChips(),chipsBefore,'a cancelled recording assigns nothing');
    checks.push('Shortcut recording: Esc cancels a typed Ctrl+Alt+Space code, then Esc cancels the recording; Settings stays open');
    await page.getByRole('button',{name:'Close Settings',exact:true}).click();
    // The editor's own Ctrl+Alt+Space cue says "Esc cancels": focus is where the Close click left it.
    await page.keyboard.press('Control+Alt+Space');const cue=page.locator('.hotkeys-sequence-cue');await cue.waitFor({timeout:3000});
    assert.match(await cue.innerText(),/Esc cancels/);await page.keyboard.press('Escape');
    await cue.waitFor({state:'detached',timeout:3000}).catch(()=>{throw Error('Esc does not cancel the Ctrl+Alt+Space hotkey code');});
    checks.push('Ctrl+Alt+Space code cue: Esc cancels it');
    await page.locator('[data-hotkey="paint"]:visible').first().click();
    await page.getByRole('button',{name:/New base coat/}).click();
    await page.getByRole('button',{name:'Begin painting',exact:true}).click();
    const erase=page.locator('button[data-paint-key="E"]');await erase.waitFor();
    await page.waitForFunction(()=>document.querySelector('button[data-paint-key="E"]')?.getAttribute('data-hotkey-shortcuts')==='F12');
    assert.equal(await erase.locator('kbd').textContent(),'F12');
    // An earlier reminder can still be up until the click's own replaces it; wait for the clicked key's reminder.
    await erase.click();await page.waitForFunction(()=>document.querySelector('.learn-keycap')?.textContent==='F12',null,{timeout:5000});assert.equal(await page.locator('.learn-keycap').textContent(),'F12');
    await page.keyboard.press('F12');await page.locator('.learn-keycap').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mdlxl-learn-keycaps-v1')).keys['paint-key:E'].uses),1);
    checks.push('Paint: rebound plain key, existing keycap renderer and Learn');
    await page.locator('[data-hotkey="vertices"]:visible').first().click();await page.waitForFunction(()=>!document.querySelector('.classic-app')?.classList.contains('paint-mode'));await page.keyboard.press('Alt+m');
    const manager=page.locator('.re-window[aria-label="Material Manager"]');await manager.waitFor();
    const managerUndo=manager.getByRole('button',{name:'Undo manager edit',exact:true}),managerRedo=manager.getByRole('button',{name:'Redo manager edit',exact:true});
    await page.waitForFunction(()=>document.querySelector('[aria-label="Undo manager edit"]')?.getAttribute('data-hotkey-shortcuts')==='Ctrl+F9');
    const count=()=>page.evaluate(()=>window.mdlxlProbe().session.doc.model.Materials.length),beforeMaterials=await count();
    await manager.getByRole('button',{name:'New',exact:true}).click();assert.equal(await count(),beforeMaterials+1);
    await page.keyboard.press('Control+F9');assert.equal(await count(),beforeMaterials);
    await page.keyboard.press('Control+F10');assert.equal(await count(),beforeMaterials+1);
    assert.equal(await managerUndo.locator('[data-hotkey-badge]').textContent(),'Ctrl+F9');
    assert.equal(await manager.getAttribute('role'),'dialog');await managerRedo.focus();await page.keyboard.press('Escape');await manager.waitFor({state:'detached'});
    checks.push('Resource manager: rebound history, existing button badges and Escape');
    assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({checks},null,2));console.log(checks.join('\n'));
  }catch(error){console.error({errors,uses:await page.evaluate(()=>window.windowKeyUses),history:await page.evaluate(()=>{const h=findFiberState('.showcase-workspace',h=>h?.travel&&h.undo);return h?{undo:h.undo.length,redo:h.redo.length,light:h.present?.light}:null;}),body:(await page.locator('body').innerText()).slice(-2500)});throw error;}finally{await closeApp(app);}
})().catch(error=>{console.error(error);process.exitCode=1;});

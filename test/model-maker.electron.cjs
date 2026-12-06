const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { appTarget, bundleHashes, launchApp, closeApp, stubDialogs, chooseOption } = require('./helpers/app.cjs');
const { fixturePath, gameFolder } = require('./helpers/fixtures.cjs');

const out = process.env.MDLXL_MODEL_MAKER_QA || path.resolve('out/model-maker');
const stageSelector = '.model-maker-stage';

function preview() {
  const selector = '.model-maker-stage .viewport';
  const runtime = findFiberState(selector, value => value?.camera?.quaternion && value?.entries, { current: true });
  const position = runtime?.entries[0]?.geometry?.attributes?.position;
  if (!position) return null;
  return {
    positions: Array.from(position.array),
    positionVersion: position.version,
    camera: [...runtime.camera.quaternion.toArray(), ...runtime.camera.position.toArray(), runtime.camera.zoom, ...runtime.controls.target.toArray()],
  };
}

async function result(page, read, condition, message) {
  const deadline = Date.now() + 5000;
  let value;
  do {
    value = await page.evaluate(read);
    if (value && condition(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  assert.fail(message + '; observed ' + JSON.stringify(value && { ...value, positions: value.positions?.length }));
}

async function settledPreview(page) {
  let previous;
  return result(page, preview, value => {
    const stable = previous?.positionVersion === value.positionVersion && !difference(previous.positions, value.positions);
    previous = value;
    return stable;
  }, 'Position buffer did not settle');
}



const sleep = wait => new Promise(resolve => setTimeout(resolve, wait));

// Like result(), but answers null when the condition never comes instead of failing.
async function until(page, read, condition, wait) {
  const deadline = Date.now() + wait;
  do {
    const value = await page.evaluate(read);
    if (condition(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 25));
  } while (Date.now() < deadline);
  return null;
}

// Where things are on screen, read from the stage's own camera, so the mouse can be taken there:
// the gold handles now shown, and screen points on one body part (nearest surface first).
function stagePoints(part) {
  const target = typeof part === 'string' ? { part } : part;
  const runtime = findFiberState('.model-maker-stage .viewport', value => value?.camera?.quaternion && value?.entries, { current: true });
  const rect = document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  const project = position => {
    const point = runtime.camera.position.clone().set(...position).project(runtime.camera);
    const x = rect.left + (point.x + 1) / 2 * rect.width, y = rect.top + (1 - point.y) / 2 * rect.height;
    return { x, y, depth: point.z, inside: point.z > -1 && point.z < 1 && x > rect.left + 4 && x < rect.right - 4 && y > rect.top + 4 && y < rect.bottom - 4 };
  };
  const { editHandles } = findFiberProps('.model-maker-stage .viewport', value => value?.editHandles);
  const handles = editHandles.points.map(handle => ({ id: handle.id, ...project(handle.position) }));
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  // Preflight only digit targets against the nearest front-facing triangle from this camera.
  // This is a read of the rendered mesh. The selection still comes from a real mouse click.
  const eye = runtime.camera.position.toArray();
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const at = index => [body.positions[3*index], body.positions[3*index+1], body.positions[3*index+2]];
  const frontTriangles = target?.kind && Array.from(body.facePart.keys(), face => {
    const [a, b, c] = Array.from(body.faces.subarray(3*face, 3*face+3), at);
    return { face, a, ab: sub(b,a), ac: sub(c,a) };
  });
  const firstHit = centre => {
    const ray = sub(centre, eye);
    let depth = Infinity, hit;
    for (const { face, a, ab, ac } of frontTriangles) {
      const h = cross(ray, ac), det = dot(ab, h);
      if (det <= 1e-9) continue;
      const x = sub(eye, a), u = dot(x, h) / det;
      if (u < 0 || u > 1) continue;
      const q = cross(x, ab), v = dot(ray, q) / det;
      if (v < 0 || u + v > 1) continue;
      const distance = dot(ac, q) / det;
      if (distance > 1e-6 && distance < depth) { depth = distance; hit = body.faceDigit?.[face]; }
    }
    return hit;
  };
  const points = [];
  for (let face = 0; target?.part && face < body.facePart.length; face++) {
    if (body.facePart[face] !== target.part) continue;
    const digit = body.faceDigit?.[face];
    if (target.excludeDigit && digit || target.kind && (digit?.kind !== target.kind || digit.index !== target.index || digit.side !== target.side)) continue;
    const centre = [0, 1, 2].map(axis => [0, 1, 2].reduce((sum, corner) => sum + body.positions[3 * body.faces[3 * face + corner] + axis], 0) / 3);
    if (target.kind) {
      const hit = firstHit(centre);
      if (hit?.kind !== target.kind || hit.index !== target.index || hit.side !== target.side) continue;
    }
    const point = project(centre);
    if (point.inside) points.push(point);
  }
  return { handles, eye, points: points.sort((a, b) => a.depth - b.depth).slice(0, 40).map(point => [point.x, point.y]) };
}

// The body's faces along the ray under a screen point, nearest first, facing the camera or not:
// told when a click does not pick what the pointer shows.
function rayAt([x, y]) {
  const runtime = findFiberState('.model-maker-stage .viewport', value => value?.camera?.quaternion && value?.entries, { current: true });
  const rect = document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const nx = 2 * (x - rect.left) / rect.width - 1, ny = 1 - 2 * (y - rect.top) / rect.height;
  const near = runtime.camera.position.clone().set(nx, ny, -1).unproject(runtime.camera);
  const far = runtime.camera.position.clone().set(nx, ny, 1).unproject(runtime.camera);
  const d = far.clone().sub(near).normalize().toArray(), o = near.toArray(), P = body.positions, F = body.faces;
  const hits = [];
  for (let i = 0; i < F.length; i += 3) {
    const a = 3*F[i], b = 3*F[i+1], c = 3*F[i+2];
    const ax=P[b]-P[a], ay=P[b+1]-P[a+1], az=P[b+2]-P[a+2], bx=P[c]-P[a], by=P[c+1]-P[a+1], bz=P[c+2]-P[a+2];
    const px=d[1]*bz-d[2]*by, py=d[2]*bx-d[0]*bz, pz=d[0]*by-d[1]*bx, det=ax*px+ay*py+az*pz;
    if (Math.abs(det) < 1e-12) continue;
    const X=o[0]-P[a], Y=o[1]-P[a+1], Z=o[2]-P[a+2], u=(X*px+Y*py+Z*pz)/det;
    if (u<0||u>1) continue;
    const qx=Y*az-Z*ay, qy=Z*ax-X*az, qz=X*ay-Y*ax, v=(d[0]*qx+d[1]*qy+d[2]*qz)/det;
    if (v<0||u+v>1) continue;
    const t=(bx*qx+by*qy+bz*qz)/det;
    if (t>1e-6) hits.push({ t: +t.toFixed(2), front: det > 0, part: body.facePart[i/3], digit: body.faceDigit?.[i/3] && body.faceDigit[i/3].kind + body.faceDigit[i/3].index });
  }
  return { rect: [rect.left, rect.top, rect.width, rect.height], hits: hits.sort((p, q) => p.t - q.t).slice(0, 6) };
}

// What the stage says is picked and hovered, and the heading over the sliders.
function picked() {
  const stage = document.querySelector('.model-maker-stage');
  return { part: stage.dataset.part, hover: stage.dataset.hover, heading: document.querySelector('.model-maker-controls h3').textContent };
}

function makerLayout() {
  const shell = document.querySelector('.model-maker-window');
  if (!shell) return null;
  const rect = selector => shell.querySelector(selector).getBoundingClientRect();
  const bounds = shell.getBoundingClientRect();
  const detail = rect('.model-maker-detail'), stage = rect('.model-maker-stage'), footer = rect('.model-maker-footer');
  const columns = getComputedStyle(shell.querySelector('.model-maker-body')).gridTemplateColumns.split(' ').map(parseFloat);
  return { width: innerWidth, viewHeight: innerHeight, shellWidth: bounds.width, height: bounds.height, stageHeight: stage.height, columns,
    topGap: stage.top - detail.bottom, bottomGap: footer.top - stage.bottom, footerGap: bounds.bottom - footer.bottom };
}

async function checkLayout(app, page) {
  function assertLayout(layout, left, right) {
    assert.deepEqual([layout.shellWidth, layout.height], [layout.width - 16, layout.viewHeight - 16],
      'Model Maker is as big as the program window, but a small margin');
    assert.equal(layout.columns.length, 3, JSON.stringify(layout));
    assert.deepEqual([layout.columns[0], layout.columns[2]], [left, right], 'Docked side columns');
    assert.ok(layout.footerGap >= 0 && layout.footerGap <= 8, 'Footer does not meet the window bottom: ' + JSON.stringify(layout));
    assert.ok(layout.topGap >= 0 && layout.topGap <= 12 && layout.bottomGap >= 0 && layout.bottomGap <= 12 &&
      layout.stageHeight > layout.height * 0.65, 'Stage does not fill the space between Detail and footer: ' + JSON.stringify(layout));
  }
  const normal = await page.evaluate(makerLayout);
  assertLayout(normal, 190, 260);
  const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  const resize = bounds => app.evaluate(({ BrowserWindow }, dimensions) =>
    BrowserWindow.getAllWindows()[0].setBounds(dimensions), bounds);
  // A Mac moves a window placed off-screen back within reach the first time it is resized; take the place it
  // settles in as the original (same size) so the restore below compares like with like.
  if (process.platform === 'darwin') await resize(await bounds());
  const original = await bounds();
  let narrow;
  try {
    await resize({ ...original, width: original.width - (normal.width - 960) });
    narrow = await result(page, makerLayout, value => value.width <= 1000 && value.columns[0] === 160,
      'Narrow Model Maker grid did not reflow');
    assertLayout(narrow, 160, 205);
  } finally {
    await resize(original);
  }
  const restored = await result(page, makerLayout, value => value.width > 1000 && value.columns[0] === 190,
    'Model Maker grid did not restore after widening');
  assertLayout(restored, 190, 260);
  const restoredBounds = await bounds();
  assert.deepEqual(restoredBounds, original, 'The Electron window restores its original outer bounds');
  return { normal, narrow, restored };
}

// Folded panel sections build no sliders: open every one with a real click on its heading, as the user does.
async function openSections(page) {
  for (let round = 0; round < 40; round++) {
    const shut = page.locator('.model-maker-controls details.model-maker-section:not([open]) > summary').first();
    if (!await shut.count()) return;
    const section = await shut.evaluateHandle(summary => summary.parentElement);
    await click(page, shut);
    await page.waitForFunction(element => element.open && element.querySelector('.section-body').childElementCount > 0, section);
  }
  assert.fail('Panel sections did not stay open');
}

// The right panel as the owner sees it, top first; a long panel gets a second picture scrolled to its end.
async function capturePanel(page, name) {
  const dir = process.env.MDLXL_MODEL_MAKER_PANEL_SHOTS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const panel = page.locator('.model-maker-controls');
  await panel.evaluate(element => { element.scrollTop = 0; });
  await sleep(150);
  await panel.screenshot({ path: path.join(dir, 'built_' + name + '.png') });
  if (await panel.evaluate(element => element.scrollHeight > element.clientHeight + 4)) {
    await panel.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await sleep(150);
    await panel.screenshot({ path: path.join(dir, 'built_' + name + '_end.png') });
    await panel.evaluate(element => { element.scrollTop = 0; });
  }
}

async function click(page, locator) {
  await locator.waitFor();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  assert.ok(box?.width && box?.height);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const cover = await locator.evaluate((element, { x, y }) => { const hit = document.elementFromPoint(x, y); return element.contains(hit) ? '' : hit ? hit.tagName + '.' + hit.className + ' ' + (hit.getAttribute('aria-label') || hit.textContent.slice(0, 40)) : 'nothing'; }, { x, y });
  assert.ok(!cover, 'Click target is covered: ' + (await locator.getAttribute('aria-label') || await locator.textContent()) + ' by ' + cover + ' at ' + Math.round(x) + ',' + Math.round(y));
  await page.mouse.click(x, y);
}

function activeDocument() {
  const session = window.__mdlxl.session(), doc = session?.doc;
  if (!doc) return null;
  return { name: doc.name, path: session.path, dirty: doc.dirty,
    materials: doc.model.Materials.length, geosets: doc.model.Geosets.map(geoset =>
      ({ clay: geoset._ForgeItem, material: geoset.MaterialID, positions: Array.from(geoset.Vertices) })) };
}

const difference = (a, b) => a.length !== b.length || a.some((value, index) => value !== b[index]);

async function selectChest(page) {
  const { points } = await page.evaluate(stagePoints,'chest');
  for (const [x,y] of points) {
    await page.mouse.move(x,y);
    if (!await until(page,picked,read => read.hover === 'chest',300)) continue;
    await page.mouse.click(x,y);
    if (await until(page,picked,read => read.part === 'chest',500)) { await openSections(page); return; }
  }
  assert.fail('A visible chest face must be selectable');
}

function playSample() {
  const selector = '.model-maker-stage .viewport';
  const props = findFiberProps(selector, value => value?.presentation === 'preview' && value?.model);
  const rt = findFiberState(selector, value => value?.camera?.quaternion && value?.entries,{current:true});
  const maker = findFiberProps('.model-maker-stage',value=>value?.body && value.onPart);
  if (!rt?.entries[0] || !props || !maker) return null;
  const index = maker.body.rings.handTipL[0];
  const point = rt.camera.position.clone().fromBufferAttribute(rt.entries[0].geometry.attributes.position,index).project(rt.camera);
  return {playing:!!props.playing,frame:rt.frame,span:Array.from(props.model.Sequences[props.sequenceIndex]?.Interval || []),
    hand:[point.x,point.y],handles:props.editHandles?.points?.length || 0,
    camera:[...rt.camera.quaternion.toArray(), rt.camera.position.distanceTo(rt.controls.target)]};
}

async function verifyPlay(page,app,maker,action) {
  await selectChest(page);
  await stubDialogs(app,{open:fixturePath('transfer-footman')});
  await click(page,action('animations-open'));
  await action('animations-chosen').waitFor();
  assert.equal(await action('play').count(),1,'Play is available after choosing a donor');
  const original = await page.evaluate(playSample);
  const select = maker.getByRole('combobox',{name:'Animation'});
  const chosen = () => select.locator('option:checked').innerText();
  const word = () => action('play').textContent();
  // With animations chosen the body starts Still: its shaping pose, with its handles.
  assert.deepEqual([await word(),await chosen()],['Play','Still']);
  assert.ok(original.handles>0);
  await click(page,action('play'));
  const moving = await result(page,playSample,x=>x.playing && !x.handles,'Play did not start');
  // The owner's report: "Play stays play when i press it, never pause."
  assert.deepEqual(moving.camera,original.camera,'Play moved camera');
  assert.equal(await word(),'Pause','The Play button must read Pause while the body moves');
  assert.match(await chosen(),/^Stand/i,'Play from Still starts the Stand animation');
  await click(page,select);
  await page.keyboard.press('w'); await page.keyboard.press('Enter');
  assert.match(await chosen(),/^Walk/i);
  const a = await page.evaluate(playSample);
  const b = await result(page,playSample,x=>x.frame!==a.frame && difference(a.hand,x.hand),'Animated hand did not move on screen');
  assert.deepEqual(b.camera,original.camera,'Play or Animation moved camera');
  await maker.screenshot({path:path.join(out,'play.png')});
  // Pause holds the body on the frame it was on, still without handles; Play goes on from there.
  await result(page,playSample,x=>x.frame-x.span[0]>200 && x.span[1]-x.frame>300,'Walk never reached its middle');
  await click(page,action('play'));
  await result(page,playSample,x=>!x.playing,'Pause did not stop the animation');
  // The stage settles on the last frame it reported (at most two display frames back), then holds.
  await sleep(150);
  const held = await page.evaluate(playSample);
  assert.deepEqual(held.camera,original.camera,'Pause moved camera');
  assert.equal(await word(),'Play');
  assert.match(await chosen(),/^Walk/i,'Pause keeps the chosen animation');
  await sleep(300);
  const later = await page.evaluate(playSample);
  assert.ok(later.frame===held.frame && !difference(later.hand,held.hand) && !later.handles,
    'A paused body must hold its pose: '+JSON.stringify([held.frame,later.frame,later.handles]));
  assert.ok(held.frame-held.span[0]>150,'Pause sent the animation back to its start: '+JSON.stringify(held));
  await click(page,action('play'));
  const resumed = await result(page,playSample,x=>x.playing && x.frame!==held.frame,'Play did not go on after Pause');
  assert.ok(resumed.frame>held.frame || resumed.frame-resumed.span[0]<held.frame-held.span[0],
    'Play after Pause must go on from the held frame: '+JSON.stringify([held.frame,resumed.frame]));
  assert.deepEqual(resumed.camera,original.camera,'Resume moved camera');
  assert.equal(await word(),'Pause');

  // Observe the actual still stage between the committed slider change and the worker result.
  await page.evaluate(() => {
    window.__makerFrames = [];
    function record() {
      const props = findFiberProps('.model-maker-stage .viewport', value=>value?.presentation==='preview' && value?.model);
      const playing = !!props?.playing;
      if (window.__makerFrames.at(-1)!==playing) window.__makerFrames.push(playing);
      if (window.__makerFrames.join(',')!=='true,false,true' && document.querySelector('.model-maker-stage')) requestAnimationFrame(record);
    }
    record();
  });
  const slider = action('slider-chestWidth');
  const old = await slider.inputValue();
  const box = await slider.boundingBox();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height/2);
  await page.mouse.down(); await page.mouse.move(box.x+box.width*.7,box.y+box.height/2,{steps:6}); await page.mouse.up();
  assert.notEqual(await slider.inputValue(),old);
  await page.waitForFunction(()=>window.__makerFrames.join(',')==='true,false,true');
  assert.deepEqual((await page.evaluate(playSample)).camera,moving.camera,'Animated slider moved camera');
  // Still is the first Animation choice: back to the shaping pose, with the handles.
  // A Mac opens a dropdown as a system menu that Home does not reach; choose the option there (helpers/app.cjs).
  if (process.platform === 'darwin') await chooseOption(select,'Still');
  else { await click(page,select); await page.keyboard.press('Home'); await page.keyboard.press('Enter'); }
  await result(page,playSample,x=>!x.playing && x.handles>0,'Part handles did not return');
  assert.deepEqual([await word(),await chosen()],['Play','Still']);
  assert.deepEqual((await page.evaluate(playSample)).camera,original.camera,'Still moved camera');
  const handle = (await page.evaluate(stagePoints,null)).handles.find(h=>h.inside && h.id==='chestWidth');
  assert.ok(handle);
  const width = await slider.inputValue();
  await page.mouse.move(handle.x,handle.y); await page.mouse.down();
  await page.mouse.move(handle.x+35,handle.y+14,{steps:6}); await page.mouse.up();
  await page.waitForFunction(old => document.querySelector('[data-hotkey="model-maker:slider-chestWidth"]').value!==old,width);
  assert.deepEqual((await page.evaluate(playSample)).camera,original.camera);
  await click(page,action('play'));
  const replay = await result(page,playSample,x=>x.playing,'Play did not restart');
  const stage = await maker.locator('.model-maker-stage canvas').first().boundingBox();
  await page.mouse.move(stage.x+19,stage.y+30); await page.mouse.down();
  await page.mouse.move(stage.x+95,stage.y+63,{steps:9}); await page.mouse.up();
  const turned = await result(page,playSample,x=>x.playing && difference(x.camera.slice(0,4),replay.camera.slice(0,4)),
    'Real camera drag while playing did not rotate');
  await click(page,action('animations-none'));
  await action('play').waitFor({state:'hidden'});
  assert.deepEqual((await page.evaluate(playSample)).camera,turned.camera,'None moved the camera');
  console.log('PASS Play: moving hand, Pause holds and resumes, Still, still/rebuild/play, selection, camera and handle drag.');
}

async function verifyDonor(page, app, maker, action) {
  const before = (await settledPreview(page)).camera;
  const sameView = async label => assert.deepEqual((await settledPreview(page)).camera,before,label+' moved the camera');
  const none = action('animations-none');
  assert.equal(await none.count(),1,'Model Maker offers an Animations choice');
  assert.equal(await none.getAttribute('aria-pressed'),'true');
  await stubDialogs(app,{open:fixturePath('transfer-footman')});
  await click(page,action('animations-open'));
  await action('animations-chosen').waitFor();
  await sameView('Open file');
  await click(page,none);
  await action('animations-chosen').waitFor({state:'hidden'});
  await sameView('None');
  await click(page,action('animations-library'));
  const library = page.getByRole('dialog',{name:'Library',exact:true});
  await click(page,library.getByRole('button',{name:'Standard',exact:true}));
  for (const name of ['Units','Human','Footman','Footman.mdx']) {
    const row = library.locator('.gf-row').filter({ has:page.locator('.gf-name').filter({hasText:new RegExp('^'+name.replace('.', '\\.')+'$')}) });
    await click(page,row.first());
  }
  await click(page,library.getByRole('button',{name:'Use this model',exact:true}));
  await library.waitFor({state:'hidden'});
  await action('animations-chosen').waitFor();
  assert.match(await action('animations-chosen').textContent(),/Footman/i);
  await sameView('Library');
  await click(page,action('create'));
  await maker.waitFor({state:'hidden'});
  const animations = await page.evaluate(() => window.__mdlxl.model().Sequences.map(seq=>seq.Name));
  assert.ok(animations.length>1 && animations.some(name=>/^Walk/i.test(name)),animations.join(', '));
  console.log('PASS Create with library Footman: '+animations.length+' animations');
}

async function verifyBrushes(page,maker,action) {
  const button=name=>maker.getByRole('button',{name,exact:true});
  assert.equal(await button('Pull').count(),1,'Pull must be available in the Tool row');
  const stage=await maker.locator('.model-maker-stage canvas').first().boundingBox();
  const camera=async()=> (await settledPreview(page)).camera;
  async function unchanged(label,fn) {
    const before=await camera(); await fn(); assert.deepEqual(await camera(),before,label+' moved the camera');
  }
  async function visiblePart(id) {
    for(const [x,y] of (await page.evaluate(stagePoints,id)).points) {
      await page.mouse.move(x,y);
      if(await until(page,picked,s=>s.hover===id,200)) return [x,y];
    }
    assert.fail('No visible '+id+' face under the real mouse');
  }
  const overlay=()=>findFiberProps('.model-maker-stage .viewport',p=>p?.editHandles)?.editHandles;
  const readShape=()=>{
    const {body}=findFiberProps('.model-maker-stage',p=>p?.body && p.onPart);
    let error=0, chest=0;
    for(const [v,m] of body.mirror.entries()) for(let k=0;k<3;k++){
      error=Math.max(error,Math.abs(body.positions[3*v+k]-(k===1?-1:1)*body.positions[3*m+k]));
      if(body.vertexPart[v]==='chest') chest=Math.max(chest,Math.abs(body.positions[3*v+k]-body.base[3*v+k]));
    }
    return {error,chest};
  };
  const drag=async id=>{
    const slider=action(id); await slider.scrollIntoViewIfNeeded();
    const box=await slider.boundingBox(), y=box.y+box.height/2;
    await page.mouse.move(box.x+box.width*.50,y); await page.mouse.down();
    await page.mouse.move(box.x+box.width*.70,y,{steps:5}); await page.mouse.up();
  };
  assert.equal(await button('Parts').getAttribute('aria-pressed'),'true');
  for(const faceOn of [true,false]) {
    if(!faceOn) {
      const [x,y]=await visiblePart('face'); await page.mouse.click(x,y);
      await unchanged('Face detail',()=>click(page,action('face-detail')));
    }
    for(const tool of ['Pull','Bulge','Dent','Smooth']) {
      await unchanged(tool,()=>click(page,button(tool)));
      assert.equal(await button(tool).getAttribute('aria-pressed'),'true');
      assert.equal(await action('slider-strength').count(),tool==='Pull'?0:1);
      const mirror=maker.getByRole('checkbox',{name:'Mirror',exact:true});
      assert.ok(await mirror.isChecked());
      if(tool==='Bulge' && faceOn) {
        for(const id of ['slider-size','slider-strength']) await unchanged(id,()=>drag(id));
        await unchanged('Mirror off',()=>click(page,mirror)); assert.equal(await mirror.isChecked(),false);
        await unchanged('Mirror on',()=>click(page,mirror));
      }
      const [x,y]=await visiblePart('chest');
      const drawing=await page.evaluate(overlay);
      assert.equal(drawing.points.length,0);
      assert.ok(drawing.lines.some(l=>l.color==='#ffd166' && l.points.length===33),'closed gold brush circle on hover');
      const before=await settledPreview(page);
      await page.mouse.down(); await page.mouse.move(x+18,y+6,{steps:6}); await page.mouse.up();
      const change=await result(page,preview,s=>difference(s.positions,before.positions),tool+' stroke');
      const end=await settledPreview(page); assert.deepEqual(end.camera,before.camera,tool+' stroke moved camera');
      assert.ok((await page.evaluate(readShape)).error<1e-4,tool+' mirror symmetry');
      await page.keyboard.press('Control+z');
      await result(page,preview,s=>!difference(s.positions,before.positions),'Undo '+tool);
      await page.keyboard.press('Control+y');
      await result(page,preview,s=>!difference(s.positions,end.positions),'Redo '+tool);
      assert.deepEqual(await camera(),before.camera);
      if(tool==='Bulge' && faceOn) {
        await maker.screenshot({path:path.join(out,'sculpt.png')});
        await unchanged('Parts',()=>click(page,button('Parts'))); await selectChest(page);
        await unchanged('chest width',()=>drag('slider-chestWidth'));
        assert.ok((await page.evaluate(readShape)).chest>0,'Chest slider lost the sculpted bump');
        await page.keyboard.press('Control+z'); await result(page,preview,s=>!difference(s.positions,end.positions),'Undo chest slider');
        await click(page,button(tool));
      }
      await unchanged('Clear shaping',()=>click(page,button('Clear shaping')));
      await result(page,preview,s=>!difference(s.positions,before.positions),'Clear shaping restores the unsculpted body');
      await page.keyboard.press('Control+z'); await result(page,preview,s=>!difference(s.positions,end.positions),'Undo Clear shaping');
      await page.keyboard.press('Control+y'); await result(page,preview,s=>!difference(s.positions,before.positions),'Redo Clear shaping');
      await page.mouse.move(stage.x+12,stage.y+12); await page.mouse.down();
      await page.mouse.move(stage.x+30,stage.y+15,{steps:4}); await page.mouse.up();
      const rotated=await result(page,preview,s=>difference(s.camera.slice(0,4),before.camera.slice(0,4)),'Missed stroke must rotate');
      assert.deepEqual(rotated.positions,before.positions,'Camera drag sculpted the body');
      void change;
    }
    if(faceOn) {
      // Outline: points clicked on the body join into one outline; New outline starts another.
      const [x,y]=await visiblePart('chest');
      await unchanged('Outline',()=>click(page,button('Outline')));
      const hint=maker.locator('.model-maker-tool-hint'), fresh=action('new-outline');
      assert.equal(await hint.textContent(),'Click points along an edge.');
      assert.ok(await fresh.isDisabled(),'New outline waits for a point');
      await page.mouse.click(x,y); await page.mouse.click(x+14,y+4);
      await result(page,()=>document.querySelector('.model-maker-tool-hint')?.textContent,t=>t==='Click more points, or drag a gold point.','Outline points');
      await unchanged('New outline',()=>click(page,fresh));
      assert.equal(await hint.textContent(),'Click points along an edge.');
    }
    await click(page,button('Parts'));
  }
  await unchanged('Restore Face detail',()=>click(page,action('face-detail')));
  await page.mouse.click(stage.x+12,stage.y+12);
  console.log('PASS brushes on both head meshes, circle, mirror, chest slider, history and real camera rotation');
}

async function pickVisiblePart(page,id) {
  for(const [x,y] of (await page.evaluate(stagePoints,id)).points) {
    await page.mouse.move(x,y);
    if(!await until(page,picked,s=>s.hover===id,400)) continue;
    await page.mouse.click(x,y);
    if(await until(page,picked,s=>s.part===id,500)) { await openSections(page); return; }
  }
  assert.fail('No visible '+id+' part');
}

function ringSegments(id) {
  const selector='.model-maker-stage .viewport';
  const {editHandles}=findFiberProps(selector,p=>p?.editHandles);
  const rt=findFiberState(selector,s=>s?.camera && s?.entries,{current:true});
  const rect=document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  return editHandles.lines.filter(l=>l.seam===id).map(l=>{
    const a=rt.camera.position.clone().set(...l.points[0]), b=rt.camera.position.clone().set(...l.points[1]);
    const p=a.lerp(b,.5).project(rt.camera);
    return {x:rect.left+(1+p.x)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2,z:p.z};
  }).sort((a,b)=>a.z-b.z);
}
async function hitRing(page,id,ring=id) {
  const stage=await page.locator('.model-maker-stage canvas').first().boundingBox();
  for(const segment of await page.evaluate(ringSegments,id)) {
    // Hover is coalesced. Confirm a fresh transition at the exact pixel that will be clicked.
    await page.mouse.move(stage.x+8,stage.y+8);
    await page.waitForFunction(()=>!document.querySelector('.model-maker-stage').dataset.hover);
    const x=Math.round(segment.x), y=Math.round(segment.y);
    await page.mouse.move(x,y);
    const hover=await until(page,()=>document.querySelector('.model-maker-stage').dataset.hover,s=>s===ring,220);
    if(hover) return [x,y];
  }
  assert.fail('No selectable segment for '+id);
}
function cutState(){
  const viewport='.model-maker-stage .viewport';
  const {recipe}=findFiberProps('.model-maker-stage',p=>p?.body && p.onPart);
  const {editHandles}=findFiberProps(viewport,p=>p?.editHandles);
  return {cuts:recipe.cuts,rows:[...document.querySelectorAll('.model-maker-controls [data-piece]')].map(e=>e.textContent),
    geosets:findFiberState(viewport,s=>s?.camera && s?.entries,{current:true}).entries.length,
    lines:editHandles.lines.map(l=>[l.seam,l.color,!!l.dashed]),handles:editHandles.points.length};
}
async function ringIds(){
  const {SEAMS}=await import('../src/model-maker-params.js');
  const end=(p,from)=>SEAMS.find(s=>s.split('|')[1]===p && (!from || s.split('|')[0]===from));
  return {neck:end('neck','head'),faceNeck:end('neck','face'),face:end('face'),shoulder:end('upper-arm'),hip:end('thigh')};
}
async function verifyCuts(page,maker,action) {
  const ids=await ringIds();
  assert.equal(await action('tool-cut').count(),1,'Cut must be the sixth tool');
  let camera;
  const rows = async expected => {
    const state = await result(page,cutState,s=>JSON.stringify(s.rows)===JSON.stringify(expected) && s.geosets===expected.length,'Piece rows '+expected.join(', '));
    assert.deepEqual((await settledPreview(page)).camera,camera,'Cut action moved camera');
    return state;
  };
  for(const face of [true,false]){
    if(!face) {await pickVisiblePart(page,'face'); await click(page,action('face-detail'));}
    camera=(await settledPreview(page)).camera;
    await click(page,action('tool-cut')); const joined=await rows(['Body']);
    assert.equal(joined.handles,0); assert.ok(joined.lines.every(l=>l[2]));
    const move=await hitRing(page,face?ids.faceNeck:ids.neck,ids.neck);
    const hovered=await page.evaluate(cutState);
    const neckLines=hovered.lines.filter(l=>l[0]===ids.neck || l[0]===ids.faceNeck);
    assert.ok(neckLines.length && neckLines.every(l=>l[1]==='#ffffff'),'Entire neck ring highlights');
    await page.mouse.click(...move);
    const head=await result(page,cutState,s=>s.rows.includes('Head'),'Neck cut');
    assert.deepEqual((await settledPreview(page)).camera,camera,'Neck cut moved camera');
    assert.equal(head.cuts.includes(ids.faceNeck),face); assert.ok(head.cuts.includes(ids.neck)); assert.ok(!head.cuts.includes(ids.face));
    await page.mouse.click(...await hitRing(page,ids.shoulder));
    assert.deepEqual((await settledPreview(page)).camera,camera,'Shoulder cut moved camera');
    await page.mouse.click(...await hitRing(page,ids.hip));
    await rows(['Head','Torso','Arms','Legs']);
    const stage=await maker.locator('.model-maker-stage canvas').first().boundingBox();
    await page.mouse.move(stage.x+12,stage.y+12);
    const colored=await result(page,cutState,s=>s.lines.every(l=>l[1]!=='#ffffff'),'Clear seam hover');
    for(const [id,color,dashed] of colored.lines) {
      assert.equal(color,colored.cuts.includes(id)?'#ffd166':'#f6f1e9'); assert.equal(dashed,!colored.cuts.includes(id));
    }
    await page.mouse.click(...await hitRing(page,ids.neck)); await rows(['Torso','Arms','Legs']);
    await page.keyboard.press('Control+z'); await rows(['Head','Torso','Arms','Legs']);
    await page.keyboard.press('Control+y'); await rows(['Torso','Arms','Legs']);
    assert.deepEqual((await settledPreview(page)).camera,camera,'Cut or history moved camera');
    if(face) {
      await page.mouse.click(...await hitRing(page,ids.neck)); await rows(['Head','Torso','Arms','Legs']);
      await page.mouse.click(...await hitRing(page,ids.face));
      await rows(['Head','Face','Torso','Arms','Legs']);
      await page.mouse.click(...await hitRing(page,ids.face)); await rows(['Head','Torso','Arms','Legs']);
      await page.mouse.click(...await hitRing(page,ids.neck)); await rows(['Torso','Arms','Legs']);
    }
    const from=await hitRing(page,ids.shoulder);
    await page.mouse.down(); await page.mouse.move(from[0]+30,from[1]+4,{steps:5}); await page.mouse.up();
    await result(page,preview,s=>difference(s.camera.slice(0,4),camera.slice(0,4)),'Drag on seam must rotate');
    camera=(await settledPreview(page)).camera;
    await rows(['Torso','Arms','Legs']);
    await page.mouse.click(...await hitRing(page,ids.shoulder)); await result(page,cutState,s=>s.cuts.length===1 && s.cuts.includes(ids.hip),'Rejoin shoulder after orbit');
    await page.mouse.click(...await hitRing(page,ids.hip)); await rows(['Body']);
    await click(page,action('tool-parts'));
  }
  await click(page,action('face-detail'));
  const stage=await maker.locator('.model-maker-stage canvas').first().boundingBox(); await page.mouse.click(stage.x+10,stage.y+10);
  console.log('PASS Cut rings, coupled neck, independent face edge, colored rows, history and mouse rotation on both heads');
}

// How far each named ring of the stage's body reaches around its own middle, on average.
function ringGirths(names = ['A1L', 'A2L', 'A4L', 'A5L', 'Hd1L', 'T3']) {
  const { body, recipe } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const at = v => [0, 1, 2].map(k => body.positions[3 * v + k]);
  const girths = Object.fromEntries(names.map(name => {
    const points = body.rings[name].map(at);
    const mid = points.reduce((sum, p) => sum.map((n, k) => n + p[k] / points.length), [0, 0, 0]);
    return [name, points.reduce((sum, p) => sum + Math.hypot(...p.map((n, k) => n - mid[k])), 0) / points.length];
  }));
  return { girths, recipe: JSON.stringify(recipe) };
}

// The owner's case: the Human's upper arm Thickness dragged to about 40 with Pull together ticked.
// The shoulder above and the forearm and hand below size with it; unticking leaves the body as it
// is; a move made with it off pulls nothing. Smooth armpits and hips is a body setting in the
// whole body's Shape section: ticking it changes the body and is one Undo step.
async function verifyPullTogether(page, maker, action) {
  const rings = ['A1L', 'A2L', 'A4L', 'A5L', 'Hd1L', 'T3'];
  const state = () => page.evaluate(ringGirths, rings);
  const start = await state();
  await click(page, action('mold-human'));
  const replace = page.getByRole('dialog', { name: 'Replace the current body?', exact: true });
  if (await replace.count()) { await click(page, replace.getByRole('button', { name: 'OK', exact: true })); await replace.waitFor({ state: 'hidden' }); }
  await settledPreview(page);
  await pickVisiblePart(page, 'upper-arm');
  const camera = (await settledPreview(page)).camera;
  const pull = action('joined');
  assert.equal(await pull.count(), 1, 'Pull together sits in the top bar');
  assert.equal(await pull.isChecked(), false, 'Pull together starts off');
  const before = await state(), still = (await settledPreview(page)).positions;
  await click(page, pull);
  await page.waitForFunction(element => element.checked, await pull.elementHandle());
  assert.deepEqual((await settledPreview(page)).positions, still, 'Ticking Pull together changed the body');
  assert.equal((await state()).recipe, before.recipe, 'Ticking Pull together changed the body');
  // A real drag of the slider toward 40.
  const slider = action('slider-upperArmThickness');
  await slider.scrollIntoViewIfNeeded();
  const range = await slider.evaluate(input => ({ value: input.valueAsNumber, min: +input.min, max: +input.max }));
  const box = await slider.boundingBox(), x = value => box.x + 8 + (box.width - 16) * (value - range.min) / (range.max - range.min);
  await page.mouse.move(x(range.value), box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(x(40), box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
  const pulled = await result(page, ringGirths, value => value.girths.A2L > 2 * before.girths.A2L, 'The upper arm did not grow');
  const grew = ring => pulled.girths[ring] / before.girths[ring];
  for (const ring of ['A1L', 'A4L', 'A5L', 'Hd1L', 'T3']) assert.ok(grew(ring) > 1.05, ring + ' did not size with the upper arm: ' + grew(ring));
  assert.ok(grew('A1L') > grew('A4L') && grew('A4L') > grew('Hd1L'), 'Each ring further away follows less');
  await maker.screenshot({ path: path.join(out, 'pull-together.png') });
  // Unticking keeps what the move pulled.
  const shaped = (await settledPreview(page)).positions;
  await click(page, pull);
  await page.waitForFunction(element => !element.checked, await pull.elementHandle());
  assert.deepEqual((await settledPreview(page)).positions, shaped, 'Unticking Pull together changed the body');
  assert.equal((await state()).recipe, pulled.recipe, 'Unticking Pull together changed the body');
  // The pulled move is one Undo step, and Redo brings it back whole.
  await page.keyboard.press('Control+z');
  await result(page, ringGirths, value => value.recipe === before.recipe, 'Undo did not take the pulled move back in one step');
  await page.keyboard.press('Control+y');
  await result(page, ringGirths, value => value.recipe === pulled.recipe, 'Redo did not bring the pulled move back');
  // Off: a step of the forearm moves the forearm alone, and the earlier pull stays.
  await click(page, action('go-forearm'));
  await result(page, picked, value => value.part === 'forearm', 'The heading did not pick the forearm');
  await openSections(page);
  await click(page, action('forearmThickness-up'));
  const alone = await result(page, ringGirths, value => value.girths.A4L > pulled.girths.A4L, 'Forearm Thickness did not step');
  for (const ring of ['A1L', 'A2L', 'Hd1L', 'T3']) assert.equal(alone.girths[ring], pulled.girths[ring], ring + ' moved without Pull together');
  assert.deepEqual((await settledPreview(page)).camera, camera, 'Pull together moved the camera');
  // Smooth armpits and hips: the whole body's Shape section, a setting that changes the body.
  await click(page, action('go-body'));
  await page.waitForFunction(() => document.querySelector('.model-maker-controls')?.dataset.part === 'body');
  const smooth = action('smooth-joins');
  assert.equal(await smooth.locator('xpath=ancestor::details[1]').getAttribute('data-section'), 'shape', 'Smooth armpits and hips sits in Shape');
  assert.equal(await smooth.isChecked(), false);
  const plain = (await settledPreview(page)).positions;
  await click(page, smooth);
  await page.waitForFunction(element => element.checked, await smooth.elementHandle());
  await result(page, preview, value => difference(value.positions, plain), 'Smooth armpits and hips did not change the body');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(element => !element.checked, await smooth.elementHandle());
  await result(page, preview, value => !difference(value.positions, plain), 'Undo did not take Smooth armpits and hips back');
  // Back to the body this check started from.
  for (let i = 0; i < 8 && (await state()).recipe !== start.recipe; i++) {
    await page.keyboard.press('Control+z');
    await sleep(150);
  }
  assert.equal((await state()).recipe, start.recipe, 'Undo did not bring back the body before the check');
  console.log('PASS Pull together: shoulder, forearm and hand size with the upper arm; ticking and unticking keep the body; one Undo step; Smooth armpits and hips');
}

function textureState(){
  const selector='.model-maker-stage .viewport';
  const rt=findFiberState(selector,s=>s?.camera && s?.entries,{current:true});
  const props=findFiberProps(selector,p=>p?.presentation==='preview' && p?.model);
  const maker=findFiberProps('.model-maker-stage',p=>p?.body && p.onPart);
  if(!rt || !props || !maker) return null;
  return {paths:props.model.Textures.map(t=>t.Image),settings:maker.recipe.textures,
    entries:rt.entries.map(e=>{
      const mat=e.meshes[0].material,layer=props.model.Materials[e.geoset.MaterialID]?.Layers[0];
      return {name:e.geoset.Name,clay:e.geoset.MaterialID===-1,id:mat.uuid,
        loaded:!!layer && !!mat.map && mat.map!==rt.checker && mat.map===rt.textures.get(layer.TextureID),
        uv:Array.from(e.meshes[0].geometry.attributes.uv.array)};
    })};
}
async function verifyTextures(page,maker,action) {
  await openSections(page);
  assert.equal(await action('texture-choose').count(),1,'Parts must offer the Texture picker');
  const ids=await ringIds(), dock=page.locator('button[data-hotkey="modelMaker"]');
  async function pickImage(index) {
    await click(page,action('texture-choose'));
    const library=page.getByRole('dialog',{name:'Material and Texture Library',exact:true});
    const tile=library.locator('.tl-grid button.tl-tile').nth(index);
    await click(page,tile);
    const use=library.locator('[data-hotkey="texture-library:use-texture"]');
    await page.waitForFunction(e=>!e.disabled,await use.elementHandle(),{timeout:120000});
    const name=await library.locator('.tl-details > code').first().innerText();
    await click(page,use); await library.waitFor({state:'hidden'});
    await result(page,textureState,s=>s.paths.includes(name) && s.entries.some(e=>e.loaded),'Stage did not load '+name);
    assert.equal(await action('texture-choose').textContent(),name.split(/[\\/]/).at(-1).replace(/\.[^.]+$/,''));
    return name;
  }
  for(const face of [true,false]){
    // Start from the default mold even when the previous workflow left a saved model.
    await click(page,action('mold-human'));
    const replace=page.getByRole('dialog',{name:'Replace the current body?',exact:true});
    if(await replace.count()) {await click(page,replace.getByRole('button',{name:'OK',exact:true}));await replace.waitFor({state:'hidden'});}
    await settledPreview(page);
    if(!face){ await pickVisiblePart(page,'face'); await click(page,action('face-detail')); }
    const camera=(await settledPreview(page)).camera;
    await click(page,action('tool-cut'));
    for(const seam of [ids.neck,ids.shoulder,ids.hip]) await page.mouse.click(...await hitRing(page,seam));
    await result(page,cutState,s=>s.rows.join(',')==='Head,Torso,Arms,Legs','Four cut pieces');
    await click(page,action('tool-parts')); await selectChest(page);
    assert.equal(await action('texture-choose').textContent(),'Choose...');
    const sameView=async label=>assert.deepEqual((await settledPreview(page)).camera,camera,label+' moved camera');
    const first=await pickImage(0);
    await sameView('Texture chooser');
    // The picture goes on the picked part alone, which becomes a piece of its own.
    const before=(await page.evaluate(textureState)).entries.find(e=>e.name==='Chest');
    assert.ok(before?.loaded,'The picked part must be its own textured piece');
    const slider=action('slider-texture-repeat'), oldSize=Number(await slider.inputValue());
    assert.equal(oldSize,1,'A picture starts laid once over its part');
    await slider.scrollIntoViewIfNeeded();
    const box=await slider.boundingBox();
    await page.mouse.move(box.x+box.width*.04,box.y+box.height/2);await page.mouse.down();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height/2,{steps:5});await page.mouse.up();
    const resized=await result(page,textureState,s=>s.settings.chest?.repeat!==oldSize &&
      difference(s.entries.find(e=>e.name==='Chest').uv,before.uv),'Repeat did not change UVs');
    assert.equal(resized.entries.find(e=>e.name==='Chest').id,before.id,'Repeat rebuilt the stage materials');
    assert.deepEqual((await settledPreview(page)).camera,camera);
    await click(page,action('texture-clear'));await result(page,textureState,s=>s.entries.every(e=>e.clay),'Clear must restore clay');
    assert.equal(await action('texture-choose').textContent(),'Choose...');
    await sameView('Clear texture');
    await page.keyboard.press('Control+z');await result(page,textureState,s=>s.entries.some(e=>e.loaded),'Undo Clear');
    await sameView('Undo Clear');
    if(face) {
      await pickVisiblePart(page,'forearm');const second=await pickImage(1);
      assert.notEqual(first,second);
      await result(page,textureState,s=>s.entries.filter(e=>e.loaded).length===2 && s.entries.filter(e=>e.clay).length===6,'Two textured parts among eight pieces');
      await maker.screenshot({path:path.join(out,'pieces.png')});
      await page.keyboard.press('Control+z');await result(page,textureState,s=>s.entries.filter(e=>e.loaded).length===1,'Undo second picture');
    }
    assert.deepEqual((await settledPreview(page)).camera,camera,'Texture choice or history moved camera');
    await click(page,action('create'));await maker.waitFor({state:'hidden'});
    await page.waitForFunction(name=>{
      const session=window.__mdlxl.session(), m=session?.doc?.model;
      return m?.Textures?.some(t=>t.Image===name) && m.Geosets.some(g=>g.MaterialID===-1) &&
        m.Geosets.some(g=>m.Materials[g.MaterialID]?.Layers.length) && [...session.assets.values()].some(a=>a.name===name && a.bytes);
    },first);
    await click(page,dock);await maker.waitFor();
    await result(page,textureState,s=>s.entries.some(e=>e.loaded),'Stored picture failed to reload');
  }
  console.log('PASS texture library, live maps and UV size, Clear and Undo, two textured pieces, saved recipe reload, textured and clay Create on both head meshes');
}

function makerState() {
  const {recipe,body}=findFiberProps('.model-maker-stage',p=>p?.body && p.onPart);
  const count=document.querySelector('.model-maker-simplified')?.textContent || '';
  return {simplify:recipe.simplify,triangles:body.counts.triangles,shown:parseInt(count,10) || 0};
}
// Simplify, then Edit UV, on the body verifyTextures leaves: cut pieces and a picture on the chest.
async function verifyUVAndSimplify(page,maker,action) {
  await click(page,action('tool-parts')); await selectChest(page);
  const chest=s=>s.entries.find(e=>e.name==='Chest');
  assert.ok(chest(await page.evaluate(textureState))?.loaded,'Edit UV needs the textured chest piece');
  assert.equal(await action('slider-texture-repeat').count(),1);
  assert.equal(await action('edit-uv').count(),1,'A textured part offers Edit UV');
  // Simplify: a finer body loses triangles where the shape barely changes; the count is the body Create makes.
  const stage=await maker.locator('.model-maker-stage canvas').first().boundingBox();
  await page.mouse.click(stage.x+12,stage.y+12);
  await page.waitForFunction(()=>document.querySelector('.model-maker-stage').dataset.part==='body');
  const coarse=await page.evaluate(makerState);
  await click(page,action('polygons-up'));
  const fine=await result(page,makerState,s=>s.triangles>coarse.triangles,'Whole-body Polygons before Simplify');
  assert.equal(await maker.locator('.model-maker-simplified').count(),0,'No count while Simplify is at zero');
  const whole=await settledPreview(page);
  const slider=action('slider-simplify'); await slider.scrollIntoViewIfNeeded();
  const range=await slider.boundingBox();
  await page.mouse.move(range.x+5,range.y+range.height/2); await page.mouse.down();
  await page.mouse.move(range.x+range.width*.6,range.y+range.height/2,{steps:5}); await page.mouse.up();
  for(const step of ['up','up','down']) await click(page,action('simplify-'+step));
  const percent=await slider.evaluate(input=>input.valueAsNumber);
  const simple=await result(page,makerState,s=>s.simplify===percent && s.shown>0 && s.shown<s.triangles,'Simplify must show fewer triangles');
  assert.equal(simple.triangles,fine.triangles,'The body itself stays whole');
  const look=await result(page,preview,value=>value.positions.length!==whole.positions.length,'The stage must show the simplified body');
  assert.deepEqual(look.camera,whole.camera,'Simplify moved the camera');
  await sleep(300);
  await maker.screenshot({path:path.join(out,'simplify.png')});
  assert.equal(await action('create').textContent(),'Finish shaping');
  await page.waitForFunction(button=>!button.disabled,await action('create').elementHandle());
  await click(page,action('create')); await maker.waitFor({state:'hidden'});
  const made=await page.evaluate(()=>window.__mdlxl.model().Geosets.reduce((sum,g)=>sum+g.Faces.length/3,0));
  assert.equal(made,simple.shown,'Finish shaping makes the body with the count Simplify showed');
  // Edit UV finishes shaping too: the body becomes a model and its chest piece opens in the UV Wrapper.
  await click(page,page.locator('button[data-hotkey="modelMaker"]')); await maker.waitFor();
  await settledPreview(page);
  await click(page,action('tool-parts')); await selectChest(page);
  await page.waitForFunction(button=>!button.disabled,await action('edit-uv').elementHandle());
  const tabs=await page.locator('.model-tabs [role="tab"]').count();
  await click(page,action('edit-uv'));
  await maker.waitFor({state:'hidden'});
  const wrapper=page.getByRole('dialog',{name:'UV Wrapper',exact:true}); await wrapper.waitFor();
  const opened=await page.evaluate(()=>{
    const session=window.__mdlxl.session(), model=window.__mdlxl.model();
    return {name:session.doc.name, geosets:model.Geosets.map(g=>g.Name)};
  });
  assert.match(opened.name,/ body\.mdx$/i,'Edit UV made a body model');
  assert.ok(opened.geosets.includes('Chest'),'The made body has its chest piece');
  assert.equal(await page.locator('.model-tabs [role="tab"]').count(),tabs+1,'Edit UV opened the body in a new tab');
  await sleep(600);
  await page.screenshot({path:path.join(out,'uv.png')});
  await click(page,wrapper.getByRole('button',{name:'Close UV Wrapper',exact:true}));
  await wrapper.waitFor({state:'hidden'});
  console.log('PASS Simplify and Edit UV in the UV Wrapper '+JSON.stringify({whole:fine.triangles,created:made,percent:simple.simplify,geosets:opened.geosets}));
}

async function verifyPolygons(page,maker,action,expectedVertices,faceDetail,wholeTriangles) {
  await click(page,action('mold-orc'));
  await result(page,preview,m=>m.positions.length===expectedVertices*3,'Medium Orc cage');
  await settledPreview(page);
  if (faceDetail) await maker.screenshot({path:path.join(out,'look.png')});
  else {
    await pickVisiblePart(page,'face');
    await click(page,action('face-detail'));
    await result(page,preview,m=>m.positions.length<expectedVertices*3,'Simple Orc cage');
  }
  await selectChest(page);
  const read = () => {
    const {body,recipe}=findFiberProps('.model-maker-stage',p=>p?.body && p.onPart);
    return {levels:recipe.polygons,triangles:body.counts.triangles,face:recipe.params.face};
  };
  const before = await page.evaluate(read), view=(await settledPreview(page)).camera;
  for (const level of [1,2]) {
    await click(page,action('polygons-up'));
    await result(page,read,m=>m.levels.chest===level && m.triangles>before.triangles,'Chest refinement '+level);
    assert.deepEqual((await settledPreview(page)).camera,view);
  }
  assert.equal(await action('slider-polygons').locator('xpath=ancestor::label[1]//output').textContent(),'×16');
  if (faceDetail) await maker.screenshot({path:path.join(out,'polygons.png')});
  for (const level of [1,0]) {
    await page.keyboard.press('Control+z');
    await result(page,read,m=>m.levels.chest===level,'Undo chest refinement');
  }
  const stage=await maker.locator('.model-maker-stage canvas').first().boundingBox();
  await page.mouse.click(stage.x+12,stage.y+12);
  await page.waitForFunction(()=>document.querySelector('.model-maker-stage').dataset.part==='body');
  await click(page,action('polygons-up'));
  // The face has its own first step: the plain face becomes the fine one instead of splitting in four.
  if (!faceDetail) assert.equal(wholeTriangles,4*before.triangles);
  await result(page,read,m=>Object.entries(m.levels).every(([id,v])=>v===(id==='face'?0:1)) && m.face===(faceDetail?2:0)
    && m.triangles===wholeTriangles,'Whole-body refinement');
  assert.deepEqual((await settledPreview(page)).camera,view);
  await page.keyboard.press('Control+z');
  await result(page,read,m=>m.triangles===before.triangles,'Undo whole-body refinement');
  if (!faceDetail) {
    await page.keyboard.press('Control+z');
    await result(page,preview,m=>m.positions.length===expectedVertices*3,'Undo simple Orc head');
  }
  await click(page,action('mold-human'));
  await settledPreview(page);
  console.log('PASS Polygons: Orc chest ×16, whole body ×4, Undo and camera.');
}

// The points of a piece, read from the body's named rings as the stage names them: a horn copy, a
// finger or toe (with the claw on its end unless `alone`), or a claw. Installed in the page once.
function installPieceRows() {
  window.__mmPieceRows = (body, id, alone) => {
    const rings = body.rings, out = [];
    const add = name => { if (rings[name]) out.push(...rings[name]); return !!rings[name]; };
    let m;
    if ((m = /^(finger|toe)(\d+)([LR])$/.exec(id))) {
      for (let j = 0; add(m[1] + m[2] + 'Ring' + j + m[3]); j++);
      add(m[1] + m[2] + 'Tip' + m[3]);
      const claw = (m[1] === 'finger' ? 'claw' : 'toeClaw') + (m[2] - 1);
      if (!alone && add(claw + m[3])) for (let j = 1; add(claw + 'Ring' + j + m[3]); j++);
    } else if ((m = /^(claw|toeClaw)(\d+)([LR])$/.exec(id))) {
      if (add(id)) for (let j = 1; add(m[1] + m[2] + 'Ring' + j + m[3]); j++);
    } else {
      const key = id.slice(0, -1), side = id.slice(-1);
      if (!rings[key + 'Tip' + side]) return null;
      for (let i = 0; add(key + i + side); i++);
      add(key + 'Tip' + side);
    }
    return out.length ? out : null;
  };
}

// A piece's own tools: what the stage shows picked, the tracked pieces' points and everything else.
// The horn copies are tracked unless the test names others in `window.__mmPieceIds`.
function pieceState() {
  const stage = document.querySelector('.model-maker-stage');
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const rows = id => window.__mmPieceRows(body, id);
  const copies = {};
  for (const id of window.__mmPieceIds || ['hornL', 'horn2L', 'horn3L', 'hornR', 'horn2R', 'horn3R']) {
    const ids = rows(id);
    if (ids) copies[id] = ids.flatMap(v => [0, 1, 2].map(k => body.positions[3 * v + k]));
  }
  const own = new Set(Object.keys(copies).flatMap(rows));
  const rest = [];
  for (let v = 0; v < body.positions.length / 3; v++) if (!own.has(v)) rest.push(body.positions[3 * v], body.positions[3 * v + 1], body.positions[3 * v + 2]);
  const tools = document.querySelector('.model-maker-piece-tools');
  return { piece: stage.dataset.piece, hover: stage.dataset.hoverPiece, tools: !!tools,
    tool: tools?.querySelector('button[aria-pressed="true"]')?.textContent || null, copies, rest };
}

// Screen points of one copy's faces, nearest first, read from the stage's own camera.
function pieceScreenPoints(id) {
  const runtime = findFiberState('.model-maker-stage .viewport', value => value?.camera?.quaternion && value?.entries, { current: true });
  const rect = document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  // Only the piece's own faces: a click on a finger's claw picks the claw.
  const own = new Set(window.__mmPieceRows(body, id, true) || []);
  const points = [];
  for (let face = 0; face < body.faces.length / 3; face++) {
    if (!own.has(body.faces[3 * face])) continue;
    const centre = [0, 1, 2].map(k => [0, 1, 2].reduce((sum, corner) => sum + body.positions[3 * body.faces[3 * face + corner] + k], 0) / 3);
    const p = runtime.camera.position.clone().set(...centre).project(runtime.camera);
    const x = rect.left + (p.x + 1) / 2 * rect.width, y = rect.top + (1 - p.y) / 2 * rect.height;
    if (p.z > -1 && p.z < 1 && x > rect.left + 4 && x < rect.right - 4 && y > rect.top + 4 && y < rect.bottom - 4) points.push([x, y, p.z]);
  }
  return points.sort((a, b) => a[2] - b[2]).slice(0, 30);
}

// Where the piece handles are on screen: for each, a point to press and a direction to drag.
function pieceHandles() {
  const svg = document.querySelector('svg.model-maker-piece-gizmo');
  if (!svg) return null;
  const box = svg.getBoundingClientRect(), view = svg.viewBox.baseVal;
  const at = (x, y) => [box.left + x * box.width / view.width, box.top + y * box.height / view.height];
  const handles = {};
  // Handles overlap (an arrow runs under a square): press where this handle is the one on top.
  const onTop = (g, points) => points.find(p => document.elementFromPoint(...p)?.closest('[role=slider]') === g) || points[0];
  for (const g of svg.querySelectorAll('[role=slider]')) {
    const line = g.querySelector('line'), ring = g.querySelector('polyline'), grip = g.querySelector('circle:not(.model-maker-piece-grab)');
    const number = (element, name) => element.getAttribute(name) * 1;
    // size: how much room the handle has on screen, so the test can take the clearest one.
    let press, toward, size = 0;
    if (g.getAttribute('aria-label') === 'Size') {
      // Away from the piece's base: along the handle's line from the base to the grip.
      press = at(number(grip, 'cx'), number(grip, 'cy')); toward = [number(line, 'x2') - number(line, 'x1'), number(line, 'y2') - number(line, 'y1')];
      size = Math.hypot(...toward);
    } else if (ring) {
      const points = ring.getAttribute('points').split(' ').map(pair => pair.split(',').map(Number));
      // Press where the ring is widest across the screen and follow it from there.
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const i = points.reduce((best, p, j) => p[0] > points[best][0] ? j : best, 0), a = points[i], b = points[i + 6 < points.length ? i + 6 : i - 6];
      press = at(...a); toward = [b[0] - a[0], b[1] - a[1]];
    } else if (line) {
      const x1 = number(line, 'x1'), y1 = number(line, 'y1'), x2 = number(line, 'x2'), y2 = number(line, 'y2');
      // Rotate lines are turned across their length; Move arrows are pulled along it.
      const rotate = g.getAttribute('aria-label').startsWith('Rotate');
      size = Math.hypot(x2 - x1, y2 - y1);
      press = onTop(g, [.75, .85, .65, .9, .55, .95, .45, .35].map(t => at(x1 + t * (x2 - x1), y1 + t * (y2 - y1)))); toward = rotate ? [y1 - y2, x2 - x1] : [x2 - x1, y2 - y1];
    } else {
      const points = g.querySelector('polygon').getAttribute('points').split(' ').map(pair => pair.split(',').map(Number));
      const middle = [0, 1].map(k => points.reduce((sum, p) => sum + p[k], 0) / points.length);
      press = onTop(g, [middle, ...points.map(p => [0, 1].map(k => (middle[k] + p[k]) / 2))].map(p => at(...p))); toward = [1, 1];
    }
    const length = Math.hypot(...toward) || 1;
    handles[g.getAttribute('aria-label')] = { press, toward: toward.map(n => n / length), size };
  }
  return handles;
}

async function verifyPieceTools(page, maker, action) {
  const same = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
  await page.evaluate(installPieceRows);
  await page.evaluate(() => { delete window.__mmPieceIds; });
  await click(page, action('tool-parts'));
  await click(page, action('mold-demon'));
  const replace = page.locator('.model-maker-confirm');
  if (await replace.count()) { await click(page, replace.getByRole('button', { name: 'OK', exact: true })); await replace.waitFor({ state: 'hidden' }); }
  await settledPreview(page);
  await pickVisiblePart(page, 'head');
  // Three horns a side, so there is more than one copy to tell apart.
  for (let i = 0; i < 2; i++) await click(page, action('hornCount-up'));
  await result(page, pieceState, s => Object.keys(s.copies).length === 6, 'Three horns a side');
  // Picking the head may land on a horn and pick that copy; Escape unpicks it. Nothing picked, no piece tools.
  if ((await page.evaluate(pieceState)).piece) { await page.keyboard.press('Escape'); await result(page, pieceState, s => !s.piece, 'Escape unpicks the copy'); }
  const unpicked = await page.evaluate(pieceState);
  assert.equal(unpicked.tools, false, 'Piece tools show with no copy picked (' + unpicked.piece + ')');
  // A real click on a horn picks that one copy.
  const pickCopy = async copies => {
    for (const copy of copies) {
      for (const [x, y] of await page.evaluate(pieceScreenPoints, copy)) {
        await page.mouse.move(x, y);
        if (!await until(page, pieceState, s => s.hover === copy, 300)) continue;
        await page.mouse.click(x, y);
        if (await until(page, pieceState, s => s.piece === copy && s.tools, 600)) return copy;
      }
    }
    return null;
  };
  const id = await pickCopy(['hornL', 'horn2L', 'horn3L']);
  assert.ok(id, 'A visible horn copy must be pickable on the stage');
  assert.equal(await maker.locator('.model-maker-controls [data-section="horns"][open]').count(), 1, 'Picking a horn opens Horns in the panel');
  const twin = id.slice(0, -1) + 'R', others = Object.keys((await page.evaluate(pieceState)).copies).filter(copy => copy !== id && copy !== twin);
  assert.equal((await page.evaluate(pieceState)).tool, 'Move', 'Move is the first piece tool');
  for (const name of ['piece-move', 'piece-rotate', 'piece-size', 'piece-mirror', 'piece-reset']) assert.equal(await action(name).count(), 1, name);
  assert.equal(await action('piece-mirror').isChecked(), true, 'Mirror starts on');
  const camera = (await settledPreview(page)).camera;
  const sameView = async label => assert.deepEqual((await settledPreview(page)).camera, camera, label + ' moved the camera');
  const start = await page.evaluate(pieceState);
  // Drag a handle with the real mouse; it must change this copy (and the twin with Mirror) only.
  async function dragHandle(label, name, mirrored) {
    const before = await page.evaluate(pieceState);
    const handles = await result(page, pieceHandles, h => h && h[name], 'No ' + name + ' handle');
    const { press: [x, y], toward: [dx, dy] } = handles[name];
    // The press must land on that handle: a handle that is drawn but hidden or covered cannot be grabbed.
    const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=slider]')?.getAttribute('aria-label') || document.elementFromPoint(x, y)?.tagName || 'nothing', [x, y]);
    assert.equal(under, name, label + ': the press at ' + Math.round(x) + ',' + Math.round(y) + ' lands on ' + under);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 45 * dx, y + 45 * dy, { steps: 9 }); await page.mouse.up();
    const after = await result(page, pieceState, s => !same(s.copies[id], before.copies[id]), label + ' did not change the picked copy');
    assert.ok(same(after.rest, before.rest), label + ' changed the body');
    for (const copy of others) assert.ok(same(after.copies[copy], before.copies[copy]), label + ' changed ' + copy);
    assert.equal(!same(after.copies[twin], before.copies[twin]), mirrored, label + (mirrored ? ' did not mirror' : ' moved the other side'));
    await sameView(label);
    return after;
  }
  // The clearest handle of a kind: the longest arrow, the widest ring.
  const clearest = async pattern => {
    const handles = await result(page, pieceHandles, h => h && Object.keys(h).some(name => pattern.test(name)), 'No handle ' + pattern);
    return Object.entries(handles).filter(([name]) => pattern.test(name)).sort((a, b) => b[1].size - a[1].size)[0][0];
  };
  const moved = await dragHandle('Move arrow', await clearest(/^Move [XYZ]$/), true);
  // One drag is one Undo step.
  await page.keyboard.press('Control+z');
  await result(page, pieceState, s => same(s.copies[id], start.copies[id]) && same(s.copies[twin], start.copies[twin]), 'Undo of the move');
  await page.keyboard.press('Control+y');
  await result(page, pieceState, s => same(s.copies[id], moved.copies[id]), 'Redo of the move');
  const squares = Object.keys(await page.evaluate(pieceHandles)).filter(name => /^Move [XYZ]{2}$/.test(name));
  if (squares.length) await dragHandle('Move square', squares[0], true);
  await click(page, action('piece-rotate'));
  await result(page, pieceState, s => s.tool === 'Rotate', 'Rotate tool');
  await dragHandle('Rotate ring', await clearest(/^Rotate [XYZ]$/), true);
  await click(page, action('piece-size'));
  await result(page, pieceState, s => s.tool === 'Size', 'Size tool');
  const sizeNow = async () => Number(await maker.locator('svg.model-maker-piece-gizmo [aria-label="Size"]').getAttribute('aria-valuenow'));
  await dragHandle('Size handle', 'Size', true);
  assert.ok(await result(page, () => Number(document.querySelector('svg.model-maker-piece-gizmo [aria-label="Size"]')?.getAttribute('aria-valuenow')), n => n > 100, 'Size away from the base'),
    'Dragging the Size handle away from the base must make the piece bigger');
  // Mirror off: the other side stays.
  await click(page, action('piece-mirror'));
  assert.equal(await action('piece-mirror').isChecked(), false);
  await click(page, action('piece-move'));
  await dragHandle('Move arrow without Mirror', await clearest(/^Move [XYZ]$/), false);
  // Reset takes back this copy's own edit: the copy is where the sliders put it.
  const edited = await page.evaluate(pieceState);
  await click(page, action('piece-reset'));
  await result(page, pieceState, s => same(s.copies[id], start.copies[id]), 'Reset did not restore the copy');
  assert.ok(same((await page.evaluate(pieceState)).copies[twin], edited.copies[twin]), 'Reset without Mirror changed the other side');
  await page.keyboard.press('Control+z');
  await result(page, pieceState, s => same(s.copies[id], edited.copies[id]), 'Undo of Reset');
  await click(page, action('piece-mirror'));
  await click(page, action('piece-reset'));
  await result(page, pieceState, s => same(s.copies[id], start.copies[id]) && same(s.copies[twin], start.copies[twin]), 'Reset with Mirror');
  // The right-side copy points the other way on screen: away from its base still grows it, toward shrinks it.
  await page.keyboard.press('Escape');
  await result(page, pieceState, s => !s.piece, 'Escape puts the left copy down');
  const right = await pickCopy([twin, 'hornR', 'horn2R', 'horn3R']);
  assert.ok(right, 'A visible right-side horn must be pickable on the stage');
  await click(page, action('piece-size'));
  await result(page, pieceState, s => s.tool === 'Size', 'Size tool on the right');
  assert.equal(await sizeNow(), 100, 'The right copy starts at its own size');
  for (const [label, along, check] of [['away from', 40, n => n > 100], ['toward', -24, null]]) {
    const before = await sizeNow(), handles = await result(page, pieceHandles, h => h && h.Size, 'No Size handle on the right copy');
    const { press: [x, y], toward: [dx, dy] } = handles.Size;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + along * dx, y + along * dy, { steps: 8 }); await page.mouse.up();
    const after = await result(page, () => Number(document.querySelector('svg.model-maker-piece-gizmo [aria-label="Size"]')?.getAttribute('aria-valuenow')),
      n => check ? check(n) : n < before, 'Size ' + label + ' the base on ' + right);
    console.log('Size on ' + right + ', ' + label + ' the base: ' + before + '% -> ' + after + '%');
  }
  for (let i = 0; i < 2; i++) await page.keyboard.press('Control+z');
  await result(page, () => Number(document.querySelector('svg.model-maker-piece-gizmo [aria-label="Size"]')?.getAttribute('aria-valuenow')), n => n === 100, 'Two Undo steps bring the right copy back');
  await sameView('Piece tools');
  // A drag away from the handles still turns the view.
  const stage = await maker.locator('.model-maker-stage canvas').first().boundingBox();
  await page.mouse.move(stage.x + 30, stage.y + stage.height - 30); await page.mouse.down();
  await page.mouse.move(stage.x + 110, stage.y + stage.height - 60, { steps: 8 }); await page.mouse.up();
  await result(page, preview, s => difference(s.camera.slice(0, 4), camera.slice(0, 4)), 'The view must still turn with a copy picked');
  // Escape puts the copy down; the tools go.
  await page.keyboard.press('Escape');
  await result(page, pieceState, s => !s.piece && !s.tools, 'Escape did not put the copy down');
  assert.equal(await maker.count(), 1, 'Escape closed Model Maker');
  for (let i = 0; i < 2; i++) await click(page, action('hornCount-down'));
  await verifyEveryPieceTools(page, maker, action);
}

// Every separate piece has the same tools, not only horns, tusks and ears: a finger, a toe and a
// claw are picked with the real mouse and moved and turned with the handles. A finger or toe keeps
// its own panel; a claw opens Claws; a finger carries its claw.
async function verifyEveryPieceTools(page, maker, action) {
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((n, i) => n === b[i]);
  // Jointed fingers with claws, and a foot with toes, through the panel as the user does it.
  await pickVisiblePart(page, 'hand');
  await click(page, action('hand-fingers'));
  const claws = action('slider-claws');
  await claws.scrollIntoViewIfNeeded();
  const track = await claws.boundingBox();
  await page.mouse.click(track.x + track.width * 0.45, track.y + track.height / 2);
  await result(page, () => findFiberProps('.model-maker-stage', value => value?.body && value.onPart).body.rings.claw0L, Boolean, 'Claws on the fingers');
  await pickVisiblePart(page, 'foot');
  await click(page, action('foot-toes'));
  await result(page, () => findFiberProps('.model-maker-stage', value => value?.body && value.onPart).body.rings.toe1Ring0L, Boolean, 'Toes on the foot');
  await settledPreview(page);
  const camera = (await settledPreview(page)).camera;
  const sides = ids => ids.flatMap(id => ['L', 'R'].map(side => id + side));
  for (const [kind, ids, check] of [
    ['finger', sides(['finger1', 'finger2', 'finger3', 'finger4', 'finger5']), async () => assert.match((await page.evaluate(picked)).heading, /^(Finger \d|Thumb)/, 'A finger keeps its own panel')],
    ['toe', sides(['toe1', 'toe2', 'toe3', 'toe4', 'toe5']), async () => assert.match((await page.evaluate(picked)).heading, /^Toe \d/, 'A toe keeps its own panel')],
    ['claw', sides(['claw0', 'claw1', 'claw2', 'claw3', 'claw4']), async () => assert.equal(await maker.locator('.model-maker-controls [data-section="claws"][open]').count(), 1, 'Picking a claw opens Claws')],
  ]) {
    await page.evaluate(ids => { window.__mmPieceIds = ids; }, ids);
    // A real click on one of them picks just that one; its tools show.
    let id = null;
    for (const copy of ids) {
      for (const [x, y] of (await page.evaluate(pieceScreenPoints, copy)).slice(0, 12)) {
        await page.mouse.move(x, y);
        if (!await until(page, pieceState, s => s.hover === copy, 300)) continue;
        await page.mouse.click(x, y);
        if (await until(page, pieceState, s => s.piece === copy && s.tools, 600)) { id = copy; break; }
      }
      if (id) break;
    }
    assert.ok(id, 'A visible ' + kind + ' must be pickable on the stage');
    await check();
    const twin = id.slice(0, -1) + (id.endsWith('L') ? 'R' : 'L'), untouched = ids.filter(copy => copy !== id && copy !== twin);
    const start = await page.evaluate(pieceState);
    assert.ok(start.copies[twin], kind + ' ' + id + ' has a twin');
    // A finger carries its claw: the claw's points are part of the finger's.
    if (kind === 'finger') assert.ok(await page.evaluate(id => { const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
      return window.__mmPieceRows(body, id).length > window.__mmPieceRows(body, id, true).length; }, id), 'The finger carries its claw');
    for (const [tool, pattern] of [['piece-move', /^Move [XYZ]$/], ['piece-rotate', /^Rotate [XYZ]$/]]) {
      await click(page, action(tool));
      const handles = await result(page, pieceHandles, h => h && Object.keys(h).some(name => pattern.test(name)), kind + ': no handle ' + pattern);
      const name = Object.entries(handles).filter(([label]) => pattern.test(label)).sort((a, b) => b[1].size - a[1].size)[0][0];
      const before = await page.evaluate(pieceState);
      const { press: [x, y], toward: [dx, dy] } = handles[name];
      const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=slider]')?.getAttribute('aria-label') || 'nothing', [x, y]);
      assert.equal(under, name, kind + ' ' + name + ': the press lands on ' + under);
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + 45 * dx, y + 45 * dy, { steps: 9 }); await page.mouse.up();
      const after = await result(page, pieceState, s => !same(s.copies[id], before.copies[id]), kind + ' ' + name + ' did not change the picked ' + kind);
      assert.ok(same(after.rest, before.rest), kind + ' ' + name + ' changed the body');
      for (const copy of untouched) if (before.copies[copy]) assert.ok(same(after.copies[copy], before.copies[copy]), kind + ' ' + name + ' changed ' + copy);
      assert.ok(!same(after.copies[twin], before.copies[twin]), kind + ' ' + name + ' did not mirror');
      assert.deepEqual((await settledPreview(page)).camera, camera, kind + ' ' + name + ' moved the camera');
    }
    // Each drag was one Undo step.
    for (let i = 0; i < 2; i++) await page.keyboard.press('Control+z');
    await result(page, pieceState, s => same(s.copies[id], start.copies[id]) && same(s.copies[twin], start.copies[twin]), kind + ': two Undo steps');
    await page.keyboard.press('Escape');
    await result(page, pieceState, s => !s.piece && !s.tools, kind + ': Escape did not put it down');
  }
  await page.evaluate(() => { delete window.__mmPieceIds; });
  console.log('PASS piece tools on a finger, a toe and a claw: pick, Move, Rotate, Mirror, Undo, Escape');
}

// The middle of the body: what the stage shows picked, the body's points and where the belly is.
function middleState() {
  const stage = document.querySelector('.model-maker-stage');
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const tools = document.querySelector('.model-maker-piece-tools');
  return { piece: stage.dataset.piece, hover: stage.dataset.hoverPiece, part: stage.dataset.part, tools: !!tools,
    tool: tools?.querySelector('button[aria-pressed="true"]')?.textContent || null,
    positions: Array.from(body.positions), area: body.bumps?.belly ? [...body.bumps.belly.weights.keys()] : [] };
}

// Screen points of the faces a click picks the belly on, nearest first.
function bellyScreenPoints() {
  const runtime = findFiberState('.model-maker-stage .viewport', value => value?.camera?.quaternion && value?.entries, { current: true });
  const rect = document.querySelector('.model-maker-stage canvas').getBoundingClientRect();
  const { body } = findFiberProps('.model-maker-stage', value => value?.body && value.onPart);
  const picks = body.bumps?.belly?.picks, cage = body.cageVertices ?? Infinity, points = [];
  if (!picks) return points;
  const climb = v => { while (v >= cage && body.parents) v = body.parents[2 * v]; return v; };
  for (let face = 0; face < body.faces.length / 3; face++) {
    if ([0, 1, 2].filter(k => picks.has(climb(body.faces[3 * face + k]))).length < 2) continue;
    const centre = [0, 1, 2].map(k => [0, 1, 2].reduce((sum, corner) => sum + body.positions[3 * body.faces[3 * face + corner] + k], 0) / 3);
    const p = runtime.camera.position.clone().set(...centre).project(runtime.camera);
    const x = rect.left + (p.x + 1) / 2 * rect.width, y = rect.top + (1 - p.y) / 2 * rect.height;
    if (p.z > -1 && p.z < 1 && x > rect.left + 4 && x < rect.right - 4 && y > rect.top + 4 && y < rect.bottom - 4) points.push([x, y, p.z]);
  }
  return points.sort((a, b) => a[2] - b[2]).slice(0, 20);
}

// Per-part Mirror and Reset on a middle part, then the belly as a piece, all with the real mouse
// (owner, 5 Dec 2026: "im forced to mirror - i cant just pull the belly out with normal tools").
async function verifyMiddle(page, maker, action) {
  const same = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
  // Points on the body's left (+y) and right (-y), by where they were at the start.
  const halves = (start, now) => {
    const changed = { L: 0, R: 0, middle: 0 };
    for (let v = 0; v < start.length / 3; v++) {
      if ([0, 1, 2].every(k => start[3 * v + k] === now[3 * v + k])) continue;
      const y = Math.round(1e6 * start[3 * v + 1]);
      changed[y > 0 ? 'L' : y < 0 ? 'R' : 'middle']++;
    }
    return changed;
  };
  // How far the points of each side moved sideways.
  const spread = (start, now) => { let L = 0, R = 0; for (let v = 0; v < start.length / 3; v++) { const y = start[3 * v + 1], d = Math.abs(now[3 * v + 1] - y); if (y > 1e-6) L += d; else if (y < -1e-6) R += d; } return { L, R }; };
  const dragSlider = async (key, pixels) => {
    const slider = action('slider-' + key);
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    const at = await slider.evaluate(input => (input.value - input.min) / (input.max - input.min));
    const x = box.x + 8 + at * (box.width - 16), y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + pixels, y, { steps: 8 }); await page.mouse.up();
  };
  await click(page, action('tool-parts'));
  await settledPreview(page);
  const camera = (await settledPreview(page)).camera;
  await pickVisiblePart(page, 'waist');
  if ((await page.evaluate(middleState)).piece) { await page.keyboard.press('Escape'); await result(page, middleState, s => !s.piece, 'Escape unpicks the piece'); }
  const first = await page.evaluate(middleState);
  // Mirror off on the waist: Left and Right show; a Width drag changes only the left side.
  const mirror = action('mirror-waist');
  assert.equal(await mirror.count(), 1, 'Waist has a Mirror tick');
  assert.equal(await mirror.isChecked(), true, 'Mirror starts on');
  assert.equal(await action('reset-waist').isDisabled(), true, 'Reset is greyed out on an unchanged part');
  await click(page, mirror);
  assert.equal(await mirror.isChecked(), false);
  assert.equal(await action('side-waist-L').count(), 1, 'Left shows with Mirror off');
  assert.equal(await action('side-waist-L').getAttribute('aria-pressed'), 'true', 'The left side is picked first');
  await dragSlider('waistWidth', 50);
  const lopsided = await result(page, middleState, s => !same(s.positions, first.positions), 'The Width drag did not change the waist');
  const one = halves(first.positions, lopsided.positions);
  assert.ok(one.L > 0 && one.R === 0 && one.middle === 0, 'Mirror off: only the left side changes ' + JSON.stringify(one));
  // Mirror back on: nothing jumps.
  await click(page, mirror);
  assert.equal(await mirror.isChecked(), true);
  await settledPreview(page);
  assert.ok(same((await page.evaluate(middleState)).positions, lopsided.positions), 'Mirror back on moved the body');
  // A drag now moves both sides by the same amount.
  await dragSlider('waistWidth', 40);
  const both = await result(page, middleState, s => !same(s.positions, lopsided.positions), 'The mirrored Width drag did not change the waist');
  const two = halves(lopsided.positions, both.positions), grew = spread(lopsided.positions, both.positions);
  assert.ok(two.L > 0 && two.R > 0, 'Mirror on: both sides change ' + JSON.stringify(two));
  assert.ok(Math.abs(grew.L - grew.R) <= .02 * Math.max(grew.L, grew.R), 'Both sides grow by the same amount: ' + JSON.stringify(grew));
  // Reset: the waist is even and as the body type starts it.
  assert.equal(await action('reset-waist').isDisabled(), false);
  await click(page, action('reset-waist'));
  await result(page, middleState, s => same(s.positions, first.positions), 'Reset did not put the waist back');
  assert.equal(await action('reset-waist').isDisabled(), true, 'Reset greys out once the part is back');
  assert.deepEqual((await settledPreview(page)).camera, camera, 'Mirror and Reset moved the camera');
  console.log('PASS per-part Mirror on the waist: one side alone, nothing jumps when relinked, both sides alike after, Reset');

  // A belly, then a real click on it picks it as a piece.
  await dragSlider('belly', 70);
  await result(page, middleState, s => s.area.length > 0, 'No belly after the Belly drag');
  await settledPreview(page);
  let picked = false;
  for (const [x, y] of await page.evaluate(bellyScreenPoints)) {
    await page.mouse.move(x, y);
    if (!await until(page, middleState, s => s.hover === 'belly', 300)) continue;
    await page.mouse.click(x, y);
    if (await until(page, middleState, s => s.piece === 'belly' && s.tools, 600)) { picked = true; break; }
  }
  assert.ok(picked, 'The belly must be pickable on the stage');
  assert.equal(await action('piece-mirror').isDisabled(), true, 'Mirror is greyed out on the belly');
  const start = await page.evaluate(middleState);
  const area = new Set(start.area);
  const outsideMoved = s => { for (let v = 0; v < s.positions.length / 3; v++) if (!area.has(v) && !s.area.includes(v) && [0, 1, 2].some(k => s.positions[3 * v + k] !== start.positions[3 * v + k])) return v; return -1; };
  async function dragHandle(name, label) {
    const before = await page.evaluate(middleState);
    const handles = await result(page, pieceHandles, h => h && h[name], 'No ' + name + ' handle on the belly');
    const { press: [x, y], toward: [dx, dy] } = handles[name];
    const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=slider]')?.getAttribute('aria-label') || 'nothing', [x, y]);
    assert.equal(under, name, label + ': the press lands on ' + under);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + 45 * dx, y + 45 * dy, { steps: 9 }); await page.mouse.up();
    const after = await result(page, middleState, s => !same(s.positions, before.positions), label + ' did not change the belly');
    assert.equal(outsideMoved(after), -1, label + ' moved the body outside the belly');
    assert.deepEqual((await settledPreview(page)).camera, camera, label + ' moved the camera');
    return after;
  }
  // Move sideways: one side of the belly swells, the other flattens; the rest of the body stays.
  const side = await dragHandle('Move Y', 'Move sideways');
  // Out from the body's middle, seen from above: the side it went to swells, the other side flattens.
  let left = 0, right = 0;
  for (let v = 0; v < start.positions.length / 3; v++) {
    const x = start.positions[3 * v], y = start.positions[3 * v + 1], length = Math.hypot(x, y) || 1;
    const out = ((side.positions[3 * v] - x) * x + (side.positions[3 * v + 1] - y) * y) / length;
    if (y > 1e-6) left += out; else if (y < -1e-6) right += out;
  }
  assert.ok(Math.abs(left - right) > 1 && Math.min(left, right) < 0, 'Moved sideways, one side of the belly swells and the other flattens: ' + left + ' ' + right);
  await maker.screenshot({ path: path.join(out, 'belly-moved-sideways.png') });
  await click(page, action('piece-size'));
  await result(page, middleState, s => s.tool === 'Size', 'Size tool');
  await dragHandle('Size', 'Size handle');
  await click(page, action('piece-rotate'));
  await result(page, middleState, s => s.tool === 'Rotate', 'Rotate tool');
  const rings = Object.entries(await page.evaluate(pieceHandles)).filter(([name]) => /^Rotate [XYZ]$/.test(name)).sort((a, b) => b[1].size - a[1].size);
  await dragHandle(rings[0][0], 'Rotate ring');
  // Reset takes the belly's own edit back: the belly is where its sliders put it.
  await click(page, action('piece-reset'));
  await result(page, middleState, s => same(s.positions, start.positions), 'Reset did not restore the belly');
  await page.keyboard.press('Escape');
  await result(page, middleState, s => !s.piece && !s.tools, 'Escape did not put the belly down');
  console.log('PASS belly piece: picked with the mouse, Mirror greyed, Move sideways, Size, Rotate, Reset, camera kept');
}

async function main() {
  const started = Date.now();
  const target = appTarget();
  assert.ok(target.packaged, 'Set MDLXL_TEST_EXE or MDLXL_SUITE_PKG to the packaged build.');
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  console.log(JSON.stringify({ executable: target.executablePath, ...bundleHashes(target) }));
  const env = { MDLVIS_GAME_DATA: process.env.MDLVIS_GAME_DATA || await gameFolder() };
  const fixture = path.resolve(process.env.MDLXL_MODEL_MAKER_FIXTURE || fixturePath('footman'));
  const smoke = process.argv.includes('--smoke');
  const { app, page, errors } = await launchApp({ out, target, env, fixture: smoke ? fixture : undefined });
  const maker = page.locator('.model-maker-window');
  const dock = page.locator('button[data-hotkey="modelMaker"]');
  const tabs = page.locator('.model-tabs [role="tab"]');
  const action = id => maker.locator(`[data-hotkey="model-maker:${id}"]`);
  try {
    await page.locator('.classic-app canvas').first().waitFor();
    assert.equal(await dock.count(), 1, 'Model Maker is missing from the module dock');
    if (smoke) {
      assert.equal(path.basename(fixture), 'TEST MODEL MAKER 13.mdx');
      await page.getByRole('tab', { name: path.basename(fixture), exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.__mdlxl.session()?.path), fixture);
      await click(page, dock);
      await maker.waitFor();
      await settledPreview(page);
      assert.deepEqual(errors, [], 'Packaged startup and Model Maker open without page errors');
      console.log('PASS command-line startup with TEST MODEL MAKER 13.mdx and Model Maker stage');
      return;
    }
    assert.equal(await page.evaluate(() => window.__mdlxl.document()), null);
    await click(page, dock);
    await maker.waitFor();
    assert.equal(await tabs.count(), 0, 'Model Maker opens with no model');
    if (process.argv.includes('--finishing')) {
      const { verifyFinishing } = require('./helpers/model-maker-finishing.cjs');
      await verifyFinishing({ page, maker, action, click, result, until, stagePoints, preview, settledPreview, activeDocument, out });
      assert.deepEqual(errors, [], 'Finishing checks yielded no page errors');
      return;
    }
    if (process.argv.includes('--round8')) {
      const { verifyRound8 } = require('./helpers/model-maker-round8.cjs');
      await verifyRound8({ app, page, maker, action, click, result, until, stagePoints, preview, settledPreview });
      assert.deepEqual(errors, [], 'Round 8 yielded no page errors');
      return;
    }
    if (process.argv.includes('--placement')) {
      await settledPreview(page);
      await click(page,action('mold-demon'));
      await page.waitForFunction(()=>document.querySelector('[data-hotkey="model-maker:mold-demon"]').getAttribute('aria-pressed')==='true');
      await settledPreview(page);
      await pickVisiblePart(page,'head');
      const box=action('mirror-head');
      assert.equal(await box.count(),1,'Head has a Mirror checkbox');
      assert.equal(await box.isChecked(),true);
      await click(page,box);
      await click(page,action('side-head-R'));
      const before=await settledPreview(page);
      for (const key of ['hornRaise','hornApart','hornTurn','hornTilt','earApart','earTurn','earTilt']) {
        await click(page,action(key+'-up'));
      }
      const after=await settledPreview(page);
      assert.notDeepEqual(after.positions,before.positions);
      assert.deepEqual(after.camera,before.camera);
      await click(page,box);
      assert.equal(await action('side-head-R').count(),0);
      await page.keyboard.press('Control+z');
      await box.waitFor();
      assert.equal(await box.isChecked(),false);
      assert.deepEqual((await settledPreview(page)).positions,after.positions);
      await click(page,action('side-head-L'));
      await click(page,action('tusks-up'));
      for (const key of ['tuskRaise','tuskApart','tuskTurn','tuskTilt']) await click(page,action(key+'-up'));
      for (const part of ['hand','foot']) {
        await pickVisiblePart(page,part);
        await click(page,action('mirror-'+part));
        await click(page,action('side-'+part+'-R'));
        await click(page,action('side-'+part+'-L'));
        await click(page,action('mirror-'+part));
      }
      assert.deepEqual(errors,[]);
      console.log('PASS placement controls, one-step relink Undo and camera'); return;
    }
    if (process.argv.includes('--mouth')) {
      // Two pictures of a mouth that opens, as the body starts and opened wider.
      await settledPreview(page);
      await pickVisiblePart(page,'face');
      await click(page, action('mouth'));
      await page.waitForFunction(() => findFiberProps('.model-maker-stage', p => p?.body && p.onPart).body.nodes.some(node => node.name === 'Bone_Jaw'));
      await new Promise(resolve => setTimeout(resolve, 1500));
      await maker.screenshot({ path: path.join(out, 'mouth.png') });
      for (let step = 0; step < 10; step++) await click(page, action('mouth-peek-up'));
      await new Promise(resolve => setTimeout(resolve, 800));
      await maker.screenshot({ path: path.join(out, 'mouth-wide.png') });
      assert.deepEqual(errors,[]); console.log('PASS mouth pictures and zero page errors'); return;
    }
    if (process.argv.includes('--textures')) { await verifyTextures(page,maker,action); assert.deepEqual(errors,[]); console.log('PASS zero page errors'); return; }
    if (process.argv.includes('--uv')) {
      await settledPreview(page);
      await verifyTextures(page,maker,action); await verifyUVAndSimplify(page,maker,action);
      assert.deepEqual(errors,[]); console.log('PASS zero page errors'); return;
    }
    if (process.argv.includes('--pull')) { await settledPreview(page); await verifyPullTogether(page,maker,action); assert.deepEqual(errors,[]); console.log('PASS zero page errors'); return; }
    if (process.argv.includes('--cuts')) { await verifyCuts(page,maker,action); assert.deepEqual(errors,[]); console.log('PASS zero page errors'); return; }
    if (process.argv.includes('--middle')) {
      await settledPreview(page); await verifyMiddle(page,maker,action);
      assert.deepEqual(errors,[]); console.log('PASS middle pieces and zero page errors'); return;
    }
    if (process.argv.includes('--pieces')) {
      await settledPreview(page); await verifyPieceTools(page,maker,action);
      assert.deepEqual(errors,[]); console.log('PASS piece tools and zero page errors'); return;
    }
    if (process.argv.includes('--brushes')) {
      await verifyBrushes(page,maker,action); assert.deepEqual(errors,[]); console.log('PASS zero page errors'); return;
    }
    if (process.argv.includes('--play')) {
      await verifyPlay(page,app,maker,action);
      assert.deepEqual(errors,[]);
      return;
    }
    if (process.argv.includes('--donor')) {
      await verifyDonor(page,app,maker,action);
      assert.deepEqual(errors,[]);
      return;
    }
    const { BODY_PARAMS, BODY_PARTS, BODY_DETAILS } = await import('../src/model-maker-params.js');
    const { BODY_MOLDS } = await import('../src/model-maker-molds.js');
    const { bodyHandles } = await import('../src/model-maker-handles.js');
    const { makeBody } = await import('../src/model-maker-make.js');
    const { normalizeRecipe, setPolygonStep } = await import('../src/model-maker-recipe.js');
    const partNames = Object.fromEntries(BODY_PARTS.map(part => [part.id, part.name]));
    const reopen = async () => {
      await click(page, action('cancel'));
      await maker.waitFor({state:'hidden'});
      await click(page, dock);
      await settledPreview(page);
    };
    const orc = BODY_MOLDS.find(mold => mold.id === 'orc');
    for (const face of [true, false]) {
      const start = normalizeRecipe({ ...orc, params: { ...orc.params, face: face ? orc.params.face : 0 } });
      await verifyPolygons(page, maker, action, makeBody(normalizeRecipe(orc)).counts.vertices, face,
        makeBody(normalizeRecipe(setPolygonStep(start, null, 1))).counts.triangles);
    }
    await verifyBrushes(page, maker, action);
    await reopen();
    await verifyCuts(page, maker, action);
    await verifyPullTogether(page, maker, action);
    const captureIsFresh = name => {
      const file = path.join(out, name + '.png');
      return fs.existsSync(file) && fs.statSync(file).mtimeMs >= started;
    };
    for (const name of ['sculpt', 'polygons']) assert.ok(captureIsFresh(name), 'Default click-through must capture ' + name);
    console.log('PASS stage and footer layout ' + JSON.stringify(await checkLayout(app, page)));
    await click(page, action('cancel'));
    await maker.waitFor({ state: 'hidden' });
    console.log('PASS dock and Cancel with no document');
    const diskBytes = fs.readFileSync(fixture);
    await stubDialogs(app, { open: fixture });
    await page.keyboard.press('Control+o');
    const earlierTab = page.getByRole('tab', { name: path.basename(fixture), exact: true });
    await earlierTab.waitFor();
    const earlierBytes = () => page.evaluate(() => Array.from(new Uint8Array(window.__mdlxl.document().serialize('mdx'))));
    const earlier = await earlierBytes();
    await click(page, dock);
    const initial = await result(page, preview, () => true, 'Clay preview did not start');
    const stage = await page.locator(stageSelector + ' canvas').first().boundingBox();
    // The owner's report: "mouse shows rotation all the time even when not rotating". What the
    // pointer really shows: the arrow at rest, the turning cursor only during the drag that turns.
    const cursorAt = (x, y) => page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [x, y]);
    await page.mouse.move(stage.x + 22, stage.y + 35);
    await sleep(80);
    assert.equal(await cursorAt(stage.x + 22, stage.y + 35), 'default', 'The resting stage must show the arrow');
    await page.mouse.down();
    await page.mouse.move(stage.x + 104, stage.y + 91, { steps: 9 });
    await sleep(80);
    assert.match(await cursorAt(stage.x + 104, stage.y + 91), /^url\(/, 'Turning the view shows the turning cursor');
    await page.mouse.up();
    await sleep(80);
    assert.equal(await cursorAt(stage.x + 104, stage.y + 91), 'default', 'The arrow must come back when the turn ends');
    const rotated = await result(page, preview, value => difference(value.camera.slice(0, 4), initial.camera.slice(0, 4)), 'Real camera drag did not rotate');
    let current = rotated, view = rotated.camera;
    const expectChange = async (label, condition = () => true) => {
      const expected = await result(page, preview, value => difference(value.positions, current.positions) && condition(value),
        label + ' did not change the live clay geometry');
      assert.deepEqual(expected.camera, view, label + ' moved the camera');
      current = expected;
    };
    // A newly chosen mold is fitted into the stage from the angle the user left: the camera may
    // move back or forth, never turn, and the whole body with its Height handle is in view.
    const moldChosen = async id => {
      const expected = await result(page, preview, value => difference(value.positions, current.positions), id + ' did not change the live clay geometry');
      const settled = await settledPreview(page);
      assert.ok(settled.camera.slice(0, 4).every((value, index) => Math.abs(value - view[index]) < 1e-9), id + ' turned the camera');
      current = settled; view = settled.camera; void expected;
      const fitted = (await page.evaluate(stagePoints, null)).handles;
      assert.deepEqual(fitted.filter(handle => !handle.inside).map(handle => handle.id), [], id + ' is not fitted into the stage');
    };
    const chooseMold = async id => {
      await click(page, action(id));
      await moldChosen(id);
      if (id === 'mold-orc') {
        const look = await page.evaluate(() => {
          const rt = findFiberState('.model-maker-stage .viewport', state => state?.scene && state.entries, { current: true });
          const lights = rt.scene.children.filter(node => node.isLight && node.visible);
          const back = lights.find(light => light.isDirectionalLight && light.color.getHex() === 0x9db8ff);
          return { flat: rt.entries.every(entry => entry.meshes.every(mesh => mesh.material.flatShading)),
            ground: lights.find(light => light.isHemisphereLight)?.groundColor.getHex(),
            back: back && [back.intensity, ...back.position.toArray()] };
        });
        assert.deepEqual(look, { flat: true, ground: 0x5a4a42, back: [0.9, -260, 240, 180] }, 'Orc stage clay material and lighting');
        await maker.screenshot({path: path.join(out, 'look.png')});
      }
    };
    const initialRecipe = normalizeRecipe();
    for (const detail of [...Object.keys(BODY_DETAILS).filter(d => d !== initialRecipe.detail), initialRecipe.detail]) {
      const vertices = makeBody({...initialRecipe, detail}).counts.vertices;
      await click(page, action('detail-' + detail));
      await expectChange(detail, value => value.positions.length === vertices * 3);
    }
    const ids = prefix => maker.locator(`[data-hotkey^="model-maker:${prefix}"]`)
      .evaluateAll(elements => elements.map(element => element.dataset.hotkey.split(':')[1]));
    const molds = await ids('mold-');
    assert.deepEqual(molds, BODY_MOLDS.map(mold => 'mold-' + mold.id));
    for (const id of [...molds.slice(1), molds[0]]) await chooseMold(id);
    assert.equal(await maker.locator('[data-hotkey^="model-maker:part-"]').count(), 0, 'Parts are picked on the body, not from a button row');
    const hovering = async (x, y, name) => {
      await page.mouse.move(x, y);
      return until(page, picked, value => value.hover === name, 600);
    };
    const sameCamera = async label => assert.deepEqual((await page.evaluate(preview)).camera, view, label + ' moved the camera');
    // A real click on the body picks the part under it; a click beside the body goes back to the whole body.
    // The user turns the body when a part is hidden behind another one; so does this check.
    const turnCamera = async (dx, dy) => {
      const before = (await page.evaluate(preview)).camera;
      await page.mouse.move(stage.x + 14, stage.y + 14);
      await page.mouse.down();
      await page.mouse.move(stage.x + 14 + dx, stage.y + 14 + dy, { steps: 8 });
      await page.mouse.up();
      const turned = await result(page, preview, value => difference(value.camera.slice(0, 4), before.slice(0, 4)), 'A camera drag did not turn the body');
      current = await settledPreview(page); view = current.camera; void turned;
    };
    const pickPart = async part => {
      const seen = [];
      // Three sides at three tilts. The turns add up to nothing, so the view does not creep toward
      // straight above or below over many picks (from there the neck hides under the head).
      for (const turn of [null, [0, -60], [150, 0], [-300, 0], [150, 60], [0, 60], [150, 0], [-300, 0], [150, -60]]) {
        if (turn) await turnCamera(...turn);
        // A body made taller than the view: wheel out until the part is on the stage.
        for (let wheel = 0; wheel < 6 && !(await page.evaluate(stagePoints, part)).points.length; wheel++) {
          await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
          await page.mouse.wheel(0, 240);
          await sleep(120);
          current = await settledPreview(page); view = current.camera;
        }
        await page.mouse.move(stage.x + 12, stage.y + 12);
        for (const [x, y] of (await page.evaluate(stagePoints, part)).points) {
          // The hover left by the last point would answer for this one before the stage has
          // looked under the pointer: clear it beside the body first.
          if ((await page.evaluate(picked)).hover === part) {
            await page.mouse.move(stage.x + 12, stage.y + 12);
            await until(page, picked, value => value.hover !== part, 600);
          }
          if (!await hovering(x, y, part)) { seen.push((await page.evaluate(picked)).hover || 'nothing'); continue; }
          // A piece standing on the part (a spike on the waist, a finger) is picked for its own tools
          // and opens its own panel: this check wants the part itself, so it clicks beside the piece.
          const onPiece = await page.evaluate(() => document.querySelector('.model-maker-stage').dataset.hoverPiece);
          if (onPiece) { seen.push(onPiece); continue; }
          await page.mouse.down(); await page.mouse.up();
          const now = await until(page, picked, value => value.part === part, 5000);
          if (!now) assert.fail('A click on the ' + part + ' did not pick it; observed ' + JSON.stringify(await page.evaluate(picked))
            + '; under the pointer: ' + JSON.stringify(await page.evaluate(rayAt, [x, y])));
          // A click on a finger or toe picks that one: the whole hand or foot is a click on the palm or sole.
          if (/^(Finger|Thumb|Toe) /.test(now.heading) || now.heading === 'Thumb') { seen.push(now.heading); continue; }
          assert.equal(now.heading, partNames[part]);
          // A click on the head may land on an ear, horn or tusk and pick that copy (its tools hide the
          // head's gold handles); Escape puts the copy down and keeps the head.
          if (await page.evaluate(() => document.querySelector('.model-maker-stage').dataset.piece)) {
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('.model-maker-stage').dataset.piece);
          }
          await sameCamera('Picking the ' + part);
          return;
        }
      }
      assert.fail('No point of the ' + part + ' could be hovered; the pointer met: ' + [...new Set(seen)].join(' ') + '; camera ' + JSON.stringify(view));
    };
    const wholeBody = async () => {
      await page.mouse.click(stage.x + 12, stage.y + 12);
      await result(page, picked, value => value.part === 'body' && value.heading === 'Body', 'A click beside the body did not go back to the whole body');
    };
    const sliderValue = key => action('slider-' + key).evaluate(input => input.valueAsNumber);
    // Drag one gold handle with the real mouse: the body follows live, the camera stays, and Undo and Redo step it.
    const dragHandle = async key => {
      const from = (await page.evaluate(stagePoints, null)).handles.find(handle => handle.id === key);
      assert.ok(from?.inside, key + ' handle is not on the stage');
      assert.ok(await hovering(from.x, from.y, key), key + ' handle did not answer the pointer');
      assert.equal(await cursorAt(from.x, from.y), 'grab', key + ' handle must show the hand');
      const before = await sliderValue(key);
      let after;
      // A handle moves along one line; try two diagonals until the pointer has a share of it.
      for (const [dx, dy] of [[26, -26], [26, 26]]) {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
        try {
          await sleep(80);
          if (await sliderValue(key) === before) continue;
          await expectChange(key + ' handle drag');
          await settledPreview(page);
          after = await sliderValue(key);
          const place = async () => (await page.evaluate(stagePoints, null)).handles.find(handle => handle.id === key);
          let now = await place();
          // A diagonal almost square to the handle's line gives it a pixel or two: one slider step,
          // too little to see. The same drag then goes on to the other diagonal.
          if (Math.hypot(now.x - from.x, now.y - from.y) <= 3 && dy < 0) {
            await page.mouse.move(from.x + dx, from.y - dy, { steps: 6 });
            await sleep(80);
            await settledPreview(page);
            after = await sliderValue(key); now = await place();
            assert.notEqual(after, before, key + ' handle went back to its start on the second diagonal');
          }
          assert.ok(Math.hypot(now.x - from.x, now.y - from.y) > 3, key + ' handle did not move on screen ' + JSON.stringify({ from, now, before, after, dx, dy }));
        } finally {
          await page.mouse.up();
        }
        break;
      }
      assert.ok(after !== undefined, key + ' handle drag did not move its slider while dragging');
      await sleep(80);
      assert.equal(await sliderValue(key), after, key + ' lost its dragged value on release');
      await sameCamera(key + ' handle');
      for (const [keys, value, label] of [['Control+z', before, 'Undo'], ['Control+y', after, 'Redo'], ['Control+z', before, 'second Undo']]) {
        await page.keyboard.press(keys);
        await expectChange(key + ' ' + label);
        assert.equal(await sliderValue(key), value, key + ' ' + label);
      }
    };
    const handleKeys = async () => (await page.evaluate(stagePoints, null)).handles.map(handle => handle.id);
    let handles = 0;
    const dragged = new Set();
    // The Orc has ears and tusks, the Tauren horns and a tail: between them every handle exists.
    for (const mold of ['mold-orc', 'mold-tauren']) {
      await chooseMold(mold);
      await wholeBody();
      for (const part of ['body', ...Object.keys(partNames).filter(part => part !== 'body')]) {
        if (part !== 'body') await pickPart(part);
        const keys = await handleKeys();
        assert.ok(keys.length, part + ' shows no handles');
        for (const key of keys) {
          if (dragged.has(key)) continue;
          await dragHandle(key);
          dragged.add(key); handles++;
        }
        await wholeBody();
      }
    }
    // A bust has its handle only while it is there, like the ears: the Human woman has one.
    await chooseMold('mold-human-woman');
    await wholeBody();
    await pickPart('chest');
    for (const key of await handleKeys()) if (!dragged.has(key)) { await dragHandle(key); dragged.add(key); handles++; }
    assert.ok(dragged.has('bust'), 'The Human woman must show a Bust handle on the chest');
    await wholeBody();
    const requiredHandles = new Set();
    for (const mold of BODY_MOLDS) {
      const body = makeBody(normalizeRecipe(mold));
      for (const {id} of BODY_PARTS) for (const handle of bodyHandles(body, id)) requiredHandles.add(handle.key);
    }
    assert.deepEqual(dragged, requiredHandles, 'Every handle must be dragged');
    await chooseMold('mold-orc');
    assert.equal(await page.getByRole('dialog', { name: 'Replace the current body?', exact: true }).count(), 0, 'Undone handle drags left the body edited');
    await verifyPanel();
    // The panel: every part keeps one order of folding sections; the heading leads to the rest of the
    // limb; the whole body lists where each piece lives. Nothing here moves the camera.
    async function verifyPanel() {
      assert.equal(await maker.locator('.model-maker-detail [data-hotkey="model-maker:joined"]').count(), 1, 'Pull together sits in the top bar');
      await wholeBody();
      await capturePanel(page, 'body');
      const sectionState = () => [...document.querySelectorAll('.model-maker-controls details.model-maker-section')].map(element => element.dataset.section + (element.open ? '+' : '-'));
      const sections = () => page.evaluate(sectionState);
      assert.deepEqual(await sections(), ['shape+', 'parts-', 'pieces+', 'texture-'], 'Body panel sections');
      for (const part of ['head', 'hand', 'foot']) {
        await pickPart(part);
        await capturePanel(page, part);
      }
      // Orc foot: Shape, the leg's Pose folded, no toes (Block), claws missing and folded, Texture folded.
      assert.deepEqual(await sections(), ['shape+', 'pose-', 'claws-', 'texture-'], 'Foot panel sections');
      const crumbs = await maker.locator('.model-maker-crumbs button').evaluateAll(list => list.map(button => button.textContent));
      assert.deepEqual(crumbs, ['Body', 'Thigh', 'Shin', 'Foot']);
      for (const [id, name] of [['thigh', 'Thigh'], ['shin', 'Shin'], ['foot', 'Foot']]) {
        await click(page, action('go-' + id));
        await result(page, picked, value => value.part === id && value.heading === name, 'The heading did not pick the ' + id);
        await sameCamera('Heading ' + id);
      }
      // A folded section stays folded on the way back.
      const shape = maker.locator('[data-section="shape"] > summary');
      await click(page, shape);
      await result(page, sectionState, list => list[0] === 'shape-', 'Shape did not fold');
      await click(page, action('go-shin'));
      await result(page, picked, value => value.part === 'shin', 'Shin');
      await click(page, action('go-foot'));
      await result(page, picked, value => value.part === 'foot', 'Foot');
      assert.equal((await sections())[0], 'shape-', 'The foot forgot that Shape was folded');
      await click(page, shape);
      await sameCamera('Folding');
      // The body map: Claws on the foot picks the foot and opens its Claws in view.
      await click(page, action('go-body'));
      await result(page, picked, value => value.part === 'body', 'Body');
      await click(page, action('where-claws-foot'));
      await result(page, picked, value => value.part === 'foot', 'Claws: Foot did not pick the foot');
      await result(page, () => {
        const box = document.querySelector('.model-maker-controls'), claws = box.querySelector('[data-section="claws"]');
        const at = claws?.getBoundingClientRect(), view = box.getBoundingClientRect();
        return claws?.open && at.top >= view.top - 1 && at.top < view.bottom;
      }, open => open, 'Claws did not open in view');
      await sameCamera('Body map');
      await wholeBody();
    }
    let sliders = 0;
    const exercised = new Set();
    // Drags every slider of these parts that has not had its turn, and clicks its two step buttons.
    // A slider can bring more sliders with it (ears bring ear width), so the list is read again each time.
    const exerciseSliders = async parts => {
      for (const id of parts) {
        if (id === 'body') await wholeBody(); else await pickPart(id);
        let seen = 0;
        for (;;) {
          await openSections(page);
          // Polygons and Simplify have their own turns: neither is a slider of a part.
          const shown = (await ids('slider-')).filter(key => key !== 'slider-polygons' && key !== 'slider-simplify');
          assert.ok(shown.length, id + ' shows no sliders');
          const next = shown.find(key => !exercised.has(key));
          if (!next) break;
          exercised.add(next); seen++;
          // Grip gap is the room bent fingers leave for a handle, so it shows on a closed hand:
          // Fist sets it to zero with the fingers bent, and the drag opens room in them.
          if (next === 'slider-gripGap') { await click(page, action('hand-pose-fist')); await expectChange('Fist before Grip gap'); }
          const range = action(next);
          const label = id + ' / ' + await range.getAttribute('aria-label') + ' (' + next + ')';
          const read = () => range.evaluate(input => ({ value: input.valueAsNumber, min: +input.min, max: +input.max, step: +input.step }));
          const previous = await read();
          await range.scrollIntoViewIfNeeded();
          const box = await range.boundingBox();
          const drag = box.width * ((previous.value - previous.min) / (previous.max - previous.min));
          await page.mouse.move(box.x + Math.max(5, Math.min(box.width - 5, drag)), box.y + box.height / 2);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * (drag < box.width / 2 ? 0.7 : 0.3), box.y + box.height / 2, { steps: 5 });
          let held;
          try {
            const dragged = await read();
            assert.notEqual(dragged.value, previous.value, label + ' drag did not move value');
            await expectChange(label + ' live drag ' + JSON.stringify([previous.value, dragged.value]));
            held = await settledPreview(page);
          } finally {
            await page.mouse.up();
          }
          const released = await settledPreview(page);
          assert.equal(released.positionVersion, held.positionVersion, label + ' uploaded unchanged positions on release');
          assert.ok(!difference(released.positions, held.positions), label + ' changed the settled positions on release');
          assert.deepEqual(released.camera, view, label + ' release moved the camera');
          const field = range.locator('..');
          for (const [direction, sign] of [['up', 1], ['down', -1]]) {
            const value = (await read()).value;
            await click(page, field.locator('.range-step-' + direction));
            assert.ok(Math.abs((await read()).value - value - sign * previous.step) < 1e-6,
              label + ' ' + direction + ' did not advance one step');
            await expectChange(label + ' ' + direction);
          }
          sliders++;
        }
        void seen;
      }
    };
    const replace = page.getByRole('dialog', { name: 'Replace the current body?', exact: true });
    // The handle drags were all undone: the Orc above was chosen without a question. From here the
    // bodies are edited, so a new mold asks first.
    const replaceWith = async id => {
      await wholeBody();
      await click(page, action(id));
      await replace.waitFor();
      await click(page, replace.getByRole('button', { name: 'OK', exact: true }));
      await replace.waitFor({ state: 'hidden' });
      await moldChosen(id);
    };
    // Ear and tusk sliders show on a body with ears and tusks, horn and tail sliders on one with those.
    await exerciseSliders(['head']);
    for (const key of ['earWidth', 'earSweep', 'earAngle', 'tuskThickness', 'tuskSpread']) assert.ok(exercised.has('slider-' + key), key);
    await replaceWith('mold-tauren');
    await exerciseSliders(['head', 'hips']);
    for (const key of ['hornAngle', 'hornThickness', 'hornCurl', 'tailThickness', 'tailLift']) assert.ok(exercised.has('slider-' + key), key);
    await replaceWith(molds[0]);
    // A Human has no ears, tusks, horns or tail: their shape sliders stay out of the way.
    await pickPart('head');
    const humanHead = await ids('slider-');
    for (const key of ['earWidth', 'tuskSpread', 'hornCurl']) assert.ok(!humanHead.includes('slider-' + key), key + ' shows without its piece');
    await exerciseSliders(Object.keys(partNames));
    // Claws dragged on above bring Claw count to the fist and the block foot; its drag and steps
    // change how many claws there are.
    for (const key of ['clawCount', 'toeClawCount']) assert.ok(exercised.has('slider-' + key), key + ' must show on a fist and a block foot with claws');
    // Hoof slope, and Split dragged past 100 where the two toes part at the bottom, on the block foot.
    for (const key of ['footSlope', 'footSplit']) assert.ok(exercised.has('slider-' + key), key + ' must show on a block foot');
    // Finger and toe sliders show once the hand has fingers and the foot toes (the back toe with a
    // talon). The claws left on above now grow out of the fingertips and toes.
    for (const [part, types] of [['hand', ['fingers']], ['foot', ['toes', 'talon']]]) for (const type of types) {
      await pickPart(part);
      await click(page, action(part + '-' + type));
      await expectChange(part + ' ' + type);
      await exerciseSliders([part]);
    }
    // Toes and talons carry one claw each: Claw count is the block foot's only.
    assert.ok(!(await ids('slider-')).includes('slider-toeClawCount'), 'Claw count shows on a talon foot');
    assert.ok(!(await ids('slider-')).includes('slider-footSlope'), 'Hoof slope shows on a talon foot');
    // The hand's pose buttons only set its sliders: each shows pressed after its click and moves
    // the fingers, and moving one of those sliders afterwards leaves no pose pressed.
    await pickPart('hand');
    for (const pose of ['open', 'grip', 'fist', 'claw']) {
      const button = action('hand-pose-' + pose);
      await click(page, button);
      await expectChange('hand pose ' + pose);
      assert.equal(await button.getAttribute('aria-pressed'), 'true', pose + ' must show pressed');
    }
    await click(page, action('slider-fingerKnuckle').locator('..').locator('.range-step-up'));
    await expectChange('Knuckle bend after Claw');
    assert.equal(await action('hand-pose-claw').getAttribute('aria-pressed'), 'false', 'Claw stays pressed after a slider moved');
    // The sliders above left claws, spikes, a mane and fur on the body. It now fills the stage, so
    // there is no room beside it to click: the picture is taken with the last part still picked.
    await sleep(300);
    await maker.screenshot({ path: path.join(out, 'details.png') });
    // Mouth open shows only with a mouth that opens: it is stepped further down, with the Mouth button.
    assert.deepEqual(exercised, new Set(BODY_PARAMS.filter(field => field.needs !== 'mouth').map(field => 'slider-' + field.key)), 'Every slider must be exercised');
    // Face detail: off gives the simple head back and leaves no face to pick; it is one Undo step.
    await pickPart('face');
    const faceDetail = action('face-detail'), withFace = current.positions.length;
    assert.equal(await faceDetail.getAttribute('aria-pressed'), 'true');
    await click(page, faceDetail);
    await expectChange('Face detail off', value => value.positions.length < withFace);
    await result(page, picked, value => value.part === 'head' && value.heading === 'Head', 'Face detail off must go back to the Head');
    assert.equal(await faceDetail.getAttribute('aria-pressed'), 'false');
    assert.equal((await page.evaluate(stagePoints, 'face')).points.length, 0, 'A simple head has no face to pick');
    await page.keyboard.press('Control+z');
    await expectChange('Undo Face detail', value => value.positions.length === withFace);
    await page.keyboard.press('Control+y');
    await expectChange('Redo Face detail', value => value.positions.length < withFace);
    await click(page, faceDetail);
    await expectChange('Face detail on', value => value.positions.length === withFace);
    assert.equal(await faceDetail.getAttribute('aria-pressed'), 'true');
    // Polygons on the face: the first step brings the fine face, the next one splits its triangles.
    // The Head is picked, and on a body this big its gold handles cover its small face: the face is
    // picked from the whole body.
    await wholeBody();
    await pickPart('face');
    const faceOutput = () => action('slider-polygons').locator('xpath=ancestor::label[1]//output').textContent();
    assert.equal(await faceOutput(), '×1');
    await click(page, action('polygons-up'));
    await expectChange('Fine face', value => value.positions.length > withFace);
    assert.equal(await faceOutput(), '×2');
    const fineFace = current.positions.length;
    await click(page, action('polygons-up'));
    await expectChange('Finer face', value => value.positions.length > fineFace);
    assert.equal(await faceOutput(), '×8');
    await page.keyboard.press('Control+z');
    await expectChange('Undo finer face', value => value.positions.length === fineFace);
    // Mouth: on the fine and on the plain face the lips part and the body gets a jaw bone; off takes both away.
    const mouth = action('mouth'), jaw = () => page.evaluate(() => findFiberProps('.model-maker-stage', p => p?.body && p.onPart).body.nodes.some(node => node.name === 'Bone_Jaw'));
    // A beard swings with the chin, so a bearded body has its jaw bone without a mouth.
    const beardJaw = await page.evaluate(() => findFiberProps('.model-maker-stage', p => p?.body && p.onPart).recipe.params.beard > 0);
    for (const [label, before] of [['fine', fineFace], ['plain', withFace]]) {
      // Back to the plain face: Undo steps over Mouth off, Mouth on and the fine face.
      if (label === 'plain') for (const [step, size] of [['Mouth off', n => n > fineFace], ['Mouth on', n => n === fineFace], ['the fine face', n => n === withFace]]) {
        await page.keyboard.press('Control+z');
        await expectChange('Undo ' + step, value => size(value.positions.length));
      }
      assert.equal(await mouth.getAttribute('aria-pressed'), 'false');
      assert.equal(await jaw(), beardJaw);
      await click(page, mouth);
      await expectChange('Mouth on, ' + label + ' face', value => value.positions.length > before);
      assert.equal(await mouth.getAttribute('aria-pressed'), 'true');
      assert.equal(await jaw(), true, 'A mouth that opens needs its jaw bone');
      // Open parts the lips on the stage only; the model is made shut. Corners and inside are its sliders.
      for (let step = 0; step < 10; step++) await click(page, action('mouth-peek-up'));
      await expectChange('Mouth open, ' + label + ' face');
      await click(page, action('mouthCorners-up'));
      await expectChange('mouthCorners, ' + label + ' face');
      // Mouth inside moves the back of the mouth, which is its own dark piece on the stage.
      const mouthBack = () => { const body = findFiberProps('.model-maker-stage', p => p?.body && p.onPart).body, v = body.rings.mouthBack[0]; return Array.from(body.positions.subarray(3*v, 3*v+3)); };
      const shallow = await page.evaluate(mouthBack);
      await click(page, action('mouthDepth-up'));
      await result(page, mouthBack, back => back.some((n, k) => Math.abs(n - shallow[k]) > 1e-6), 'Mouth inside, ' + label + ' face');
      await sleep(300);
      await maker.screenshot({ path: path.join(out, 'mouth-' + label + '.png') });
      await page.keyboard.press('Control+z');
      await result(page, mouthBack, back => back.every((n, k) => Math.abs(n - shallow[k]) < 1e-6), 'Undo Mouth inside, ' + label + ' face');
      await page.keyboard.press('Control+z');
      await expectChange('Undo mouthCorners, ' + label + ' face');
      for (let step = 0; step < 10; step++) await click(page, action('mouth-peek-down'));
      await expectChange('Mouth shut, ' + label + ' face');
      await click(page, action('test-mouth'));
      assert.equal(await action('test-mouth').getAttribute('aria-pressed'), 'true');
      await sleep(600);
      await click(page, action('test-mouth'));
      assert.equal(await action('test-mouth').getAttribute('aria-pressed'), 'false');
      // Test mouth on the stage beside the mouth: the same switch, clicked with the real mouse on the
      // Face and on the Head. It neither picks a part nor turns the view.
      const stageTest = maker.locator('.model-maker-stage .model-maker-mouth-test'), mouthView = (await settledPreview(page)).camera;
      for (const where of ['face', 'head']) {
        if (where === 'head') await click(page, action('go-head'));
        await result(page, picked, value => value.part === where, 'The ' + where + ' is picked');
        await click(page, stageTest);
        await result(page, () => document.querySelector('.model-maker-stage .model-maker-mouth-test')?.getAttribute('aria-pressed'), value => value === 'true', 'Stage Test mouth on the ' + where);
        if (where === 'face') assert.equal(await action('test-mouth').getAttribute('aria-pressed'), 'true', 'The panel Test mouth shows pressed with the stage one');
        assert.equal((await page.evaluate(picked)).part, where, 'The stage Test mouth picked a part');
        await sleep(400);
        await click(page, stageTest);
        await result(page, () => document.querySelector('.model-maker-stage .model-maker-mouth-test')?.getAttribute('aria-pressed'), value => value === 'false', 'Stage Test mouth off on the ' + where);
      }
      assert.deepEqual((await settledPreview(page)).camera, mouthView, 'The stage Test mouth moved the camera');
      await click(page, action('go-face'));
      await result(page, picked, value => value.part === 'face', 'Back to the face');
      await click(page, mouth);
      await expectChange('Mouth off, ' + label + ' face', value => value.positions.length === before);
      assert.equal(await jaw(), beardJaw);
    }
    await wholeBody();
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'Cancel', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(preview), current, 'Declining replacement changed the body');
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'Close Replace the current body?', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(preview), current, 'Closing replacement changed the body');
    await click(page, action(molds[1]));
    await replace.waitFor();
    await click(page, replace.getByRole('button', { name: 'OK', exact: true }));
    await replace.waitFor({ state: 'hidden' });
    await moldChosen('Confirmed replacement');
    await click(page, action('detail-high'));
    await expectChange('Detail before closing');
    await wholeBody();
    await click(page, maker.getByRole('button', { name: 'One step up Height', exact: true }));
    await expectChange('Height edit before closing');
    const kept = current.positions;
    await click(page, maker.getByRole('button', { name: 'Close Model Maker', exact: true }));
    await maker.waitFor({ state: 'hidden' });
    await click(page, dock);
    const afterClose = await result(page, preview, () => true, 'Preview did not reopen after title-bar Close');
    assert.ok(!difference(afterClose.positions, kept), 'Title-bar Close lost the recipe');
    await click(page, action('cancel'));
    await maker.waitFor({ state: 'hidden' });
    assert.equal(await tabs.count(), 1, 'Cancel created a model');
    await click(page, dock);
    const reopened = await result(page, preview, () => true, 'Preview did not reopen');
    assert.ok(!difference(reopened.positions, kept), 'Close and reopen lost the recipe');
    await page.screenshot({ path: path.join(out, 'model-maker-stage.png') });
    await click(page, action('create'));
    await maker.waitFor({ state: 'hidden' });
    const created = await result(page, activeDocument, value => / body\.mdx$/i.test(value.name), 'Create did not activate a body model');
    assert.equal(await tabs.count(), 2);
    assert.ok(created.dirty && !created.path, 'Created tab must be untitled on disk and dirty');
    assert.equal(created.materials, 0);
    assert.equal(created.geosets.length, 1);
    assert.equal(created.geosets[0].material, -1);
    assert.ok(created.geosets[0].clay, 'Created geoset lacks Forge clay');
    assert.ok(!difference(created.geosets[0].positions, kept), 'Created body differs from the stage');
    // The owner's report on the first build: "anims dont transplant". The made body takes a real
    // unit's animations through the Transfer window, with no Poor fit warning.
    const animations = () => page.evaluate(() => window.__mdlxl.model().Sequences.map(sequence => sequence.Name));
    assert.deepEqual(await animations(), ['Stand'], 'A made body starts with one still Stand');
    const donor = [fixturePath('transfer-footman'), fixture].find(file => file && fs.existsSync(file));
    await stubDialogs(app, { open: donor });
    await page.locator('button.transfer-tool').click();
    const transfer = page.getByRole('dialog', { name: 'Transfer' });
    await transfer.waitFor();
    assert.equal(await transfer.locator('button[data-mode="transplant"]').getAttribute('aria-pressed'), 'true', 'Transfer opens in Transplant');
    await transfer.locator('aside[aria-label="From"]').getByRole('button', { name: 'Open file...' }).click();
    const transplant = transfer.locator('button[data-hotkey="transfer:transplant"]');
    await transplant.waitFor({ timeout: 120000 });
    await page.waitForFunction(button => !button.disabled, await transplant.elementHandle(), { timeout: 120000 });
    assert.equal(await transfer.locator('.xf-poor').count(), 0, 'Transplant calls the made body a poor fit: ' + await transfer.locator('.xf-poor').allTextContents());
    await page.screenshot({ path: path.join(out, 'model-maker-transplant.png') });
    await transplant.click();
    await page.waitForFunction(() => window.__mdlxl.model().Sequences.length > 1, null, { timeout: 120000 });
    const taken = await animations();
    assert.ok(taken.length >= 5 && taken.some(name => /^Walk/i.test(name)) && taken.some(name => /^Attack/i.test(name)), 'Transplant brought no animations: ' + taken.join(', '));
    await transfer.getByRole('button', { name: 'Close Transfer' }).click();
    await transfer.waitFor({ state: 'hidden' });
    console.log('PASS Transplant onto the made body ' + JSON.stringify({ donor: path.basename(donor), animations: taken.length }));
    await click(page, earlierTab);
    assert.deepEqual(await earlierBytes(), earlier, 'Earlier model tab bytes changed');
    assert.deepEqual(fs.readFileSync(fixture), diskBytes, 'Earlier file bytes changed');
    await click(page,dock);
    await verifyPlay(page,app,maker,action);
    await click(page,action('animations-none'));
    await verifyDonor(page,app,maker,action);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pass: 1, fail: 0, skip: 0, molds: molds.length, details: Object.keys(BODY_DETAILS).length, parts: BODY_PARTS.length, handleDrags: handles, sliderDrags: sliders, releasesWithoutReupload: sliders, sliderSteps: sliders * 2, beforeQuaternion: initial.camera.slice(0, 4), afterQuaternion: rotated.camera.slice(0, 4) }));
  } finally {
    await closeApp(app);
  }
  const startup = await launchApp({ fixture, out, target, env });
  try {
    await startup.page.getByRole('tab', { name: path.basename(fixture), exact: true }).waitFor();
    assert.equal(await startup.page.evaluate(() => window.__mdlxl.session()?.path), fixture);
    assert.deepEqual(startup.errors, []);
    console.log('PASS packaged command-line Footman startup');
    const window = startup.page.locator('.model-maker-window');
    await click(startup.page, startup.page.locator('button[data-hotkey="modelMaker"]'));
    await settledPreview(startup.page);
    await verifyTextures(startup.page, window, id => window.locator('[data-hotkey="model-maker:' + id + '"]'));
    await verifyUVAndSimplify(startup.page, window, id => window.locator('[data-hotkey="model-maker:' + id + '"]'));
    // Edit UV closed Model Maker: open it again for the piece tools on a picked horn.
    await click(startup.page, startup.page.locator('button[data-hotkey="modelMaker"]'));
    await settledPreview(startup.page);
    await verifyPieceTools(startup.page, window, id => window.locator('[data-hotkey="model-maker:' + id + '"]'));
    console.log('PASS piece tools: pick a horn, Move, Rotate, Size, Mirror, Reset, Undo, Escape');
    assert.deepEqual(startup.errors, []);
    for (const name of ['look', 'polygons', 'sculpt', 'pieces', 'play', 'details', 'uv', 'simplify']) {
      assert.ok(fs.statSync(path.join(out, name + '.png')).mtimeMs >= started, 'Missing current ' + name + ' capture');
    }
    console.log('PASS full packaged Model Maker click-through, eight captures and zero page errors');
  } finally {
    await closeApp(startup.app);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

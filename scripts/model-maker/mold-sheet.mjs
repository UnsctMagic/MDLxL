import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeBody } from '../../src/model-maker-make.js';
import { BODY_MOLDS } from '../../src/model-maker-molds.js';
import { normalizeRecipe } from '../../src/model-maker-recipe.js';

const [studyDirectory, destination] = process.argv.slice(2);
assert.ok(studyDirectory && destination, 'Usage: node scripts/model-maker/mold-sheet.mjs <study folder> <output.html>');
const study = JSON.parse(await fs.readFile(path.join(studyDirectory, 'data.json'), 'utf8'));
const referenceIds = [
  [['Villager man', 'critters__villagerman']], [['Villager woman', 'critters__villagerwoman']],
  [['Grunt', 'orc__grunt'], ['Peon', 'orc__peon']], [['Dark Troll', 'creeps__darktroll']],
  [['Tauren', 'orc__tauren']], [['One-headed Ogre', 'creeps__ogreoneheaded']], [['Rifleman', 'human__rifleman']],
  [['Furion', 'nightelf__furion']], [['Shandris', 'nightelf__shandris']],
  [['Fel Guard', 'demon__felgaurd']],
];
// The first molds each have a game unit to stand beside; the later ones are shown alone.
assert.ok(BODY_MOLDS.length >= referenceIds.length);
const pixelsPerUnit = 1.65;
const escape = text => String(text).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

// Orthographic face planes with ambient and directional clay shading.
// Back-facing triangles are removed before drawing back-to-front.
function renderBody(body, view) {
  const horizontal = view === 'Front' ? 1 : 0;
  const depth = 1 - horizontal;
  const direction = view === 'Front' ? 1 : -1;
  const vertices = [];
  for (let index = 0; index < body.positions.length; index += 3) {
    vertices.push(Array.from(body.positions.subarray(index, index + 3)));
  }
  const min = Math.min(...vertices.map(vertex => vertex[horizontal]));
  const max = Math.max(...vertices.map(vertex => vertex[horizontal]));
  const height = Math.max(...vertices.map(vertex => vertex[2]));
  const width = (max - min) * pixelsPerUnit + 16;
  const faces = [];
  for (let index = 0; index < body.faces.length; index += 3) {
    const [a, b, c] = Array.from(body.faces.subarray(index, index + 3), vertex => vertices[vertex]);
    const [ux, uy, uz] = b.map((value, i) => value - a[i]);
    const [vx, vy, vz] = c.map((value, i) => value - a[i]);
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    if (normal[depth] * direction <= 0) continue;
    const light = normal[0] * 0.4 - normal[1] * 0.63 + normal[2] * 0.67;
    const brightness = 0.65 + 0.38 * Math.max(0, light / Math.hypot(...normal));
    const fill = [220, 164, 129].map(channel => Math.round(channel * brightness)).join(',');
    // Front is viewed from +X, and the side from -Y so the nose points right.
    const points = [a, b, c].map(vertex =>
      `${((vertex[horizontal] - min) * pixelsPerUnit + 8).toFixed(2)},${((height - vertex[2]) * pixelsPerUnit + 8).toFixed(2)}`).join(' ');
    faces.push({ depth: direction * (a[depth] + b[depth] + c[depth]), fill, points });
  }
  const polygons = faces.sort((a, b) => a.depth - b.depth).map(({ fill, points }) =>
    `<polygon points="${points}" fill="rgb(${fill})" stroke="rgb(${fill})" stroke-width=".34"/>`).join('');
  return `<figure><figcaption>${view}</figcaption><div class="plane"><svg role="img" aria-label="Clay ${view.toLowerCase()}" width="${width}" height="${height * pixelsPerUnit + 16}">${polygons}</svg></div></figure>`;
}

async function renderReference([name, id]) {
  const model = study.models.find(model => model.id === id);
  assert.ok(model?.picture && model.render, 'Missing study reference: ' + id);
  const image = path.resolve(studyDirectory, model.picture);
  await fs.access(image);
  const { w, h, ppm } = model.render;
  const scale = pixelsPerUnit / ppm;
  const width = w * scale, height = h * scale;
  const url = escape(pathToFileURL(image).href);
  const views = ['Front', 'Side'].map((view, index) =>
    `<figure><figcaption>${view}</figcaption><div class="plane"><div role="img" aria-label="${escape(name)} ${view.toLowerCase()}" class="reference" style="width:${width}px;height:${height}px;background-image:url('${url}');background-size:${width * 3}px ${height * 2}px;background-position:-${index * width}px 0"></div></div></figure>`).join('');
  return `<div class="comparison"><h3>${escape(name)} · Study reference</h3><div class="pair">${views}</div></div>`;
}

const sections = [];
for (const [index, mold] of BODY_MOLDS.entries()) {
  const body = makeBody(normalizeRecipe({ name: mold.name, params: mold.params, detail: 'medium' }));
  const references = (await Promise.all((referenceIds[index] || []).map(renderReference))).join('');
  sections.push(`<section><h2>${escape(mold.name)}</h2><div class="comparisons"><div class="comparison"><h3>Clay · Medium</h3><div class="pair">${renderBody(body, 'Front')}${renderBody(body, 'Side')}</div></div>${references}</div></section>`);
}
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Model Maker mold comparison</title>
<style>
:root { color-scheme: dark; font: 16px system-ui, sans-serif; background: #11151a; color: #eef0f3; }
body { margin: 24px auto; padding: 0 16px; max-width: 1540px; }
h1 { margin: 0 0 14px; } h2 { margin: 0 0 14px; } h3 { margin: 0 0 8px; font-size: 15px; }
p, figcaption { color: #c3cbd3; } nav { display:flex; flex-wrap:wrap; gap: 6px 16px; } nav a {color:#ebc2a1;}
section { margin: 20px 0; padding: 16px; background: #191e25; border: 1px solid #2e3741; border-radius: 7px; }
.comparisons { display:flex; flex-wrap:wrap; gap:16px; align-items:stretch; }
.comparison { padding: 10px 12px; background:#181d24; border:1px solid #343c47; }
.pair { display:flex; gap:6px; height:calc(100% - 28px); }
figure { margin:0; text-align:center; display:flex; flex-direction:column; }
figcaption { font-size: 13px; margin-bottom: 5px; }
.plane { display:flex; align-items:flex-end; justify-content:center; flex:1; min-width:85px; }
.reference { background-repeat:no-repeat; }
</style>
<h1>Model Maker mold comparison</h1>
<p>Orthographic front and side views at a common world-unit scale. The reference units wear their original equipment and use their Stand pose.</p>
<nav aria-label="Molds">${BODY_MOLDS.map(mold => `<a href="#${escape(mold.id)}">${escape(mold.name)}</a>`).join('')}</nav>
${sections.map((section, index) => section.replace('<section>', `<section id="${escape(BODY_MOLDS[index].id)}">`)).join('\n')}
</html>
`;
await fs.writeFile(destination, html);
console.log(`${sections.length} molds and ${referenceIds.flat().length} study references: ${path.resolve(destination)}`);

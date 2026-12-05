import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBody } from '../src/model-maker-make.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { BODY_PARAMS } from '../src/model-maker-params.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { translate, LANGUAGES, loadLanguage } from '../src/localization.js';

// Every mold with the plain head, the detailed face and the detailed face at its finest.
const FACES = [0, 1, 2];
const build = (mold, params) => {
  const recipe = normalizeRecipe({ name: mold.name, params: { ...mold.params, ...params }, detail: 'medium' });
  return { recipe, body: makeBody(recipe) };
};
const point = (body, v) => Array.from(body.positions.subarray(3*v, 3*v+3), n => n/body.scale);

test('the top of the neck goes up into the head behind the chin and at the nape, for every mold', () => {
  for (const mold of BODY_MOLDS) for (const face of FACES) {
    const { recipe, body } = build(mold, { face }), HH = recipe.params.headHeight, name = mold.id+' face '+face;
    const at = v => point(body, v), T7 = body.rings.T7, H1 = body.rings.H1;
    const front = T7.reduce((a, v) => at(v)[0] > at(a)[0] ? v : a), back = T7.reduce((a, v) => at(v)[0] < at(a)[0] ? v : a);
    const chin = H1.reduce((a, v) => at(v)[2] < at(a)[2] ? v : a), nape = H1.reduce((a, v) => at(v)[0] < at(a)[0] ? v : a);
    // The throat stands a little above the chin's lowest point, behind it.
    assert.ok(at(front)[2] >= at(chin)[2] + .04*HH, name+': throat '+((at(front)[2]-at(chin)[2])/HH).toFixed(3));
    assert.ok(at(front)[0] < at(chin)[0], name+': throat behind the chin');
    // The nape rises toward the bottom of the skull's back, and never sinks below where it was.
    assert.ok(at(back)[2] >= at(nape)[2] - .17*HH, name+': nape '+((at(back)[2]-at(nape)[2])/HH).toFixed(3));
    const before = body.neckTop.reduce((a, p) => p[0] < a[0] ? p : a).map(n => n/body.scale);
    assert.ok(at(back)[2] >= before[2] - 1e-6, name+': nape lowered');
  }
});

// The tusk's head frame: the head's tilt undone about its pivot, as the body places the tusks.
function headFrame(recipe, body) {
  const pivot = body.joints.headPivot.map(n => n/body.scale), t = recipe.params.headTilt*Math.PI/180;
  return p => { const dx = p[0]-pivot[0], dz = p[2]-pivot[2]; return [dx*Math.cos(t)-dz*Math.sin(t), p[1], dx*Math.sin(t)+dz*Math.cos(t)]; };
}
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function distanceToTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return Math.hypot(...ap);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return Math.hypot(...bp);
  const vc = d1*d4-d3*d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return Math.hypot(...sub(ap, ab.map(n => n*d1/(d1-d3))));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return Math.hypot(...cp);
  const vb = d5*d2-d1*d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return Math.hypot(...sub(ap, ac.map(n => n*d2/(d2-d6))));
  const va = d3*d6-d5*d4;
  if (va <= 0 && d4-d3 >= 0 && d5-d6 >= 0) { const w = (d4-d3)/((d4-d3)+(d5-d6)); return Math.hypot(...sub(bp, sub(c, b).map(n => n*w))); }
  const den = 1/(va+vb+vc), v = vb*den, w = vc*den;
  return Math.hypot(...sub(ap, ab.map((n, i) => n*v+ac[i]*w)));
}

test('tusks after the first stand along the jaw on the skin, above the jaw and its underside', () => {
  const cases = { plain: {}, curl: { tuskCurl: 2 }, curlForward: { tuskCurl: -1 }, spread: { tuskSpread: 60 }, thinTip: { tuskTip: .2 },
    thickTip: { tuskTip: 2 }, raised: { tuskRaise: 1 }, lowered: { tuskRaise: -1 }, apart: { tuskApart: 1 }, together: { tuskApart: -1 } };
  for (const mold of BODY_MOLDS) for (const face of FACES) for (const [label, extra] of Object.entries(cases)) {
    const { recipe, body } = build(mold, { face, tusks: Math.max(mold.params.tusks, 8), tuskCount: 3, ...extra });
    const p = recipe.params, local = headFrame(recipe, body), hx = .10*p.headDepth, name = mold.id+' face '+face+' '+label;
    // The jaw's edge: the height of the head's lowest ring all round the head's axis.
    const edge = body.rings.H1.map(v => local(point(body, v))).filter(q => q[1] >= 0).map(([x, y, z]) => [Math.atan2(y, x-hx), z]).sort((a, b) => a[0]-b[0]);
    const jaw = a => {
      if (a <= edge[0][0]) return edge[0][1];
      for (let i = 1; i < edge.length; i++) if (a <= edge[i][0]) return edge[i-1][1]+(edge[i][1]-edge[i-1][1])*(a-edge[i-1][0])/(edge[i][0]-edge[i-1][0]);
      return edge.at(-1)[1];
    };
    const skin = [], band = [], lowest = new Set(body.rings.H1);
    for (let f = 0; f < body.faces.length/3; f++) {
      const c = [0, 1, 2].map(k => body.faces[3*f+k]);
      if (c.some(v => v >= body.bodyVertices)) continue;
      if (['head', 'face'].includes(body.facePart[f])) skin.push(c.map(v => point(body, v)));
      else if (body.facePart[f] === 'neck' && c.some(v => lowest.has(v))) band.push(c.map(v => local(point(body, v))));
    }
    // The jaw's underside over a point: the neck's top band between the neck and the jaw's edge.
    const under = (x, y) => {
      let top = -Infinity;
      for (const [a, b, c] of band) {
        const d = (b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d, w = ((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
        if (u >= 0 && w >= 0 && u+w <= 1) top = Math.max(top, u*a[2]+w*b[2]+(1-u-w)*c[2]);
      }
      return top;
    };
    const firstRoot = body.rings.tusk0L.map(v => point(body, v));
    const middle = pts => pts.reduce((m, q) => m.map((n, i) => n+q[i]/pts.length), [0, 0, 0]);
    const nearSkin = c => Math.min(...skin.map(([a, b, d]) => distanceToTriangle(c, a, b, d)));
    const first = nearSkin(middle(firstRoot))/p.tuskThickness;
    for (const [copy, size] of [['2', .7], ['3', .5]]) for (const side of ['L', 'R']) {
      const root = body.rings['tusk'+copy+'0'+side].map(v => point(body, v)), r = p.tuskThickness*size;
      for (const q of root) {
        const [x, y, z] = local([q[0], Math.abs(q[1]), q[2]]);
        assert.ok(z >= jaw(Math.atan2(y, x-hx)) - 1e-6, `${name} tusk ${copy}${side}: under the jaw's edge by ${(jaw(Math.atan2(y, x-hx))-z).toFixed(3)}`);
        assert.ok(z >= under(x, y) - 1e-6, `${name} tusk ${copy}${side}: under the jaw's underside`);
      }
      // On the skin, within two and a half of its own thicknesses, wherever the first tusk is on it
      // (pulling the tusks together past the middle of the face takes the first off it too).
      const far = nearSkin(middle(root))/r;
      if (first <= 2.5) assert.ok(far <= 2.5, `${name} tusk ${copy}${side}: ${far.toFixed(2)} thicknesses from the skin`);
    }
  }
});

test('horns after the first stand behind it in the skull, clear of each other at the base', () => {
  const rayUp = (p, [a, b, c]) => {
    const e1 = sub(b, a), e2 = sub(c, a), h = [-e2[1], e2[0], 0], det = dot(e1, h);
    if (Math.abs(det) < 1e-12) return false;
    const s = sub(p, a), u = dot(s, h)/det, q = [s[1]*e1[2]-s[2]*e1[1], s[2]*e1[0]-s[0]*e1[2], s[0]*e1[1]-s[1]*e1[0]];
    const v = q[2]/det, t = dot(e2, q)/det;
    return u >= 0 && v >= 0 && u+v <= 1 && t > 0;
  };
  for (const mold of BODY_MOLDS) for (const face of FACES) for (const [label, extra] of Object.entries({ plain: {}, forward: { hornPlace: 1 }, back: { hornPlace: -1 } })) {
    const { recipe, body } = build(mold, { face, horns: Math.max(mold.params.horns, 20), hornCount: 3, ...extra });
    const name = mold.id+' face '+face+' '+label, r = recipe.params.hornThickness;
    const skull = [];
    for (let f = 0; f < body.faces.length/3; f++) {
      const c = [0, 1, 2].map(k => body.faces[3*f+k]);
      if (['head', 'face'].includes(body.facePart[f]) && c.every(v => v < body.bodyVertices)) skull.push(c.map(v => point(body, v)));
    }
    const base = copy => { const pts = body.rings['horn'+copy+'0L'].map(v => point(body, v)); return pts.reduce((m, q) => m.map((n, i) => n+q[i]/pts.length), [0, 0, 0]); };
    const bases = ['', '2', '3'].map(base), sizes = [1, .7, .5];
    for (const [i, b] of bases.entries()) assert.ok(skull.filter(t => rayUp(b, t)).length % 2 === 1, `${name}: horn ${i+1} base outside the skull`);
    for (const i of [0, 1]) {
      const gap = Math.hypot(...sub(bases[i], bases[i+1])), need = r*(sizes[i]+sizes[i+1]);
      assert.ok(gap >= need, `${name}: horns ${i+1} and ${i+2} ${gap.toFixed(2)} apart at the base, need ${need.toFixed(2)}`);
    }
  }
});

test('the horn, tusk and tail detail sliders say which piece they shape, in every language', async () => {
  await Promise.all(LANGUAGES.map(({ id }) => loadLanguage(id)));
  const details = BODY_PARAMS.filter(field => field.key.endsWith('Detail'));
  for (const [key, label] of [['hornDetail', 'Horn detail'], ['tuskDetail', 'Tusk detail'], ['tailDetail', 'Tail detail']])
    assert.equal(details.find(field => field.key === key)?.label, label, key);
  // No two detail sliders of one part share a name.
  for (const part of new Set(details.map(field => field.part))) {
    const labels = details.filter(field => field.part === part).map(field => field.label);
    assert.equal(new Set(labels).size, labels.length, part+': '+labels.join(', '));
  }
  for (const { id } of LANGUAGES) if (id !== 'en') for (const label of ['Horn detail', 'Tusk detail', 'Tail detail'])
    assert.notEqual(translate(label, id), label, id+': '+label);
});

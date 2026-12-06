import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { openDocument, validateModel } from '../src/editor-document.js';
import { BODY_MOLDS } from '../src/model-maker-molds.js';
import { normalizeRecipe } from '../src/model-maker-recipe.js';
import { makeBody } from '../src/model-maker-make.js';
import { bodyToDocument, applyBodyAnimations } from '../src/model-maker-commit.js';
import { transplantOptions, transplantRepairOptions } from '../src/transfer-window.js';
import { transplantSkeleton } from '../src/skeleton-transplant.js';

const {fixturePath} = createRequire(import.meta.url)('./helpers/fixtures.cjs');
const file = [fixturePath('transfer-footman'),fixturePath('footman')].find(p => p && fs.existsSync(p));
// The Footman is a private test model: without it (CI) these tests skip.
const donor = file ? openDocument(fs.readFileSync(file),file).model : null;
for (const mold of BODY_MOLDS) test(mold.name + ': Create with Footman animations', {skip:!donor}, () => {
  const recipe = normalizeRecipe(mold), body = makeBody(recipe);
  const doc = bodyToDocument(body,{name:recipe.name+' body',recipe});
  const options = transplantRepairOptions(doc.model,donor,transplantOptions(),true);
  const built = transplantSkeleton(doc.model,donor,options);
  applyBodyAnimations(doc,built.model);
  assert.deepEqual(doc.model.Sequences.map(seq => seq.Name),donor.Sequences.map(seq => seq.Name));
  assert.equal(doc.model.Geosets.length,1);
  assert.deepEqual(doc.model.Geosets[0].Faces,body.faces);
  assert.deepEqual(validateModel(doc.model).filter(d => d.severity === 'error'),[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('only the Model Maker stage opts its Viewport into faceted clay', () => {
  const app = new URL('../app/', import.meta.url);
  const users = readdirSync(app, { recursive: true }).filter(file => /\.jsx?$/.test(file))
    .filter(file => /<Viewport\b[^>]*\bclayLook\b/s.test(readFileSync(new URL(file.replaceAll('\\', '/'), app), 'utf8')));
  assert.deepEqual(users, ['ModelMakerStage.jsx']);
});

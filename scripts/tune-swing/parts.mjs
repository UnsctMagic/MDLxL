import { readFileSync } from 'node:fs';
import { parseMDX } from 'war3-model';
import { tuneRig } from '../../src/tune-plates.js';
const m = parseMDX(readFileSync(process.argv[2]).buffer);
const rig = tuneRig(m, { sequence: m.Sequences.findIndex(s => s.Name === 'Stand'), actor: 'both' });
const names = new Map([...(m.Bones||[]), ...(m.Helpers||[])].map(n => [n.ObjectId, n.Name]));
for (const [key, part] of Object.entries(rig.parts)) console.log(key, part.kind, part.joints.map(id => names.get(id)).join(' > '));

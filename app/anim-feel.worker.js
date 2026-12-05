import { buildTuneFeel } from '../src/tune-feel.js';
let model;
self.onmessage = ({ data }) => {
  if (data.hold) { if (data.hold === 'model') model = data.value; return; }
  const { sequence, tune, built } = data.options;
  try { self.postMessage({ id:data.id, model:buildTuneFeel(model,sequence,tune,built) }); }
  catch (error) { self.postMessage({ id:data.id, error:error.message }); }
};

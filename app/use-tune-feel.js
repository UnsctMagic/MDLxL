import { useEffect, useMemo, useRef, useState } from 'react';
import { createTransplantBuilder } from './transplant-builder.js';

/** Reuse the window's latest-request worker lifecycle and keep the last complete preview for T. */
/** `hold`: a drag is live. Nothing new is sent until it ends (a request per frame would end and
 * restart the worker every frame and never finish); the view keeps the last finished Feel build. */
export function useTuneFeel(model, revision, tune, base, hold = false) {
  const [finished, setFinished] = useState(null);
  const builder = useRef(null);
  if (!builder.current) builder.current = createTransplantBuilder({
    spawn: () => new Worker(new URL('./anim-feel.worker.js', import.meta.url), { type: 'module' }),
    buildHere: () => { throw new Error('Feel worker unavailable.'); },
    onResult: setFinished,
  });
  const sequence = tune?.sequence;
  const request = useMemo(() => tune && base && Object.values(tune.on || {}).some(Boolean)
    ? { model, modelKey:revision, key:{model,revision,sequence}, options:{sequence,tune,built:base} } : null,
    [model,revision,tune,base,sequence]);
  useEffect(() => {
    if (hold) return;
    if (request) builder.current.request(request);
    else { builder.current.cancel(); setFinished(null); }
  },[request, hold]);
  useEffect(() => () => builder.current.dispose(),[]);
  const same = finished?.key?.model === model && finished?.key?.revision === revision && finished?.key?.sequence === sequence;
  const current = !!request && finished?.key === request.key;
  return { built: request && same && finished.model ? finished.model : base,
    building: !!request && !current, error: current ? finished.error : null };
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { bodyToModel } from '../src/model-maker-commit.js';
import { transplantSkeleton } from '../src/skeleton-transplant.js';
import { transplantOptions, transplantRepairOptions } from '../src/transfer-window.js';
import { createTransplantBuilder } from './transplant-builder.js';
import { modelFileTextures, previewModel } from './transfer-files.js';

/** `pieces`: the body's pieces as Create makes them, when they are not its own (simplified). */
export function useBodyAnimations(recipe, body, version, onCreate, pieces) {
  const [donor,setDonor] = useState(null), [result,setResult] = useState(null);
  const [waiting,setWaiting] = useState(false), [error,setError] = useState('');
  const serial = useRef(0), pickSerial = useRef(0);
  // What Create was asked for besides the body (Edit UV names the piece to open), kept while it waits.
  const extras = useRef({});
  const request = useMemo(() => {
    if (!donor) return null;
    const key = ++serial.current;
    return { key, modelKey:key, model:bodyToModel(body,{version,name:recipe.name+' body',recipe,mouthInside:true,pieces}),
      donor:donor.model, donorKey:donor.name, options:transplantOptions(), suggest:false, automaticMirror:true };
  },[recipe, donor, version, body, pieces]);
  const builder = useRef(null);
  if (!builder.current) builder.current = createTransplantBuilder({
    spawn: () => new Worker(new URL('./transplant.worker.js',import.meta.url),{type:'module'}),
    buildHere: request => {
      const options = transplantRepairOptions(request.model, request.donor, request.options, request.automaticMirror);
      const built = transplantSkeleton(request.model, request.donor, options);
      built.report.mirrored = options.mirror ?? built.report.mirrorOffer;
      return built;
    },
    onResult:setResult,
  });
  const ready = request && result?.key === request.key ? result : null;
  useEffect(() => {
    if (request) builder.current.request(request);
    else builder.current.cancel();
  },[request]);
  useEffect(() => () => { pickSerial.current++; builder.current.dispose(); },[]);
  useEffect(() => {
    if (!waiting || !ready) return;
    setWaiting(false);
    if (ready.model) onCreate(recipe,body,{...extras.current,staged:ready.model});
  },[waiting,ready,recipe,body,onCreate]);

  async function load(read) {
    const ticket = ++pickSerial.current;
    setError('');
    try {
      const record = await read();
      if (!record || ticket !== pickSerial.current) return;
      const preview = await previewModel(record.name,record.bytes,record.textures || []);
      preview.release();
      if (ticket === pickSerial.current) setDonor({name:record.name,model:preview.model});
    } catch (cause) { if (ticket === pickSerial.current) setError(cause.message); }
  }
  function create(more = {}) {
    extras.current = more;
    if (!donor) { onCreate(recipe,body,more); return; }
    if (ready?.model) { onCreate(recipe,body,{...more,staged:ready.model}); return; }
    setResult(null); setWaiting(true); builder.current.request(request);
  }
  return { donor, ready, waiting, create,
    message: waiting ? 'Adding animations…' : error || ready?.error || (ready?.report?.fit === 'poor' ? 'Poor fit' : ''),
    clear() { pickSerial.current++; setDonor(null); setWaiting(false); setError(''); },
    pick: record => load(() => record),
    open: () => load(async () => {
      const record = await window.desktop.openTransferModel();
      return record && {...record,textures:await modelFileTextures(record)};
    }),
  };
}

import {useEffect,useRef,useState} from 'react';

// The first callback runs before paint. Starting in the next callback leaves a full
// render opportunity for the busy state, including in an Electron tool window.
export function afterWorkPaint(frame=requestAnimationFrame) {
  return new Promise(resolve=>frame(()=>frame(resolve)));
}

export function usePaintedWork() {
  const [busy,setBusy]=useState(null), pending=useRef(null);
  useEffect(()=>()=>{pending.current=null;},[]);
  async function run(label,work) {
    if(pending.current) return;
    const job={label}; pending.current=job; setBusy(label);
    try {
      await afterWorkPaint();
      if(pending.current===job) await work();
    } finally {
      if(pending.current===job) {pending.current=null;setBusy(null);}
    }
  }
  return {busy,run};
}

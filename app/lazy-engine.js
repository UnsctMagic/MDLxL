// An engine module that loads when its window opens instead of at startup. The window's own lazy chunk
// needs the same module, so by the time the user can commit, get() has it.
export function lazyEngine(load) {
  let module = null, promise = null;
  return {
    load: () => promise ||= load().then(value => (module = value), error => { promise = null; throw error; }),
    get: () => { if (!module) throw Error('Still loading; try again in a moment.'); return module; },
  };
}

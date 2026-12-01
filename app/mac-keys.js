// On a Mac, Command does what Ctrl does on Windows. Every check of ctrlKey also sees Command, so
// shortcuts, Ctrl-drags and Ctrl-clicks work with either key, and Command never counts as the
// separate Win key. Elsewhere this does nothing.
export function installMacKeys(platform = globalThis.navigator?.platform) {
  if (!/^Mac/i.test(platform || '')) return false;
  for (const type of [globalThis.KeyboardEvent, globalThis.MouseEvent, globalThis.TouchEvent]) {
    const prototype = type?.prototype;
    const ctrl = prototype && Object.getOwnPropertyDescriptor(prototype, 'ctrlKey'), meta = prototype && Object.getOwnPropertyDescriptor(prototype, 'metaKey');
    if (!ctrl?.get || !meta?.get) continue;
    Object.defineProperty(prototype, 'ctrlKey', { ...ctrl, get() { return ctrl.get.call(this) || meta.get.call(this); } });
    Object.defineProperty(prototype, 'metaKey', { ...meta, get() { return false; } });
  }
  return true;
}

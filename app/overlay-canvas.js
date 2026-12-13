/**
 * Prepares a 2D overlay canvas for a fresh frame. Assigning width/height
 * reallocates the canvas memory even when the size is unchanged, so the size is
 * assigned only when it changes; otherwise the context is reset, which clears
 * the pixels and drawing state exactly as a resize would.
 */
export function prepareOverlayCanvas(canvas, width, height) {
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; return; }
  const context = canvas.getContext('2d');
  if (context?.reset) context.reset();
  else { canvas.width = width; }
}

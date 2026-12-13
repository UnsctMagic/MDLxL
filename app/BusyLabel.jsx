import React from 'react';
import { translate } from '../src/localization.js';

/**
 * A busy label that only shows once the work has taken half a second, so quick
 * work never flashes it. The label is in the page from the start (aria-busy and
 * tests see it at once); only its appearance waits, through a CSS opacity
 * animation that keeps running while heavy work holds the window.
 *
 * Without `idle` the label simply fades in late. With `idle` (the text the spot
 * showed before, such as a button's name) that text stays until the label
 * takes over. A plain-text `idle` is drawn by CSS so the element's text is the
 * busy label alone.
 */
export default function BusyLabel({ busy, idle, children = 'Working…' }) {
  // Text returned straight from a component skips the JSX translation, so translate it here.
  if (!busy) return typeof idle === 'string' ? translate(idle) : idle ?? null;
  if (idle == null || idle === '' || idle === false) return <span className="busy-delay busy-label">{children}</span>;
  if (typeof idle === 'string') return <span className="busy-swap" data-idle={translate(idle)}><span className="busy-swap-text">{children}</span></span>;
  return <span className="busy-swap"><span className="busy-swap-idle" aria-hidden="true">{idle}</span><span className="busy-swap-text">{children}</span></span>;
}

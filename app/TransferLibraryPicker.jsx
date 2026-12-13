import React, { lazy, Suspense } from 'react';
import ToolWindow from './ToolWindow.jsx';
import './texture-library.css';
import './transfer.css';

const GameFileBrowser = lazy(() => import('./GameFileBrowser.jsx'));

/** The Library's game-model browser, picking a donor instead of opening a tab. */
export default function LibraryPicker({ onPick, onClose }) {
  return <ToolWindow title="Library" overlayClass="tl-overlay xf-library" className="tl-dialog" headerClass="tl-header xf-library-header" onClose={onClose}>
    <Suspense fallback={<p className="tl-empty busy-delay">Loading game files…</p>}><GameFileBrowser preset="models" pickLabel="Use this model" onOpenGameModel={onPick} onClose={onClose}/></Suspense>
  </ToolWindow>;
}

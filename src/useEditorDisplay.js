import { useEffect, useMemo, useState } from 'react';
import { defaultPoseDisplay, saveEditorDisplay, storedEditorDisplay } from './display-overlays.js';

export default function useEditorDisplay(visUI, { mode, displayMode, poseViewActive, poseView: savedPoseView, changePoseView, storedWorkplane }) {
  const [xlCleanViews, setXLCleanViews] = useState({}), [visCleanViews, setVISCleanViews] = useState({});
  const [xlOverlayModes, setXLOverlayModes] = useState(()=>storedEditorDisplay()), [visOverlayModes, setVISOverlayModes] = useState(()=>storedEditorDisplay(true));
  useEffect(() => saveEditorDisplay(xlOverlayModes, visOverlayModes), [xlOverlayModes, visOverlayModes]);
  const normalCleanViews = visUI ? visCleanViews : xlCleanViews, setNormalCleanViews = visUI ? setVISCleanViews : setXLCleanViews;
  const normalOverlayModes = visUI ? visOverlayModes : xlOverlayModes, setNormalOverlayModes = visUI ? setVISOverlayModes : setXLOverlayModes;
  const poseView = savedPoseView || { overlays: defaultPoseDisplay(normalOverlayModes.movement), cleanView: false, workplaneEnabled: false, workplane: storedWorkplane };
  const cleanViews = poseViewActive ? { ...normalCleanViews, [mode]: poseView.cleanView } : normalCleanViews;
  const overlayModes = poseViewActive ? { ...normalOverlayModes, [displayMode]: poseView.overlays } : normalOverlayModes;
  const setCleanViews = next => poseViewActive ? changePoseView({ cleanView: (typeof next === 'function' ? next(cleanViews) : next)[mode] }) : setNormalCleanViews(next);
  const setOverlayModes = next => poseViewActive ? changePoseView({ overlays: (typeof next === 'function' ? next(overlayModes) : next)[displayMode] }) : setNormalOverlayModes(next);
  const cleanView = !!cleanViews[mode], overlaySource = mode === 'showcase' ? null : overlayModes[displayMode];
  // The same object between renders unless the overlays change: the 3D views redraw when it changes.
  const overlays = useMemo(() => {
    const storedOverlays = !overlaySource ? {} : cleanView ? Object.fromEntries(Object.keys(overlaySource).map(key => [key, false])) : overlaySource;
    return storedOverlays.cameras ? { ...storedOverlays, cameras: false } : storedOverlays;
  }, [overlaySource, cleanView]);
  const panelOverlays = overlays;
  return { poseView, cleanViews, overlayModes, setCleanViews, setOverlayModes, cleanView, overlays, panelOverlays };
}

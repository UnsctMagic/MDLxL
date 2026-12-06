import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePreferencesContext } from './PreferencesContext.jsx';
import { modifierSentence } from '../src/modifier-bindings.js';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  BookOpen,
  Brain,
  Globe,
  Check,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  LogIn,
  Paperclip,
  MoveUpRight,
  PenLine,
  ScanEye,
  Pause,
  Pin,
  Settings2,
  Square,
  SquarePen,
  Trash2,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import AiConnectionSettings from './AiConnectionSettings.jsx';
import { AssistantMessage, activity, toolName } from './AiParts.jsx';
import './ai-assistant.css';
import { getLanguage, translate } from '../src/localization.js';
import { sketchStore, SKETCH_COLORS, SKETCH_SPACES, COLORED_TOOLS } from '../src/ai-sketch.js';
import PROVIDERS from '../src/ai-providers.json';
import { gamePathKey } from '../src/game-path.js';
import { acceptsDelivery, applyAiEvent } from '../src/ai-transcript.js';
import { createFrameCoalescer } from './viewport-performance.js';

// What a connection supports decides which settings rows it shows.
const providerInfo = id => PROVIDERS.find(p => p.id === id) || {};
const phases = {
  inspecting: 'Inspecting the model',
  editing: 'Working on the model',
  verifying: 'Verifying the result',
  correcting: 'Correcting the result',
  verified: 'Result verified',
  complete: 'Task complete',
};
// The tools each drawing place offers (SKETCH_SPACES): the vertex editor's model,
// the UV Wrapper's map, and the animation in Movement.
const tools = [
  {
    id: 'marker',
    label: 'Marker',
    Icon: Highlighter,
    tip: {
      model: 'Marker: highlight an area on the model for the AI.',
      uv: 'Marker: highlight an area of the UV map for the AI.',
      motion: 'Marker: highlight the parts that should move.',
    },
  },
  {
    id: 'pen',
    label: 'Pen',
    Icon: PenLine,
    tip: {
      model: 'Pen: draw lines or shapes on or around the model for the AI.',
      uv: 'Pen: draw lines or outlines on the UV map for the AI.',
      motion: 'Pen: draw the pose or line of action wanted at this frame.',
    },
  },
  {
    id: 'arrow',
    label: 'Arrow',
    Icon: MoveUpRight,
    tip: {
      uv: 'Arrow: drag from a piece to where it should go or stretch.',
      motion: 'Arrow: act out a motion. Start on a part and drag; the animation plays while you hold, so the AI gets both the path and its timing. Circling a joint means turn.',
    },
  },
  {
    id: 'hold',
    label: 'Hold',
    Icon: Pin,
    tip: { motion: 'Hold: click a part that must stay still at this frame, like a planted foot.' },
  },
  {
    id: 'hit',
    label: 'Hit',
    Icon: Zap,
    tip: { motion: 'Hit: click where a contact or impact happens at this frame.' },
  },
  {
    id: 'eraser',
    label: 'Eraser',
    Icon: Eraser,
    tip: {
      model: 'Eraser: drag over notes to remove them.',
      uv: 'Eraser: drag over notes to remove them.',
      motion: 'Eraser: drag over notes to remove them.',
    },
  },
];
const toolHint = (tool, space) => {
  if (tool === 'eraser') return 'Drag over drawings to erase them.';
  if (tool === 'hold') return 'Click a part that must stay still.';
  if (tool === 'hit') return 'Click where the hit lands.';
  if (tool === 'arrow') return space === 'motion' ? 'Drag from a part; the animation plays while you hold.' : 'Drag from a piece toward where it should go.';
  const place = space === 'uv' ? 'the UV map' : space === 'motion' ? 'the animation' : 'the model';
  return `Drag on ${place} to ${tool === 'pen' ? 'draw' : 'highlight'}.`;
};
const DOCK_WIDTH = 'mdlxl-ai-width';
// Each model file (or unsaved tab) has its own organiser chat.
const modelKeyOf = (path, documentId) =>
  path ? 'file:' + gamePathKey(path) : 'unsaved:' + documentId;
const SD_BRAIN_TIP =
  'SD Brain: applies Warcraft III SD design rules to your modeling requests, fills in routine art-direction details and checks the result. Supports detailed custom SD.';
const HANDBOOK_TIP =
  'Editing handbook: gives the AI general Warcraft III editing rules and step-by-step guides for geometry, UVs, bones, animation and effects, so it works with less trial and error. Applies from the next request.';
const WEB_TIP =
  'Web research: lets the AI search the web and read pages, such as XGM tutorials, when it needs to look something up. Works with Codex, Claude Code and the Claude API. Applies from the next request.';
const WATCH_TIP =
  "View AI work: while the AI works, shows its model tab and follows the animation, frame, view and part it works on. Off keeps your own view.";
const CLEANUP_CHOICES = [
  ['keep', 'Keep everything', 'Keep all chats.'],
  ['summary', 'Keep a summary', 'Keep a short note of what was done; delete the chats.'],
  ['wipe', 'Wipe it all', 'Delete all chats and notes for this model.'],
];
const readImage = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
const storedWidth = () => {
  try {
    return Number(localStorage.getItem(DOCK_WIDTH)) || 400;
  } catch {
    return 400;
  }
};
// Everything the open console shows about the editor except the frame, which
// changes on every playback tick; FrameLabel follows that on its own.
function headerKey(bridge) {
  const { time, ...summary } = bridge.summary();
  return JSON.stringify([summary, bridge.references(), getLanguage(), !!bridge.forkedDraft(summary.documentId)]);
}
function FrameLabel({ bridge }) {
  return useSyncExternalStore(bridge.subscribe, () => Math.round(bridge.summary().time));
}

function AiAssistant({ bridge, visUI, openRequested = false, onOpenRequestHandled }) {
  const { preferences } = usePreferencesContext();
  const [open, setOpen] = useState(false),
    [settingsOpen, setSettingsOpen] = useState(false),
    [settings, setSettings] = useState({ provider: PROVIDERS[0].id, model: '', executable: '', baseUrl: '' });
  const [apiKey, setApiKey] = useState(''),
    [models, setModels] = useState([]),
    [status, setStatus] = useState(''),
    [error, setError] = useState(''),
    [sendingId, setSendingId] = useState(null),
    [running, setRunning] = useState([]),
    [authBusy, setAuthBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(null);
  const [task, setTask] = useState(null),
    [awarenessBusy, setAwarenessBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [messages, setMessages] = useState([]),
    [external, setExternal] = useState(false);
  const [org, setOrg] = useState(null),
    [view, setView] = useState(null),
    [orgReload, setOrgReload] = useState(0),
    [waiting, setWaiting] = useState(null),
    [cleanup, setCleanup] = useState(null),
    [rememberCleanup, setRememberCleanup] = useState(false),
    [savedChoice, setSavedChoice] = useState('ask'),
    [important, setImportant] = useState(false),
    [connected, setConnected] = useState(false);
  const id = view;
  // Each model's chat is busy only for its own job. Other models' jobs block
  // only the shared connection settings.
  const chats = [org?.id].filter(Boolean),
    ours = chat => !!chat && (chat === id || chats.includes(chat));
  const busy = ours(sendingId) || running.some(r => ours(r.id)),
    anyBusy = !!sendingId || running.length > 0;
  const cleanupRoot = useRef(null);
  useEffect(() => {
    const root = cleanupRoot.current;
    if (!root) return;
    window.dispatchEvent(new CustomEvent('mdlxl-detached-root', { detail: { root, add: true } }));
    return () => window.dispatchEvent(new CustomEvent('mdlxl-detached-root', { detail: { root, add: false } }));
  }, [cleanup, visUI]);
  const [dock, setDock] = useState(null),
    [width, setWidth] = useState(storedWidth),
    [palette, setPalette] = useState(false);
  const sketch = useSyncExternalStore(sketchStore.subscribe, sketchStore.get);
  const scroll = useRef(),
    files = useRef(),
    input = useRef(),
    pinned = useRef(true),
    rekeying = useRef(Promise.resolve()),
    activeId = useRef(id),
    streamed = useRef({ events: [], frame: 0, timer: 0 });
  activeId.current = id;
  // Events still waiting for the next frame are already in a transcript loaded from
  // disk, and belong to no fresh chat: replacing the thread drops them.
  function dropStreamed() {
    const stream = streamed.current;
    cancelAnimationFrame(stream.frame);
    clearTimeout(stream.timer);
    stream.frame = stream.timer = 0;
    stream.events.length = 0;
  }
  useEffect(() => {
    if (!window.desktop?.aiStatus) return;
    window.desktop
      .aiStatus()
      .then(value => {
        setSettings(value);
        setRunning(value.running || []);
        setExternal(value.enabled);
        setConnected(true);
      })
      .catch(reason => setError(reason.message))
      .finally(() => setStatusChecked(true));
    // Streamed events reach the thread at most once per display frame (or 100 ms when
    // the window is not drawing), so a reply that streams fast never keeps the console,
    // and its Stop button, too busy to answer a click.
    const stream = streamed.current;
    const flush = () => {
      cancelAnimationFrame(stream.frame);
      clearTimeout(stream.timer);
      stream.frame = stream.timer = 0;
      const events = stream.events.splice(0).filter(event => !event.id || event.id === activeId.current);
      if (events.length) setMessages(previous => events.reduce((list, event) => applyAiEvent(list, event), previous));
    };
    const unsubscribe = window.desktop.onAiEvent(event => {
      // Setting changes matter whichever chat is showing.
      if (event.type === 'editing-handbook') setSettings(previous => ({ ...previous, editingHandbook: event.enabled }));
      if (event.type === 'web-research') setSettings(previous => ({ ...previous, webResearch: event.enabled }));
      if (event.type === 'watch-ai') setSettings(previous => ({ ...previous, watchAi: event.enabled }));
      if (event.type === 'sd-brain') setSettings(previous => ({ ...previous, sdBrain: event.enabled }));
      if (event.type === 'organiser-reset') setOrgReload(n => n + 1);
      if (event.type === 'running') setRunning(event.running);
      if (event.id && event.id !== activeId.current) return;
      // A chat's events stream into its thread by the same rules main saves them
      // with: what the AI says, thinks and does, in the order it happens. An error
      // without a chat is about the app, not a reply, so it stays in the banner.
      if (event.id || event.type !== 'error') {
        stream.events.push(event);
        if (!stream.frame) {
          stream.frame = requestAnimationFrame(flush);
          stream.timer = setTimeout(flush, 100);
        }
      }
      if (event.type === 'art') setStatus(event.status === 'running' ? 'Planning the SD art direction' : 'Working on the model');
      if (event.type === 'compaction')
        setStatus(event.active ? 'Compacting context: summarizing the long chat to make room' : 'Working on the model');
      if (event.type === 'tool' || event.type === 'external')
        setStatus(activity[toolName(event.name)] || 'Using the editor');
      if (event.type === 'external-done' && !event.busy) setStatus('');
      if (event.type === 'tool-result')
        setStatus(
          event.error ? 'The AI is checking an editor error.' : activity[toolName(event.name)] || 'Working on the model',
        );
      if (event.type === 'notice' || event.type === 'auth') setStatus(event.text);
      if (event.type === 'error') {
        setError(event.text);
        if (event.authRequired) {
          setSignedIn(false);
          setSettingsOpen(true);
        }
      }
      if (event.type === 'done') setStatus('');
      if (event.type === 'awareness') setSettings(previous => ({ ...previous, awareness: event.enabled }));
      if (event.type === 'task') {
        setTask(event.task);
        if (event.task?.status === 'running') setStatus(phases[event.task.phase] || 'Working on the model');
      }
    });
    return () => {
      unsubscribe?.();
      dropStreamed();
    };
  }, []);
  useSyncExternalStore(bridge.subscribe, () => (open ? headerKey(bridge) : ''));
  // View AI work follows the AI only while the console is open with the switch on.
  useEffect(() => bridge.setWatching(open && !!settings.watchAi), [bridge, open, settings.watchAi]);
  const summaryNow = open ? bridge.summary() : null;
  const modelKey = summaryNow ? modelKeyOf(summaryNow.path, summaryNow.documentId) : null;
  // Right after a tab switch the console still holds the previous model's chat until
  // this model's chat loads; a prompt then must not reach the other model's job.
  const switching = !!org && org.modelKey !== modelKey;
  const attachmentChatId = org?.earlier.includes(view) ? view : org?.id;
  const draftKey = !switching ? attachmentChatId : null;
  const { prompt = '', images = [] } = drafts[draftKey] || {};
  // Async file reads and send replies keep the chat they started in, even after a tab switch.
  function setDraft(field, value) {
    if (!draftKey) return;
    setDrafts(previous => {
      const draft = previous[draftKey] || {};
      return { ...previous, [draftKey]: { ...draft, [field]: typeof value === 'function' ? value(draft[field] || []) : value } };
    });
  }
  const setPrompt = value => setDraft('prompt', value),
    setImages = value => setDraft('images', value);
  useLayoutEffect(() => {
    if (open && attachmentChatId && !switching) bridge.setChat(summaryNow.documentId, attachmentChatId);
  }, [bridge, open, attachmentChatId, switching, summaryNow?.documentId]);
  useEffect(() => {
    if (!open || !modelKey || !window.desktop?.aiOrganiser) return;
    let live = true;
    const name = summaryNow.name;
    rekeying.current
      .catch(() => {})
      .then(() => window.desktop.aiOrganiser({ modelKey, name }))
      .then(value => {
        if (!live) return;
        setOrg({ ...value, modelKey });
        setView(value.id);
      })
      .catch(reason => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [open, modelKey, orgReload]);
  useEffect(() => {
    if (!view || !window.desktop?.aiTranscript) return;
    let live = true;
    Promise.all([window.desktop.aiTranscript(view), window.desktop.aiTask(view)])
      .then(([transcript, info]) => {
        if (!live) return;
        pinned.current = true;
        dropStreamed();
        setMessages(transcript);
        setTask(info);
      })
      .catch(reason => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [view]);
  useEffect(() => {
    if (!settingsOpen || !org?.modelKey || !window.desktop?.aiSaveState) return;
    window.desktop.aiSaveState({ modelKey: org.modelKey }).then(value => {
      setSavedChoice(value.remember);
      setImportant(value.important === true);
    }, () => {});
  }, [settingsOpen, org?.modelKey]);
  // A screen-dependent step on another tab waits until you return.
  useEffect(() => {
    const changed = event => setWaiting(event.detail.waiting ? event.detail.document : null);
    window.addEventListener('mdlxl-ai-waiting', changed);
    return () => window.removeEventListener('mdlxl-ai-waiting', changed);
  }, []);
  // After saving a model the AI worked on, offer to tidy its chats.
  useEffect(() => {
    if (!window.desktop?.aiSaveState) return;
    const saved = event => {
      const { documentId, path, previousPath, name } = event.detail;
      const key = modelKeyOf(path, documentId),
        before = modelKeyOf(previousPath, documentId);
      // Moving the organiser to the new file name starts now, before the console reloads it.
      rekeying.current = before === key ? Promise.resolve() : window.desktop.aiRekey({ from: before, to: key, name });
      rekeying.current
        .then(() => window.desktop.aiSaveState({ modelKey: key }))
        .then(state => {
          if (!state.activity) return;
          if (state.remember === 'ask') {
            setRememberCleanup(false);
            setCleanup({ modelKey: key, name });
          } else return window.desktop.aiCleanup({ modelKey: key, mode: state.remember });
        })
        .catch(reason => setError(reason.message));
    };
    window.addEventListener('mdlxl-model-saved', saved);
    return () => window.removeEventListener('mdlxl-model-saved', saved);
  }, []);
  // Follow the stream unless the user scrolled up to read.
  useLayoutEffect(() => {
    if (scroll.current && pinned.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages, status]);
  useLayoutEffect(() => {
    if (open) setDock(document.querySelector('.classic-workspace') || document.body);
    sketchStore.setVisible(open && !visUI);
  }, [open, visUI]);
  useEffect(() => {
    const textarea = input.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 180) + 'px';
    textarea.style.overflowY = textarea.scrollHeight > 180 ? 'auto' : 'hidden';
  }, [prompt, open]);
  // Escape leaves a drawing tool before it clears the model selection.
  useEffect(() => {
    const cancel = event => {
      if (!sketchStore.get().tool || event.defaultPrevented) return;
      sketchStore.clearTool();
      event.preventDefault();
    };
    window.addEventListener('mdlxl-cancel-gesture', cancel);
    // Escape inside the console would otherwise press its Close button.
    window.addEventListener('mdlxl-escape-key', cancel);
    return () => {
      window.removeEventListener('mdlxl-cancel-gesture', cancel);
      window.removeEventListener('mdlxl-escape-key', cancel);
    };
  }, []);
  const summary = summaryNow;
  const references = open && !switching ? bridge.references() : [];
  const earlierView = !!org?.earlier.includes(view);
  const readOnly = earlierView;
  const provider = providerInfo(settings.provider),
    native = !!provider.native;
  const providerName = provider.label || 'AI';
  const strokes = summary ? sketch.strokes.filter(s => s.documentId === summary.documentId) : [];
  // Where a drawing lands: the open UV Wrapper, Movement's animation, or the model.
  const sketchSpace = SKETCH_SPACES[summary?.sketchSpace] ? summary.sketchSpace : 'model';
  const spaceTools = tools.filter(t => SKETCH_SPACES[sketchSpace].includes(t.id));
  const activeTool = spaceTools.find(t => t.id === sketch.tool);
  const colorTool = activeTool && COLORED_TOOLS.includes(sketch.tool) ? sketch.tool : null;
  // A tool the new place does not offer (Hold after leaving Movement) stops.
  useEffect(() => {
    if (open && sketch.tool && !SKETCH_SPACES[sketchSpace].includes(sketch.tool)) sketchStore.clearTool();
  }, [open, sketch.tool, sketchSpace]);
  async function saveSettings() {
    const value = await window.desktop.aiConfigure({ ...settings, apiKey });
    setSettings(value);
    setApiKey('');
    return value;
  }
  async function action(callback) {
    setError('');
    try {
      return await callback();
    } catch (reason) {
      setError(reason.message);
    }
  }
  async function changeProvider(provider) {
    setAuthBusy(true);
    setError('');
    try {
      setSettings(await window.desktop.aiStatus(provider));
      setModels([]);
      setApiKey('');
      setSignedIn(null);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setAuthBusy(false);
      setStatus('');
    }
  }
  // New chat: a fresh organiser for this model; the old one stays among the earlier chats.
  async function newChat() {
    if (busy || !org) return;
    try {
      const value = await window.desktop.aiNewOrganiser({ modelKey: org.modelKey, name: summary?.name });
      bridge.setChat(summary.documentId, value.id);
      if (activeId.current !== id) return;
      setOrg({ ...value, modelKey: org.modelKey });
      setView(value.id);
      dropStreamed();
      setMessages([]);
      setTask(null);
      setStatus('');
      setError('');
    } catch (reason) {
      setError(reason.message);
    }
  }
  async function chooseCleanup(mode) {
    const current = cleanup;
    setCleanup(null);
    try {
      await window.desktop.aiCleanup({ modelKey: current.modelKey, mode, remember: rememberCleanup });
    } catch (reason) {
      setError(reason.message);
    }
  }
  // Stop acts on the press itself and stops every job this chat shows as working.
  function stopJob() {
    setStatus('Stopping…');
    for (const chat of new Set([sendingId, ...running.map(job => job.id)]))
      if (ours(chat)) window.desktop.aiCancel(chat)?.catch?.(() => {});
  }
  // While the AI works, a message steers the running task instead of starting a new one.
  async function steer() {
    const text = prompt.trim();
    if (!text) return;
    setError('');
    try {
      const result = await window.desktop.aiSteer({ id, text, annotations: bridge.annotations() });
      if (result.stopped) {
        setPrompt('');
        stopJob();
      } else if (result.queued) setPrompt('');
      else setStatus('The AI is busy with another chat. Send this when it finishes.');
    } catch (reason) {
      setError(reason.message);
    }
  }
  async function send(resumeTask = false) {
    const resume = resumeTask === true;
    if (switching || !id) return;
    if (!resume && busy) return steer();
    if ((!resume && !prompt.trim()) || busy || authBusy) return;
    if (native && signedIn === false) {
      // Claude Code signs in in the user's own terminal; MDLxL only checks.
      await authenticate(provider.ownSignIn ? 'status' : 'login');
      return;
    }
    const text = prompt,
      attached = images,
      context = bridge.startEmbeddedJob(resume || acceptsDelivery(text));
    let sending = id;
    // Drafts follow the model's current chat across asynchronous sends.
    let draftOwner = draftKey;
    const updateSendingDraft = patch => {
      const key = draftOwner;
      setDrafts(previous => ({ ...previous, [key]: { ...previous[key], ...patch } }));
    };
    setSendingId(sending);
    setError('');
    setStatus('Connecting…');
    pinned.current = true;
    try {
      await saveSettings();
      if (org) {
        const fresh = await window.desktop.aiOrganiser({ modelKey: org.modelKey, name: summary.name });
        if (fresh.id !== sending) {
          const previousId = sending;
          sending = fresh.id;
          if (draftOwner === previousId) draftOwner = sending;
          bridge.rebindChat(context.documentId, previousId, sending);
          setDrafts(previous => {
            const next = { ...previous, [sending]: { ...previous[sending], ...previous[previousId] } };
            delete next[previousId];
            return next;
          });
          setSendingId(current => current === previousId ? fresh.id : current);
          Object.assign(context, bridge.context(context.target, fresh.id));
          if (activeId.current === id) {
            activeId.current = sending;
            setOrg({ ...fresh, modelKey: org.modelKey }); setView(sending); dropStreamed(); setMessages([]);
          }
        }
      }
      if (!resume) {
        updateSendingDraft({ prompt: '', images: [] });
      }
      if (activeId.current === sending) setMessages(previous => [
        ...previous,
        {
          role: 'user',
          text: resume ? 'Resume task' : text,
          document: context.name,
          selection: context.selection,
          drawings: context.annotations?.strokes.length || 0,
        },
        { role: 'assistant', text: '', parts: [] },
      ]);
      const result = await window.desktop.aiSend({
        id: sending,
        text,
        images: attached.map(image => image.data),
        context,
        resume,
      });
      // Main checks the account once per session; a reply means it is signed in.
      if (native && result.ok) setSignedIn(true);
      if (result.authRequired) {
        setSignedIn(false);
        setSettingsOpen(true);
        if (!resume) {
          updateSendingDraft({ prompt: text, images: attached });
        }
        const transcript = await window.desktop.aiTranscript(sending);
        if (activeId.current === sending) {
          dropStreamed();
          setMessages(transcript);
        }
      }
    } catch (reason) {
      if (activeId.current === sending) setError(reason.message);
    } finally {
      bridge.releaseEmbeddedJob(context.target);
      setSendingId(current => (current === id || current === sending ? null : current));
      if (activeId.current === sending) setStatus('');
    }
  }
  async function authenticate(authAction) {
    setAuthBusy(true);
    setError('');
    try {
      await saveSettings();
      const result = await window.desktop.aiAuth(authAction);
      setSignedIn(!!result.loggedIn);
      setStatus('');
      if (!result.loggedIn) setSettingsOpen(true);
      else if (native && !models.length) { setModels(await window.desktop.aiModels()); setSettings(await window.desktop.aiStatus()); }
    } catch (reason) {
      setError(reason.message);
      setSettingsOpen(true);
    } finally {
      setAuthBusy(false);
      setStatus('');
    }
  }
  function toggleOpen() {
    setOpen(!open);
    if (!open && !anyBusy && !authBusy && native && window.desktop?.aiAuth) authenticate('status');
  }
  // A click on the stand-in button while this console was still loading opens it now.
  // It waits for the saved connection, as the console had always loaded it before a click.
  const [statusChecked, setStatusChecked] = useState(() => !window.desktop?.aiStatus);
  useEffect(() => {
    if (!openRequested || !statusChecked) return;
    onOpenRequestHandled?.();
    if (!open) toggleOpen();
  }, [openRequested, statusChecked]);
  // An API key connection lists its models as soon as a key is saved, the
  // way a signed-in Codex or Claude Code does, so the Model box is a dropdown.
  const listedKey = useRef('');
  useEffect(() => {
    const keyed = settingsOpen && !native && settings.hasKey && !models.length && !anyBusy && !authBusy && window.desktop?.aiModels;
    if (!keyed || listedKey.current === settings.provider) return;
    listedKey.current = settings.provider;
    loadModels(true);
  }, [settingsOpen, settings.provider, settings.hasKey, native]);
  async function loadModels(quiet) {
    setAuthBusy(true);
    setError('');
    try {
      if (quiet !== true) await saveSettings();
      setModels(await window.desktop.aiModels());
      setSettings(await window.desktop.aiStatus());
      if (quiet !== true) setStatus('Available models loaded.');
    } catch (reason) {
      setError(reason.message);
    } finally {
      setAuthBusy(false);
    }
  }
  async function attach(list) {
    if (!draftKey || switching || readOnly) return;
    const scope = bridge.referenceScope();
    for (const file of list) {
      if (/\.(mdl|mdx)$/i.test(file.name)) {
        await bridge.host().addReference({
          name: file.name,
          path: window.desktop?.droppedPath(file) || null,
          bytes: new Uint8Array(await file.arrayBuffer()),
        }, scope);
        setStatus('Reference model added.');
      } else if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        if (file.size > 9 * 1024 * 1024) throw Error('Each image must be under 9 MB.');
        const data = await readImage(file);
        setImages(previous => {
          if (previous.length >= 4) return previous;
          return [...previous, { name: file.name, data }];
        });
      } else throw Error('Choose MDL, MDX, PNG, JPEG or WebP files.');
    }
  }
  // Drawing happens in the modeling view, where the model holds still.
  async function chooseTool(tool) {
    setPalette(false);
    if (sketch.tool !== tool && sketchSpace === 'model' && summary?.mode !== 'vertices') await action(() => bridge.host().view({ mode: 'vertices' }));
    sketchStore.setTool(tool);
  }
  function resizeStart(event) {
    if (event.button !== 0) return;
    const startX = event.clientX,
      startWidth = width,
      handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    // A drag records the pointer; the width (and the console re-render) updates once per frame.
    let pointerX = startX;
    const frame = createFrameCoalescer(() =>
      setWidth(Math.round(Math.max(300, Math.min(window.innerWidth * 0.6, startWidth + pointerX - startX)))),
    );
    const move = moveEvent => {
      pointerX = moveEvent.clientX;
      frame.schedule();
    };
    const end = () => {
      frame.flush();
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setWidth(value => {
        try {
          localStorage.setItem(DOCK_WIDTH, String(value));
        } catch {}
        return value;
      });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    event.preventDefault();
  }
  const live = busy && messages.at(-1)?.role === 'assistant';
  const selected = summary ? summary.vertices + summary.nodes : 0;
  return (
    <>
      <button
        type="button"
        className="classic-tool ai-open ai-tool"
        data-hotkey="ai:open" data-hotkey-badges="false"
        aria-label="AI assistant"
        title="AI console: ask an AI to edit your model."
        aria-pressed={open}
        onClick={toggleOpen}
      >
        <img src="./classic/btn-metamorphosis.png" alt="" draggable={false} />
        <span className="module-icon-badge" aria-hidden="true">
          AI{anyBusy ? '·' : ''}
        </span>
      </button>
      {open &&
        dock &&
        createPortal(
          <section
            className="ai-assistant ai-console"
            data-hotkey-prefix="ai" data-hotkey-scope="ai" data-hotkey-window="" data-hotkey-category="AI console" data-hotkey-badges="false"
            tabIndex={-1}
            role="complementary"
            aria-label="AI assistant"
            style={{ '--ai-width': width + 'px' }}
          >
            <div
              className="ai-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize AI console"
              title="Drag to resize."
              onPointerDown={resizeStart}
            />
            <header className="ai-heading">
              {/* Only the connected AI's name; "AI" until the connection has loaded. */}
              <button
                type="button"
                className="ai-provider-name"
                data-hotkey="provider-settings" data-hotkey-label="Change provider"
                title="The connected AI. Click to change."
                onClick={() => setSettingsOpen(value => !value)}
              >
                <span translate="no">{connected ? providerName : 'AI'}</span>
              </button>
              <select
                        className="ai-model ai-header-model"
                        aria-label="Chat model" data-hotkey="chat-model"
                        title="The model for new requests."
                        value={settings.model || ''}
                        disabled={authBusy}
                        onChange={event => action(async () => setSettings(await window.desktop.aiModel(event.target.value)))}
                      >
                        <option value="">Default model</option>
                        {settings.model && !models.some(model => model.id === settings.model) && (
                          <option value={settings.model} translate="no">
                            {settings.model}
                          </option>
                        )}
                        {models.map(model => (
                          <option key={model.id} value={model.id} translate="no">
                            {model.name}
                          </option>
                        ))}
                      </select>
              {/* A running task keeps the setting it started with; this applies from the next one. */}
              {settings.sdBrainAvailable && (
                <button
                  type="button"
                  role="switch"
                  className="ai-icon-button ai-switch"
                  aria-label="SD Brain" data-hotkey="sd-brain"
                  aria-checked={!!settings.sdBrain}
                  title={SD_BRAIN_TIP}
                  onClick={() => action(async () => setSettings(await window.desktop.aiSdBrain(!settings.sdBrain)))}
                >
                  <Brain size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                role="switch"
                className="ai-icon-button ai-switch"
                aria-label="Editing handbook" data-hotkey="handbook" data-hotkey-label="WC3 editing handbook"
                aria-checked={!!settings.editingHandbook}
                title={HANDBOOK_TIP}
                onClick={() => action(async () => setSettings(await window.desktop.aiEditingHandbook(!settings.editingHandbook)))}
              >
                <BookOpen size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                role="switch"
                className="ai-icon-button ai-switch"
                aria-label="Web research" data-hotkey="web-research"
                aria-checked={!!settings.webResearch}
                title={WEB_TIP}
                onClick={() => action(async () => setSettings(await window.desktop.aiWebResearch(!settings.webResearch)))}
              >
                <Globe size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                role="switch"
                className="ai-icon-button ai-switch"
                aria-label="View AI work" data-hotkey="watch"
                aria-checked={!!settings.watchAi}
                title={WATCH_TIP}
                onClick={() => action(async () => setSettings(await window.desktop.aiWatchAi(!settings.watchAi)))}
              >
                <ScanEye size={15} aria-hidden="true" />
              </button>
              <span className="ai-heading-gap" />
              <button
                type="button"
                className="ai-icon-button"
                aria-label="New chat" data-hotkey="new-chat"
                title="Start a new chat for this model."
                disabled={busy || authBusy}
                onClick={newChat}
              >
                <SquarePen size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ai-icon-button"
                aria-label="Connection settings" data-hotkey="connection"
                title="AI settings"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen(value => !value)}
              >
                <Settings2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ai-icon-button"
                aria-label="Close AI assistant" data-hotkey="close"
                title="Close the AI console."
                onClick={() => setOpen(false)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </header>
            {!window.desktop?.aiSend ? (
              <p className="ai-empty">The AI connection is available in the desktop app.</p>
            ) : (
              <>
                {org && org.earlier.length > 0 && (
                  <nav className="ai-chats" aria-label="AI chats for this model">
                    <select aria-label="Earlier chat" data-hotkey="earlier-chat" title="Earlier chats of this model are read only."
                      value={earlierView ? view : org.id} onChange={event => setView(event.target.value)}>
                      <option value={org.id}>Current chat</option>
                      {org.earlier.map((earlier, index) => <option key={earlier} value={earlier}>{`Earlier chat ${index + 1}`}</option>)}
                    </select>
                  </nav>
                )}
                {settingsOpen && (
                  <div className="ai-connection">
                    {org && (
                      <label title="What happens to this model's AI chats when you save.">
                        After saving
                        <select
                          aria-label="After saving" data-hotkey="after-saving"
                          value={savedChoice}
                          onChange={event =>
                            action(async () => {
                              const value = await window.desktop.aiRememberCleanup({ modelKey: org.modelKey, remember: event.target.value });
                              setSavedChoice(value.remember);
                            })
                          }
                        >
                          <option value="ask">Ask me</option>
                          <option value="keep">Keep everything</option>
                          <option value="summary">Keep a summary</option>
                          <option value="wipe">Wipe it all</option>
                        </select>
                      </label>
                    )}
                    {org && (
                      <label title="Keep this model's AI chats. Automatic cleanup never removes them.">
                        <input
                          data-hotkey="important-model" data-hotkey-label="Important model" type="checkbox" checked={important}
                          onChange={event =>
                            action(async () => setImportant((await window.desktop.aiImportant({ modelKey: org.modelKey, important: event.target.checked })).important))
                          }
                        />
                        Important model
                      </label>
                    )}
                    <AiConnectionSettings
                      settings={settings} setSettings={setSettings} authBusy={authBusy} anyBusy={anyBusy}
                      models={models} providers={PROVIDERS} saveSettings={saveSettings}
                      authenticate={authenticate} loadModels={loadModels}
                      apiKey={apiKey} setApiKey={setApiKey} signedIn={signedIn}
                      changeProvider={changeProvider} action={action} setStatus={setStatus}
                    />
                    <details>
                      <summary title="Let other AI apps use MDLxL's editor tools." data-hotkey="external:expand" data-hotkey-label="Connect another AI">
                        Connect another AI
                      </summary>
                      <p>Connect any local AI client that supports MCP to the same editor tools.</p>
                      <div className="ai-row">
                        <button
                          title="Turn the connection for other AI apps on or off." data-hotkey="external" data-hotkey-label="Enable connection"
                          onClick={() =>
                            action(async () => {
                              const value = await window.desktop.aiEnable(!external);
                              setExternal(value.enabled);
                            })
                          }
                        >
                          {external ? 'Disable connection' : 'Enable connection'}
                        </button>
                        <button
                          disabled={!external}
                          title="Copy the connection settings." data-hotkey="copy-connection" data-hotkey-label="Copy connection JSON"
                          onClick={() =>
                            action(async () => {
                              await navigator.clipboard.writeText(
                                JSON.stringify(await window.desktop.aiConfig(), null, 2),
                              );
                              setStatus('MCP connection copied.');
                            })
                          }
                        >
                          Copy connection JSON
                        </button>
                      </div>
                    </details>
                  </div>
                )}
                <div
                  className="ai-messages"
                  ref={scroll}
                  role="log"
                  aria-live="polite"
                  onScroll={event => {
                    const element = event.currentTarget;
                    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
                  }}
                >
                  {messages.length ? (
                    <div className="ai-thread">
                      {messages.map((message, index) => (
                        <article key={index} className={'ai-message ai-role-' + message.role}>
                          {message.role === 'assistant' ? (
                            <AssistantMessage
                              onFlash={geoset => bridge.flashGeoset(geoset)}
                              message={message}
                              live={live && index === messages.length - 1}
                            />
                          ) : (
                            <>
                              <div className="ai-user-text" translate="no">
                                {message.text}
                              </div>
                              {(message.steer || message.drawings > 0) && (
                                <span className="ai-message-note">
                                  {message.steer
                                    ? 'Sent while the AI was working'
                                    : `${message.drawings} drawing${message.drawings === 1 ? '' : 's'} attached`}
                                </span>
                              )}
                            </>
                          )}
                          {message.error && (
                            <p className="ai-message-error" role="alert">
                              {message.error}
                            </p>
                          )}
                        </article>
                      ))}
                      {status && (
                        <div className="ai-status" role="status">
                          {status}
                        </div>
                      )}
                      {summary && bridge.forkedDraft(summary.documentId) && (
                        <div className="ai-watch-fork" role="group" aria-label="AI private copy">
                          <span>You changed the model, so the AI works on a private copy.</span>
                          <button type="button" title="Open the AI's copy as its own model tab and watch the work there." onClick={() => bridge.openForkedDraft(summary.documentId)}>Open as new model</button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="ai-empty">
                      <h3>What should we work on?</h3>
                      <p>
                        Select vertices or bones, or draw on the model with the Marker or Pen, then describe the change.
                        You can also ask how to use a tool, attach reference models or images.
                      </p>
                      {status && (
                        <div className="ai-status" role="status">
                          {status}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {waiting && (
                  <div className="ai-account ai-paused" role="status">
                    <Pause size={12} aria-hidden="true" />
                    {`Paused until you return to ${waiting}`}
                  </div>
                )}
                {native && signedIn !== null && !signedIn && (
                  <div className="ai-account" role="status">
                    {provider.ownSignIn
                      ? 'Sign in to ' + provider.label + ' in your own terminal with: ' + (provider.signInHint || 'claude auth login') + '. Then press Check sign-in. Your prompt has been kept.'
                      : 'Sign in to connect your AI. Your prompt has been kept.'}
                  </div>
                )}
                {native && signedIn && (
                  <div className="ai-account ai-connected" role="status" hidden={messages.length > 0}>
                    Signed in.
                  </div>
                )}
                {error && (
                  <div className="ai-error" role="alert">
                    {error}
                    <button type="button" className="ai-icon-button" aria-label="Dismiss" data-hotkey="dismiss" title="Hide." onClick={() => setError('')}>
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                )}
                {task?.canResume && !busy && (
                  <div className="ai-resume">
                    <span>Task paused. Applied edits are kept.</span>
                    <button
                      disabled={authBusy}
                      title="Continue the stopped task." data-hotkey="resume" data-hotkey-label="Resume task"
                      onClick={() => send(true)}
                    >
                      Resume task
                    </button>
                  </div>
                )}
                <div className="ai-composer">
                  {(summary || images.length > 0 || strokes.length > 0 || references.length > 0) && (
                    <div className="ai-chips">
                      {summary && (
                        <span
                          className="ai-chip"
                          title="What the AI will work on."
                          translate="no"
                        >
                          {summary.name}
                          {selected > 0 && (
                            <span className="ai-chip-muted">
                              {' · '}
                              {`${summary.vertices} vertices · ${summary.nodes} nodes`}
                            </span>
                          )}
                          {summary.sequenceName != null && (
                            <span className="ai-chip-muted">
                              {` · ${summary.sequenceName} @ `}
                              <FrameLabel bridge={bridge} />
                            </span>
                          )}
                          {summary.reference && (
                            <button
                              type="button"
                              aria-label={`Remove reference ${summary.name}`} data-hotkey="reference-current" data-hotkey-label="Remove current reference"
                              title="Remove this reference model from the chat."
                              onClick={() => bridge.host().removeReference(summary.documentId)}
                            >
                              <X size={12} aria-hidden="true" />
                            </button>
                          )}
                        </span>
                      )}
                      {references.map((reference, index) => (
                        <span key={reference.id} className="ai-chip" title="A reference model you attached." translate="no">
                          {reference.name}
                          <button
                            type="button"
                            aria-label={`Remove reference ${reference.name}`} data-hotkey={`reference:${index}`} data-hotkey-label={`Remove reference ${index + 1}`}
                            title="Remove this reference model from the chat."
                            onClick={() => bridge.host().removeReference(reference.id)}
                          >
                            <X size={12} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      {strokes.length > 0 && (
                        <span className="ai-chip" title="Your notes on the model.">
                          {`${strokes.length} drawing${strokes.length === 1 ? '' : 's'}`}
                          <button
                            type="button"
                            aria-label="Undo last drawing" data-hotkey="undo-drawing"
                            title="Undo last drawing"
                            onClick={() => sketchStore.undo(summary.documentId)}
                          >
                            <Undo2 size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Clear drawings" data-hotkey="clear-drawings"
                            title="Remove all notes."
                            onClick={() => sketchStore.clear(summary.documentId)}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </span>
                      )}
                      {images.map((image, index) => (
                        <button
                          key={index}
                          type="button"
                          className="ai-chip ai-image-chip" data-hotkey={`picture:${index}`} data-hotkey-label={`Remove picture ${index + 1}`}
                          title="Remove picture."
                          onClick={() => setImages(previous => previous.filter((_, i) => i !== index))}
                        >
                          <img src={image.data} alt={image.name} />
                          <X size={11} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={input}
                    rows={1}
                    disabled={readOnly || !draftKey}
                    aria-label="AI prompt" data-hotkey="prompt"
                    placeholder={
                      !draftKey
                        ? 'Loading chat…'
                        : readOnly
                        ? 'An earlier chat, read only. Use the current chat to continue.'
                        : busy
                          ? 'Steer the AI while it works…'
                          : 'Ask the AI to change your model…'
                    }
                    value={prompt}
                    onChange={event => setPrompt(event.target.value)}
                    onPaste={event => {
                      // Word and web pages put a picture of copied text beside the text: paste the text.
                      const pasted = event.clipboardData.getData('text/plain') ? [] : [...event.clipboardData.files];
                      if (pasted.length) {
                        event.preventDefault();
                        action(() => attach(pasted));
                      }
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        send();
                      }
                    }}
                  />
                  <footer>
                    <button
                      type="button"
                      className="ai-tool"
                      aria-label="Attach" data-hotkey="attach"
                      disabled={readOnly || !draftKey || busy || authBusy}
                      title="Attach a model or picture."
                      onClick={() => files.current.click()}
                    >
                      <Paperclip size={15} aria-hidden="true" />
                    </button>
                    <span className="ai-divider" aria-hidden="true" />
                    <div className="ai-tools" role="group" aria-label="Drawing tools">
                      {spaceTools.map(({ id: toolId, label, Icon, tip }) => (
                        <button
                          key={toolId}
                          type="button"
                          className="ai-tool"
                          aria-label={label} data-hotkey={`tool:${toolId}`}
                          aria-pressed={sketch.tool === toolId}
                          title={tip[sketchSpace]}
                          disabled={toolId === 'eraser' && !strokes.length && sketch.tool !== 'eraser'}
                          onClick={() => chooseTool(toolId)}
                        >
                          <Icon size={15} aria-hidden="true" />
                        </button>
                      ))}
                      {colorTool && (
                        <span className="ai-palette">
                          <button
                            type="button"
                            className="ai-swatch"
                            aria-label={'Color: ' + sketch.color[colorTool]} data-hotkey="color" data-hotkey-label="Color"
                            title="Colour of this tool."
                            aria-expanded={palette}
                            style={{ '--swatch': sketchStore.colorOf(colorTool) }}
                            onClick={() => setPalette(!palette)}
                          />
                          {palette && (
                            <span className="ai-palette-menu" role="menu">
                              {SKETCH_COLORS.map(color => (
                                <button
                                  key={color.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={sketch.color[colorTool] === color.id}
                                  aria-label={color.id} data-hotkey={`color:${color.id}`}
                                  title={color.id}
                                  className="ai-swatch"
                                  style={{ '--swatch': color.value }}
                                  onClick={() => {
                                    sketchStore.setColor(colorTool, color.id);
                                    setPalette(false);
                                  }}
                                />
                              ))}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                    <input
                      ref={files}
                      type="file"
                      disabled={readOnly || !draftKey || busy || authBusy}
                      hidden
                      multiple
                      accept=".mdl,.mdx,.png,.jpg,.jpeg,.webp"
                      onChange={event => {
                        const selectedFiles = [...event.target.files];
                        event.target.value = '';
                        action(() => attach(selectedFiles));
                      }}
                    />
                    <span className="ai-footer-end">

                      <span className="ai-awareness">
                        <button
                          type="button"
                          role="switch"
                          className="ai-tool"
                          aria-label="Continuous awareness" data-hotkey="awareness"
                          aria-checked={!!settings.awareness}
                          title="Continuous awareness: the AI sees what you do while it works. Fills its memory faster."
                          disabled={awarenessBusy}
                          onClick={async () => {
                            const enabled = !settings.awareness;
                            setAwarenessBusy(true);
                            setSettings(previous => ({ ...previous, awareness: enabled }));
                            setError('');
                            try {
                              await window.desktop.aiAwareness(enabled);
                            } catch (reason) {
                              setSettings(previous => ({ ...previous, awareness: !enabled }));
                              setError(reason.message);
                            } finally {
                              setAwarenessBusy(false);
                            }
                          }}
                        >
                          {settings.awareness ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
                        </button>
                        {task?.status === 'complete' && !busy && (
                          <span className="ai-task-state">{task.phase === 'verified' ? 'Result verified' : 'Task complete'}</span>
                        )}
                      </span>
                      {busy && (
                        <button type="button" className="ai-stop" title="Stop the AI." data-hotkey="stop" data-hotkey-label="Stop"
                          onPointerDown={event => { if (event.button === 0) stopJob(); }}
                          onClick={event => { if (!event.detail) stopJob(); }}>
                          <Square size={11} aria-hidden="true" />
                          <span className="sr-only">Stop</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ai-primary ai-send" data-hotkey="send" data-hotkey-label="Send"
                        aria-label={native && signedIn === false ? 'Sign in to send' : busy ? 'Steer' : 'Send'}
                        title={busy ? 'Send to the AI while it works.' : 'Send (Enter).'}
                        disabled={!prompt.trim() || authBusy || switching}
                        onClick={() => send()}
                      >
                        {native && signedIn === false ? <LogIn size={15} aria-hidden="true" /> : <ArrowUp size={15} aria-hidden="true" />}
                      </button>
                    </span>
                  </footer>
                  {activeTool && (
                    <div className="ai-tool-hint" role="status">
                      {toolHint(activeTool.id, sketchSpace)}{' '}
                      {modifierSentence('{0}+drag rotates the camera · Esc or click the tool again to stop.', 'view.orbit', preferences) || 'Esc or click the tool again to stop.'}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>,
          dock,
        )}
      {cleanup && !visUI &&
        createPortal(
          <div ref={cleanupRoot} className="ai-cleanup-shade">
            <section className="ai-cleanup" role="dialog" aria-modal="true" aria-label="Tidy up AI chats" data-hotkey-prefix="ai-cleanup" data-hotkey-scope="ai-cleanup" data-hotkey-badges="false">
              <header>
                <strong>{`Tidy up the AI chats for ${cleanup.name}?`}</strong>
                <button type="button" aria-label="Decide later" data-hotkey="close" title="Decide later." onClick={() => setCleanup(null)}>
                  <X size={14} aria-hidden="true" />
                </button>
              </header>
              <p>The AI worked on this model since it was last saved. Its chats and screenshots take space and slow long sessions down.</p>
              <div className="ai-cleanup-choices">
                {CLEANUP_CHOICES.map(([mode, label, tip]) => (
                  <button
                    key={mode}
                    data-hotkey={mode} data-hotkey-label={label}
                    type="button"
                    className={mode === 'summary' ? 'ai-primary' : ''}
                    title={tip}
                    disabled={busy && mode !== 'keep'}
                    onClick={() => chooseCleanup(mode)}
                  >
                    <b>{label}</b>
                    <span>{tip}</span>
                  </button>
                ))}
              </div>
              {busy && <p className="ai-cleanup-note">Cleaning up is available once the AI finishes its current job.</p>}
              <label title="Use this choice every time for this model.">
                <input data-hotkey="remember" data-hotkey-label="Remember for this model" type="checkbox" checked={rememberCleanup} onChange={event => setRememberCleanup(event.target.checked)} />
                Remember for this model
              </label>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
// The editor re-renders ~30 times a second during playback; the console only
// redraws when its own state or headerKey changes.
export default React.memo(AiAssistant);

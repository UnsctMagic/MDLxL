import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { loadLanguage } from '../src/localization.js';
import './styles.css';
import { installAlertPing } from './alert-ping.js';
import { installButtonDone } from './button-done.js';
import { installMacKeys } from './mac-keys.js';
class EditorBoundary extends React.Component{
  state={error:null};
  static getDerivedStateFromError(error){return {error};}
  render(){if(this.state.error)return <div className="classic-modal mdlxl-overlay"><div className="classic-modal-window mdlxl-window"><header>MDLxL</header><div className="classic-modal-body"><p>The interface could not finish drawing.</p><p>{String(this.state.error.message||this.state.error)}</p><p>The last disk recovery copy can be restored after reloading.</p></div><footer><button onClick={()=>location.reload()}>Reload editor</button></footer></div></div>;return this.props.children;}
}
installMacKeys();
installAlertPing();
installButtonDone();
// Only the saved language's catalog loads, before the first paint (the same first-paint cache usePreferences reads).
let firstLanguage = 'en';
try { firstLanguage = JSON.parse(localStorage.getItem('mdlvis-preferences') || '{}').language || 'en'; } catch {}
loadLanguage(firstLanguage).catch(error => console.warn('Language: ' + error.message))
  .finally(() => createRoot(document.getElementById('root')).render(<EditorBoundary><App/></EditorBoundary>));

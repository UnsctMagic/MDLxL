// One reviewed catalog per language: English source text -> translation.
// Key order is meaningful: equal-weight {0} templates are tried in this order.
// Each catalog loads on demand (loadLanguage), so a start reads only the language in use, not all five.
const CATALOGS = {
  ru: () => import('./locales/ru.json', { with: { type: 'json' } }),
  es: () => import('./locales/es.json', { with: { type: 'json' } }),
  zh: () => import('./locales/zh.json', { with: { type: 'json' } }),
  fr: () => import('./locales/fr.json', { with: { type: 'json' } }),
  de: () => import('./locales/de.json', { with: { type: 'json' } }),
};
export const LANGUAGES = Object.freeze([
  Object.freeze({ id: 'en', label: 'English', nativeLabel: 'English' }),
  Object.freeze({ id: 'ru', label: 'Russian', nativeLabel: 'Русский' }),
  Object.freeze({ id: 'es', label: 'Spanish', nativeLabel: 'Español' }),
  Object.freeze({ id: 'zh', label: 'Chinese', nativeLabel: '中文' }),
  Object.freeze({ id: 'fr', label: 'French', nativeLabel: 'Français' }),
  Object.freeze({ id: 'de', label: 'German', nativeLabel: 'Deutsch' }),
  Object.freeze({ id: 'mordor', label: 'The Language of Mordor', nativeLabel: 'The Language of Mordor' }),
]);
// Tolkien published only a small Black Speech corpus. Mordor mode is therefore
// deliberately a non-semantic Black Speech cipher for interface prose: it
// keeps the joke consistently unreadable without falsely presenting invented
// sentences as canonical Tolkien text.
const blackSpeechWords = Object.freeze(['ash', 'nazg', 'durb', 'atulûk', 'gimb', 'krimp', 'burzum', 'ishi', 'agh', 'ghâsh', 'snaga', 'uruk', 'lugbúrz', 'nazgûl']);
// Keep recognizable formats, axes, shortcuts, and file paths useful in joke mode.
const blackSpeechLiterals = new Set(['MDLxL','MDLVis','MdlVis','Warcraft','III','RGB','UV','XYZ','XYZW','XY','XZ','ZX','YZ','DPI','MDL','MDX','BLP','DDS','DXT','PNG','JPG','JPEG','GIF','WebP','BMP','CASC','MPQ','JSON','API','UTF','Ctrl','Alt','Shift','Win','Enter','Escape','Delete','Backspace','Tab','Space','Page','Up','Down','Home','End','MB','MiB','KB','KiB','ID','IDs','GPU','FPS','ms','px']);
function blackSpeechCipher(text) {
  if (/^[A-Za-z]:[\\/]/.test(text)) return text;
  return text.replace(/(?:[\w.-]+[\\/])+[\w.-]+|\b[\w-]+\.(?:mdl|mdx|blp|dds|png|jpe?g|gif|webp|bmp|json|zip|txt|wav|mp3|w3x|w3m)\b|[A-Za-z]{2,}/gi, word => {
    if (/[\\/.]/.test(word) || blackSpeechLiterals.has(word)) return word;
    let hash = 0;
    for (const letter of word.toLowerCase()) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
    return blackSpeechWords[hash % blackSpeechWords.length];
  });
}
// Mordor ciphers every translated source: Russian order first, then Spanish-only keys.
const mordorDictionary = (ru, es) => Object.freeze({ ...Object.fromEntries(Object.keys({ ...ru, ...es }).map(key => [key, blackSpeechCipher(key)])), 'Image/Video': blackSpeechCipher('Image') + '/' + blackSpeechCipher('Video') });
// Loaded catalogs; a language without one translates nothing (shows English) until loadLanguage finishes.
const dictionaries = {}, loading = {};
async function loadCatalog(id) {
  if (!dictionaries[id]) dictionaries[id] = Object.freeze({ ...(await CATALOGS[id]()).default });
  return dictionaries[id];
}
/** Load a language's catalog (Mordor needs Russian and Spanish). Safe to call again; English needs nothing. */
export function loadLanguage(id) {
  if (id === 'en' || !isLanguage(id) || dictionaries[id]) return Promise.resolve();
  return loading[id] ||= (id === 'mordor'
    ? Promise.all([loadCatalog('ru'), loadCatalog('es')]).then(([ru, es]) => { dictionaries.mordor = mordorDictionary(ru, es); })
    : loadCatalog(id).then(() => {})).finally(() => { delete loading[id]; });
}
/** True when `id` translates now (English always does). */
export function languageReady(id) { return id === 'en' || !!dictionaries[id]; }
/** The loaded catalog of `id` (for tests and checks), after loadLanguage. */
export function catalog(id) { return dictionaries[id] || null; }
let language = 'en';
export function isLanguage(value) { return LANGUAGES.some(item => item.id === value); }
export function setLanguage(value) { language = isLanguage(value) ? value : 'en'; }
export function getLanguage() { return language; }
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patternCache = new Map();
function patternsFor(locale) {
  if (patternCache.has(locale)) return patternCache.get(locale);
  const patterns = Object.entries(dictionaries[locale] || {}).filter(([key]) => /\{\d+\}/.test(key)).map(([key,value]) => {
  const parts=key.split(/(\{\d+\})/), ids=[];
  const source=parts.map(part=>/^\{\d+\}$/.test(part)?(ids.push(part),'(.*?)'):escape(part)).join('');
  return { regex:new RegExp('^'+source+'$'), value, ids, weight:key.replace(/\{\d+\}/g,'').length };
  }).filter(p=>p.weight>2).sort((a,b)=>b.weight-a.weight);
  patternCache.set(locale, patterns); return patterns;
}

/** Translate presentation text only; model fields and file bytes never pass here. */
export function translate(text, locale = language, depth = 0) {
  // "context\u0004Text" (the gettext convention) separates words that read the
  // same in English but differ elsewhere, e.g. "navigation\u0004Back" (go back)
  // versus the camera's "Back" (rear view). Without its own entry it reads as Text.
  if (typeof text === 'string' && text.includes('\u0004')) { const own = locale !== 'en' && dictionaries[locale]?.[text]; return own || translate(text.slice(text.indexOf('\u0004') + 1), locale, depth); }
  if (locale === 'en' || !dictionaries[locale] || typeof text !== 'string' || !/[a-z]/i.test(text)) return text;
  // The dictionaries never change, so a text translates the same every time. Remember results: a miss
  // tries every template, and the whole screen passes through here on each redraw.
  if (depth === 0) {
    const results = resultCache.get(locale) || resultCache.set(locale, new Map()).get(locale);
    let result = results.get(text);
    if (result === undefined) {
      if (results.size >= RESULT_CACHE_LIMIT) results.clear();
      results.set(text, result = translateUncached(text, locale, 0));
    }
    return result;
  }
  return translateUncached(text, locale, depth);
}
const RESULT_CACHE_LIMIT = 20000, resultCache = new Map();
function translateUncached(text, locale, depth) {
  const trimmed=text.trim(), before=text.slice(0,text.indexOf(trimmed)), after=text.slice(text.indexOf(trimmed)+trimmed.length);
  let translated=dictionaries[locale][trimmed];
  // A complete reviewed label beats a generic template such as "Material {0}".
  // Keep the community Chinese lookup behavior exactly as supplied.
  if (translated === undefined && (locale === 'ru' || locale === 'es' || locale === 'fr' || locale === 'de')) {
    const decorated = /^(.*?)(:|…|\.\.\.)$/.exec(trimmed);
    const label = decorated && dictionaries[locale][decorated[1]];
    if (label !== undefined && label !== null) translated = label + decorated[2];
  }
  if(translated===undefined && depth<3) for(const pattern of patternsFor(locale)){
    const match=pattern.regex.exec(trimmed);if(!match)continue;
    translated=pattern.value.replace(/\{\d+\}/g,id=>{const index=pattern.ids.indexOf(id);return index<0?id:translate(match[index+1],locale,depth+1);});break;
  }
  // Labels commonly carry a trailing colon, ellipsis, or a native menu mnemonic.
  if(translated===undefined && depth<3){
    if(trimmed.startsWith('&')) translated=translate(trimmed.slice(1),locale,depth+1);
    else { const match=/^(.*?)(:|…|\.\.\.)$/.exec(trimmed);if(match){const value=translate(match[1],locale,depth+1);if(value!==match[1])translated=value+match[2];} }
  }
  if (translated === undefined && locale === 'mordor') translated = blackSpeechCipher(trimmed);
  return translated===undefined?text:before+translated+after;
}

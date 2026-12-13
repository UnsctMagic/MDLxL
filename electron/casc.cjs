const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { gamePathKey } = require('./game-path.cjs');
const { writeFileAtomic } = require('./atomic-file.cjs');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
/** Identifies one Warcraft installation and build; caches and particle presets are keyed by it. */
const installKey = (folder, buildBytes) => digest(path.resolve(folder).toLowerCase() + '|' + digest(buildBytes));
const soundStem = name => gamePathKey(name).split(':').at(-1).replace(/\.(wav|mp3|ogg|flac)$/, '');

function soundCandidates(name, names, locales) {
  const requested = gamePathKey(name), stem = soundStem(requested);
  const explicitModules = requested.split(':').slice(1, -1);
  return names.filter(candidate => {
    const lower = candidate.toLowerCase(), locale = lower.match(/_locales\\([a-z]{4})\.w3mod:/)?.[1];
    return soundStem(lower) === stem && explicitModules.every(module => lower.includes(module + ':')) && (!locale || locales.includes(locale));
  }).sort((a, b) => {
    const rank = value => {
      const lower = value.toLowerCase();
      return lower === requested ? -1 : (lower.includes('_de.w3mod:') ? 30 : lower.includes('_hd.w3mod:') ? 20 : lower.includes('_sd.w3mod:') ? 10 : 0) + (path.extname(lower) === path.extname(requested) ? 0 : 1);
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
}
const soundFile = stem => stem.slice(stem.lastIndexOf('\\') + 1);
const soundFolder = stem => stem.slice(0, stem.lastIndexOf('\\') + 1);
// Some rows of the game's sound table name a file Blizzard stored elsewhere:
// the same file name in one other folder, or numbered variants (Name1, Name2)
// beside it. Only an unambiguous match counts; nothing else is guessed.
function soundFallbacks(name, names, locales) {
  const requested = gamePathKey(name), stem = soundStem(requested), folder = soundFolder(stem), file = soundFile(stem);
  const explicitModules = requested.split(':').slice(1, -1);
  const usable = names.filter(candidate => {
    const lower = candidate.toLowerCase(), locale = lower.match(/_locales\\([a-z]{4})\.w3mod:/)?.[1];
    return explicitModules.every(module => lower.includes(module + ':')) && (!locale || locales.includes(locale));
  });
  const rank = value => { const lower = value.toLowerCase(); return lower.includes('_de.w3mod:') ? 30 : lower.includes('_hd.w3mod:') ? 20 : lower.includes('_sd.w3mod:') ? 10 : 0; };
  const pick = test => {
    const found = usable.filter(candidate => test(soundStem(candidate)));
    return new Set(found.map(candidate => soundFolder(soundStem(candidate)))).size === 1 ? found.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true })) : [];
  };
  const moved = pick(candidate => soundFile(candidate) === file && soundFolder(candidate) !== folder);
  if (moved.length || /\d$/.test(file)) return moved;
  return pick(candidate => soundFolder(candidate) === folder && soundFile(candidate).startsWith(file) && /^\d+$/.test(soundFile(candidate).slice(file.length)));
}
// Listed sounds grouped by file name (and by name without a trailing number),
// so a lookup only scans the few files that can match.
function soundGroups(listing) {
  if (listing.groups) return listing.groups;
  const groups = new Map(), add = (key, value) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(value); };
  for (const value of listing.names || []) {
    const file = soundFile(soundStem(value));
    add(file, value);
    const root = file.replace(/\d+$/, '');
    if (root !== file) add(root, value);
  }
  Object.defineProperty(listing, 'groups', { value: groups });
  return groups;
}
function soundMatches(name, listing, locales) {
  const nearby = [...new Set(soundGroups(listing).get(soundFile(soundStem(gamePathKey(name)))) || [])];
  return [...soundCandidates(name, nearby, locales), ...soundFallbacks(name, nearby, locales)];
}

// The local reader helper: the Windows build beside CascLib.dll, or the macOS build (CascBridge-mac.cpp).
const cascBridge = (platform = process.platform) => path.join(__dirname, 'casc', platform === 'darwin' ? 'CascBridge-0.9.0-mac' : 'CascBridge-0.9.0.exe');

class CascReader {
  constructor(folder, cwd) {
    this.process = spawn(cascBridge(), [path.resolve(folder)], { cwd, windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    this.lines = []; this.waiters = []; this.error = null;
    createInterface({ input: this.process.stdout }).on('line', line => {
      const waiter = this.waiters.shift(); if (waiter) waiter.resolve(line); else this.lines.push(line);
    });
    this.process.stderr.resume();
    const fail = error => { this.error = error; for (const waiter of this.waiters.splice(0)) waiter.reject(error); };
    this.process.on('error', fail);
    this.process.on('exit', () => fail(Error('CASC reader closed.')));
    this.ready = this.line().then(line => { if (line !== 'READY') throw Error(line.startsWith('!') ? Buffer.from(line.slice(1),'base64').toString() : 'CASC reader could not start.'); });
  }
  line() {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => { this.close(); reject(Error('CASC lookup timed out.')); }, 30000);
      this.waiters.push({ resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    });
  }
  async read(name) {
    await this.ready;
    this.process.stdin.write(Buffer.from(name).toString('base64') + '\n');
    const line = await this.line();
    if (line.startsWith('!')) throw Error(Buffer.from(line.slice(1),'base64').toString());
    return line === '-' ? null : Buffer.from(line,'base64');
  }
  async list(kind = "textures") {
    const records=(await this.read(kind === 'files' ? '@files' : kind === 'sounds' ? '@sounds' : kind === 'models' ? '@models' : '@textures'))?.toString('utf8').split('\n').filter(Boolean)||[],names=[],keys={},sizes=[];
    for(const record of records){const [name,key,size]=record.split('\t');names.push(name);if(/^[a-f0-9]{32}$/i.test(key))keys[name.toLowerCase()]=key;if(kind==='files')sizes.push(Number(size)||0);}
    return kind==='files'?{names,keys,sizes}:{names,keys};
  }
  readKey(key) { return this.read('@ckey:'+key); }
  close() { this.process.stdin.end(); this.process.kill(); }
}

const LOCALES = /\b([a-z]{2}[A-Z]{2})\s+(?:speech|text)\?/g;
/** Locales an installation has speech or text for, from its .build.info. */
const buildLocales = build => [...new Set([...build.toString().matchAll(LOCALES)].map(match => match[1].toLowerCase()))];
const nameList = limit => cached => Array.isArray(cached.names) && cached.names.length <= limit && cached.names.every(name => typeof name === 'string' && name.length <= 260);
// Disk cache rules per listing kind. Raising a version rebuilds that cache once.
const LISTINGS = {
  sounds: { version: 1, maxBytes: 64 * 1024 * 1024, keep: 4, valid: nameList(300000) },
  files: { version: 1, maxBytes: 96 * 1024 * 1024, keep: 4, valid: cached => Array.isArray(cached.names) && Array.isArray(cached.sizes) && cached.names.length === cached.sizes.length && cached.names.length <= 1000000 },
  textures: { version: 4, maxBytes: 64 * 1024 * 1024, keep: 8, valid: nameList(300000) },
};

/** Cache native bytes by installation + build metadata + logical texture path. */
class CascTextures {
  constructor({ cacheDirectory, openReader = (folder,cwd) => new CascReader(folder,cwd), maxBytes = 256 * 1024 * 1024 } = {}) {
    this.directory = cacheDirectory; this.openReader = openReader; this.maxBytes = maxBytes;
    this.readers = new Map(); this.queue = Promise.resolve(); this.indexKeys = new Map();this.byteEntries=null;this.cachedBytes=0;this.soundIndexes=new Map();this.textureListings=new Map();
  }
  readSound(name, folders) {
    const operation = this.queue.catch(() => {}).then(async () => {
      const direct = await this.lookup(name, folders);
      if (direct) return {bytes:direct, sourceName:name};
      for (const folder of folders || []) {
        const source = await this.soundIndex(folder);
        if (!source) continue;
        const { install, index, locales } = source;
        for (const candidate of soundMatches(name, index, locales)) {
          const key = index.keys?.[candidate.toLowerCase()];
          if (!/^[a-f0-9]{32}$/i.test(key || '')) continue;
          const bytes = await this.lookup('@ckey:' + key, [folder], new Map([[folder, install]]));
          if (bytes?.length) return {bytes, sourceName:candidate};
        }
      }
      return null;
    });
    this.queue = operation; return operation;
  }
  async soundIndex(folder) {
    let build; try { build = await fs.readFile(path.join(folder, '.build.info')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const install = installKey(folder, build);
    let index = this.soundIndexes.get(install);
    if (!index) { index = (await this.cachedListing(folder, 'sounds', LISTINGS.sounds, install)).listing; this.soundIndexes.set(install, index); }
    return { install, index, locales: buildLocales(build) };
  }
  /** Sound paths no listed installation has a file for. Without an installation nothing is reported missing. */
  missingSounds(names, folders) {
    const operation = this.queue.catch(() => {}).then(async () => {
      const sources = [];
      for (const folder of [...new Set(folders || [])]) { const source = await this.soundIndex(folder); if (source) sources.push(source); }
      if (!sources.length) return [];
      return names.filter(name => sources.every(({ index, locales }) => !soundMatches(name, index, locales).some(candidate => index.keys?.[candidate.toLowerCase()])));
    });
    this.queue = operation; return operation;
  }
  read(name, folders) {
    const operation = this.queue.catch(() => {}).then(() => this.lookup(name, folders));
    this.queue = operation; return operation;
  }
  // A preload captures an enumerated installation once. Reuse its build key
  // and open reader instead of rediscovering sources for each thumbnail.
  readSnapshot(name,folder,install) {
    if(!/^[a-f0-9]{64}$/.test(install))throw Error('Invalid native source fingerprint.');
    const operation=this.queue.catch(()=>{}).then(()=>this.lookup(name,[folder],new Map([[folder,install]])));
    this.queue=operation;return operation;
  }
  list(folders) {
    const operation = this.queue.catch(() => {}).then(() => this.listTextures(folders));
    this.queue = operation; return operation;
  }
  /** Every named file per installation, cached per build for the Library's game-file browser. */
  listFiles(folders) {
    const operation = this.queue.catch(() => {}).then(async () => {
      const sources = [], errors = [];
      for (const folder of [...new Set(folders || [])]) {
        try {
          const build = await fs.readFile(path.join(folder,'.build.info'));
          const install = installKey(folder, build);
          const {listing, fromCache} = await this.cachedListing(folder, 'files', LISTINGS.files, install);
          const locales = buildLocales(build);
          sources.push({folder,key:install,names:listing.names,keys:listing.keys||{},sizes:listing.sizes,locales,fromCache});
        } catch (error) { errors.push({folder,message:error.message}); }
      }
      return {sources,errors};
    });
    this.queue = operation; return operation;
  }
  /** Read one listed file by its content key; nested module names are not always accepted by name. */
  readListed(key,folder,install) {
    if(!/^[a-f0-9]{32}$/i.test(key||''))throw Error('This game file has no content key.');
    return this.readSnapshot('@ckey:'+key.toLowerCase(),folder,install);
  }
  async listTextures(folders) {
    const sources = [], errors = [];
    for (const folder of [...new Set(folders || [])]) {
      try {
        const build = await fs.readFile(path.join(folder,'.build.info'));
        const install = installKey(folder, build);
        // Kept in memory per build like the sound index: a Library click must not re-read and re-parse the disk cache.
        let cached = this.textureListings.get(install);
        if (!cached) { cached = await this.cachedListing(folder, 'textures', LISTINGS.textures, install); this.textureListings.set(install, { listing: cached.listing, fromCache: true }); }
        const {listing, fromCache} = cached;
        const names = listing.names, keys = listing.keys || {};
        this.indexKeys.set(install,keys);
        sources.push({folder,key:install,names,fromCache});
      } catch (error) { errors.push({folder,message:error.message}); }
    }
    return {sources,errors};
  }
  // One listing of an installation, cached on disk per build. A cache that is
  // too large, from another version or malformed is rebuilt from the game.
  // Only the newest `keep` listings of each kind stay on disk.
  async cachedListing(folder, kind, { version, maxBytes, keep, valid }, install) {
    const file = this.directory && path.join(this.directory, install + '.' + kind + '.json');
    if (file) try {
      if ((await fs.stat(file)).size <= maxBytes) {
        const cached = JSON.parse(await fs.readFile(file, 'utf8'));
        if (cached.version === version && valid(cached)) return { listing: cached, fromCache: true };
      }
    } catch {}
    if (this.directory) await fs.mkdir(this.directory, { recursive: true });
    const reader = this.openReader(folder, this.directory || __dirname);
    let listed; try { listed = await reader.list(kind); } finally { reader.close(); }
    const listing = { version, ...(Array.isArray(listed) ? { names: listed } : listed) };
    if (file) {
      await writeFileAtomic(file, JSON.stringify(listing));
      const suffix = '.' + kind + '.json';
      const indexes = await Promise.all((await fs.readdir(this.directory)).filter(name => name.endsWith(suffix) && /^[a-f0-9]{64}$/.test(name.slice(0, -suffix.length))).map(async name => ({ file: path.join(this.directory, name), info: await fs.stat(path.join(this.directory, name)) })));
      for (const old of indexes.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs).slice(keep)) await fs.unlink(old.file);
    }
    return { listing, fromCache: false };
  }
  async lookup(name, folders, snapshots) {
    for (const folder of folders || []) {
      let install=snapshots?.get(folder);
      if(!install){let build; try { build = await fs.readFile(path.join(folder,'.build.info')); } catch { continue; }
        install = installKey(folder, build);}
      const namedModule=name.includes(':');
      const key = digest(install + '|' + name.toLowerCase()+(namedModule?'|content-key-v1':'')), file = this.directory && path.join(this.directory,key + '.bin');
      if (file) try { const cached = await fs.readFile(file); if (!cached.length) continue; if (cached.length <= 64 * 1024 * 1024) return cached; } catch {}
      if (this.directory) await fs.mkdir(this.directory,{ recursive: true });
      let entry = this.readers.get(install);
      if (!entry) { entry = { reader: this.openReader(folder,this.directory || __dirname), timer: null }; this.readers.set(install,entry); }
      clearTimeout(entry.timer);
      let bytes;
      try {
        if(namedModule&&!this.indexKeys.has(install)&&this.directory)try{const cached=JSON.parse(await fs.readFile(path.join(this.directory,install+'.textures.json'),'utf8'));this.indexKeys.set(install,cached.version===LISTINGS.textures.version?cached.keys||{}:{});}catch{this.indexKeys.set(install,{});}
        const contentKey=this.indexKeys.get(install)?.[name.toLowerCase()];
        bytes = /^[a-f0-9]{32}$/i.test(contentKey||'')&&entry.reader.readKey ? await entry.reader.readKey(contentKey) : await entry.reader.read(name);
      }
      catch (error) { entry.reader.close(); this.readers.delete(install); throw error; }
      finally { if (this.readers.has(install)) entry.timer = setTimeout(() => { entry.reader.close(); this.readers.delete(install); },15000).unref(); }
      if (file) {
        await writeFileAtomic(file,bytes || Buffer.alloc(0));
        await this.trim(file,bytes?.length||0);
      }
      if (bytes?.length) return bytes;
    }
    return null;
  }
  async trim(writtenFile,writtenBytes) {
    if (!this.directory) return;
    // Directory inventory is loaded once, then maintained incrementally. A
    // game-wide preload must not stat every cached texture after every read.
    if(!this.byteEntries){
      this.byteEntries=new Map();
      for(const name of await fs.readdir(this.directory))if(/^[a-f0-9]{64}\.bin$/.test(name)){
        const file=path.join(this.directory,name);try{const info=await fs.stat(file);this.byteEntries.set(file,{size:info.size,time:info.mtimeMs});}catch{}
      }
      this.byteEntries=new Map([...this.byteEntries].sort((a,b)=>a[1].time-b[1].time));
      this.cachedBytes=[...this.byteEntries.values()].reduce((sum,entry)=>sum+entry.size,0);
    }
    if(writtenFile){this.cachedBytes-=this.byteEntries.get(writtenFile)?.size||0;this.byteEntries.delete(writtenFile);this.byteEntries.set(writtenFile,{size:writtenBytes,time:Date.now()});this.cachedBytes+=writtenBytes;}
    if(this.cachedBytes<=this.maxBytes&&this.byteEntries.size<=4096)return;
    for (const [file,entry] of this.byteEntries) {
      if (this.cachedBytes <= this.maxBytes && this.byteEntries.size <= 4096) break;
      await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});this.byteEntries.delete(file);this.cachedBytes-=entry.size;
    }
  }
  async close() { await this.queue.catch(() => {}); for (const {reader,timer} of this.readers.values()) { clearTimeout(timer); reader.close(); } this.readers.clear(); }
}
module.exports = { CascReader, CascTextures, soundCandidates, soundFallbacks, installKey, buildLocales };

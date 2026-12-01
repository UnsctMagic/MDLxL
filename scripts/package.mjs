import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { repoRoot as source, tempDir } from './lib/paths.mjs';
import { runtimeGuides as listRuntimeGuides } from './lib/runtime-guides.mjs';

const { verifyFFmpegBundle } = createRequire(import.meta.url)('../electron/ffmpeg-verification.cjs');
const { MANIFEST, validateManifest, digest: hash } = createRequire(import.meta.url)('../electron/updater.cjs');
const manifest = JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'));
const runtimeFolders = ['dist', 'electron', 'src'];
const externalFolders = ['Backgrounds', 'BitsAndParts', 'Addons'];
const runtimeGuides = await listRuntimeGuides(path.join(source, 'docs'), manifest.version);
const stageEntries = [...runtimeFolders, 'docs', 'package.json', 'README.md', 'MERGER_NOTES.md', 'THIRD_PARTY_NOTICES.md', 'LICENSES.bundled.txt'].sort();
// Windows builds the portable folder; a Mac builds MDLxL.app for its own chip (see .github/workflows/mac.yml).
const mac = process.platform === 'darwin';
const target = mac ? { platform: 'darwin', arch: process.arch } : { platform: 'win32', arch: 'x64' };
const cascFiles = mac ? ['electron/casc/CascBridge-0.9.0-mac'] : ['electron/casc/CascBridge-0.9.0.exe', 'electron/casc/CascLib.dll'];
const exists = async file => { try { await fs.access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };

function options(args) {
  const result = { out: path.join(source, 'release'), overwrite: false, check: false };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--overwrite') result.overwrite = true;
    else if (arg === '--check') result.check = true;
    else if (arg === '--out' || arg === '--electron-zip-dir') {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw Error(`${arg} needs a directory.`);
      result[arg === '--out' ? 'out' : 'electronZipDir'] = path.resolve(value);
    } else throw Error(`Unknown option: ${arg}`);
  }
  return result;
}

async function files(directory, prefix = '') {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const relative = path.join(prefix, entry.name), full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw Error(`Packaging requires regular files: ${full}`);
    if (entry.isDirectory()) result.push(...await files(full, relative));
    else if (entry.isFile()) result.push(relative);
  }
  return result.sort();
}

async function dependencyDirectory(name, from) {
  const requireFrom = createRequire(path.join(from, 'package.json'));
  // Use a subpath so a package named "buffer" is not treated as Node's builtin.
  for (const modules of requireFrom.resolve.paths(`${name}/package.json`) || []) {
    const directory = path.join(modules, name);
    if (await exists(path.join(directory, 'package.json'))) return fs.realpath(directory);
  }
  throw Error(`Install dependency ${name} before packaging.`);
}

// The renderer already bundles these packages. Retain their complete license
// texts, including transitive dependencies, without shipping their source trees.
async function bundledLicenses() {
  const packages = new Map();
  async function visit(name, from) {
    const directory = await dependencyDirectory(name, from);
    const info = JSON.parse(await fs.readFile(path.join(directory, 'package.json'), 'utf8'));
    const key = `${info.name}@${info.version}`;
    if (packages.has(key)) return;
    const names = (await fs.readdir(directory)).filter(name => /^(?:licen[cs]e|copying|notice)(?:$|[._-])/i.test(name)).sort();
    const texts = [];
    for (const name of names) {
      if ((await fs.stat(path.join(directory, name))).isFile()) texts.push(`${name}\n\n${await fs.readFile(path.join(directory, name), 'utf8')}`);
    }
    // This npm release contains only clipper.js; retain its complete Boost and
    // embedded JSBN notices from the checked-in dependency notice.
    if (key === 'clipper-lib@6.4.2') texts.push(await fs.readFile(path.join(source, 'docs/licenses/clipper-lib.txt'), 'utf8'));
    if (!texts.length) throw Error(`No complete license text found for ${key}; add its notice before packaging.`);
    packages.set(key, texts);
    for (const dependency of Object.keys(info.dependencies || {}).sort()) await visit(dependency, directory);
    for (const dependency of Object.keys(info.optionalDependencies || {}).sort()) {
      let optionalDirectory;
      try { optionalDirectory = await dependencyDirectory(dependency, directory); } catch { continue; }
      if (optionalDirectory) await visit(dependency, directory);
    }
  }
  for (const name of Object.keys(manifest.dependencies || {}).sort()) await visit(name, source);
  return 'Full license notices for libraries bundled into the MDLxL renderer.\nElectron/Chromium and CascLib retain their accompanying license files.\n\n' +
    [...packages].sort(([a], [b]) => a.localeCompare(b)).map(([name, texts]) => `===== ${name} =====\n\n${texts.join('\n\n')}\n`).join('\n');
}

async function makeStage(stage) {
  if (!await exists(path.join(source, 'dist', 'index.html'))) throw Error('Run npm run build before packaging.');
  if (!await exists(path.join(source, 'electron', 'ffmpeg', mac ? 'ffmpeg' : 'ffmpeg.exe'))) throw Error(mac ? 'Build the macOS FFmpeg before packaging (scripts/mac/build-ffmpeg.sh).' : 'Run pnpm run fetch-ffmpeg before packaging.');
  for (const folder of runtimeFolders) await fs.cp(path.join(source, folder), path.join(stage, folder), { recursive: true });
  const runtimeManifest = Object.fromEntries(['name', 'version', 'private', 'type', 'description', 'main', 'productName'].filter(key => key in manifest).map(key => [key, manifest[key]]));
  await fs.writeFile(path.join(stage, 'package.json'), JSON.stringify(runtimeManifest, null, 2) + '\n');
  await fs.copyFile(path.join(source, 'README.md'), path.join(stage, 'README.md'));
  await fs.copyFile(path.join(source, 'MERGER_NOTES.md'), path.join(stage, 'MERGER_NOTES.md'));
  await fs.copyFile(path.join(source, 'THIRD_PARTY_NOTICES.md'), path.join(stage, 'THIRD_PARTY_NOTICES.md'));
  await fs.mkdir(path.join(stage, 'docs'));
  for (const guide of runtimeGuides) await fs.copyFile(path.join(source, 'docs', guide), path.join(stage, 'docs', guide));
  await fs.writeFile(path.join(stage, 'LICENSES.bundled.txt'), await bundledLicenses());
  await verifyStage(stage);
}

async function verifyStage(stage) {
  for(const file of ['dist/ai-sandbox.html','electron/ai-service.cjs','electron/ai-providers.cjs','electron/ai-mcp.cjs','electron/ai-process.cjs','electron/ai-sandbox.cjs','electron/ai-sandbox-preload.cjs','electron/ai-chats.cjs','src/ai-tools.js','src/ai-transcript.js','src/ai-providers.json'])if(!await exists(path.join(stage,file)))throw Error('AI runtime file missing: '+file);
  await verifyFFmpegBundle(path.join(stage, 'electron', 'ffmpeg'));
  if (!mac && !await exists(path.join(stage, 'dist', 'capture-regions.exe'))) throw Error('Windows capture regions helper is missing. Build on Windows before packaging.');
  const particles=await import(pathToFileURL(path.join(stage,'dist','particle-runtime.mjs')).href);
  for(const name of ['openDocument','effectNodes','extractParticleRecipe','validateParticleRecipe','activeParticleSample'])if(typeof particles[name]!=='function')throw Error(`Packaged particle runtime missing ${name}`);
  await import(pathToFileURL(path.join(stage,'electron','particle-library-worker.mjs')).href);
  const actual = (await fs.readdir(stage)).sort();
  if (JSON.stringify(actual) !== JSON.stringify(stageEntries)) throw Error(`Unexpected runtime staging entries: ${actual.join(', ')}`);
  if (JSON.stringify((await fs.readdir(path.join(stage, 'docs'))).sort()) !== JSON.stringify([...runtimeGuides].sort())) throw Error('Only the linked runtime guides belong in the package.');
  const list = await files(stage);
  if (list.some(file => file.split(path.sep).some(part => ['node_modules', 'profile', '.vite', '.vite-temp', 'work'].includes(part)) || /\.log$/i.test(file))) throw Error('Runtime stage contains a cache, profile, or log.');
  const tengwarPackage = ['LICENCE', 'readme.txt', 'tngan.ttf', 'tnganb.ttf', 'tngani.ttf', 'tnganbi.ttf', 'tngana.ttf', 'tnganab.ttf', 'tnganai.ttf', 'tnganabi.ttf', 'tngandoc.pdf'].map(name => `dist/fonts/tengwar-annatar/${name}`);
  for (const name of ['humanuitile01.dds', 'humanuitile02.dds', 'humanuiportraitmask.dds']) {
    const file = path.join(stage, 'electron', 'portrait-local', name);
    if (!await exists(file)) throw Error(`Local Human portrait frame missing: ${name}`);
    const bytes = await fs.readFile(file);
    if (bytes.length < 128 || bytes.toString('ascii', 0, 4) !== 'DDS ') throw Error(`Invalid local Human portrait asset: ${name}`);
  }
  for (const relative of ['electron/main.cjs', 'electron/preload.cjs', ...cascFiles, 'electron/data/texture-library-catalog.json', ...['preferences', 'commands', 'localization', 'hotkey-defaults', 'preview-lighting', 'capture-settings'].map(name => `src/${name}.js`), ...['ru', 'es', 'zh', 'fr', 'de'].map(name => `src/locales/${name}.json`), 'dist/index.html', 'dist/update-popup-effects.js', 'src/update-helmet.css', 'dist/branding/MDLxL.ico', 'dist/classic/wc3-bits-and-parts.png', ...tengwarPackage]) {
    if (!await exists(path.join(stage, relative))) throw Error(`Runtime file missing: ${relative}`);
  }
  for (const relative of ['electron/paint-textures.cjs', 'electron/data/paint-legacy-stock.json', 'dist/branding/citadel-paint.svg', 'dist/paint-assets/manifest.json', 'dist/paint-brushes/manifest.json', 'dist/whiteout/whiteout-paint-blp.js', 'dist/whiteout/whiteout-paint-blp.wasm', 'dist/whiteout/LICENSE', 'dist/whiteout/build.json']) {
    if (!await exists(path.join(stage, relative))) throw Error(`Citadel Paint runtime file missing: ${relative}`);
  }
  const paintLibrary=path.join(stage,'dist','paint-library');
  const defaults=JSON.parse(await fs.readFile(path.join(paintLibrary,'manifest.json'),'utf8'));
  if(!defaults.entries.length)throw Error('The default Paint texture library is empty.');
  for(const entry of defaults.entries)if(await hash(path.join(paintLibrary,entry.path))!==entry.sha256)throw Error(`Default Paint texture missing or changed: ${entry.path}`);
}

async function cachedElectron(version, explicit) {
  const filename = `electron-v${version}-${target.platform}-${target.arch}.zip`;
  if (explicit) {
    if (!await exists(path.join(explicit, filename))) throw Error(`Cached Electron ZIP missing: ${path.join(explicit, filename)}`);
    return explicit;
  }
  const roots = [process.env.ELECTRON_CACHE, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'electron', 'Cache'), path.join(os.homedir(), '.cache', 'electron')].filter(Boolean);
  for (const root of roots) {
    if (!await exists(root)) continue;
    if (await exists(path.join(root, filename))) return root;
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (entry.isDirectory() && await exists(path.join(root, entry.name, filename))) return path.join(root, entry.name);
    }
  }
  return undefined; // Packager uses its normal Electron cache/download behavior.
}

// Mac packaging: the bundle icon, document types for Finder, and an ad-hoc signature, which Apple
// Silicon requires before any program runs. (Signing with a paid Apple identity is not set up.)
const macOptions = {
  appBundleId: 'com.mdlxl.editor', appCategoryType: 'public.app-category.graphics-design', darwinDarkModeSupport: true,
  extendInfo: { CFBundleDocumentTypes: [
    { CFBundleTypeName: 'Warcraft III model', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', CFBundleTypeExtensions: ['mdx', 'mdl'] },
    { CFBundleTypeName: 'MDLxL Paint Project', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Owner', CFBundleTypeExtensions: ['mdlxlpaint'] },
  ] },
};
async function run(file, args) {
  const { execFile } = await import('node:child_process');
  return new Promise((resolve, reject) => execFile(file, args, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => error ? reject(Error(`${file} ${args.join(' ')}: ${stderr || error.message}`)) : resolve(stdout)));
}
async function macIcon(folder) {
  const set = path.join(folder, `MDLxL-${process.pid}.iconset`), icon = path.join(folder, `MDLxL-${process.pid}.icns`);
  await fs.rm(set, { recursive: true, force: true }); await fs.mkdir(set);
  for (const size of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) {
    const pixels = String(size * scale);
    await run('sips', ['-z', pixels, pixels, path.join(source, 'dist/branding/MDLxL.png'), '--out', path.join(set, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`)]);
  }
  await run('iconutil', ['-c', 'icns', set, '-o', icon]);
  await fs.rm(set, { recursive: true, force: true });
  return icon;
}
async function macSign(bundle) {
  await run('xattr', ['-cr', bundle]);
  // The helper programs inside the app run on their own, so each carries its own signature first.
  for (const helper of ['electron/casc/CascBridge-0.9.0-mac', 'electron/ffmpeg/ffmpeg']) await run('codesign', ['--force', '--sign', '-', path.join(bundle, 'Contents/Resources/app', helper)]);
  await run('codesign', ['--force', '--deep', '--sign', '-', bundle]);
  await run('codesign', ['--verify', '--deep', '--strict', bundle]);
}

async function verifyCopiedTree(original, copied) {
  const expected = await files(original), actual = await files(copied);
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw Error(`Packaged file list differs from ${original}`);
  for (const relative of expected) if (await hash(path.join(original, relative)) !== await hash(path.join(copied, relative))) throw Error(`Packaged file differs: ${relative}`);
  return expected.length;
}

async function main() {
  const opts = options(process.argv.slice(2));
  const stage = await tempDir('mdlxl-package-');
  const temporaryRoot = path.dirname(stage);
  try {
    await makeStage(stage);
    if (opts.check) { console.log('Runtime whitelist and complete bundled dependency licenses verified.'); return; }
    await fs.mkdir(opts.out, { recursive: true });
    const outputRoot = await fs.realpath(opts.out);
    const expectedPackage = path.join(outputRoot, `MDLxL-${target.platform}-${target.arch}`);
    // Inside a Mac package the program is MDLxL.app; its Resources folder holds the app and extras.
    const resources = mac ? path.join(expectedPackage, 'MDLxL.app/Contents/Resources') : expectedPackage;
    if (path.dirname(expectedPackage) !== outputRoot) throw Error('Invalid package output path.');
    if (await exists(expectedPackage)) {
      if (!opts.overwrite) throw Error(`${expectedPackage} exists. Use --overwrite to replace this generated package.`);
      if ((await fs.lstat(expectedPackage)).isSymbolicLink() || await fs.realpath(expectedPackage) !== expectedPackage) throw Error('Cannot replace a linked package directory.');
      const existing = JSON.parse(await fs.readFile(path.join(resources, mac ? 'app/package.json' : 'resources/app/package.json'), 'utf8'));
      if (existing.name !== manifest.name || !await exists(path.join(expectedPackage, mac ? 'MDLxL.app' : 'MDLxL.exe'))) throw Error('Refusing to replace a directory that is not an MDLxL package.');
    }
    const electronVersion = JSON.parse(await fs.readFile(path.join(source, 'node_modules/electron/package.json'), 'utf8')).version;
    const electronZipDir = await cachedElectron(electronVersion, opts.electronZipDir);
    const { packager } = await import('@electron/packager');
    const icon = mac ? await macIcon(temporaryRoot) : path.join(source, 'dist/branding/MDLxL.ico');
    const output = await packager({ dir: stage, name: 'MDLxL', ...target, electronVersion, electronZipDir, out: outputRoot, overwrite: opts.overwrite, asar: false, prune: false, icon, ...(mac ? macOptions : {}) });
    if (output.length !== 1 || path.resolve(output[0]) !== expectedPackage) throw Error('Unexpected package destination.');
    for (const folder of externalFolders) await fs.cp(path.join(source, folder), path.join(resources, folder), { recursive: true });
    await fs.copyFile(path.join(source, 'MERGER_NOTES.md'), path.join(resources, 'MERGER_NOTES.md'));
    const packagedApp = mac ? path.join(resources, 'app') : path.join(expectedPackage, 'resources/app');
    await verifyStage(packagedApp);
    let verifiedFiles = await verifyCopiedTree(stage, packagedApp);
    for (const folder of externalFolders) verifiedFiles += await verifyCopiedTree(path.join(source, folder), path.join(resources, folder));
    const addonGuide = path.join(source, 'docs/ADDONS.md'), packagedGuide = path.join(resources, 'Addons/ADDONS.md');
    await fs.copyFile(addonGuide, packagedGuide);
    if (await hash(addonGuide) !== await hash(packagedGuide)) throw Error('Packaged Addons guide differs.');
    verifiedFiles++;
    // Packager copies Electron's complete locale set from its runtime archive.
    // A portable rebuild may not retain Electron's postinstall-only source
    // runtime tree, so validate the actual packaged runtime instead.
    const localeCount = mac ? (await fs.readdir(path.join(expectedPackage, 'MDLxL.app/Contents/Frameworks/Electron Framework.framework/Resources'))).filter(name => name.endsWith('.lproj')).length : (await files(path.join(expectedPackage, 'locales'))).length;
    if (!localeCount) throw Error('Packaged Electron locales are missing.');
    if (await exists(path.join(resources, mac ? 'app.asar' : 'resources/app.asar'))) throw Error('ASAR must stay disabled for native helpers and portable profile storage.');
    if (mac) {
      for (const name of ['MDLxL.app', 'LICENSE', 'LICENSES.chromium.html']) if (!await exists(path.join(expectedPackage, name))) throw Error(`Electron runtime file missing: ${name}`);
      await macSign(path.join(expectedPackage, 'MDLxL.app'));
      console.log(JSON.stringify({ package: expectedPackage, verifiedRuntimeAndAssetFiles: verifiedFiles, preservedLocaleFiles: localeCount, signed: 'ad-hoc', asar: false }, null, 2));
      return;
    }
    for (const name of ['MDLxL.exe', 'LICENSE', 'LICENSES.chromium.html']) if (!await exists(path.join(expectedPackage, name))) throw Error(`Electron runtime file missing: ${name}`);
    const updateFiles = Object.fromEntries(await Promise.all((await files(expectedPackage)).map(async file => [file.split(path.sep).join('/'), await hash(path.join(expectedPackage, file))])));
    const updateManifest = validateManifest({ schema: 1, product: manifest.name, version: manifest.version, platform: 'win32', arch: 'x64', files: updateFiles }, manifest.version);
    await fs.writeFile(path.join(expectedPackage, MANIFEST), JSON.stringify(updateManifest, null, 2) + '\n');
    console.log(JSON.stringify({ package: expectedPackage, verifiedRuntimeAndAssetFiles: verifiedFiles, preservedLocaleFiles: localeCount, redundantDependencyCopies: false, asar: false }, null, 2));
  } finally {
    const resolvedStage = await fs.realpath(stage);
    if (path.dirname(resolvedStage) !== temporaryRoot || !path.basename(resolvedStage).startsWith('mdlxl-package-')) throw Error('Unsafe staging cleanup path.');
    await fs.rm(resolvedStage, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });

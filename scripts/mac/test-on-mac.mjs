#!/usr/bin/env node
// Tests a branch or PR on GitHub's Macs (Apple Silicon and Intel) and sums up the result.
//
//   node scripts/mac/test-on-mac.mjs [branch | PR number] [--dmg] [--out <folder>] [--no-wait] [--run <id>]
//
// With no branch it tests the current branch. The branch must already be on GitHub with the
// same commit as here: this script never pushes. It starts the "Mac build" workflow
// (.github/workflows/mac.yml) on main with the change merged in, waits for both Macs (about
// 45-60 minutes), downloads the reports to out/mac-test/<run id> (--dmg also the disk images),
// writes summary.md there and prints the same summary with the disk image links.
// --no-wait only starts the run; --run <id> collects the result of a run already started.
// Exit code: 0 all Mac checks passed, 1 a Mac check failed, 2 the test could not run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WORKFLOW = 'mac.yml', TITLE = 'Mac build ', CHIPS = ['apple-silicon', 'intel'];
const run = (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();
const gh = (...args) => run('gh', args);
const git = (...args) => run('git', args);
const quit = (message) => { console.error(message); process.exit(2); };

const args = process.argv.slice(2);
const option = (name) => { const at = args.indexOf(name); return at < 0 ? undefined : args.splice(at, 2)[1]; };
const flag = (name) => { const at = args.indexOf(name); return at >= 0 && args.splice(at, 1).length > 0; };
let runId = option('--run');
const outOption = option('--out'), wantDmg = flag('--dmg'), noWait = flag('--no-wait');
if (args.some(arg => arg.startsWith('--'))) quit(`Unknown option ${args.find(arg => arg.startsWith('--'))}.`);
try { gh('auth', 'status'); } catch { quit('GitHub CLI is not signed in: run gh auth login first.'); }
const repo = gh('repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner');

let target = args[0];
if (!runId) {
  target ||= git('rev-parse', '--abbrev-ref', 'HEAD');
  if (target === 'HEAD') quit('No branch is checked out: name the branch or PR number to test.');
  if (/^\d+$/.test(target)) {
    const pr = JSON.parse(gh('pr', 'view', target, '--json', 'state,headRefName'));
    if (pr.state !== 'OPEN') quit(`PR ${target} is ${pr.state.toLowerCase()}, not open.`);
  } else {
    const online = git('ls-remote', 'origin', `refs/heads/${target}`).split(/\s/)[0];
    if (!online) quit(`${target} is not on GitHub yet. Push it first: git push origin ${target}`);
    let local = '';
    try { local = git('rev-parse', '--verify', '--quiet', `refs/heads/${target}`); } catch {}
    if (local && local !== online) quit(`GitHub has a different copy of ${target} (${online.slice(0, 8)}) than this PC (${local.slice(0, 8)}). Push it first: git push origin ${target}`);
  }
  const started = Date.now();
  gh('workflow', 'run', WORKFLOW, '--ref', 'main', '-f', `ref=${target}`);
  for (let tries = 0; !runId && tries < 36; tries++) {
    await sleep(5000);
    const runs = JSON.parse(gh('run', 'list', '--workflow', WORKFLOW, '--event', 'workflow_dispatch', '--limit', '20', '--json', 'databaseId,displayTitle,createdAt'));
    runId = runs.find(item => item.displayTitle === TITLE + target && Date.parse(item.createdAt) >= started - 60_000)?.databaseId;
  }
  if (!runId) quit('The Mac build was started but its run did not show up within 3 minutes. Look at https://github.com/' + repo + '/actions/workflows/' + WORKFLOW);
}
runId = String(runId);
const runUrl = `https://github.com/${repo}/actions/runs/${runId}`;
const view = () => JSON.parse(gh('run', 'view', runId, '--json', 'status,conclusion,displayTitle,jobs'));
let state = view();
target ||= state.displayTitle.startsWith(TITLE) ? state.displayTitle.slice(TITLE.length) : state.displayTitle;
console.log(`Mac test of ${target}: ${runUrl}`);
if (noWait) { console.log(`Started. Collect the result later with: node scripts/mac/test-on-mac.mjs --run ${runId}`); process.exit(0); }

// Wait for both Macs, printing a line whenever a machine's state changes.
const shown = new Map(), deadline = Date.now() + 4 * 3600_000;
for (;;) {
  for (const job of state.jobs || []) {
    const text = job.status === 'completed' ? job.conclusion : job.status.replace('_', ' ');
    if (shown.get(job.name) !== text) { shown.set(job.name, text); console.log(`${new Date().toLocaleTimeString()} ${job.name}: ${text}`); }
  }
  if (state.status === 'completed') break;
  if (Date.now() > deadline) quit(`Still running after 4 hours: ${runUrl}`);
  await sleep(60_000);
  try { state = view(); } catch {}
}

const out = path.resolve(outOption || path.join(root, 'out', 'mac-test', runId));
fs.mkdirSync(out, { recursive: true });
const artifacts = JSON.parse(gh('api', `repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`)).artifacts.filter(item => !item.expired);
const fetchArtifact = (name) => { const folder = path.join(out, name); fs.rmSync(folder, { recursive: true, force: true }); gh('run', 'download', runId, '-n', name, '-D', folder); return folder; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

const lines = [], failures = [];
for (const chip of CHIPS) {
  const report = artifacts.find(item => item.name === `mac-report-${chip}`);
  if (!report) { failures.push(chip); lines.push(`${chip}: no report, the build stopped before the checks (see the run).`); continue; }
  const folder = fetchArtifact(report.name), problems = [], notes = [];
  const smoke = readJson(path.join(folder, 'smoke', 'report.json'));
  if (!smoke) problems.push('the app checks did not run');
  else {
    const passed = smoke.checks.filter(item => item.ok).length;
    notes.push(`app checks ${passed}/${smoke.checks.length}`);
    for (const item of smoke.checks.filter(item => !item.ok)) problems.push(`app check failed: ${item.name}${item.detail ? ` (${item.detail.slice(0, 160)})` : ''}`);
    for (const error of smoke.errors) problems.push(`app check error: ${error.split('\n')[0].slice(0, 200)}`);
  }
  const sweepFolder = path.join(folder, 'click-sweep');
  const setups = fs.existsSync(sweepFolder) ? fs.readdirSync(sweepFolder).map(name => readJson(path.join(sweepFolder, name, 'result.json'))).filter(Boolean) : [];
  if (!setups.length) problems.push('the click sweep did not run');
  for (const setup of setups) {
    const crashes = setup.crashes.filter(row => row.kind !== 'sweep could not continue');
    notes.push(`click sweep ${setup.setup}: ${setup.clicked} clicks, ${crashes.length} crashes, ${setup.freezes.length} freezes`);
    for (const row of crashes.slice(0, 5)) problems.push(`crash at ${row.where}: ${String(row.message).split('\n')[0].slice(0, 160)}`);
    for (const row of setup.freezes.slice(0, 5)) problems.push(`freeze at ${row.where}`);
    for (const row of setup.undo.slice(0, 5)) problems.push(`Undo did not restore the model at ${row.where || row}`);
  }
  const baseline = fs.existsSync(path.join(folder, 'baseline.txt')) ? fs.readFileSync(path.join(folder, 'baseline.txt'), 'utf8') : '';
  const fresh = Number(baseline.match(/(\d+) new\b/)?.[1] ?? NaN);
  if (Number.isNaN(fresh)) problems.push('the source tests did not finish');
  else {
    notes.push(`source tests ${fresh} new failures`);
    const named = baseline.match(/::error title=\d+ new failing tests?::(.*)/)?.[1]?.split('%0A').map(row => row.split(' — ')[0]).filter(Boolean) || [];
    for (const name of named.slice(0, 10)) problems.push(`source test fails on the Mac: ${name}`);
    if (fresh && !named.length) problems.push(`${fresh} source tests fail on the Mac (see baseline.txt)`);
  }
  if (problems.length) failures.push(chip);
  lines.push(`${chip}: ${problems.length ? 'FAILED' : 'passed'} (${notes.join('; ')})`, ...problems.map(text => `  - ${text}`));
}

const images = artifacts.filter(item => item.name.startsWith('MDLxL-') && item.name.includes('-mac-'));
const downloads = images.map(item => `  ${item.name}: https://github.com/${repo}/actions/runs/${runId}/artifacts/${item.id}`);
if (wantDmg) for (const item of images) fetchArtifact(item.name);
const passed = !failures.length && state.conclusion === 'success';
const summary = [
  `Mac test of ${target}: ${passed ? 'PASSED' : 'FAILED'}`,
  `Run: ${runUrl}`, '', ...lines, '',
  images.length ? 'Disk images (GitHub sign-in needed, kept 14 days; each downloads as a zip holding the .dmg):' : 'No disk images were made.',
  ...downloads,
  ...(wantDmg && images.length ? [`  also downloaded to ${out}`] : []),
  `Reports: ${out}`,
].join('\n');
fs.writeFileSync(path.join(out, 'summary.md'), summary + '\n');
console.log('\n' + summary);
process.exit(passed ? 0 : 1);

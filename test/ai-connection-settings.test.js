import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const providers = JSON.parse(readFileSync(new URL('../src/ai-providers.json', import.meta.url)));
const noop = () => {};
const cases = providers.flatMap(({ id }) => [0, 1, 2, 3].map(state => ({
  name: id + ' / ' + state,
  props: {
    settings: { provider: id, model: state ? 'chosen' : '', hasKey: state > 0,
      lighterModels: state ? [{ id: 'light', name: 'Light' }] : [], allowLighter: state === 2,
      baseUrl: state ? 'http://localhost:1234/v1' : '', effort: state === 2 ? 'xhigh' : '',
      spendLimit: state ? '12' : '', stepLimit: state ? '25' : '', cleanupDays: state ? '7' : '',
      executable: state ? 'provider.exe' : '', outsideCheck: state !== 2, routing: state === 2 ? 'automatic' : 'manual' },
    providers, models: [{ id: 'chosen', name: 'Chosen' }], authBusy: state === 3, anyBusy: state === 2,
    signedIn: state === 1 ? true : state === 2 ? false : null, apiKey: state ? 'draft-key' : '',
    setSettings: noop, saveSettings: noop, authenticate: noop, loadModels: noop,
    setApiKey: noop, changeProvider: noop, action: noop, setStatus: noop,
  },
})));
async function loadComponent(file) {
  const result = await build({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', logLevel: 'silent' });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports.default;
}
const markup = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const digest = html => createHash('sha256').update(html).digest('hex');

// Static markup of the inline form: 879b6c8d before WP-3.8, updated for the
// Model dropdown (PR #461) and for the longer provider list (Claude first, more
// providers, 19 Nov 2026), Antigravity in place of Gemini CLI (1 Dec 2026: every
// earlier hash matched with only the option change undone). Each hash covers every rendered byte, including
// labels, classes and hotkeys.
const before = [
  "94de4f749d3dc4a8a4728cb1e10dd6be508490588c6290c00ff1e110c8189da7",
  "3bcac79d6d5afb2644c835dc044adcaea7c59c8ff216c3ca218cf827f063c7e4",
  "e314fcfd692c9572e437d883be3d72c85a948c4a47ed1bb7777d50bccbedd27f",
  "81c04dbacf194a4452c90ee31e10a36c619b96271e3eb2dde1b8dbc9f908fa5b",
  "48c4a795337d9f8d38f6016d196f58fd9222119b249e1fcd4da73f30fd40f326",
  "4ae5a3047279f2033ca2dfdceb72e326972d7ce83595ac9b47ce852586e9c284",
  "3508e63dd96945f4e26a601e9454056b12ce7707adbf47bf3f8c86ce0dd0fd24",
  "1521b2a06cd882a1495704ecbac1099800de515803e06a05bfba29b739caf931",
  "22549eb538ef2b0edafcc1c860123bc449c5448d19ff11ca59b3daaf350ffd77",
  "965ee7f1ab9925ce544635398162e9cbe85c87d3bf8e5f46735a0bc19fc042f7",
  "70ef686d65d1db5082a2e2fa5c79d70c62342b1375311d7fdeef1a33f1dc4291",
  "eb749300032cd30b558b695a1f1d1dcad46325faf1c986738e4df40b1257974e",
  "dd3cd9d7962698e7be8e5348b041ddba63785683469e3ca12fa63d5d23598d92",
  "b33a0de39aa9053bd304f1ccdd1b341ca50fe3320f1ae32b571507b461320f52",
  "56304eb578e969b0354ba5dccf95900b3ca539dd634b14f63cb4be9d95473768",
  "067dd3d64854aefe2f9b7b721585b7a6d2be9400a7b99dbe58af1779131c11d9",
  "214009dc19c1eec02289c97ad99f6314f57c21b37cd1599f95d432c5f5c37628",
  "17cc21999af25099180942f7d5ba1336d5f2279a9bb833fcd80c11ce9f4d1263",
  "b7073edb9beceb08a420656b1a4fd14a14765db0aa84f4faca08843605e674c5",
  "09e558e3f69ede252f2c20dfe241a91044c2ca6f98e9f15144bd7b740676797c",
  "2da3081aad9cedb9c0e7862917ae214471c308a466fac7bdf67972ab46428c5f",
  "82bb090996df961f36cb94864281e52bd56053b3d64f946172622579c976db88",
  "aa6e03cdd2280f2da9d011b5d97b2fbae752174728be7b72e593d23f0c584a09",
  "649cd91227b8b879e08a4c139c8e1daf5d5f3b8401c81881ac5e7a8529179a68",
  "c6e11293222dcb49147c8299afffccdbfaa2f5410490d68568bd39d35fbf2536",
  "c27f756539adc3dbf90d212b1e8687bbdade11b85a03bb6cfbb0b07bfedbfe96",
  "d244d25bfa9ab4a52d7b131a78d73a1b42a6ea7b5d99ca03f49e9780ed5c5a05",
  "b36c2939b2e61cd0216d3f1290cf3bd50b1c143abb98251c780f7d1ac759bc1f",
  "1ceb54d52d501f80f252c089d49baefa4529a69d1550e3c73c96d44201b0f55b",
  "cb0a59b1f62a389c39da22adb944af9775e00a1d42cd859b3d279869669b197a",
  "4781b438fb412be38ca941a3d2cf8b40a1ae3454825509f6055e8a6ad262b30a",
  "4507edad318ad8c5971a31a0f088794cde726c939f9fd364cdd21d85c89ee60d",
  "b7ab09f771cd2098297dec2519ce20c92cf5b1ec453245aca91d8005027b167a",
  "72245c018640f2880b9cf2e5c089b6dd5e7565109904df8cfd5423777a592af0",
  "076087550629357764217a7717c185d8a7a41b0363b0b1448ff010e8a48f28b6",
  "5d117dc035d490260d79c89089e2a038662f7e76da017bb333545c73f1e671b2",
  "fcaaf4345c01100fd9d9e2a329f62766f5593c96b77ed2ef904e487e3cbf59f3",
  "fb4e50ad6b1e0dbed14e1976eee0a4b94391299b3f9cbf885bbd8112b97dbdb8",
  "3b6d6877802960a9557a18e138a9ab79d275a27bf83ae2c73126ed3168b9ca09",
  "c5229ede227d1914d23aa2c9362acd73d6e6509686d2676a88be4f5a3d0cd697",
  "b4248723f183c36564b1877862a8007733530c9f164902918dfcf697375a42b3",
  "86a205e89b67b17326d038a9c2a1e5db6fcac85f7efdf3d8e952f5569599d29d",
  "ef8148f292182a571caad154d7221bef36adf2b1bbcc799f2bc366675bebfcfe",
  "50b930116d4b54fa4e18d37d3fd5f0493633a4b20659522d8aaa6888fa854568",
  "61f7480906049140a5047920ee6e5d20bb9fe954b1af8f29c2a1aae4017f45bc",
  "3f0abc615fa7251ebc7bda168b58a3cba904df5813d86a0788c91c27770659de",
  "897fd41863422e24e761bb7999cdf8e89a10c0c0e4656e97b6ea53ddef4596ae",
  "8362af9d409056407f4999f234a1b4c595bee0c67e671256a80c0c5741cd32b9",
  "0923c444683301c5b5f4d461bf92736fa080569c12be94afeca216c6a577e0be",
  "b12e7f08a175b4d4bbd9cb6de2654d61c23cdcad8f778009c0632f8d866b5494",
  "240840ca4bc22da9487e781906ba5ed3730d3d46a9a5b5500bc5b36114dd5166",
  "edf9bee155ebea9929802603f757c2fbf57fa8353a1d826c1f8fcdf55b7bc7f3",
  "a5cc37816c1a44e0705a8a3b926887501f1eeeb6a836a21f3fbcc5ee2df0354c",
  "1f0c8185cd217b2840727aa9f181fb689e037a03f103c3891556324cdb12f3f5",
  "114753e3c039c4471f1232be71547e63d933e9a04ff625c7a231d17710127ac1",
  "c8bdc929ac753a7f5ea4b9e5e8b918d6e6d5daefac14e339f0605662803d8410",
  "a72cf08144e0373982ead87eb6b6648a8e464beee5aab290caf8c5e9946eb40b",
  "05dfdc742a99eb24302e840f702b847068207b2bbf505fe9b8d0a8977bc834d0",
  "b443c97a04b1eecfc3803be1fb0638fe95dd50a2485ec84ccbb2737cb4d3c204",
  "5640ea8aeb9eee1896d72b222ee99505c5b8b146f35204095170933431a158b3",
  "4d1a747dea8c982722c65c5fbf5c8eb3c75bb298c066524080c2a7f9cda5de4b",
  "94f2e3836b4260e57efe731c63b9233706220029cdbcacdc3c59cb52dc142eb0",
  "114ff86eea5f2413c2ec61f81f697ec1cd64dcb9ab7f9888f9f3f1a69655ab48",
  "dc4478a41c7a34bbb6a9a5c32fcc1d2ce3bab801d057267fdee537baf54f2507",
  "8602f705b1a17b07cedbccb387bd4fce50fed4a2d670f4d88b2b2a058de13101",
  "c2807c10ffa39670a0339db195febbb2a43d635e56b8b2e32c44f9f139df2849",
  "75dcff2ffbbb98414464299261da0335491890b3e08b5c2e12f5ccb2f34720d2",
  "7b4105aaa666c2609f68c73ef734d96cc14ac59548be709ab4f8c9a6085f69ac"
];
const Component = await loadComponent(fileURLToPath(new URL('../app/AiConnectionSettings.jsx', import.meta.url)));
for (const [index, { name, props }] of cases.entries()) {
  test('connection settings remove only delegation controls: ' + name, () => {
    const html = markup(Component, props);
    assert.doesNotMatch(html, /Job routing|Lighter model|Allow lighter/);
    assert.equal(digest(html), before[index]);
  });
}

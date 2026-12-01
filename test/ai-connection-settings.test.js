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
// providers, 19 Nov 2026) and Antigravity (1 Dec 2026: every earlier hash matched
// with only its option removed). Each hash covers every rendered byte, including
// labels, classes and hotkeys.
const before = [
  "c209f27248cb31e76d2fdbd410876545ec431fab90047dcdc3f747cee6f06539",
  "1e2fe5d0ed791985fbcf46fbcf613f968027ae70ddb35ddfab17374cccd6e5af",
  "a8a25ad8b110df66b66e2ba8a81e82bf652ca9a2080610e283189cbf8ba95a19",
  "78ea357953997f14019ab78ee974e940a5eb91d73a88ac24b03cc0809e75137d",
  "2efebae685164f4263937b46e9f7e3735339e9c05b7b2ac597cbfd3bf018a7a6",
  "bb0551c6081a8f2bc2ced857adcd871b9b7bffd9e16ef581181a34a7d6a4939f",
  "856cd45cce9d77d84e9fcb29f459761939024219ebce26dd609ce017ddeda13d",
  "d737c36756746015db0d42d1f04a3c9f2b1cc6cff202e8478e6c0be4c3d64820",
  "0b88c38fe93a03fea055235de42bea5a724e8da8a3922c378625efee34ed6075",
  "b22aa16f0d2a036fc919181791d5b889f7203671c1c009c701b799bb300124e5",
  "2726a677d04261244a4f09ab4ca35cc5de121a41199802d7b0dc96a5cef0d89f",
  "7a64e04473457f55604e04d426e264c0fc46613c252a80226f3de0ca3229e8b7",
  "81c5b8d366718be91a7f23799f9b15365e4db11ef78650f230ff41b3e10fd2f3",
  "5d30de56ddd13ab12a627317c3ca23667d61c0429cd04f65a322e755088d4078",
  "5a569afe6f0fc55bef99fdb99a63930bcdf3948ef5a91eabf48fc0b5b054a6fa",
  "c0189fd3f4ee7bf57fcc69c5569b7ad26eef79f90f4719fdd43e85389012fa5f",
  "d068a695ed6a1f4f904b97412f840dec57fd85d2b45fbb82ff2edeec11a942e0",
  "0c26521ffd870d49509ba7f8f8b30b08e913ce61f055f7e8e0d0286457d6ebcd",
  "1119abdfcfd4a278b16c4f3f0c669c530dfa2d57914688fd8510400305f3f771",
  "5754ee9b9c5f8939dd1632000074160d5b0809f1ff0a0a33a4fba9db0112780f",
  "c34c21a7185f06e67ba53be13e52c973890e7856a752f222836dab12cfb56048",
  "974da855fea9cf76c5ad15beef5de47ae01f81e07088b65cddf9eac3a8a74e9b",
  "edcce495a59260cd2fda4d6a97dd235525efe3358a3669128c98400a49ceea14",
  "5ded6b21c75426383f29c847ade553dd61d6b7785793029a0586fb2687a6fdb5",
  "f730eee9e2b1ec1d2d57ea3ba3dc6e70f0e05657086936b3783ffa3816e41d1e",
  "7c3f11776fcebf95c3828a336fa48937729bc7d524d903b040d88f3f3e68b132",
  "4f740e7148670ed95d5f02a5a79b841e3108c56389eaa02d746c5a131cad930d",
  "8e3e1ca737fb31c09c5d24ff4666323919f26520a90ea34dd39e042f8da1990d",
  "ef56d86db1ccf7740a71783fe28e3f1a8a38fcfa1689e939b170b8c3c763a306",
  "6ec77b9257d8b14c74d640644d2e01066c15539ad383720145acb25cf099e2bc",
  "a22493cf388dbc801e9eef9fede6c4f766e0de1e76e3271d9cde8157cf127536",
  "387d950279c0c92fc7bd92ef2e5e24950865756584e37e116b4eb4ae90ba5e07",
  "3376edb7d894d5bb9ed7d0c523319fed08f6610c4a647be13bf07ce171f634ea",
  "4e9347238a2891834ad4f96ba58f6c18b43e23118c705e22ec0038d336668eac",
  "2a4099d704a379579d67912c5541f7f002e6c4d2e9096eacf1c1476d9491587d",
  "8a34971f07fa45e3a25541bf80e218a29c998bbdad27ac1b934c0a4dc7873e7c",
  "98e60ef9bd5ad69b48d0098f8cd9ac2b988332a6c4bc69be1a08ba5949f72cbd",
  "f6cab9dbba39e601eaa83747d948115237cea514d911a2a7e77e8a56b762e71c",
  "30877b771d155ae3b4f9cf92b13bb5a208439e903d4c08c1f0b00b3f42d044d6",
  "9bd6b32445945d74ab213a4e52a3c0e5e57f9353cdbceb5415e97ca28e674f04",
  "245b5a7f046b8ec132604a4788962da1c144878f682cf1e4128615207666fedf",
  "c749dab2ae0e8a382fc8c57fdb6faae495b42dc89c09a67407ee6126b7c7d2ae",
  "c2718b3ab95e61cb7f906e6fd0c37e1a73e5087232e6855687d68cd69d6ed62e",
  "2cf5dd05f1eddfc2b6051f74211db9e4df4b1834abdc9a82ef6b452abbbf90e0",
  "5b77653ed320c87852d924bc53e32cec6d18b1614a44b4950108f542a6f95a3e",
  "0a8186cdf560dcbcbb325db303025f935b41042d187578f2f42c4fc8853c48fa",
  "6c277c94cd1e721c3fe2e81122968e0e6bf1ec592005c99d1988488a217a12e4",
  "6a5864d5d34a92fdbadc8338c904fc5845b62cc115e98cffe3224ef234f62672",
  "8055e7e60ceabb79ec563fc2dedaf306d2b13ce3c3d077b60be9242ee8b9db0a",
  "7441a4a35fce02a63ecbf53da288f8f758dee7b345f903a994fccfd8c73ac3c1",
  "0a1eaefb800b655d3ed2af92b35c25e0894fb105eaedc998c7c19062374ce412",
  "12b9be91d3685ad1ea45003c312b7d19a4493b82933f3c4ce31c402117b28761",
  "f6215380b447fcc02fa2ad98b570cdcc47c3da2ee87fc5d047ab1158e95e2770",
  "2fb4496142bcfbc77b5c091659b8d63ea10ada00d4df7e71c02358d8f3801aaf",
  "c3a9bea24fee5f36435327b01c890aa48e57a8b53402d097ae6d6218adad1783",
  "67afe68caa613376c8184e3f8943c5d46863e3d39e6a08d8f01e3c4d611c4f6d",
  "4bed214c4abc2761d6b4f8caa18f4b30a1e3f2e7070364ea20f88dfbc6725813",
  "a204a3c52095c9ad8e4a02a0c3317073f1f67046ecda3ea78bb7ccfb32279306",
  "f83f3b90e69fef1bc60f979684c65c396457321582b803dc56bffc2218ff346e",
  "653bc1137a47208044b290e7b80208239f005818e73d5f82b4dca5caf9304027",
  "36d09aaff00b386992dbb419523ca5e26cecee793f64108b839e2026e72466cb",
  "93ce75af6f44cb525dd6b1602267ac984e60ceee2b01d2b7f55633a79d4e197b",
  "48c57e513679d7961bd8f0a8cebd946c535cc7433b76771806dd935fcfbb00aa",
  "d484760fe70a3d72315649f6f3194b8699471c552c4f9716795f55652e9adb7e",
  "c2e7d5bb15dab119ebd9a92f12332f0d757689192da5334538b439f9530eb1cf",
  "bd07e3ff23f5c36707e8960bc7bd6ea6f3b21b6de644e7c847fb81188bf32cb9",
  "98d3ae0435c7e33c38005466bc0ef02379cd90c46435c5ddf9ca6d490330d2c0",
  "21acc8d7be04626792bd4c44afefef1bd8bb6e4434734e7e1e35e9e0aaeaf1e5",
  "65265b680857b4ece74ae01ab09bd81001b91d74d100d513684213d6df87a54e",
  "b172db38db1febb8f3c1acb6d71e1450b95a329aed78979f52fa371bce7fceb8",
  "9cbc6f0fd98ae3f709331a7e65ba146629ddba7888e5fa1ba213424b807f4a2f",
  "974a1f55601b85fe64511da6713af886048bc0812eb7a651a9d8c8a40b1bdf55"
];
const Component = await loadComponent(fileURLToPath(new URL('../app/AiConnectionSettings.jsx', import.meta.url)));
for (const [index, { name, props }] of cases.entries()) {
  test('connection settings remove only delegation controls: ' + name, () => {
    const html = markup(Component, props);
    assert.doesNotMatch(html, /Job routing|Lighter model|Allow lighter/);
    assert.equal(digest(html), before[index]);
  });
}

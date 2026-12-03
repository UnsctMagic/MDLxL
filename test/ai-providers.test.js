import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { AI_TOOLS, AI_PLAN_TOOL } from '../src/ai-tools.js';
const { runApi, endpoint, sseEvents, effortFor } = createRequire(import.meta.url)('../electron/ai-providers.cjs');

async function fixture(t, handle) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    const data = JSON.parse(text || '{}');
    requests.push({ data, headers: req.headers });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    handle(data, res, requests.length);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  );
  return { url: `http://127.0.0.1:${server.address().port}/v1`, requests };
}
const event = (res, data) => res.write('data: ' + JSON.stringify(data) + '\n\n');
test('OpenAI-compatible provider drives a real streamed tool loop with fragmented arguments', async t => {
  const server = await fixture(t, (data, res, round) => {
    if (round === 1) {
      event(res, {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'call1', function: { name: 'mdlxl_read', arguments: '{"path":' } },
              ],
            },
          },
        ],
      });
      event(res, {
        choices: [
          {
            delta: { tool_calls: [{ index: 0, function: { arguments: '"/Geosets/0/Vertices"}' } }] },
            finish_reason: 'tool_calls',
          },
        ],
      });
    } else {
      assert.equal(data.messages.at(-1).role, 'tool');
      assert.match(data.messages.at(-1).content, /Float32Array/);
      event(res, {
        choices: [{ delta: { content: 'I can see the selected mesh.' }, finish_reason: 'stop' }],
      });
    }
    res.end();
  });
  const called = [],
    events = [],
    conversation = { messages: [] };
  await runApi({
    settings: { provider: 'compatible', baseUrl: server.url, model: 'test-model' },
    key: 'not-a-real-key',
    tools: AI_TOOLS,
    call: async (name, args) => {
      called.push({ name, args });
      return { value: { $type: 'Float32Array', $data: [1, 2, 3] } };
    },
    prompt: 'Inspect these',
    system: 'editor system',
    conversation,
    images: [],
    signal: new AbortController().signal,
    event: e => events.push(e),
  });
  assert.equal(called[0].name, 'mdlxl_read');
  assert.equal(server.requests.length, 2);
  assert.equal(server.requests[0].headers.authorization, 'Bearer not-a-real-key');
  assert.equal(
    events
      .filter(e => e.type === 'text')
      .map(e => e.text)
      .join(''),
    'I can see the selected mesh.',
  );
});
test('OpenAI API runs tools with a thinking effort through the Responses API', async t => {
  const server = await fixture(t, (data, res, round) => {
    if (round === 1) {
      event(res, { type: 'response.output_item.added', item: { type: 'function_call', call_id: 'call1', name: 'mdlxl_read', arguments: '' } });
      event(res, { type: 'response.output_item.done', item: { type: 'function_call', call_id: 'call1', name: 'mdlxl_read', arguments: '{"path":"/Geosets/0/Vertices"}' } });
      event(res, { type: 'response.completed', response: { usage: { input_tokens: 50, output_tokens: 5 } } });
    } else {
      const [user, toolCall, toolResult] = data.input;
      assert.deepEqual(user.content[0], { type: 'input_text', text: 'Inspect these' });
      assert.equal(user.content[1].type, 'input_image');
      assert.deepEqual(toolCall, { type: 'function_call', call_id: 'call1', name: 'mdlxl_read', arguments: '{"path":"/Geosets/0/Vertices"}' });
      assert.equal(toolResult.type, 'function_call_output');
      assert.match(toolResult.output, /Float32Array/);
      event(res, { type: 'response.output_text.delta', delta: 'I can see ' });
      event(res, { type: 'response.output_text.delta', delta: 'the mesh.' });
      event(res, { type: 'response.completed', response: { usage: { input_tokens: 80, output_tokens: 9 } } });
    }
    res.end();
  });
  const events = [],
    conversation = { messages: [] };
  await runApi({
    settings: { provider: 'openai', baseUrl: server.url, model: 'gpt-6-astra', effort: 'high' },
    key: 'k',
    tools: AI_TOOLS,
    call: async () => ({ value: { $type: 'Float32Array', $data: [1, 2, 3] } }),
    prompt: 'Inspect these',
    system: 'editor system',
    conversation,
    images: ['data:image/png;base64,iVBORw0KGgo='],
    signal: new AbortController().signal,
    event: e => events.push(e),
  });
  const first = server.requests[0].data;
  assert.equal(first.instructions, 'editor system');
  assert.deepEqual(first.reasoning, { effort: 'high' });
  assert.equal(first.reasoning_effort, undefined);
  assert.equal(first.tools[0].type, 'function');
  assert.equal(first.tools[0].strict, false);
  assert.equal(server.requests.length, 2);
  assert.equal(events.filter(e => e.type === 'text').map(e => e.text).join(''), 'I can see the mesh.');
  assert.equal(conversation.messages.at(-1).content, 'I can see the mesh.');
});
test('Claude API preserves tool IDs and returns tool errors for correction', async t => {
  const server = await fixture(t, (data, res, round) => {
    if (round === 1) {
      event(res, {
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'tool_use', id: 'tool1', name: 'mdlxl_capture', input: {} },
      });
      event(res, {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '{"target":"test"}' },
      });
      event(res, { type: 'message_delta', delta: { stop_reason: 'tool_use' } });
    } else {
      assert.equal(data.messages.at(-1).content[0].tool_use_id, 'tool1');
      assert.equal(data.messages.at(-1).content[0].is_error, true);
      event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      event(res, {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: 'Please open a viewport.' },
      });
      event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    }
    res.end();
  });
  const events = [];
  await runApi({
    settings: { provider: 'anthropic', baseUrl: server.url, model: 'test-claude' },
    key: 'test-key',
    tools: AI_TOOLS,
    call: () => {
      throw Error('No viewport');
    },
    prompt: 'Look',
    system: 'editor',
    conversation: { messages: [] },
    signal: new AbortController().signal,
    event: e => events.push(e),
  });
  assert.equal(server.requests.length, 2);
  assert.equal(events.findLast(e => e.type === 'text').text, 'Please open a viewport.');
});
test('Claude API drops reasoning signed for an older tool list and asks again', async t => {
  const bodies = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    bodies.push(JSON.parse(text));
    if (JSON.stringify(bodies.at(-1).messages).includes('"type":"thinking"')) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'messages.1.content.0: Invalid `signature` in `thinking` block. The `tools` list differs.' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
    event(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Carrying on.' } });
    event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  // A chat from before an update: its earlier answer carries signed reasoning.
  const conversation = {
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'Fix the skirt' }] },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 'Plan', signature: 'old' }, { type: 'text', text: 'Done.' }] },
    ],
  };
  const events = [];
  await runApi({
    settings: { provider: 'anthropic', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, model: 'test-claude' },
    key: 'test-key',
    tools: AI_TOOLS,
    call: () => ({}),
    prompt: 'Now the belly',
    system: 'editor',
    conversation,
    signal: new AbortController().signal,
    event: e => events.push(e),
  });
  assert.equal(bodies.length, 2, 'refused once, then asked again');
  assert.deepEqual(conversation.messages[1].content, [{ type: 'text', text: 'Done.' }], 'the old reasoning is gone, the answer stays');
  assert.equal(events.findLast(e => e.type === 'text').text, 'Carrying on.');
});
test('thinking effort reaches each connection in the form it accepts', async t => {
  assert.equal(effortFor({ provider: 'anthropic', model: 'claude-opus-5-5', effort: 'xhigh' }), 'xhigh');
  assert.equal(effortFor({ provider: 'anthropic', model: 'claude-opus-4-6', effort: 'xhigh' }), 'high', 'Claude 4.6 stops at high');
  assert.equal(effortFor({ provider: 'openai', model: 'gpt-6', effort: 'xhigh' }), 'high');
  assert.equal(effortFor({ provider: 'codex', effort: 'default' }), null);
  assert.equal(effortFor({ provider: 'codex' }), null);
  const server = await fixture(t, (data, res) => {
    event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Done.' } });
    event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    res.end();
  });
  const run = settings =>
    runApi({ settings: { provider: 'anthropic', baseUrl: server.url, ...settings }, key: 'k', tools: AI_TOOLS, call: () => ({ content: [] }), prompt: 'Look', system: 'editor', conversation: { messages: [] }, signal: new AbortController().signal, event: () => {} });
  await run({ model: 'claude-opus-5-5', effort: 'high' });
  await run({ model: 'claude-3-5-sonnet', effort: 'high' });
  const [modern, older] = server.requests.map(r => r.data);
  assert.deepEqual(modern.output_config, { effort: 'high' });
  assert.equal(modern.max_tokens, 64000, 'adaptive models get room to think and answer');
  assert.equal(older.output_config, undefined, 'older models keep their own settings');
  assert.equal(older.max_tokens, 16384);
});
test('Claude API web research: web tools only when on, searches show as steps, a paused turn continues', async t => {
  const server = await fixture(t, (data, res, round) => {
    if (round === 1) {
      event(res, { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: {} } });
      event(res, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"query":"wc3 skirt binding"}' } });
      event(res, {
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'web_search_tool_result', tool_use_id: 'srv1', content: [{ type: 'web_search_result', url: 'https://www.hiveworkshop.com/x', title: 'Binding', encrypted_content: 'e' }] },
      });
      event(res, { type: 'message_delta', delta: { stop_reason: 'pause_turn' } });
    } else if (round === 2) {
      // The paused assistant turn goes back exactly as received, without a cache mark.
      const last = data.messages.at(-1);
      assert.equal(last.role, 'assistant');
      assert.deepEqual(last.content[0], { type: 'server_tool_use', id: 'srv1', name: 'web_search', input: { query: 'wc3 skirt binding' } });
      assert.equal(last.content[1].type, 'web_search_tool_result');
      assert.ok(!JSON.stringify(last).includes('cache_control'));
      event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      event(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Classic groups share bones equally.' } });
      event(res, { type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://www.hiveworkshop.com/x' } } });
      event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    } else {
      event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Done.' } });
      event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    }
    res.end();
  });
  const events = [];
  const conversation = { messages: [] };
  const options = model => ({
    settings: { provider: 'anthropic', baseUrl: server.url, model },
    key: 'test-key',
    tools: AI_TOOLS,
    call: () => ({ content: [{ type: 'text', text: '{}' }] }),
    prompt: 'Look it up',
    system: 'editor',
    conversation,
    signal: new AbortController().signal,
    event: e => events.push(e),
  });
  await runApi({ ...options('claude-opus-5-5'), web: true });
  assert.equal(server.requests.length, 2);
  const types = server.requests[0].data.tools.filter(tool => tool.type).map(tool => tool.type);
  assert.deepEqual(types, ['web_search_20260209', 'web_fetch_20260209']);
  assert.ok(events.some(e => e.type === 'tool' && e.name === 'web_search' && e.detail.includes('skirt binding')));
  assert.ok(events.some(e => e.type === 'tool-result' && e.callId === 'srv1' && !e.error));
  assert.equal(conversation.messages.at(-1).content[0].citations.length, 1, 'citations stay with the text');
  // Older models get the basic web tools; with the switch off there are none.
  await runApi({ ...options('claude-haiku-5-5'), conversation: { messages: [] }, web: true });
  assert.deepEqual(server.requests[2].data.tools.filter(tool => tool.type).map(tool => tool.type), ['web_search_20250305', 'web_fetch_20250910']);
  await runApi({ ...options('claude-opus-5-5'), conversation: { messages: [] } });
  assert.ok(server.requests.at(-1).data.tools.every(tool => !tool.type));
});
test('Claude API caches the conversation and stops a prompt at its spending limit', async t => {
  const server = await fixture(t, (data, res) => {
    event(res, {
      type: 'message_start',
      message: { usage: { input_tokens: 1000, cache_creation_input_tokens: 200000, cache_read_input_tokens: 0 } },
    });
    event(res, {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'tool' + data.messages.length, name: 'mdlxl_context', input: {} },
    });
    event(res, { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5000 } });
    res.end();
  });
  const events = [];
  await assert.rejects(
    runApi({
      settings: { provider: 'anthropic', baseUrl: server.url, model: 'claude-opus-5-5', spendLimit: 2 },
      key: 'test-key',
      tools: AI_TOOLS,
      call: () => ({ content: [{ type: 'text', text: '{}' }] }),
      prompt: 'Look',
      system: 'editor',
      conversation: { messages: [] },
      signal: new AbortController().signal,
      event: e => events.push(e),
    }),
    /Stopped at about \$2\.\d\d/,
  );
  // Each round is about $1.10 here: the limit stops the prompt after the second.
  assert.equal(server.requests.length, 2);
  const [first, second] = server.requests.map(r => r.data);
  assert.deepEqual(first.tools.at(-1).cache_control, { type: 'ephemeral' });
  assert.deepEqual(first.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(second.messages.at(-1).content.at(-1).cache_control, { type: 'ephemeral' });
  assert.equal(second.messages.filter(m => JSON.stringify(m).includes('cache_control')).length, 1);
  assert.ok(events.filter(e => e.type === 'cost').every(e => e.usd > 0));
});
test('stream decoder handles CRLF across network chunks and Unicode', async () => {
  const chunks = ['data: {"text":"héllo"}\r', '\n\r', '\n'];
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  const actual = [];
  for await (const e of sseEvents({ body: stream })) actual.push(e);
  assert.deepEqual(actual, [{ text: 'héllo' }]);
});
test('partial stream does not get reported as a completed response', async t => {
  const server = await fixture(t, (_, res) => {
    event(res, { choices: [{ delta: { content: 'unfinished' } }] });
    res.end();
  });
  await assert.rejects(
    () =>
      runApi({
        settings: { provider: 'compatible', baseUrl: server.url, model: 'test' },
        tools: AI_TOOLS,
        call: () => {},
        prompt: 'x',
        system: 'x',
        conversation: { messages: [] },
        signal: new AbortController().signal,
        event: () => {},
      }),
    /before completion/,
  );
});
test('provider URLs permit local models and reject cleartext remote credentials', () => {
  assert.equal(endpoint('http://localhost:1234/v1/'), 'http://localhost:1234/v1');
  assert.throws(() => endpoint('http://remote.example/v1'), /HTTPS/);
  assert.throws(() => endpoint('https://key:secret@example.com/v1'), /HTTPS/);
});

test('tool details keep a short line from the whole input and stay JSON when long', async () => {
  const { toolDetail } = createRequire(import.meta.url)('../electron/ai-providers.cjs');
  const { applyAiEvent } = await import('../src/ai-transcript.js');
  assert.deepEqual(toolDetail({ path: '/Info' }), { detail: '{\n "path": "/Info"\n}' });
  assert.deepEqual(toolDetail('{"action":"search","query":"cape"}'), { detail: '{"action":"search","query":"cape"}', line: 'search' });
  assert.deepEqual(toolDetail('plain words'), { detail: 'plain words' });
  // A long script: its label comes from past the 4000-character cut.
  const script = toolDetail({ code: 'x'.repeat(9000), label: 'Recolour the cape' });
  assert.equal(script.line, 'Recolour the cape');
  assert.ok(script.detail.length <= 4001);
  assert.equal(JSON.parse(script.detail).label, 'Recolour the cape');
  // A long plan still reads as a plan.
  const plan = { cause: 'c'.repeat(3000), reach: 'Cape', keep: ['Body'], options: [{ fix: 'f'.repeat(3000), cost: 'Low' }], choice: 0, why: 'w'.repeat(3000) };
  const shown = JSON.parse(toolDetail(plan).detail);
  assert.equal(shown.reach, 'Cape');
  assert.equal(shown.options[0].cost, 'Low');
  // The console keeps the line with its step.
  const [, reply] = applyAiEvent([{ role: 'user', text: 'Go' }], { type: 'tool', callId: 'c', name: 'mdlxl_script', ...script });
  assert.equal(reply.parts[0].line, 'Recolour the cape');
});


test('many short plan entries keep valid display JSON, omission counts and the full input line', () => {
  const { toolDetail } = createRequire(import.meta.url)('../electron/ai-providers.cjs');
  const text = 'x'.repeat(62);
  const plan = { target: text, cause: text, reach: text, keep: Array(20).fill(text),
    options: Array.from({ length: 6 }, () => ({ fix: text, cost: text })), choice: 0,
    why: text, checks: Array(20).fill(text), label: 'Preserve the complete plan' };
  const before = structuredClone(plan);
  for (const input of [plan, JSON.stringify(plan, null, 1)]) {
    const result = toolDetail(input), shown = JSON.parse(result.detail);
    assert.ok(result.detail.length <= 4000);
    assert.equal(result.line, plan.label);
    assert.equal(shown.cause, plan.cause);
    assert.equal(shown.why, plan.why);
    assert.match(result.detail, /\+\d+ more/);
    for (const key of ['keep', 'options', 'checks']) {
      const entries = shown[key], marker = entries.at(-1);
      if (typeof marker === 'string' && /^\+\d+ more$/.test(marker)) {
        const omitted = Number(marker.match(/\d+/)[0]);
        assert.equal(entries.length - 1 + omitted, plan[key].length);
        assert.deepEqual(entries.slice(0, -1), plan[key].slice(0, entries.length - 1));
      } else assert.deepEqual(entries, plan[key]);
    }
    assert.deepEqual(plan, before, 'display shortening never mutates the tool arguments');
  }
});

test('very large and nested detail lists and records remain valid shortened JSON', () => {
  const { toolDetail } = createRequire(import.meta.url)('../electron/ai-providers.cjs');
  for (const input of [
    { values: Array.from({ length: 10000 }, (_, index) => index) },
    { nested: { values: Array.from({ length: 100 }, () => ({ values: Array(100).fill('short') })) } },
    Object.fromEntries(Array.from({ length: 1000 }, (_, index) => ['field' + index, index])),
  ]) {
    const result = toolDetail(input);
    assert.ok(result.detail.length <= 4000);
    assert.doesNotThrow(() => JSON.parse(result.detail));
    assert.match(result.detail, /\+\d+ more/);
  }
});

test('provider executes the complete plan while emitting only a shortened display copy', async t => {
  const text = 'x'.repeat(80);
  const plan = { target: text, cause: text, reach: text, keep: Array(20).fill(text),
    options: Array.from({ length: 6 }, () => ({ fix: text, cost: text })),
    choice: 0, why: text, checks: Array(20).fill(text) };
  const before = structuredClone(plan), events = [], calls = [];
  const server = await fixture(t, (data, res, round) => {
    event(res, { choices: [{ delta: round === 1 ? { tool_calls: [{ index: 0, id: 'long-plan',
      function: { name: 'mdlxl_plan', arguments: JSON.stringify(plan) } }] } : { content: 'Planned.' },
      finish_reason: round === 1 ? 'tool_calls' : 'stop' }] });
    res.end();
  });
  await runApi({ settings: { provider: 'compatible', baseUrl: server.url, model: 'test-model' },
    key: 'test-key', tools: [...AI_TOOLS, AI_PLAN_TOOL], prompt: 'Plan the change', system: 'editor',
    conversation: { messages: [] }, images: [], signal: new AbortController().signal,
    call: (name, args) => { calls.push({ name, args }); return { planned: true }; }, event: value => events.push(value) });
  assert.deepEqual(calls, [{ name: 'mdlxl_plan', args: before }]);
  const detail = events.find(value => value.type === 'tool' && value.name === 'mdlxl_plan').detail;
  assert.doesNotThrow(() => JSON.parse(detail));
  assert.match(detail, /\+\d+ more/);
  assert.deepEqual(plan, before);
});

// Owner, 18 Nov 2026: the Shield chat re-read every earlier picture and data dump on
// each of its 64 steps. The API itself now clears old tool results and earlier jobs'
// reasoning once the conversation is large, which keeps caching and reasoning valid.
test('Claude API asks the API to clear old tool results and reasoning, and works on without only the refused part', async t => {
  const reply = res => {
    event(res, { type: 'message_start', message: { usage: { input_tokens: 10 } } });
    event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Done.' } });
    event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    res.end();
  };
  const server = await fixture(t, (data, res) => reply(res));
  const notices = [];
  const options = (url, model) => ({
    settings: { provider: 'anthropic', baseUrl: url, model },
    key: 'k',
    tools: AI_TOOLS,
    call: () => ({ content: [] }),
    prompt: 'Look',
    system: 'editor',
    conversation: { messages: [] },
    signal: new AbortController().signal,
    event: value => value.type === 'provider-notice' && notices.push(value),
  });
  await runApi(options(server.url, 'claude-fable-5-2'));
  const { data, headers } = server.requests[0];
  assert.equal(headers['anthropic-beta'], 'context-management-2025-06-27,compact-2026-01-12');
  const [thinking, tools, compact] = data.context_management.edits;
  assert.deepEqual(thinking, { type: 'clear_thinking_20251015', keep: { type: 'thinking_turns', value: 1 } });
  assert.equal(tools.type, 'clear_tool_uses_20250919');
  assert.equal(tools.trigger.type, 'input_tokens');
  assert.ok(tools.clear_at_least.value >= 20000, 'each clear removes enough to pay for the cache rewrite');
  // Long jobs are summarised by the API past 100K input tokens, keeping what the job needs.
  assert.equal(compact.type, 'compact_20260112');
  assert.deepEqual(compact.trigger, { type: 'input_tokens', value: 100000 });
  assert.match(compact.instructions, /request.*plan.*verified.*work folder.*remaining work.*Do not call any tools/s);
  // A model without adaptive reasoning gets only the tool-result clearing.
  await runApi(options(server.url, 'claude-3-haiku-20240307'));
  assert.deepEqual(server.requests[1].data.context_management.edits.map(edit => edit.type), ['clear_tool_uses_20250919']);
  assert.equal(server.requests[1].headers['anthropic-beta'], 'context-management-2025-06-27');
  // A refusal of the feature is retried once without it; the prompt still runs.
  const seen = [];
  const refusing = http.createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    seen.push({ data: JSON.parse(text), beta: req.headers['anthropic-beta'] });
    if (seen.length === 1) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'context_management: this model does not support context editing' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    reply(res);
  });
  await new Promise(resolve => refusing.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { refusing.closeAllConnections(); refusing.close(resolve); }));
  await runApi(options(`http://127.0.0.1:${refusing.address().port}/v1`, 'claude-fable-5-2'));
  // Context editing refused: the clearing goes, compaction stays, and the chat says so.
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1].data.context_management.edits.map(edit => edit.type), ['compact_20260112']);
  assert.equal(seen[1].beta, 'compact-2026-01-12');
  assert.equal(notices.length, 2);
  assert.match(notices[0].text, /clearing of earlier reasoning/);
  assert.match(notices[1].text, /clearing of old tool results/);
  assert.match(notices[0].detail, /does not support context editing/);
});

// A busy or overloaded reply comes before any answer text: the request is asked again
// instead of ending the job. A real refusal (400) is not repeated.
test('API requests try again after a busy or overloaded reply, and stop on a real error', async t => {
  const event = (res, value) => res.write(`event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`);
  let busy = 2, seen = 0;
  const server = http.createServer(async (req, res) => {
    for await (const part of req) void part;
    seen++;
    if (req.url.includes('refuse')) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'bad request' } })); return; }
    if (busy-- > 0) { res.writeHead(seen === 1 ? 529 : 429, { 'content-type': 'application/json', 'retry-after': '0' }); res.end(JSON.stringify({ error: { message: 'Overloaded' } })); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    event(res, { type: 'message_start', message: { usage: { input_tokens: 10 } } });
    event(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Done.' } });
    event(res, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const options = url => ({ settings: { provider: 'anthropic', baseUrl: url, model: 'claude-3-haiku-20240307' }, key: 'k', tools: AI_TOOLS,
    call: () => ({ content: [] }), prompt: 'Look', system: 'editor', conversation: { messages: [] }, signal: new AbortController().signal, event: () => {} });
  await runApi(options(base + '/v1'));
  assert.equal(seen, 3, 'two busy replies, then the answer');
  seen = 0;
  await assert.rejects(runApi(options(base + '/refuse/v1')), /HTTP 400: bad request/);
  assert.equal(seen, 1, 'a real refusal is not asked again');
});

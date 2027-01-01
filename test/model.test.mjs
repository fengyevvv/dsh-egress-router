import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, decide, initial, isModelOrigin, modelSettings, nextCheck, safeError } from '../lib/model.js';
import { installModelRoute, probe } from '../lib/transport.js';
import { planFor, resolveEffective } from '../lib/policy.js';

const good = classify(401);
const down = { networkError: true, ok: false };
const fallback = 'http://fallback.example:8080/';
const auto = modelSettings({ modelMode: 'auto' }, fallback);
const tick = (state, direct, via, time = 10000) => decide(state, auto, direct, via, time);
const first = tick(initial('auto'), down, good);
const switched = tick(first, down, good);

test('new profiles do not point at a dedicated local proxy', () => {
  assert.equal(modelSettings({}, null).proxy, null);
  assert.equal(modelSettings({}, fallback).mode, 'direct');
  assert.equal(modelSettings({keepModelDirect:false}, fallback).mode, 'proxy');
  assert.equal(auto.proxy, fallback);
  assert.equal(modelSettings({modelMode:'proxy',modelProxy:'https://proxy.example'}, fallback).proxy,
    'https://proxy.example/');
});

test('direct mode supersedes the API preference and discards its proxy', () => {
  const s = modelSettings({mode:'direct', modelMode:'proxy', modelProxy:fallback}, fallback);
  assert.equal(s.mode, 'direct');
  assert.equal(s.proxy, null);
});

test('system mode does not reuse the last manual address when WinINET is off', () => {
  const config = resolveEffective({mode:'system', proxy:fallback});
  assert.equal(planFor(config, true).kind, 'fallback');
});

test('two consecutive failures and a working alternative are required', () => {
  assert.equal(first.route, 'direct');
  assert.equal(nextCheck(first, auto, down, good), 2000);
  assert.equal(switched.route, 'proxy');
  assert.equal(tick(tick(first, good, good), down, good).route, 'direct');
  assert.equal(tick(first, down, down).route, 'direct');
  assert.equal(tick(first, down, classify(403)).route, 'direct');
  assert.equal(tick(tick(switched, down, down), down, down).route, 'proxy');
});

test('return to direct requires three good probes and the cooldown', () => {
  let s = tick(switched, good, good, 40000);
  s = tick(s, good, good, 70000);
  s = tick(s, good, good, 100000);
  assert.equal(s.route, 'proxy');
  assert.equal(tick(s, good, good, 130000).route, 'direct');
  assert.equal(tick(switched, good, good, 150000).route, 'proxy');
});

test('a confirmed proxy outage allows early recovery to a healthy direct path', () => {
  assert.equal(tick(tick(switched, good, down), good, down).route, 'direct');
});

test('pinned modes never switch and HTTP responses are not network resets', () => {
  for (const mode of ['direct', 'proxy']) {
    assert.equal(decide(initial(mode), {mode}, down, down, 100).route, mode);
  }
  for (const code of [401, 402, 403, 429, 500, 503]) {
    assert.equal(tick(first, classify(code), good).route, 'direct');
  }
});

test('only the exact official HTTPS origin is eligible', () => {
  assert.ok(isModelOrigin('https://api.deepseek.com:443'));
  for (const url of ['http://api.deepseek.com', 'https://api.deepseek.com:8443',
    'https://api.deepseek.com.example.org', 'https://chat.deepseek.com']) {
    assert.equal(isModelOrigin(url), false);
  }
});

test('each request goes to one pool, and detaching restores the host dispatcher', async () => {
  const calls = [];
  let route = 'direct';
  class Agent {
    dispatch() { calls.push(this.name ?? 'direct'); return true; }
    close() { calls.push('closed'); }
  }
  class ProxyAgent extends Agent { name = 'proxy'; }
  const host = new Agent();
  host.name = 'host';
  let live = host;
  const u = { Agent, ProxyAgent, getGlobalDispatcher:() => live, setGlobalDispatcher:x => {live = x;} };
  const undo = installModelRoute(u, fallback, () => route);
  const req = {origin:'https://api.deepseek.com'};
  live.dispatch(req);
  route = 'proxy';
  live.dispatch(req);
  live.dispatch({origin:'https://other.example'});
  assert.deepEqual(calls, ['direct', 'proxy', 'host']);
  await undo();
  assert.equal(live, host);
  assert.deepEqual(calls.slice(-2), ['closed', 'closed']);
  const unpin = installModelRoute(u, null, () => route);
  assert.throws(() => live.dispatch(req), /unavailable/);
  await unpin();
});

test('anonymous probes use a separate pool, omit credentials and discard the body', async () => {
  let closed = 0;
  class Pool { async destroy() { closed++; } }
  let received;
  const mock = { Agent:Pool, ProxyAgent:Pool, async fetch(url, options) {
    received = options;
    return {status:401};
  }};
  const result = await probe(mock, fallback, 1000, new AbortController().signal);
  assert.ok(result.ok);
  assert.equal(received.method, 'HEAD');
  assert.equal(received.credentials, 'omit');
  assert.equal(received.redirect, 'manual');
  assert.equal(received.headers, undefined);
  assert.equal(received.body, undefined);
  assert.equal(closed, 1);
});

test('status never forwards arbitrary network errors', async () => {
  assert.equal(safeError({cause:{code:'ECONNRESET'}}), 'ECONNRESET');
  assert.equal(safeError({code:'CUSTOM_IDENTIFIER'}), 'NETWORK');
  const u = {
    Agent:class { async destroy() {} },
    async fetch() { throw new Error('An upstream error with private details'); }
  };
  const result = await probe(u, null, 1000, new AbortController().signal);
  assert.equal(result.error, 'NETWORK');
  assert.equal(result.message, undefined);
  assert.equal(result.networkError, true);
});

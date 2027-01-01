/**
 * dsh-egress-router 0.2.0
 * The DSH proxy API owns normal traffic. A narrow Undici dispatcher chooses
 * between two pools only for the official API. No account data is inspected.
 */
import { networkInterfaces } from 'node:os';
import { channel } from 'node:diagnostics_channel';
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy';
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment';
import z from '@deepseek-ai/schemastery';
import { applySystemDetection, DEFAULT_PROBE_URL, planFor, proxyOfEnv, resolveEffective } from './policy.js';
import { readSystem } from './windows-proxy.js';
import { decide, initial, modelSettings, nextCheck, safeError, isModelOrigin } from './model.js';
import { installModelRoute, probe } from './transport.js';

export const name = 'dsh-egress-router';
export const inject = [];
export const Config = z.object({
  enabled: z.boolean().default(true),
  mode: z.union([z.const('direct'), z.const('system'), z.const('manual')]).default('system'),
  proxy: z.string().default(''),
  keepModelDirect: z.boolean().default(true),
  modelMode: z.union([z.const('direct'), z.const('proxy'), z.const('auto')]),
  modelProxy: z.string().default(''),
  modelIntervalMs: z.number().default(30000),
  modelTimeoutMs: z.number().default(5000),
  cooldownMs: z.number().default(120000),
  noProxy: z.array(z.string()).default([]),
  emergencyDirectHosts: z.array(z.string()).default([]),
  fallbackToDirect: z.boolean().default(false),
  probeUrl: z.string().default(DEFAULT_PROBE_URL),
  probeIntervalMs: z.number().default(5000),
  probeTimeoutMs: z.number().default(2500)
}).volatile();
export const DISABLE_ENV = 'DSH_EGRESS_DISABLE';

function snapshotOf(values) {
	return {
		get(requested) {
			for (const candidate of [requested.toLowerCase(), requested.toUpperCase()]) {
				if (values[candidate] !== undefined) return { value: values[candidate], name: candidate };
			}
			return undefined;
		}
	};
}

/**
 * Read the launch environment's proxy variables.
 * @param {object} ctx - plugin context.
 * @returns {Record<string,string>} lowercase proxy names that were exported.
 */
function launchProxyValues(ctx) {
	const values = {};
	let env;
	try {
		env = launchEnvironmentOf(ctx);
	} catch {
		return values;
	}
	for (const key of ['http_proxy', 'https_proxy', 'all_proxy', 'no_proxy']) {
		const hit = env.get(key) ?? env.get(key.toUpperCase());
		const value = typeof hit?.value === 'string' ? hit.value.trim() : '';
		if (value !== '') values[key] = value;
	}
	return values;
}



function interfaceKey() {
  try {
    return Object.values(networkInterfaces()).flat()
      .filter(a => a && !a.internal && a.family === 'IPv4')
      .map(a => a.address).sort().join('|');
  } catch { return ''; }
}
const safeClose = (fn) => {
  if (!fn) return;
  try { void Promise.resolve(fn()).catch(() => {}); } catch {}
};
export function createEngine(ctx, logger, live) {
  const envValues = launchProxyValues(ctx);
  let stopped = false, settingsKey = '', planKey = '', system, net = '', u;
  let undoModel, undoGeneral, tickTimer, running, queued = false, refreshing = false;
  let direct = null, via = null, state = initial('auto'), due = 0, generalDue = 0, regDue = 0;
  let checked = 0, lastErrorTrigger = 0, proxyUp = true, lastManual = 0;
  let lastModelProxy;
  let view = { route: 'pending', checked: 0 };
  const lifetime = new AbortController();
  let cycle;
  function restore() {
    safeClose(undoModel);
    undoModel = null;
    safeClose(undoGeneral);
    undoGeneral = null;
    planKey = '';
  }
  async function install(plan, opt) {
    const newKey = JSON.stringify([plan.values, opt.proxy, opt.mode === 'direct']);
    if (newKey === planKey) return;
    restore();
    const dispose = await installProxyFromEnvironment(snapshotOf(plan.values),
      () => logger?.warn?.('dsh-egress-router: proxy configuration warning'));
    if (stopped) { safeClose(dispose); return; }
    undoGeneral = dispose;
    try {
      undoModel = installModelRoute(u, opt.proxy, () => state.route);
      planKey = newKey;
    } catch (e) {
      restore();
      throw e;
    }
  }

  async function update() {
    const c = live.get() ?? {};
    const now = Date.now();
    if (c.enabled === false) {
      restore(); settingsKey = ''; view = { route: 'disabled' }; return;
    }
    u ??= await import('undici');
    if (stopped) return;
    const key = JSON.stringify(c);
    const changed = key !== settingsKey;
    const keyNet = interfaceKey();
    const moved = keyNet !== net;
    if (c.mode === 'system' && (changed || moved || now >= regDue)) {
      regDue = now + 15000;
      const fresh = await readSystem();
      if (JSON.stringify(system) !== JSON.stringify(fresh)) { generalDue = 0; due = 0; }
      system = fresh;
    }
    if (stopped) return;
    let general = resolveEffective(c, { envValues });
    if (general.mode === 'system') general = applySystemDetection(system, general);
    const ordinary = general.mode === 'direct' ? null : general.proxyUrl ?? proxyOfEnv(general.envValues);
    const opt = modelSettings(c, ordinary);
    const old = view;
    const modelChanged = old.mode !== opt.mode || lastModelProxy !== opt.proxy;
    if (changed || moved || modelChanged) {
      settingsKey = key; net = keyNet; generalDue = due = checked = 0;
      direct = via = null;
      if (moved || modelChanged) state = initial(opt.mode);
      lastModelProxy = opt.proxy;
    }
    if (!ordinary || general.probeIntervalMs === 0) proxyUp = true;
    if (general.mode === 'manual' && !ordinary) throw new Error('Invalid manual proxy URL');
    // Keep the stable general configuration for non-API destinations.
    const plan = planFor(general, proxyUp);
    await install(plan, opt);
    if (stopped) return;
    const render = () => {
      view = {
        route: state.route, reason: state.reason, mode: opt.mode,
        direct, via, checked, changed: state.changed,
        hasGeneralProxy: Boolean(ordinary),
        proxySource: !opt.proxy ? 'none' : c.modelProxy?.trim() ? 'dedicated' : 'general',
        emergency: !proxyUp && planFor(general,proxyUp).emergency === true,
        failures: state.failures, recoveries: state.recoveries,
        generalMode: general.mode, proxyUp, version: '0.2.0'
      };
    };
    render();
    const tasks = [];
    cycle = new AbortController();
    const signal = AbortSignal.any([lifetime.signal, cycle.signal]);
    if (ordinary && general.probeIntervalMs > 0 && now >= generalDue) {
      generalDue = now + general.probeIntervalMs;
      tasks.push(probe(u, ordinary, Math.floor(general.probeTimeoutMs), signal, general.probeUrl)
        .then(result => { if (!signal.aborted) proxyUp = result.ok; }));
    }
    if (now >= due) {
      refreshing = true;
      due = now + opt.interval;
      tasks.push(Promise.all([
        opt.mode === 'proxy' ? null : probe(u, null, Math.floor(opt.timeout), signal),
        opt.mode === 'direct' ? null : opt.proxy
          ? probe(u, opt.proxy, Math.floor(opt.timeout), signal)
          : { ok:false, error:'NO_PROXY', networkError:true }
      ]).then(([d, p]) => {
        if (signal.aborted || stopped) return;
        direct = d; via = p; checked = Date.now();
        const previous = state.route;
        state = decide(state, opt, direct, via, checked);
        if (state.route !== previous) {
          logger?.info?.('dsh-egress-router: api.deepseek.com → ' + state.route + ' (' + state.reason + ')');
        }
        due = Math.min(due, checked + nextCheck(state, opt, direct, via));
        refreshing = false;render();
      }));
    }
    await Promise.all(tasks);
    if (stopped || signal.aborted) return;
    await install(planFor(general, proxyUp), opt);
    if (!stopped) render();
  }
  function start() {
    if (stopped) return;
    if (running) { queued = true; return running; }
    clearTimeout(tickTimer);
    running = update().catch(e => {
      view = { ...view, route: 'error', error: safeError(e) };
      logger?.warn?.('dsh-egress-router: check failed (' + safeError(e) + ')');
    }).finally(() => {
      running = undefined; refreshing = false;
      if (stopped) return;
      const delay = queued ? 0 : !due || view.route === 'error' || view.route === 'disabled' ? 2500 :
        Math.min(2500, Math.max(400, due - Date.now()));
      queued = false; tickTimer = setTimeout(start, delay); tickTimer.unref?.();
    });
    return running;
  }
  function refresh(reason) {
    if (stopped) return;
    const now = Date.now();
    if (reason === 'edit') { cycle?.abort(); settingsKey = ''; regDue = 0; }
    else if (reason === 'transport') {
      if (now - lastErrorTrigger < 1500 || view.mode !== 'auto') return;
      lastErrorTrigger = now;
    } else {
      if (now - lastManual < 1200 || refreshing) return;
      lastManual = now;
    }
    due = 0;
    return start();
  }
  return {
    start, refresh,
    status: () => ({ ...view, checking: refreshing }),
    stop: () => {
      stopped = true;
      clearTimeout(tickTimer);
      lifetime.abort();
      restore();
    }
  };
}

export function apply(ctx, config) {
  if (process.env[DISABLE_ENV] === '1') return;
  const live = typeof config?.get === 'function' ? config : { get: () => config };
  const engine = createEngine(ctx, ctx.logger, live);
  ctx.effect(() => () => engine.stop());
  ctx.on('loader/volatile-update', () => { void engine.refresh('edit'); });
  // No request bodies, response headers, account details or tokens are stored.
  // HEAD probes cannot recursively trigger this POST-only listener.
  const errors = channel('undici:request:error');
  function transport({ request, error } = {}) {
    if (request?.method !== 'POST' || !isModelOrigin(request.origin)) return;
    if (error?.name === 'AbortError' || error?.code === 'UND_ERR_ABORTED') return;
    void engine.refresh('transport');
  }
  errors.subscribe(transport);
  ctx.effect(() => () => { errors.unsubscribe(transport); });
  ctx.on('session/event', (_session, event) => {
    if (event?.type === 'llm/retry' && event.data?.failure?.code === 'TRANSPORT' &&
        /^deepseek(?:-|$)/.test(event.data?.provider ?? '')) void engine.refresh('transport');
  });
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
  });
  ctx.inject(['connection'], child => {
    child.effect(() => child.connection.fetch.register({
      path: '/api/egress-router.status', methods: ['GET','POST'], requestBody: 'buffered',
      fetch: async request => {
        if (request.method === 'POST') await engine.refresh('manual');
        return Response.json(engine.status(), { headers: { 'cache-control': 'no-store' } });
      }
    }), 'dsh-egress-router: model connectivity status');
  });
  // Delay setup until the host has installed its baseline dispatcher.
  setImmediate(() => { void engine.start(); });
}

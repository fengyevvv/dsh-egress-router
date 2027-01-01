import { MODEL_URL, classify, isModelOrigin, safeError } from './model.js';

// Real requests and anonymous probes have separate pools. A probe always creates
// a fresh connection, otherwise a stale keep-alive can hide a broken network.
export async function probe(u, proxy, timeout, signal, target = MODEL_URL) {
  const started = Date.now();
  let agent;
  try {
    const options = { allowH2: false, connectTimeout: timeout };
    agent = proxy ? new u.ProxyAgent({ ...options, uri: proxy }) : new u.Agent(options);
    const response = await u.fetch(target, {
      method: target === MODEL_URL ? 'HEAD' : 'GET',
      redirect: 'manual', dispatcher: agent, credentials: 'omit',
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)])
    });
    const ms = Date.now() - started;
    await response.body?.cancel().catch(() => {});
    if (target !== MODEL_URL) return { ok: response.status >= 200 && response.status < 500, ms };
    return { ...classify(response.status), ms };
  } catch (err) {
    return { ok: false, networkError: true, error: safeError(err), ms: Date.now() - started };
  } finally {
    if (agent) await agent.destroy().catch(() => {});
  }
}

// Do not replace fetch or alter headers. The host handles every other origin.
// Changing route only selects the pool for a subsequent dispatch.
export function installModelRoute(u, proxy, current) {
  const base = u.getGlobalDispatcher();
  const direct = new u.Agent({ allowH2: false });
  const tunnel = proxy ? new u.ProxyAgent({ uri: proxy, allowH2: false }) : null;
  let retired = false;
  function dispatch(options, handler) {
    if (retired || !isModelOrigin(options?.origin)) return base.dispatch(options, handler);
    if (current() === 'proxy') {
      if (!tunnel) throw new Error('DeepSeek proxy is unavailable. Check the model proxy address.');
      return tunnel.dispatch(options, handler);
    }
    return direct.dispatch(options, handler);
  }
  const router = new Proxy(base, {
    get(target, prop) {
      if (prop === 'dispatch') return dispatch;
      const item = Reflect.get(target, prop, target);
      return typeof item === 'function' && prop !== 'constructor' ? item.bind(target) : item;
    }
  });
  try { u.setGlobalDispatcher(router); }
  catch (e) { void direct.close(); void tunnel?.close(); throw e; }
  // Undici 8 presents a different object to legacy consumers.
  const installed = u.getGlobalDispatcher();
  return () => {
    retired = true;
    if (u.getGlobalDispatcher() === installed) u.setGlobalDispatcher(base);
    // close() waits for ongoing streams; no destroy, no request replay.
    return Promise.allSettled([direct.close(), tunnel?.close()]);
  };
}

// State transitions are deterministic and independent of timers or network I/O.
import { normalizeProxyUrl } from './policy.js';

export const MODEL_URL = 'https://api.deepseek.com/anthropic/v1/messages';
export function isModelOrigin(origin) {
  try { return new URL(String(origin)).origin === 'https://api.deepseek.com'; }
  catch { return false; }
}

function clamp(input, lo, hi, def) {
  return Number.isFinite(input) ? Math.max(lo, Math.min(input, hi)) : def;
}
export function modelSettings(c, general) {
  const mode = c.mode === 'direct' ? 'direct' :
    ['auto','direct','proxy'].includes(c.modelMode) ? c.modelMode :
      (c.keepModelDirect === false ? 'proxy' : 'direct');
  const input = String(c.modelProxy ?? '').trim();
  return {
    mode, proxy: mode === 'direct' ? null : (input ? normalizeProxyUrl(input) : general ?? null),
    interval: clamp(c.modelIntervalMs, 10000, 300000, 30000),
    timeout: clamp(c.modelTimeoutMs, 1000, 15000, 5000),
    cooldown: clamp(c.cooldownMs, 10000, 600000, 120000)
  };
}
export function initial(mode) {
  return { route: mode === 'proxy' ? 'proxy' : 'direct', failures: 0, recoveries: 0,
    changed: 0, proxyFailures: 0, reason: mode === 'auto' ? 'start' : 'manual' };
}
// Only transport failures count. 4xx/5xx responses from an authenticated request
// are not events for this state machine. The anonymous probe expects HTTP 401.
export function decide(prev, settings, direct, proxy, now) {
  if (settings.mode !== 'auto') return initial(settings.mode);
  const result = {
    ...prev, failures: direct?.networkError ? prev.failures + 1 : 0,
    recoveries: direct?.ok ? prev.recoveries + 1 : 0,
    proxyFailures: proxy?.networkError ? prev.proxyFailures + 1 : 0
  };
  const change = (route, reason) => ({
    ...initial('auto'), route, changed: now, reason
  });
  if (prev.route === 'direct' && result.failures >= 2 && proxy?.ok)
    return change('proxy', 'directDown');
  if (prev.route === 'proxy' && result.recoveries >= 3 && now - prev.changed >= settings.cooldown)
    return change('direct', 'restored');
  // A broken preferred path should never trap the user for two minutes.
  if (prev.route === 'proxy' && result.proxyFailures >= 2 && direct?.ok)
    return change('direct', 'proxyDown');
  return result;
}

export function nextCheck(s, settings, direct, proxy) {
  if (settings.mode === 'auto') {
    if (s.route === 'direct' && s.failures === 1 && proxy?.ok) return 2000;
    if (s.route === 'proxy' && s.proxyFailures === 1 && direct?.ok) return 2000;
    if (direct?.networkError && proxy?.networkError) return Math.min(10000, settings.interval);
  }
  return settings.interval;
}

// Do not serialize arbitrary system errors or connection parameters to clients.
const PUBLIC_ERRORS = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET',
  'ECONNREFUSED', 'ECONNABORTED', 'UND_ERR_SOCKET', 'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
]);
export function safeError(e) {
  const x = e?.cause?.code ?? e?.code;
  if (e?.name === 'TimeoutError' || x === 'UND_ERR_CONNECT_TIMEOUT' || x === 'ETIMEDOUT') return 'TIMEOUT';
  if (e?.name === 'AbortError') return 'ABORTED';
  return PUBLIC_ERRORS.has(x) ? x : 'NETWORK';
}
export function classify(status) {
  // A redirect, a proxy login page or an access denial is not usable confirmation.
  const ok = [200,204,400,401,404,405,422].includes(status);
  return { ok, status, networkError: false };
}

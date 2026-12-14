'use strict';

// All periodic Firestore maintenance jobs share one quota back-off window.
// A quota error pauses every sweep for ten minutes instead of retrying on
// each timer tick and competing with interactive requests such as login.
const QUOTA_BACKOFF_MS = 10 * 60 * 1000;
let pausedUntil = 0;
let quotaPauseLogged = false;
const running = new Set();

function isQuotaExceeded(error) {
  const code = String(error?.code ?? '');
  const message = `${error?.message || ''} ${error?.details || ''}`;
  return code === '8' || code === 'RESOURCE_EXHAUSTED' ||
    /RESOURCE_EXHAUSTED|quota exceeded|quota_failure/i.test(message);
}

async function runSweep(name, work) {
  const now = Date.now();
  if (now < pausedUntil) return false;
  if (pausedUntil && now >= pausedUntil) {
    pausedUntil = 0;
    quotaPauseLogged = false;
    console.log('[NT Sweeps] Quota back-off ended; background sweeps resumed.');
  }
  if (running.has(name)) return false;
  running.add(name);
  try {
    await work();
    return true;
  } catch (error) {
    if (isQuotaExceeded(error)) {
      pausedUntil = Date.now() + QUOTA_BACKOFF_MS;
      if (!quotaPauseLogged) {
        console.error('[NT Sweeps] Quota exceeded, sweeps paused for 10 minutes.');
        quotaPauseLogged = true;
      }
      return false;
    }
    console.error(`[NT Sweeps] ${name}:`, error?.message || error);
    return false;
  } finally {
    running.delete(name);
  }
}

module.exports = { runSweep, isQuotaExceeded };

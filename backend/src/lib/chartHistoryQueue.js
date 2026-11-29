/**
 * Rate-limited queue for Kite historical API (max 2 requests/sec).
 */
const MAX_PER_SECOND = 2;
const INTERVAL_MS = 1000 / MAX_PER_SECOND;

const queue = [];
let draining = false;
let lastStartedAt = 0;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function drain() {
  if (draining) return;
  draining = true;
  while (queue.length > 0) {
    const elapsed = Date.now() - lastStartedAt;
    if (elapsed < INTERVAL_MS) {
      await sleep(INTERVAL_MS - elapsed);
    }
    const job = queue.shift();
    lastStartedAt = Date.now();
    try {
      const result = await job.fn();
      job.resolve(result);
    } catch (err) {
      job.reject(err);
    }
  }
  draining = false;
}

export function enqueueChartHistory(fn, { priority = "normal" } = {}) {
  return new Promise((resolve, reject) => {
    const job = { fn, resolve, reject };
    if (priority === "high") queue.unshift(job);
    else queue.push(job);
    drain();
  });
}

export function getChartHistoryQueueSize() {
  return queue.length;
}

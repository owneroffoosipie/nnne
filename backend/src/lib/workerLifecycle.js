import { execSync } from 'child_process';

/** SIGTERM stale forked workers that outlived a restart (same parent PID). */
export function killStaleChildWorkers(scriptBasename) {
  if (!scriptBasename) return;
  try {
    execSync(
      `pgrep -P ${process.pid} -f '${scriptBasename}' 2>/dev/null | xargs -r kill -TERM 2>/dev/null`,
      { stdio: 'ignore', shell: '/bin/bash' }
    );
  } catch {}
}

export function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Stop a forked worker and wait briefly before starting a replacement. */
export async function stopWorkerProcess(proc, { graceMs = 2500 } = {}) {
  if (!proc || proc.killed) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {}
      resolve();
    }, graceMs);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      proc.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

export async function prepareWorkerRestart(scriptBasename, currentProc, { settleMs = 300 } = {}) {
  await stopWorkerProcess(currentProc);
  killStaleChildWorkers(scriptBasename);
  // LSE needs a longer settle so remote slots release before a new worker connects.
  await waitMs(settleMs);
}

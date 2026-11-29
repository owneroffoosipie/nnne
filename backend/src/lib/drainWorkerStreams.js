/** Prevent worker stdout/stderr pipe deadlocks when stdio is piped. */
export function drainWorkerStreams(child) {
  if (!child) return;
  if (child.stdout) child.stdout.on('data', () => {});
  if (child.stderr) child.stderr.on('data', () => {});
}

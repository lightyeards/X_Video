const progressSubscribers = new Map();

// ── Throttled progress emission ──
const lastProgress = new Map();

export function emitProgress(videoId, data) {
  const now = Date.now();
  const prev = lastProgress.get(videoId);
  const terminal = ['completed', 'error', 'stopped', 'paused'].includes(data.status);

  if (!terminal && prev && now - prev.time < 300) {
    return;
  }

  let speed = 0;
  if (prev && data.bytes > prev.bytes && now > prev.time) {
    speed = Math.round(((data.bytes - prev.bytes) / (now - prev.time)) * 1000);
  }

  lastProgress.set(videoId, { time: now, bytes: data.bytes || 0 });
  if (terminal) {
    lastProgress.delete(videoId);
  }

  const payload = { videoId, ...data, speed };
  for (const cb of progressSubscribers.values()) {
    try { cb(payload); } catch { /* ignore */ }
  }
}

export function subscribeProgress(callback) {
  progressSubscribers.set(callback, callback);
  return () => progressSubscribers.delete(callback);
}

export function emitSyncProgress(data) {
  const payload = { type: 'sync', ...data };
  for (const cb of progressSubscribers.values()) {
    try { cb(payload); } catch { /* ignore */ }
  }
}

import fs from 'node:fs';
import path from 'node:path';
import { db } from '../../db/database.js';
import {
  getVideoById,
  updateVideoFile,
  updateVideoStatus,
  updateVideoTempFile,
  batchUpdateVideoStatus,
} from '../../db/videoRepository.js';
import {
  getDownloadRoot,
  getMinDownloadSpeed,
  getMaxConcurrentDownloads,
} from '../storeService.js';
import { ensureDir } from '../../utils/fs.js';
import { buildFileName, cleanTempFiles, isNetworkError } from './downloadUtils.js';
import { emitProgress } from './progressBus.js';
import { downloadBinaryWithProgress } from './chunkDownloader.js';

const activeJobs = new Map(); // videoId -> { controller, tempPath, action, slowCount }
const startingJobs = new Set(); // videoIds currently starting (between concurrency check and activeJobs.set)
const requestedQueue = []; // explicit pending queue (FIFO)
const requestedIds = new Set();
const backupQueue = []; // pre-staged backup queue (up to 3 * concurrency)
const backupIds = new Set();
const slowPausedQueue = []; // slow-paused jobs waiting for a fresh slot (FIFO)
const slowPausedIds = new Set();
const SPEED_CHECK_WINDOW_MS = 30_000;
const SLOW_PAUSE_COOLDOWN_MS = 60_000;
const SLOW_PAUSE_MAX_RECENT = 2;
let recentSlowPauses = [];
let queueFrozen = false;
let autoPausedForNetwork = false;

function activeJobCount() {
  return activeJobs.size + startingJobs.size;
}

function getBackupTargetSize() {
  return Math.max(1, getMaxConcurrentDownloads() * 3);
}

function getScheduledWindowSize() {
  return getMaxConcurrentDownloads() + getBackupTargetSize();
}

function getScheduledCount() {
  return activeJobCount() + backupQueue.length;
}

function hasScheduledJob(id) {
  return activeJobs.has(id) || startingJobs.has(id) || requestedIds.has(id) || backupIds.has(id) || slowPausedIds.has(id);
}

function enqueueRequest(videoId, front = false) {
  const id = Number(videoId);
  if (!id || hasScheduledJob(id)) return false;
  requestedIds.add(id);
  if (front) {
    requestedQueue.unshift(id);
  } else {
    requestedQueue.push(id);
  }
  return true;
}

function nextRequestedId() {
  while (requestedQueue.length > 0) {
    const id = requestedQueue.shift();
    requestedIds.delete(id);
    if (!activeJobs.has(id) && !startingJobs.has(id) && !backupIds.has(id) && !slowPausedIds.has(id)) {
      return id;
    }
  }
  return null;
}

function addBackup(videoId) {
  const id = Number(videoId);
  if (!id || activeJobs.has(id) || startingJobs.has(id) || backupIds.has(id) || slowPausedIds.has(id)) {
    return false;
  }
  backupIds.add(id);
  backupQueue.push(id);
  return true;
}

function nextBackupId() {
  while (backupQueue.length > 0) {
    const id = backupQueue.shift();
    backupIds.delete(id);
    if (!activeJobs.has(id) && !startingJobs.has(id) && !slowPausedIds.has(id)) {
      return id;
    }
  }
  return null;
}

function rememberSlowPaused(videoId) {
  const id = Number(videoId);
  if (!id || slowPausedIds.has(id)) return;
  slowPausedIds.add(id);
  slowPausedQueue.push(id);
}

function forgetSlowPaused(videoId) {
  const id = Number(videoId);
  if (!slowPausedIds.has(id)) return;
  slowPausedIds.delete(id);
  const idx = slowPausedQueue.indexOf(id);
  if (idx >= 0) slowPausedQueue.splice(idx, 1);
}

function nextSlowPausedId() {
  while (slowPausedQueue.length > 0) {
    const id = slowPausedQueue.shift();
    slowPausedIds.delete(id);
    const v = getVideoById(id);
    if (v && v.status === 'paused' && !activeJobs.has(id) && !startingJobs.has(id)) {
      return id;
    }
  }
  return null;
}

function nextActiveCandidate(preferSlow = true) {
  const nextBackup = nextBackupId();
  if (nextBackup) return nextBackup;
  if (preferSlow) {
    const slowId = nextSlowPausedId();
    if (slowId) return slowId;
  }
  return nextRequestedId();
}

function refillBackupQueue() {
  if (queueFrozen) return;
  const target = getBackupTargetSize();
  while (backupQueue.length < target) {
    const nextId = nextRequestedId();
    if (!nextId) break;
    addBackup(nextId);
  }
}

function scheduleMoreDownloads({ preferSlow = true } = {}) {
  if (queueFrozen) return;
  refillBackupQueue();
  const maxConc = getMaxConcurrentDownloads();
  while (activeJobCount() < maxConc) {
    const nextId = nextActiveCandidate(preferSlow);
    if (!nextId) break;
    startVideoDownload(nextId);
    refillBackupQueue();
  }
}

function freezeQueue() {
  queueFrozen = true;
}

function markQueued(videoId) {
  const video = getVideoById(videoId);
  if (!video || video.status === 'completed' || video.status === 'downloading') return;
  if (video.status !== 'queued') {
    updateVideoStatus(videoId, 'queued', '');
  }
  emitProgress(videoId, { status: 'queued', bytes: video.temp_size_bytes || 0, total: video.file_size_bytes || 0, percent: 0 });
}

function unfreezeQueue(priorityIds = []) {
  queueFrozen = false;
  autoPausedForNetwork = false;
  for (let i = priorityIds.length - 1; i >= 0; i -= 1) {
    const id = Number(priorityIds[i]);
    if (!id) continue;
    markQueued(id);
    enqueueRequest(id, true);
  }
  scheduleMoreDownloads();
}

function noteDownloadBytes(videoId, bytes) {
  const job = activeJobs.get(videoId);
  if (!job || !bytes) return;
  job.windowBytes = (job.windowBytes || 0) + bytes;
  job.lastBytesAt = Date.now();
}

function checkDownloadSpeed(videoId) {
  const job = activeJobs.get(videoId);
  if (!job || job.action) return;
  const minKB = getMinDownloadSpeed();
  if (!minKB || minKB <= 0) return;

  const now = Date.now();
  const elapsed = now - (job.windowStart || now);
  if (elapsed < SPEED_CHECK_WINDOW_MS) return;

  const speedKB = (job.windowBytes || 0) / 1024 / (elapsed / 1000);
  job.windowStart = now;
  job.windowBytes = 0;

  if (speedKB < minKB) {
    job.slowCount = (job.slowCount || 0) + 1;
    if (job.slowCount >= 2) {
      recentSlowPauses = recentSlowPauses.filter((t) => now - t < SLOW_PAUSE_COOLDOWN_MS);
      if (recentSlowPauses.length >= SLOW_PAUSE_MAX_RECENT) {
        job.slowCount = 0;
        return;
      }
      recentSlowPauses.push(now);
      job.slowCount = 0;
      job.action = 'pause';
      job.slowPaused = true;
      rememberSlowPaused(videoId);
      job.controller.abort();
    }
  } else {
    job.slowCount = 0;
  }
}

export async function startVideoDownload(videoId) {
  const id = Number(videoId);
  if (activeJobs.has(id) || startingJobs.has(id)) {
    return getVideoById(id);
  }
  const video = getVideoById(id);
  if (!video) throw new Error(`Video ${id} not found`);

  if (!video.media_url) {
    throw new Error('Missing downloadable media_url');
  }

  // Concurrency check (atomic via startingJobs)
  const maxConc = getMaxConcurrentDownloads();
  if (activeJobCount() >= maxConc) {
    markQueued(id);
    enqueueRequest(id);
    refillBackupQueue();
    return getVideoById(id);
  }

  startingJobs.add(id);

  let speedTimer;
  try {
    const rootDir = getDownloadRoot();
    const authorDir = path.join(rootDir, video.author_handle || 'unknown');
    ensureDir(authorDir);

    const fileName = buildFileName(video);
    const finalPath = path.join(authorDir, fileName);
    const tempPath = `${finalPath}.part`;

    // Check for existing partial file to resume
    let startByte = 0;
    if (fs.existsSync(tempPath)) {
      startByte = fs.statSync(tempPath).size;
    }

    const controller = new AbortController();
    const job = {
      controller,
      tempPath,
      action: null,
      slowCount: 0,
      slowPaused: false,
      windowStart: Date.now(),
      windowBytes: 0,
      lastBytesAt: Date.now(),
    };
    activeJobs.set(id, job);
    startingJobs.delete(id);

    updateVideoTempFile(id, tempPath, startByte);
    updateVideoStatus(id, 'downloading', '');
    emitProgress(id, { status: 'downloading', bytes: startByte, total: video.file_size_bytes || 0, percent: 0 });

    speedTimer = setInterval(() => checkDownloadSpeed(id), 10_000);

    try {
      const size = await downloadBinaryWithProgress(video.media_url, tempPath, id, startByte, controller, noteDownloadBytes);
      clearInterval(speedTimer);

      // Rename .part to final .mp4
      if (fs.existsSync(tempPath)) {
        fs.renameSync(tempPath, finalPath);
      }

      const finalSize = fs.existsSync(finalPath) ? fs.statSync(finalPath).size : size;
      updateVideoFile(id, finalPath, finalSize);
      updateVideoTempFile(id, '', 0);
      emitProgress(id, { status: 'completed', bytes: finalSize, total: finalSize, percent: 100 });
      activeJobs.delete(id);
      forgetSlowPaused(id);
      scheduleMoreDownloads();
      return getVideoById(id);
    } catch (error) {
      clearInterval(speedTimer);
      const job = activeJobs.get(id);
      const action = job?.action;
      const slowPaused = Boolean(job?.slowPaused);
      activeJobs.delete(id);

      const currentSize = fs.existsSync(tempPath) ? fs.statSync(tempPath).size : 0;

      if (action === 'pause') {
        updateVideoTempFile(id, tempPath, currentSize);
        updateVideoStatus(id, 'paused', slowPaused ? 'Paused due to low speed, waiting for slot' : '');
        emitProgress(id, { status: 'paused', bytes: currentSize, total: video.file_size_bytes || 0, percent: 0 });
        if (!queueFrozen) {
          scheduleMoreDownloads({ preferSlow: !slowPaused });
        }
        return getVideoById(id);
      }

      if (action === 'stop') {
        cleanTempFiles(tempPath);
        updateVideoTempFile(id, '', 0);
        updateVideoStatus(id, 'stopped', '');
        emitProgress(id, { status: 'stopped', bytes: 0, total: 0, percent: 0 });
        scheduleMoreDownloads();
        return getVideoById(id);
      }

      // Network failure: preserve temp file for resume, auto-pause and freeze queue
      if (isNetworkError(error)) {
        autoPausedForNetwork = true;
        updateVideoTempFile(id, tempPath, currentSize);
        updateVideoStatus(id, 'paused', 'Network error, paused for resume');
        emitProgress(id, { status: 'paused', bytes: currentSize, total: video.file_size_bytes || 0, percent: 0 });
        // Freeze queue and pause all other active jobs too
        if (!queueFrozen) {
          freezeQueue();
          for (const [otherId, otherJob] of activeJobs.entries()) {
            if (!otherJob.action) {
              otherJob.action = 'pause';
              otherJob.controller.abort();
            }
          }
        }
        return getVideoById(id);
      }

      // Non-network error: clean up temp file
      cleanTempFiles(tempPath);
      updateVideoTempFile(id, '', 0);
      updateVideoStatus(id, 'error', error.message || 'Download failed');
      emitProgress(id, { status: 'error', error: error.message, bytes: 0, total: 0, percent: 0 });
      scheduleMoreDownloads();
      throw error;
    }
  } finally {
    if (speedTimer) clearInterval(speedTimer);
    startingJobs.delete(id);
  }
}

export function pauseDownload(videoId) {
  const id = Number(videoId);
  forgetSlowPaused(id);
  const job = activeJobs.get(id);
  if (job) {
    job.action = 'pause';
    job.controller.abort();
    return { ok: true, id, action: 'pausing' };
  }
  const video = getVideoById(id);
  if (video && (video.status === 'queued' || video.status === 'downloading')) {
    updateVideoStatus(id, 'paused', '');
    emitProgress(id, { status: 'paused', bytes: video.temp_size_bytes || 0, total: video.file_size_bytes || 0, percent: 0 });
    return { ok: true, id, action: 'paused' };
  }
  return { ok: false, id, message: 'Not actively downloading' };
}

export function pauseAllDownloads() {
  freezeQueue();
  requestedQueue.length = 0;
  requestedIds.clear();
  backupQueue.length = 0;
  backupIds.clear();
  slowPausedQueue.length = 0;
  slowPausedIds.clear();
  recentSlowPauses = [];
  autoPausedForNetwork = false;

  const paused = [];
  for (const [id, job] of activeJobs.entries()) {
    job.action = 'pause';
    job.controller.abort();
    paused.push(id);
  }
  // Also pause all queued / orphaned downloading rows in DB
  const queued = db.prepare("SELECT id FROM videos WHERE status IN ('queued', 'downloading')").all();
  const queuedIds = [];
  for (const row of queued) {
    if (!activeJobs.has(row.id)) {
      queuedIds.push(row.id);
      emitProgress(row.id, { status: 'paused', bytes: 0, total: 0, percent: 0 });
    }
  }
  if (queuedIds.length > 0) {
    batchUpdateVideoStatus(queuedIds, 'paused', '');
  }
  return { paused: [...paused, ...queuedIds] };
}

export function resumeDownload(videoId) {
  const id = Number(videoId);
  forgetSlowPaused(id);
  const video = getVideoById(id);
  if (!video) throw new Error(`Video ${id} not found`);
  if (video.status !== 'paused' && video.status !== 'error' && video.status !== 'stopped' && video.status !== 'queued') {
    return video;
  }
  if (queueFrozen) {
    unfreezeQueue([id]);
    return getVideoById(id);
  }
  if (activeJobCount() >= getMaxConcurrentDownloads()) {
    markQueued(id);
    enqueueRequest(id, true);
    refillBackupQueue();
    return getVideoById(id);
  }
  return startVideoDownload(id);
}

export function resumeAllPausedDownloads() {
  const rows = db.prepare("SELECT id FROM videos WHERE status IN ('paused', 'queued') ORDER BY id ASC").all();
  if (rows.length === 0) {
    unfreezeQueue();
    return { resumed: 0 };
  }
  const ids = rows.map((r) => r.id);
  unfreezeQueue(ids);
  return { resumed: ids.length };
}

export function resumeAfterNetworkRecovery() {
  if (!autoPausedForNetwork) return { resumed: 0, skipped: true };
  return resumeAllPausedDownloads();
}

export function stopDownload(videoId) {
  const id = Number(videoId);
  forgetSlowPaused(id);
  const job = activeJobs.get(id);
  if (job) {
    job.action = 'stop';
    job.controller.abort();
    return { ok: true, id, action: 'stopping' };
  }
  const video = getVideoById(id);
  if (video) {
    if (video.temp_file_path) {
      cleanTempFiles(video.temp_file_path);
    }
    updateVideoTempFile(id, '', 0);
    updateVideoStatus(id, 'stopped', '');
    emitProgress(id, { status: 'stopped', bytes: 0, total: 0, percent: 0 });
    return { ok: true, id, action: 'stopped' };
  }
  return { ok: false, id, message: 'Video not found' };
}

export function stopAllDownloads() {
  freezeQueue();
  requestedQueue.length = 0;
  requestedIds.clear();
  backupQueue.length = 0;
  backupIds.clear();
  slowPausedQueue.length = 0;
  slowPausedIds.clear();
  recentSlowPauses = [];
  autoPausedForNetwork = false;

  const stopped = [];
  for (const [id, job] of activeJobs.entries()) {
    job.action = 'stop';
    job.controller.abort();
    stopped.push(id);
  }
  const pending = db.prepare("SELECT id, temp_file_path FROM videos WHERE status IN ('queued', 'paused', 'downloading')").all();
  const stopIds = [];
  for (const row of pending) {
    if (!activeJobs.has(row.id)) {
      if (row.temp_file_path) cleanTempFiles(row.temp_file_path);
      stopIds.push(row.id);
      emitProgress(row.id, { status: 'stopped', bytes: 0, total: 0, percent: 0 });
    }
  }
  if (stopIds.length > 0) {
    const placeholders = stopIds.map(() => '?').join(',');
    db.prepare(`UPDATE videos SET status = 'stopped', temp_file_path = '', temp_size_bytes = 0, error_message = '', updated_at = datetime('now') WHERE id IN (${placeholders})`).run(...stopIds);
  }
  return { stopped: [...stopped, ...stopIds] };
}

export function resetStaleDownloads() {
  const stale = db.prepare("SELECT id FROM videos WHERE status IN ('downloading', 'queued')").all();
  if (stale.length > 0) {
    batchUpdateVideoStatus(stale.map((r) => r.id), 'paused', 'Interrupted by server restart');
  }
  return stale.length;
}

export function enqueueAllPending(candidates) {
  queueFrozen = false;
  autoPausedForNetwork = false;
  if (!Array.isArray(candidates) || candidates.length === 0) return { queued: 0 };

  let queued = 0;
  const maxConc = getMaxConcurrentDownloads();
  const windowLimit = getScheduledWindowSize();
  const toStart = [];
  const toQueueDb = [];

  for (const item of candidates) {
    const id = Number(item?.id ?? item);
    if (!id || hasScheduledJob(id)) continue;

    toQueueDb.push(id);
    if (toStart.length + activeJobCount() < maxConc) {
      toStart.push(id);
    } else if (getScheduledCount() < windowLimit && addBackup(id)) {
      emitProgress(id, { status: 'queued', bytes: 0, total: 0, percent: 0 });
    } else if (enqueueRequest(id)) {
      emitProgress(id, { status: 'queued', bytes: 0, total: 0, percent: 0 });
    }
    queued += 1;
  }

  if (toQueueDb.length > 0) {
    batchUpdateVideoStatus(toQueueDb, 'queued', '');
  }

  for (const id of toStart) {
    startVideoDownload(id);
  }
  refillBackupQueue();

  return { queued };
}

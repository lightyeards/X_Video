import fs from 'node:fs';
import { Readable } from 'node:stream';
import {
  getMaxDownloadSpeed,
  getChunkMode,
  getChunkFixedCount,
  getChunkSmartRules,
} from '../storeService.js';
import { ThrottleStream } from './downloadUtils.js';
import { emitProgress } from './progressBus.js';

// ── Chunked (multipart) download ──
const CHUNK_THRESHOLD = 5 * 1024 * 1024; // 5 MB minimum for chunked

export function resolveChunkCount(fileSizeBytes) {
  if (getChunkMode() === 'fixed') {
    return Math.max(1, Math.min(16, getChunkFixedCount()));
  }
  const sizeMB = fileSizeBytes / (1024 * 1024);
  const rules = [...getChunkSmartRules()].sort((a, b) => a.maxMB - b.maxMB);
  for (const rule of rules) {
    if (sizeMB <= rule.maxMB) {
      return Math.max(1, Math.min(16, rule.chunks));
    }
  }
  return 1;
}

export async function probeRangeSupport(url) {
  try {
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' } });
    res.body?.cancel();
    return res.status === 206;
  } catch {
    return false;
  }
}

export async function downloadChunked(url, destination, videoId, totalSize, controller, onBytes) {
  const numChunks = resolveChunkCount(totalSize);
  const chunkSize = Math.ceil(totalSize / numChunks);
  const chunkProgress = new Array(numChunks).fill(0);
  const chunkPaths = [];

  const maxSpeedKB = getMaxDownloadSpeed();
  const perChunkBytesPerSec = maxSpeedKB > 0 ? Math.max(1024, Math.floor((maxSpeedKB * 1024) / numChunks)) : 0;

  const emitTotal = () => {
    const bytes = chunkProgress.reduce((a, b) => a + b, 0);
    const percent = Math.min(99, Math.round((bytes / totalSize) * 100));
    emitProgress(videoId, { status: 'downloading', bytes, total: totalSize, percent });
  };

  const workers = [];
  for (let i = 0; i < numChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize - 1, totalSize - 1);
    const chunkPath = `${destination}.chunk${i}`;
    chunkPaths.push(chunkPath);

    workers.push(
      (async () => {
        let existing = 0;
        if (fs.existsSync(chunkPath)) {
          existing = fs.statSync(chunkPath).size;
          if (existing >= end - start + 1) {
            chunkProgress[i] = end - start + 1;
            emitTotal();
            return;
          }
        }
        chunkProgress[i] = existing;
        const rangeStart = start + existing;
        const res = await fetch(url, {
          headers: { Range: `bytes=${rangeStart}-${end}` },
          signal: controller.signal,
        });
        if (!res.ok && res.status !== 206) {
          throw new Error(`Chunk ${i} HTTP ${res.status}`);
        }
        const writeStream = fs.createWriteStream(chunkPath, { flags: existing > 0 ? 'a' : 'w' });
        const nodeStream = Readable.fromWeb(res.body);
        nodeStream.on('data', (chunk) => {
          chunkProgress[i] += chunk.length;
          onBytes?.(videoId, chunk.length);
          emitTotal();
        });
        await new Promise((resolve, reject) => {
          const cleanup = () => {
            nodeStream.destroy();
            writeStream.destroy();
          };
          controller.signal.addEventListener('abort', cleanup, { once: true });
          writeStream.on('finish', () => {
            controller.signal.removeEventListener('abort', cleanup);
            resolve();
          });
          writeStream.on('error', reject);
          nodeStream.on('error', reject);
          if (perChunkBytesPerSec > 0) {
            const throttle = new ThrottleStream(perChunkBytesPerSec);
            throttle.on('error', reject);
            nodeStream.pipe(throttle).pipe(writeStream);
          } else {
            nodeStream.pipe(writeStream);
          }
        });
      })(),
    );
  }

  await Promise.all(workers);

  // Merge chunks into destination
  const out = fs.createWriteStream(destination);
  for (let i = 0; i < numChunks; i++) {
    await new Promise((resolve, reject) => {
      const inp = fs.createReadStream(chunkPaths[i]);
      inp.on('end', resolve);
      inp.on('error', reject);
      inp.pipe(out, { end: false });
    });
    try { fs.unlinkSync(chunkPaths[i]); } catch { /* skip */ }
  }
  await new Promise((resolve) => out.end(resolve));
  emitProgress(videoId, { status: 'downloading', bytes: totalSize, total: totalSize, percent: 100 });
  return totalSize;
}

export async function downloadBinaryWithProgress(url, destination, videoId, startByte, controller, onBytes) {
  const headers = {};
  if (startByte > 0) {
    headers.Range = `bytes=${startByte}-`;
  }

  const response = await fetch(url, { headers, signal: controller.signal });
  if (!response.ok && response.status !== 206) {
    throw new Error(`Download failed: HTTP ${response.status}`);
  }

  const isResume = startByte > 0 && response.status === 206;
  const contentLength = Number(response.headers.get('content-length') || 0);
  const totalBytes = isResume ? startByte + contentLength : contentLength;
  let downloadedBytes = isResume ? startByte : 0;

  // Use multipart chunked download for fresh large files when configured > 1 chunk
  if (!isResume && totalBytes > CHUNK_THRESHOLD && resolveChunkCount(totalBytes) > 1) {
    const supportsRange = await probeRangeSupport(url);
    if (supportsRange) {
      response.body?.cancel();
      return downloadChunked(url, destination, videoId, totalBytes, controller, onBytes);
    }
  }

  const fileStream = fs.createWriteStream(destination, { flags: isResume ? 'a' : 'w' });
  const nodeStream = Readable.fromWeb(response.body);

  const maxSpeedKB = getMaxDownloadSpeed();
  const throttle = maxSpeedKB > 0 ? new ThrottleStream(maxSpeedKB * 1024) : null;

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      nodeStream.destroy();
      throttle?.destroy();
      fileStream.destroy();
    };

    controller.signal.addEventListener('abort', cleanup, { once: true });

    nodeStream.on('data', (chunk) => {
      downloadedBytes += chunk.length;
      onBytes?.(videoId, chunk.length);
      const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
      emitProgress(videoId, { status: 'downloading', bytes: downloadedBytes, total: totalBytes, percent });
    });

    fileStream.on('finish', () => {
      controller.signal.removeEventListener('abort', cleanup);
      resolve(downloadedBytes);
    });
    fileStream.on('error', reject);
    nodeStream.on('error', reject);

    if (throttle) {
      throttle.on('error', reject);
      nodeStream.pipe(throttle).pipe(fileStream);
    } else {
      nodeStream.pipe(fileStream);
    }
  });
}

import fs from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { safeFileName } from '../../utils/fs.js';

// ── Speed throttle Transform stream ──
export class ThrottleStream extends Transform {
  constructor(bytesPerSecond) {
    super();
    this.bytesPerSecond = bytesPerSecond;
    this.bytesThisChunk = 0;
    this.chunkStart = Date.now();
  }

  _transform(chunk, _encoding, callback) {
    this.bytesThisChunk += chunk.length;
    this.push(chunk);

    const elapsed = Date.now() - this.chunkStart;
    const expectedMs = (this.bytesThisChunk / this.bytesPerSecond) * 1000;

    if (expectedMs > elapsed) {
      const delay = expectedMs - elapsed;
      this.bytesThisChunk = 0;
      this.chunkStart = Date.now();
      setTimeout(callback, delay);
    } else {
      callback();
    }
  }
}

export function buildFileName(video) {
  const base = safeFileName(`${video.author_handle || 'user'}_${video.tweet_id}`);
  return `${base}.mp4`;
}

export function cleanTempFiles(tempPath) {
  try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
  const dir = path.dirname(tempPath);
  const base = path.basename(tempPath);
  try {
    for (const entry of fs.readdirSync(dir)) {
      if (entry === base || entry.startsWith(base + '.chunk')) {
        try { fs.unlinkSync(path.join(dir, entry)); } catch { /* skip */ }
      }
    }
  } catch { /* ignore */ }
}

export function isNetworkError(error) {
  if (!error) return false;
  if (error.name === 'AbortError') return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || error.cause?.code || '').toUpperCase();
  const networkCodes = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_BODY_TIMEOUT'];
  if (networkCodes.includes(code)) return true;
  if (msg.includes('fetch failed') || msg.includes('network') || msg.includes('socket hang up') || msg.includes('etimedout') || msg.includes('econnreset') || msg.includes('aborted')) {
    return true;
  }
  return false;
}

export async function hydrateFileSize(video) {
  if (!video.media_url || video.file_size_bytes) return video.file_size_bytes || 0;
  try {
    const response = await fetch(video.media_url, {
      method: 'HEAD',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(5000),
    });
    const contentLength = Number(response.headers.get('content-length') || 0);
    return contentLength;
  } catch {
    return 0;
  }
}

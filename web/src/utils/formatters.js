export const STATUS_LABELS = {
  pending: '未下载',
  queued: '队列中',
  downloading: '下载中',
  paused: '已暂停',
  downloaded: '已下载',
  failed: '失败',
};

export const STATUS_FILTERS = [
  { value: 'all', label: '全部视频' },
  { value: 'downloaded', label: '已下载' },
  { value: 'downloading', label: '正在下载' },
  { value: 'pending', label: '未下载' },
  { value: 'paused', label: '已暂停' },
  { value: 'failed', label: '下载失败' },
];

export function statusLabel(status = 'pending') {
  return STATUS_LABELS[status] || '未下载';
}

export function statusClass(rowOrStatus) {
  const status = typeof rowOrStatus === 'string' ? rowOrStatus : rowOrStatus?.download_status;
  return `status-${status || 'pending'}`;
}

export function progressWidth(row) {
  if (row?.download_status === 'downloaded') return 100;
  if (
    row?.download_status === 'downloading' ||
    row?.download_status === 'paused' ||
    row?.download_status === 'queued'
  ) {
    return row._progress || 0;
  }
  return 0;
}

export function progressText(row) {
  if (row?.download_status === 'downloaded') return '已完整保存';
  if (row?.download_status === 'downloading') return `${row._progress || 0}%`;
  if (row?.download_status === 'paused') return '任务已暂停';
  if (row?.download_status === 'queued') return '排队中';
  if (row?.download_status === 'failed') return '需要重试';
  return '等待下载';
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatDate(value) {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', { hour12: false });
}

export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds)) || seconds < 0) return '-';
  const total = Math.floor(Number(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSpeed(bytesPerSecond) {
  if (!bytesPerSecond || Number(bytesPerSecond) <= 0) return '0 B/s';
  return `${formatBytes(Number(bytesPerSecond))}/s`;
}

export function formatEta(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds)) || seconds < 0) return '--';
  const total = Math.ceil(Number(seconds));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function parseCookieHeaders(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return null;

  let cookieStr = '';
  let xCsrfToken = '';
  let authorization = '';

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('cookie:')) {
      cookieStr = trimmed.slice(7).trim();
    } else if (lower.startsWith('x-csrf-token:')) {
      xCsrfToken = trimmed.slice(13).trim();
    } else if (lower.startsWith('authorization:')) {
      authorization = trimmed.slice(14).trim();
    }
  }

  if (!cookieStr && raw.includes('auth_token=')) {
    cookieStr = raw;
  }

  if (!xCsrfToken && cookieStr) {
    const match = cookieStr.match(/(?:^|;\s*)ct0=([^;\s]+)/);
    if (match) xCsrfToken = match[1];
  }

  return {
    cookie: cookieStr,
    xCsrfToken,
    authorization,
  };
}

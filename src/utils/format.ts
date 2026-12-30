export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getDelayClass(delay: number | undefined): 'good' | 'fair' | 'slow' | 'none' {
  if (delay === undefined) return 'none';
  if (delay <= 0) return 'slow';
  if (delay < 180) return 'good';
  if (delay < 450) return 'fair';
  return 'slow';
}

export function getDelayLabel(delay: number | undefined): string {
  if (delay === undefined) return '--';
  if (delay <= 0) return '超时';
  return `${delay} ms`;
}

export function getLastDelay(history?: Array<{ time: string; delay: number }>): number | undefined {
  if (!history || history.length === 0) return undefined;
  return history[history.length - 1].delay;
}

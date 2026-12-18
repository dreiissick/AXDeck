export function formatTime(time: number): string {
  const safe = Math.max(0, Number.isFinite(time) ? time : 0);
  const totalCs = Math.round(safe * 100);
  const m = Math.floor(totalCs / 6000);
  const s = ((totalCs % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${m}:${s}`;
}

/**
 * Where each milestone sits on the timeline bar, as fractions (0 to 1) of its width. Milestones may share a boundary week
 * (one ends in week 2 and the next starts in week 2), so each block stops where the next one starts: they sit side by side and never overlap.
 */
export function timelineEdges(drafts: { key: string; title: string; startWeek: number; endWeek: number }[], weeks: number): { key: string; title: string; left: number; right: number }[] {
  const W = Math.max(1, weeks);
  const clamp = (n: number) => Math.min(W, Math.max(1, n));
  const sorted = [...drafts].sort((a, b) => a.startWeek - b.startWeek || a.endWeek - b.endWeek);
  return sorted.map((d, i) => {
    const start = clamp(d.startWeek), end = Math.min(W, Math.max(start, d.endWeek));
    const left = (start - 1) / W;
    let right = end / W;
    const nxt = sorted[i + 1];
    if (nxt) right = Math.min(right, Math.max(left + 0.02, (clamp(nxt.startWeek) - 1) / W));
    return { key: d.key, title: d.title.trim() || '…', left, right: Math.max(right, left + 0.02) };
  });
}

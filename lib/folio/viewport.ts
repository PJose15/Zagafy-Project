export interface ViewMetrics {
  height: number;
  layout: number;
  top: number;
  scale: number;
  restingHeight: number;
  editing: boolean;
}

// A zoomed visual viewport is controlled by the reader. Do not chase it
// with a dock or compensate for a keyboard that isn't actually there.
export function visiblePage(v: ViewMetrics) {
  const zoomed = Math.abs(v.scale - 1) > .02;
  const top = zoomed ? 0 : Math.max(0, v.top);
  const height = zoomed ? v.layout : Math.max(1, v.height);
  const bottom = Math.max(0, v.layout - top - height);
  const keyboard = !zoomed && v.editing && Math.max(v.restingHeight, v.layout) - height > 96;
  return { top, height, bottom, keyboard, zoomed };
}

export function caretDelta(line: { top: number; bottom: number }, top: number, bottom: number, center: boolean) {
  const space = bottom - top;
  if (space <= 0 || line.bottom <= line.top) return 0;
  const pad = Math.max(0, Math.min(16, (space - (line.bottom - line.top)) / 2));
  if (center) return (line.top + line.bottom - top - bottom) / 2;
  if (line.top < top + pad) return line.top - top - pad;
  if (line.bottom > bottom - pad) return line.bottom - bottom + pad;
  return 0;
}

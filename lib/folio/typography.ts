export const faces = {
  folio: 'Folio, Georgia, serif',
  georgia: 'Georgia, serif',
  sans: 'Desk, system-ui, sans-serif',
  typewriter: '"Courier New", Courier, monospace',
};

export interface Typography {
  face: keyof typeof faces;
  size: number;
  leading: number;
  width: number;
  check: boolean;
  caret: boolean;
}

export const defaults: Typography = {
  face: 'folio', size: 21, leading: 1.65, width: 68, check: true, caret: false,
};

export function parseTypography(value: string | null): Typography {
  if (!value) return defaults;
  try {
    const p = JSON.parse(value);
    const valid = (v: unknown, min: number, max: number, fallback: number) =>
      typeof v === 'number' && v >= min && v <= max ? v : fallback;
    return {
      face: typeof p.face === 'string' && Object.hasOwn(faces, p.face) ? p.face : defaults.face,
      size: valid(p.size, 16, 30, defaults.size),
      leading: valid(p.leading, 1.3, 2.2, defaults.leading),
      width: valid(p.width, 44, 88, defaults.width),
      check: typeof p.check === 'boolean' ? p.check : defaults.check,
      caret: p.caret === true,
    };
  } catch { return defaults; }
}

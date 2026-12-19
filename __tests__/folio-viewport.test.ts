import { describe, expect, it } from 'vitest';
import { caretDelta, visiblePage } from '@/lib/folio/viewport';

const device = { layout: 844, height: 440, top: 74, scale: 1, restingHeight: 844, editing: true };

describe('visible writing area', () => {
  it('subtracts the browser pan only once when positioning the keyboard dock', () => {
    expect(visiblePage(device)).toMatchObject({ keyboard: true, height: 440, bottom: 330, top: 74 });
  });

  it('supports keyboards that resize the layout itself', () => {
    expect(visiblePage({ ...device, top: 0, layout: 440 })).toMatchObject({ keyboard: true, bottom: 0 });
  });

  it('leaves pinch zoom, browser chrome and an unfocused input alone', () => {
    expect(visiblePage({ ...device, scale: 1.5 })).toMatchObject({ keyboard: false, height: 844, top: 0, bottom: 0 });
    expect(visiblePage({ ...device, height: 778 }).keyboard).toBe(false);
    expect(visiblePage({ ...device, editing: false }).keyboard).toBe(false);
  });

  it('reveals a clipped line without pulling a visible passage to the center', () => {
    expect(caretDelta({ top: 36, bottom: 64 }, 60, 460, false)).toBe(-40);
    expect(caretDelta({ top: 440, bottom: 468 }, 60, 460, false)).toBe(24);
    expect(caretDelta({ top: 290, bottom: 320 }, 60, 460, false)).toBe(0);
    expect(caretDelta({ top: 290, bottom: 320 }, 60, 460, true)).toBe(45);
    expect(caretDelta({ top: 50, bottom: 70 }, 90, 50, true)).toBe(0);
  });
});

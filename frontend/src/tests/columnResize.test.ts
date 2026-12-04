import { describe, it, expect } from 'vitest';
import {
  DEFAULT_COLUMN_WIDTHS,
  MIN_COLUMN_WIDTHS,
  computeResizedColumnWidth,
  getTotalTableWidth,
} from '../features/issues/utils/columnResize';

describe('columnResize', () => {
  it('defaults priority column wide enough (>= 140px) so Vietnamese priority badges never wrap', () => {
    expect(DEFAULT_COLUMN_WIDTHS.priority).toBeGreaterThanOrEqual(140);
    expect(DEFAULT_COLUMN_WIDTHS.priority).toBeGreaterThanOrEqual(MIN_COLUMN_WIDTHS.priority);
  });

  it('clamps resized width within [MIN_COLUMN_WIDTHS[col], MAX_COLUMN_WIDTH] and calculates total table width', () => {
    expect(computeResizedColumnWidth('priority', 145, 80)).toBe(225);
    expect(computeResizedColumnWidth('priority', 145, -100)).toBe(MIN_COLUMN_WIDTHS.priority);
    expect(computeResizedColumnWidth('summary', 340, 1000)).toBe(800);

    const total = getTotalTableWidth({ ...DEFAULT_COLUMN_WIDTHS, summary: 500 });
    expect(total).toBe(getTotalTableWidth(DEFAULT_COLUMN_WIDTHS) + 160);
  });
});

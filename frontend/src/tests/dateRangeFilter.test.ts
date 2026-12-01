import { describe, it, expect } from 'vitest';
import {
  getCreatedDateRangeError,
  INVALID_CREATED_DATE_RANGE_MESSAGE,
} from '../utils/dateUtils';

describe('getCreatedDateRangeError', () => {
  it('returns an error when fromDate is greater than toDate (e.g., 2026-11-30 > 2025-11-30)', () => {
    expect(getCreatedDateRangeError('2026-11-30', '2025-11-30')).toBe(
      INVALID_CREATED_DATE_RANGE_MESSAGE,
    );
  });

  it('returns null when fromDate is before or equal to toDate', () => {
    expect(getCreatedDateRangeError('2025-11-30', '2026-11-30')).toBeNull();
    expect(getCreatedDateRangeError('2026-11-30', '2026-11-30')).toBeNull();
  });

  it('returns null when either date is empty or incomplete', () => {
    expect(getCreatedDateRangeError('2026-11-30', '')).toBeNull();
    expect(getCreatedDateRangeError('', '2025-11-30')).toBeNull();
    expect(getCreatedDateRangeError('', '')).toBeNull();
    expect(getCreatedDateRangeError('2026-11', '2025-11-30')).toBeNull();
  });
});

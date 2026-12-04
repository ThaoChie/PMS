/**
 * Formats a Date into a local calendar `YYYY-MM-DD` string without UTC shift.
 */
export function getLocalTodayKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Extracts a `YYYY-MM-DD` key from an ISO date/datetime string.
 */
export function extractDateKey(dueDate?: string | null): string | null {
  if (!dueDate) return null;
  const trimmed = String(dueDate).trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return getLocalTodayKey(parsed);
}

/**
 * An issue is overdue only starting the day AFTER its due date (`dueDate < local today`).
 * Issues due today remain within their working deadline until 23:59 local time.
 */
export function isDueDateOverdue(dueDate?: string | null, now: Date = new Date()): boolean {
  const dueKey = extractDateKey(dueDate);
  if (!dueKey) return false;
  return dueKey < getLocalTodayKey(now);
}

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const INVALID_CREATED_DATE_RANGE_MESSAGE =
  'Ngày bắt đầu không được lớn hơn ngày kết thúc';
export const INVALID_UPDATED_DATE_RANGE_MESSAGE =
  'Ngày cập nhật bắt đầu không được lớn hơn ngày cập nhật kết thúc';

/**
 * Validates that a date range satisfies `fromDate <= toDate`.
 */
export function getDateRangeError(
  fromDate?: string | null,
  toDate?: string | null,
  errorMessage: string = INVALID_CREATED_DATE_RANGE_MESSAGE,
): string | null {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (!ISO_DATE_ONLY_RE.test(from) || !ISO_DATE_ONLY_RE.test(to)) {
    return null;
  }
  return from > to ? errorMessage : null;
}

/**
 * Validates that a created-date filter range satisfies `fromDate <= toDate`.
 */
export function getCreatedDateRangeError(
  fromDate?: string | null,
  toDate?: string | null,
): string | null {
  return getDateRangeError(fromDate, toDate, INVALID_CREATED_DATE_RANGE_MESSAGE);
}

/**
 * Validates that an updated-date filter range satisfies `updatedFromDate <= updatedToDate`.
 */
export function getUpdatedDateRangeError(
  updatedFromDate?: string | null,
  updatedToDate?: string | null,
): string | null {
  return getDateRangeError(updatedFromDate, updatedToDate, INVALID_UPDATED_DATE_RANGE_MESSAGE);
}

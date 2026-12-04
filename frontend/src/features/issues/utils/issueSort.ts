import type { Issue } from '../../../types';

export type SortField = 'key' | 'summary' | 'status' | 'priority' | 'dueDate';
export type SortDir = 'asc' | 'desc';

const PRIORITY_RANK: Record<string, number> = {
  CRITICAL: 5,
  HIGHEST: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  LOWEST: 1,
};

/**
 * So sánh tự nhiên mã công việc dạng PREFIX-NUMBER (vd DEBUG-2 < DEBUG-10).
 */
export function compareIssueKeys(aKey?: string | null, bKey?: string | null): number {
  const a = String(aKey || '').trim();
  const b = String(bKey || '').trim();
  const aMatch = a.match(/^([A-Za-z0-9_]+)-(\d+)$/);
  const bMatch = b.match(/^([A-Za-z0-9_]+)-(\d+)$/);

  if (aMatch && bMatch) {
    const prefixCmp = aMatch[1].localeCompare(bMatch[1], 'en', { sensitivity: 'base' });
    if (prefixCmp !== 0) return prefixCmp;
    return Number(aMatch[2]) - Number(bMatch[2]);
  }
  return a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' });
}

function compareDueDates(aDue?: string | null, bDue?: string | null, dirMultiplier = 1): number {
  const aVal = String(aDue || '').trim();
  const bVal = String(bDue || '').trim();
  if (!aVal && !bVal) return 0;
  // Luôn đẩy công việc chưa có hạn chót xuống cuối bảng dù tăng hay giảm
  if (!aVal) return 1;
  if (!bVal) return -1;
  return aVal.localeCompare(bVal) * dirMultiplier;
}

/**
 * Sắp xếp danh sách công việc theo cột và chiều tăng/giảm.
 * Đảm bảo hoạt động đồng nhất cả khi đang lọc, dùng bộ lọc đã lưu hay tìm kiếm từ khóa.
 */
export function sortIssues<
  T extends Pick<Issue, 'key' | 'summary' | 'status' | 'priority' | 'dueDate'>,
>(issues: ReadonlyArray<T>, sortField: SortField, sortDir: SortDir): T[] {
  const dir = sortDir === 'desc' ? -1 : 1;

  return [...issues].sort((a, b) => {
    let cmp = 0;

    switch (sortField) {
      case 'key':
        cmp = compareIssueKeys(a.key, b.key) * dir;
        break;
      case 'summary':
        cmp =
          String(a.summary || '').localeCompare(String(b.summary || ''), 'vi', {
            sensitivity: 'base',
          }) * dir;
        break;
      case 'status':
        cmp =
          String(a.status || '').localeCompare(String(b.status || ''), 'vi', {
            sensitivity: 'base',
          }) * dir;
        break;
      case 'priority': {
        const aRank = PRIORITY_RANK[String(a.priority || '').trim().toUpperCase()] ?? 0;
        const bRank = PRIORITY_RANK[String(b.priority || '').trim().toUpperCase()] ?? 0;
        cmp = (aRank - bRank) * dir;
        break;
      }
      case 'dueDate':
        cmp = compareDueDates(a.dueDate, b.dueDate, dir);
        break;
    }

    if (cmp !== 0) return cmp;
    return compareIssueKeys(a.key, b.key) * dir;
  });
}

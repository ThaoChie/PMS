export type IssueColumnKey =
  | 'key'
  | 'summary'
  | 'type'
  | 'status'
  | 'assignee'
  | 'priority'
  | 'dueDate'
  | 'actions';

export const COLUMN_WIDTHS_STORAGE_KEY = 'epms_issue_table_col_widths_v1';

export const DEFAULT_COLUMN_WIDTHS: Record<IssueColumnKey, number> = {
  key: 120,
  summary: 340,
  type: 100,
  status: 150,
  assignee: 185,
  priority: 145,
  dueDate: 125,
  actions: 115,
};

export const MIN_COLUMN_WIDTHS: Record<IssueColumnKey, number> = {
  key: 90,
  summary: 180,
  type: 80,
  status: 110,
  assignee: 120,
  priority: 120,
  dueDate: 100,
  actions: 90,
};

export const MAX_COLUMN_WIDTH = 800;

export function computeResizedColumnWidth(
  col: IssueColumnKey,
  startWidth: number,
  deltaX: number,
): number {
  const minW = MIN_COLUMN_WIDTHS[col] ?? 80;
  return Math.min(MAX_COLUMN_WIDTH, Math.max(minW, Math.round(startWidth + deltaX)));
}

export function getTotalTableWidth(widths: Record<IssueColumnKey, number>): number {
  return Object.values(widths).reduce((sum, w) => sum + (Number.isFinite(w) ? w : 0), 0);
}

export function loadSavedColumnWidths(): Record<IssueColumnKey, number> {
  const base = { ...DEFAULT_COLUMN_WIDTHS };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return base;
    const raw = window.localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    (Object.keys(DEFAULT_COLUMN_WIDTHS) as IssueColumnKey[]).forEach((k) => {
      const val = Number(parsed[k]);
      if (Number.isFinite(val) && val >= MIN_COLUMN_WIDTHS[k] && val <= MAX_COLUMN_WIDTH) {
        base[k] = val;
      }
    });
  } catch {
    // Bỏ qua lỗi đọc storage
  }
  return base;
}

export function saveColumnWidths(widths: Record<IssueColumnKey, number>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify(widths));
  } catch {
    // Bỏ qua lỗi ghi storage
  }
}

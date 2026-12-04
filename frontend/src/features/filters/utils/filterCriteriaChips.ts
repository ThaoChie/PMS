import {
  ISSUE_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  QUICK_FILTER_OPTIONS,
} from '../../../constants/enums';
import type { SavedFilterCriteria } from '../../../types';

const TYPE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  ISSUE_TYPE_OPTIONS.map((opt) => [opt.value.toUpperCase(), opt.label]),
);

const PRIORITY_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(PRIORITY_OPTIONS.map((opt) => [opt.value.toUpperCase(), opt.label])),
  CRITICAL: 'Khẩn cấp nhất',
};

const QUICK_LABEL_MAP: Record<string, string> = Object.fromEntries(
  QUICK_FILTER_OPTIONS.map((opt) => [opt.id.toUpperCase(), opt.label]),
);

function formatIssueTypeLabel(raw: string): string {
  const key = String(raw || '').trim().toUpperCase();
  return TYPE_LABEL_MAP[key] || String(raw);
}

function formatPriorityLabel(raw: string): string {
  const key = String(raw || '').trim().toUpperCase();
  return PRIORITY_LABEL_MAP[key] || String(raw);
}

function formatQuickLabel(raw: string): string {
  const key = String(raw || '').trim().toUpperCase();
  return QUICK_LABEL_MAP[key] || String(raw);
}

/**
 * Formats saved filter criteria into human-readable Vietnamese chips for display and text search.
 */
export function buildCriteriaChips(
  c: SavedFilterCriteria,
  statusNameMap: Record<string, string> = {},
): string[] {
  const chips: string[] = [];
  if (c.keyword) chips.push(`Từ khóa: ${c.keyword}`);
  (c.types || c.type || []).forEach((t) => chips.push(`Loại: ${formatIssueTypeLabel(String(t))}`));

  const statusLabels = new Set<string>();
  (c.statuses || c.status || []).forEach((s) => {
    const label = statusNameMap[String(s)] || String(s);
    if (label) statusLabels.add(label);
  });
  (c.statusIds || []).forEach((sid) => {
    const label = statusNameMap[String(sid)] || String(sid);
    if (label) statusLabels.add(label);
  });
  statusLabels.forEach((label) => chips.push(`Trạng thái: ${label}`));

  (c.priorities || c.priority || []).forEach((p) =>
    chips.push(`Ưu tiên: ${formatPriorityLabel(String(p))}`),
  );
  (c.labels || []).forEach((l) => chips.push(`Nhãn: ${l}`));
  if ((c.assigneeIds || c.assignee || []).length > 0) {
    chips.push(`Người thực hiện: ${(c.assigneeIds || c.assignee || []).length} người`);
  }
  if ((c.reporterIds || []).length > 0) {
    chips.push(`Người báo cáo: ${(c.reporterIds || []).length} người`);
  }
  if (c.fromDate) chips.push(`Từ ngày: ${c.fromDate}`);
  if (c.toDate) chips.push(`Đến ngày: ${c.toDate}`);
  if (c.updatedFromDate) chips.push(`Cập nhật từ: ${c.updatedFromDate}`);
  if (c.updatedToDate) chips.push(`Cập nhật đến: ${c.updatedToDate}`);
  if (c.quick) chips.push(`Lọc nhanh: ${formatQuickLabel(String(c.quick))}`);
  return chips;
}

export enum ProjectRole {
  ADMIN = 'ADMIN',
  PM = 'PM',
  DEVELOPER = 'DEVELOPER',
  QA = 'QA',
}

export enum IssueType {
  STORY = 'Story',
  BUG = 'Bug',
  TASK = 'Task',
  EPIC = 'Epic',
  SUB_TASK = 'Sub-task',
}

export enum Priority {
  CRITICAL = 'Critical',
  HIGH = 'High',
  MEDIUM = 'Medium',
  LOW = 'Low',
}

export enum IssueStatus {
  TODO = 'To Do',
  IN_PROGRESS = 'In Progress',
  PENDING_APPROVAL = 'Pending Approval',
  DONE = 'Done',
}

export enum StatusCategory {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

export enum NotificationGroup {
  MENTION = 'mention',
  ASSIGNMENT = 'assignment',
  WORKFLOW = 'workflow',
  APPROVAL = 'approval',
  INVITE = 'invite',
}

export enum QuickFilter {
  MY_OPEN = 'MY_OPEN',
  REPORTED_BY_ME = 'REPORTED_BY_ME',
  OPEN = 'OPEN',
  DONE = 'DONE',
  RECENTLY_VIEWED = 'RECENTLY_VIEWED',
  RECENTLY_CREATED = 'RECENTLY_CREATED',
  RECENTLY_UPDATED = 'RECENTLY_UPDATED',
}

export enum ExportFormat {
  XLSX = 'xlsx',
  CSV = 'csv',
}

/**
 * Giá trị enum ĐÚNG theo hợp đồng API (API_DOCUMENTATION.md mục 1) kèm nhãn tiếng Việt.
 * Dùng cho mọi bộ lọc/tìm kiếm gửi lên backend — không dùng chuỗi hiển thị ('Story', 'Critical'…).
 */
export const ISSUE_TYPE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'EPIC', label: 'Epic (Tính năng lớn)' },
  { value: 'TASK', label: 'Task (Tác vụ)' },
  { value: 'STORY', label: 'Story (Yêu cầu tính năng)' },
  { value: 'BUG', label: 'Bug (Lỗi)' },
  { value: 'SUB_TASK', label: 'Sub-task (Tác vụ con)' },
];

/** Các loại công việc độc lập hợp lệ theo enum backend (EPIC, TASK, STORY, BUG) */
export const STANDALONE_ISSUE_TYPE_OPTIONS: ReadonlyArray<{ value: 'TASK' | 'STORY' | 'BUG' | 'EPIC'; label: string }> = [
  { value: 'TASK', label: 'Task (Công việc tiêu chuẩn)' },
  { value: 'STORY', label: 'Story (Yêu cầu tính năng)' },
  { value: 'BUG', label: 'Bug (Lỗi phần mềm)' },
  { value: 'EPIC', label: 'Epic (Tính năng lớn)' },
];

export const PRIORITY_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'HIGHEST', label: 'Khẩn cấp nhất' },
  { value: 'HIGH', label: 'Cao' },
  { value: 'MEDIUM', label: 'Trung bình' },
  { value: 'LOW', label: 'Thấp' },
  { value: 'LOWEST', label: 'Rất thấp' },
];

/** Danh sách mức độ ưu tiên đồng bộ giữa modal Tạo công việc và Chi tiết công việc */
export const ISSUE_PRIORITY_OPTIONS: ReadonlyArray<{
  value: 'HIGHEST' | 'HIGH' | 'MEDIUM' | 'LOW' | 'LOWEST';
  label: string;
}> = [
  { value: 'HIGHEST', label: 'Khẩn cấp nhất (Highest)' },
  { value: 'HIGH', label: 'Cao (High)' },
  { value: 'MEDIUM', label: 'Trung bình (Medium)' },
  { value: 'LOW', label: 'Thấp (Low)' },
  { value: 'LOWEST', label: 'Rất thấp (Lowest)' },
];

/** Bộ lọc nhanh mặc định theo đặc tả UC011 trên màn hình Danh sách công việc */
export const ISSUE_LIST_QUICK_FILTERS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'MY_OPEN', label: 'Việc đang mở của tôi' },
  { id: 'REPORTED_BY_ME', label: 'Tôi đã báo cáo' },
  { id: 'OPEN', label: 'Đang mở' },
  { id: 'DONE', label: 'Đã hoàn thành' },
  { id: 'RECENTLY_VIEWED', label: 'Đã xem gần đây' },
  { id: 'RECENTLY_CREATED', label: 'Mới tạo' },
  { id: 'RECENTLY_UPDATED', label: 'Mới cập nhật' },
];

/** Bộ lọc nhanh — giá trị khớp `quick` mà IssueSearchDao của backend hiểu được */
export const QUICK_FILTER_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'MY_OPEN', label: 'Việc của tôi đang mở' },
  { id: 'REPORTED_BY_ME', label: 'Tôi đã báo cáo' },
  { id: 'OPEN', label: 'Chưa hoàn thành' },
  { id: 'DONE', label: 'Đã hoàn thành' },
  { id: 'RECENTLY_VIEWED', label: 'Đã xem gần đây' },
  { id: 'RECENTLY_CREATED', label: 'Mới tạo' },
  { id: 'CRITICAL', label: 'Khẩn cấp nhất' },
  { id: 'RECENTLY_UPDATED', label: 'Vừa cập nhật' },
];

export enum ApprovalRequestType {
  PROJECT_CLOSE = 'PROJECT_CLOSE',
  WORKFLOW_CONFIG_CHANGE = 'WORKFLOW_CONFIG_CHANGE',
}

export enum ApprovalRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED',
}

export enum ApprovalStepStatus {
  WAITING = 'WAITING',
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SKIPPED = 'SKIPPED',
}

export enum ApprovalApplyStatus {
  NOT_APPLIED = 'NOT_APPLIED',
  APPLIED = 'APPLIED',
  FAILED = 'FAILED',
}

export interface PriorityDisplay {
  value: string;
  label: string;
  badgeClass: string;
}

const PRIORITY_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(PRIORITY_OPTIONS.map((opt) => [opt.value, opt.label])),
  CRITICAL: 'Khẩn cấp nhất',
};

const PRIORITY_COLOR_MAP: Record<string, string> = {
  HIGHEST: 'text-[#E53E3E] bg-[#FDECEC] border-[#E53E3E]/25',
  CRITICAL: 'text-[#E53E3E] bg-[#FDECEC] border-[#E53E3E]/25',
  HIGH: 'text-[#D97706] bg-[#FEF3C7] border-[#F59E0B]/35',
  MEDIUM: 'text-[#2563EB] bg-[#EFF6FF] border-[#3B82F6]/35',
  LOW: 'text-[#52525B] bg-[#F4F4F5] border-[#D4D4D8]',
  LOWEST: 'text-[#9B9B9F] bg-[#FAFAFA] border-[#E5E5E7]',
};

/**
 * Chuẩn hóa mã độ ưu tiên thành nhãn tiếng Việt và lớp màu phân biệt từng cấp độ.
 */
export function getPriorityDisplay(priority?: string | null): PriorityDisplay {
  const normalized = String(priority || '').trim().toUpperCase();
  return {
    value: normalized || 'MEDIUM',
    label: PRIORITY_LABEL_MAP[normalized] || String(priority || 'Trung bình'),
    badgeClass:
      PRIORITY_COLOR_MAP[normalized] || 'text-[#52525B] bg-[#F4F4F5] border-[#D4D4D8]',
  };
}

export interface IssueTypeDisplay {
  value: string;
  label: string;
  title: string;
  badgeClass: string;
}

const ISSUE_TYPE_DISPLAY_MAP: Record<string, IssueTypeDisplay> = {
  BUG: {
    value: 'BUG',
    label: 'Bug',
    title: 'Bug (Lỗi)',
    badgeClass: 'text-[#E53E3E] bg-[#FDECEC] border-[#E53E3E]/30',
  },
  STORY: {
    value: 'STORY',
    label: 'Story',
    title: 'Story (Yêu cầu tính năng)',
    badgeClass: 'text-[#059669] bg-[#ECFDF5] border-[#10B981]/30',
  },
  TASK: {
    value: 'TASK',
    label: 'Task',
    title: 'Task (Tác vụ)',
    badgeClass: 'text-[#2563EB] bg-[#EFF6FF] border-[#3B82F6]/30',
  },
  EPIC: {
    value: 'EPIC',
    label: 'Epic',
    title: 'Epic (Tính năng lớn)',
    badgeClass: 'text-[#7C3AED] bg-[#F5F3FF] border-[#8B5CF6]/30',
  },
  SUB_TASK: {
    value: 'SUB_TASK',
    label: 'Sub-task',
    title: 'Sub-task (Tác vụ con)',
    badgeClass: 'text-[#6B7280] bg-[#F3F4F6] border-[#D1D5DB]',
  },
  'SUB-TASK': {
    value: 'SUB_TASK',
    label: 'Sub-task',
    title: 'Sub-task (Tác vụ con)',
    badgeClass: 'text-[#6B7280] bg-[#F3F4F6] border-[#D1D5DB]',
  },
};

/**
 * Chuẩn hóa loại công việc thành nhãn và màu sắc đồng bộ giữa Kanban, Danh sách và Bộ lọc.
 */
export function getIssueTypeDisplay(type?: string | null): IssueTypeDisplay {
  const normalized = String(type || '').trim().toUpperCase();
  if (ISSUE_TYPE_DISPLAY_MAP[normalized]) {
    return ISSUE_TYPE_DISPLAY_MAP[normalized];
  }
  const fallback = String(type || 'Task').trim() || 'Task';
  return {
    value: normalized || 'TASK',
    label: fallback,
    title: fallback,
    badgeClass: 'text-[#6B6B70] bg-[#F7F7F8] border-[#E5E5E7]',
  };
}

export function buildStatusCategoryMap(
  statuses?: ReadonlyArray<{ name?: string; category?: string }>,
): Map<string, string> {
  const map = new Map<string, string>();
  (statuses || []).forEach((s) => {
    if (s?.name && s?.category) {
      map.set(s.name.trim().toUpperCase(), String(s.category).trim().toUpperCase());
    }
  });
  return map;
}

/**
 * Trả về lớp màu badge trạng thái theo nhóm (TODO / IN_PROGRESS / DONE),
 * đảm bảo Closed và các trạng thái hoàn thành tùy chỉnh hiển thị đúng màu xanh hoàn thành.
 */
export function getStatusCategoryBadgeClass(
  statusName?: string | null,
  statusCategory?: string | null,
  statusCategoryByName?: ReadonlyMap<string, string>,
): string {
  const normalizedName = String(statusName || '').trim().toUpperCase();
  const resolvedCategory = String(
    statusCategory || statusCategoryByName?.get(normalizedName) || '',
  )
    .trim()
    .toUpperCase();

  if (
    resolvedCategory === 'DONE' ||
    normalizedName === 'DONE' ||
    normalizedName === 'HOÀN THÀNH'
  ) {
    return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  }

  if (
    resolvedCategory === 'IN_PROGRESS' ||
    normalizedName === 'IN PROGRESS' ||
    normalizedName === 'IN_PROGRESS' ||
    normalizedName === 'PENDING APPROVAL' ||
    normalizedName === 'ĐANG THỰC HIỆN' ||
    normalizedName === 'CHỜ PHÊ DUYỆT'
  ) {
    return 'text-blue-700 bg-blue-50 border-blue-200';
  }

  return 'text-gray-700 bg-gray-100 border-gray-300';
}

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

/** Bộ lọc nhanh — giá trị khớp `quick` mà IssueSearchDao của backend hiểu được */
export const QUICK_FILTER_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'MY_OPEN', label: 'Việc của tôi đang mở' },
  { id: 'REPORTED_BY_ME', label: 'Tôi đã báo cáo' },
  { id: 'OPEN', label: 'Chưa hoàn thành' },
  { id: 'DONE', label: 'Đã hoàn thành' },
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

import type { DashboardActivity } from '../../services/dashboardService';
import type { NotificationItem } from '../../types';

const RAW_ACTION_LABELS: Record<string, string> = {
  CHANGE_STATUS: 'đã thay đổi trạng thái',
  APPROVE_ISSUE: 'đã phê duyệt',
  REJECT_ISSUE: 'đã từ chối phê duyệt',
  CREATE_ISSUE: 'đã tạo công việc',
  UPDATE_ISSUE: 'đã cập nhật công việc',
  DELETE_ISSUE: 'đã xóa công việc',
  ASSIGN_ISSUE: 'đã phân công công việc',
  ADD_COMMENT: 'đã bình luận trên',
  UPDATE_COMMENT: 'đã chỉnh sửa bình luận trên',
  DELETE_COMMENT: 'đã xóa bình luận trên',
  LOG_WORK: 'đã ghi nhận thời gian làm việc trên',
  LINK_ISSUE: 'đã liên kết công việc trên',
  SET_EPIC: 'đã cập nhật Epic cho',
  UPLOAD_ATTACHMENT: 'đã tải tệp đính kèm lên',
  DELETE_ATTACHMENT: 'đã xóa tệp đính kèm khỏi',
  CONVERT_TO_SUBTASK: 'đã chuyển thành công việc con',
  CONVERT_TO_ISSUE: 'đã chuyển thành công việc độc lập',
  SHARE_ISSUE: 'đã chia sẻ công việc',
};

/** Chuyển DTO hoạt động từ GET /dashboard sang item hiển thị thân thiện cho UI */
export function activityToItem(a: DashboardActivity): NotificationItem {
  const actor = a.actor?.trim() || 'Ai đó';
  const rawAction = a.action?.trim() || 'đã cập nhật';
  const mappedAction = RAW_ACTION_LABELS[rawAction.toUpperCase()] || rawAction;
  const issueKey = a.issueKey?.trim() || undefined;
  const hasKeyInAction = Boolean(issueKey && mappedAction.includes(issueKey));
  const title = `${actor} ${mappedAction}${!hasKeyInAction && issueKey ? ` ${issueKey}` : ''}`.trim();

  return {
    id: String(a.id),
    type: 'workflow',
    title,
    description: a.issueSummary || '',
    issueKey,
    isRead: true,
    createdAt: a.timestamp || new Date().toISOString(),
  };
}

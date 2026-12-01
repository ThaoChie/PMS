import { getIssueStatusName, isIssueDone } from '../../dashboard/dashboardStats';
import type { Issue, IssueStatus } from '../../../types';

export interface SubtaskProgressItem {
  key?: string;
  status?: any;
  statusCategory?: string;
}

/**
 * Xây dựng tập tên trạng thái thuộc nhóm DONE trong workflow của dự án (chuẩn hóa uppercase).
 */
export function buildDoneStatusNameSet(
  statuses: ReadonlyArray<{ name?: string; category?: string }>,
): Set<string> {
  const doneNames = new Set<string>();
  statuses.forEach((st) => {
    if (String(st.category || '').trim().toUpperCase() === 'DONE' && st.name) {
      doneNames.add(st.name.trim().toUpperCase());
    }
  });
  return doneNames;
}

/**
 * Xác định công việc con đã hoàn thành hay chưa dựa trên statusCategory === 'DONE'
 * (bao gồm tên trạng thái hoàn thành tùy chỉnh như "Closed", "Hoàn tất", "Đã đóng"...)
 * hoặc danh sách trạng thái nhóm DONE của workflow dự án.
 */
export function isSubtaskCompleted(
  subtask: SubtaskProgressItem,
  doneStatusNames?: ReadonlySet<string>,
): boolean {
  if (isIssueDone(subtask)) return true;
  if (doneStatusNames && doneStatusNames.size > 0) {
    const statusName = getIssueStatusName(subtask);
    return Boolean(statusName && doneStatusNames.has(statusName));
  }
  return false;
}

/**
 * Tính số công việc con hoàn thành / tổng số công việc con cho thẻ trên Kanban.
 */
export function getSubtaskProgress(
  subtasks: ReadonlyArray<SubtaskProgressItem> = [],
  doneStatusNames?: ReadonlySet<string>,
): { completed: number; total: number } {
  const total = subtasks.length;
  const completed = subtasks.filter((st) => isSubtaskCompleted(st, doneStatusNames)).length;
  return { completed, total };
}

/**
 * Cập nhật trạng thái lạc quan (optimistic) cho cả bản thân công việc đang kéo thả
 * và mục tương ứng trong danh sách subtasks của thẻ công việc cha (nếu có).
 */
export function applyOptimisticStatusToIssues(
  issues: Issue[],
  issueKey: string,
  targetStatusName: string,
  targetStatusCategory?: string,
): Issue[] {
  return issues.map((issue) => {
    const isTargetIssue = issue.key === issueKey;
    const hasTargetSubtask =
      Array.isArray(issue.subtasks) && issue.subtasks.some((st) => st.key === issueKey);

    if (!isTargetIssue && !hasTargetSubtask) {
      return issue;
    }

    const updatedSubtasks = hasTargetSubtask
      ? issue.subtasks.map((st) =>
          st.key === issueKey
            ? {
                ...st,
                status: targetStatusName as IssueStatus,
                statusCategory: targetStatusCategory ?? st.statusCategory,
              }
            : st,
        )
      : issue.subtasks;

    if (!isTargetIssue) {
      return { ...issue, subtasks: updatedSubtasks };
    }

    return {
      ...issue,
      status: targetStatusName as IssueStatus,
      statusCategory: targetStatusCategory ?? issue.statusCategory,
      subtasks: updatedSubtasks,
    };
  });
}

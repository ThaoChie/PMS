import type { Issue, Project, User } from '../../../types';

export function isProjectStatusClosed(
  project?: Pick<Project, 'status'> | null,
): boolean {
  if (!project?.status) return false;
  return String(project.status).trim().toUpperCase() === 'CLOSED';
}

export function isUserPmOrAdminForProject(
  project?: Pick<Project, 'myRole'> | null,
  currentUser?: Pick<User, 'role'> | null,
): boolean {
  const projectRole = String(project?.myRole || '').trim().toLowerCase();
  const userRole = String(currentUser?.role || '').trim().toLowerCase();
  return projectRole === 'pm' || projectRole === 'admin' || userRole === 'admin';
}

/**
 * Kiểm tra người dùng có quyền chỉnh sửa / tạo nhanh công việc con cho công việc cha hay không:
 * - Khóa hoàn toàn khi dự án ở trạng thái Đã đóng (CLOSED).
 * - Chỉ cho phép PM / Admin, hoặc Người báo cáo (reporter) hoặc Người thực hiện (assignee) của công việc cha.
 */
export function canEditIssueOrCreateSubtask(params: {
  issue: Pick<Issue, 'projectId' | 'reporter' | 'assignee'>;
  currentUser?: Pick<User, 'id' | 'role'> | null;
  currentProject?: Pick<Project, 'id' | 'status' | 'myRole'> | null;
  projects?: ReadonlyArray<Pick<Project, 'id' | 'status' | 'myRole'>>;
}): boolean {
  const { issue, currentUser, currentProject, projects } = params;
  const targetProject =
    projects?.find((p) => String(p.id) === String(issue.projectId)) || currentProject;

  if (isProjectStatusClosed(targetProject)) {
    return false;
  }

  if (!currentUser?.id) {
    return false;
  }

  if (isUserPmOrAdminForProject(targetProject, currentUser)) {
    return true;
  }

  const uid = String(currentUser.id);
  const isReporter = Boolean(issue.reporter?.id && String(issue.reporter.id) === uid);
  const isAssignee = Boolean(issue.assignee?.id && String(issue.assignee.id) === uid);
  return isReporter || isAssignee;
}

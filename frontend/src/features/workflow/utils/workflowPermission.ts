import type { Project, User } from '../../../types';

export interface WorkflowPermissionResult {
  isReadOnly: boolean;
  isProjectClosed: boolean;
  isPmOrAdmin: boolean;
  effectiveRole: string;
}

export function computeWorkflowPermissions(
  currentProject: Project | null,
  user: User | null,
  globalRole: string = '',
  myProjectRole: string = '',
): WorkflowPermissionResult {
  // Khi dự án chưa tải xong (ví dụ vừa F5 trên mạng chậm), luôn khóa chế độ chỉ-xem
  // để tránh nháy nút "Lưu thay đổi" do myProjectRole mặc định của store là 'pm'.
  if (!currentProject) {
    return {
      isReadOnly: true,
      isProjectClosed: false,
      isPmOrAdmin: false,
      effectiveRole: '',
    };
  }

  const isProjectClosed = Boolean(
    currentProject?.status === 'Closed' || (currentProject as any)?.status === 'CLOSED'
  );

  const memberInProject = currentProject?.members?.find(
    (m) => String(m.id || m.userId) === String(user?.id)
  );

  const effectiveRole = (
    currentProject?.myRole ||
    memberInProject?.role ||
    (user?.role === 'admin' ? 'admin' : myProjectRole) ||
    globalRole ||
    user?.role ||
    ''
  ).toLowerCase();

  const isPmOrAdmin = effectiveRole === 'pm' || effectiveRole === 'admin' || user?.role === 'admin';
  const isReadOnly = Boolean(isProjectClosed || !isPmOrAdmin);

  return {
    isReadOnly,
    isProjectClosed,
    isPmOrAdmin,
    effectiveRole,
  };
}

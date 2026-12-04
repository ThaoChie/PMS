import type { Project, User } from '../../../types';

export interface WorkflowPermissionResult {
  isReadOnly: boolean;
  isProjectClosed: boolean;
  isPmOrAdmin: boolean;
  effectiveRole: string;
  /** Chưa xác định được dự án / người dùng -> đang tải, chưa biết quyền thật */
  isLoading: boolean;
}

export function computeWorkflowPermissions(
  currentProject: Project | null,
  user: User | null,
  globalRole: string = '',
  myProjectRole: string = '',
): WorkflowPermissionResult {
  // BUG-36: khi vừa F5, dự án / người dùng chưa tải xong. Lúc này myProjectRole còn là giá trị
  // mặc định 'pm' của projectStore -> từng mở nhầm nút "Lưu thay đổi" cho Member / dự án đã đóng.
  // Chưa chắc chắn quyền thì mặc định AN TOÀN: khóa chỉ-xem, chỉ mở khi đã xác nhận là PM/Admin.
  if (!currentProject || !user) {
    return { isReadOnly: true, isProjectClosed: false, isPmOrAdmin: false, effectiveRole: '', isLoading: true };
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
    isLoading: false,
  };
}

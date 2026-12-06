import React, { useState, useEffect, useRef } from 'react';
import { PROJECT_CHANGED_EVENT, type IssueEventDetail } from '../../../utils/issueEvents';
import { Plus, AlertTriangle, AlertCircle, ShieldAlert, Check, Loader2, Save, Lock } from 'lucide-react';
import type { Role, User, ProjectPermissions } from '../../../types';
import MemberTable from '../components/MemberTable';
import InviteMemberPanel from '../components/InviteMemberPanel';
import ConfirmModal from '../../../components/common/ConfirmModal';
import { useProjectStore } from '../../../store/projectStore';
import { memberService } from '../../../services/memberService';
import { invitationService } from '../../../services/invitationService';
import { projectService } from '../../../services/projectService';
import {
  validateInviteCandidate,
  resolveInviteErrorMessage,
  extractInvitationId,
} from '../../../utils/invitation';

interface MembersProps {
  role: Role;
}

export default function Members({ role }: MembersProps) {
  const { currentProject, updateProject } = useProjectStore();
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<User | null>(null);
  const [confirmText, setConfirmText] = useState('');

  const [permissions, setPermissions] = useState<ProjectPermissions>({
    allowMemberDeleteIssue: currentProject?.allowMemberDeleteIssue ?? false,
    allowMemberDeleteSubtask: currentProject?.allowMemberDeleteSubtask ?? false,
    allowMemberConvertSubtask: currentProject?.allowMemberConvertSubtask ?? true,
    allowMemberManageCustomFields: currentProject?.allowMemberManageCustomFields ?? false,
  });
  const [savingPermission, setSavingPermission] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string, durationMs = 3500) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (currentProject) {
      setPermissions({
        allowMemberDeleteIssue: currentProject.allowMemberDeleteIssue ?? false,
        allowMemberDeleteSubtask: currentProject.allowMemberDeleteSubtask ?? false,
        allowMemberConvertSubtask: currentProject.allowMemberConvertSubtask ?? true,
        allowMemberManageCustomFields: currentProject.allowMemberManageCustomFields ?? false,
      });
    }
  }, [currentProject?.id]);

  const isProjectClosed = Boolean(
    currentProject?.status === 'Closed' || (currentProject as any)?.status === 'CLOSED',
  );
  const isPmOrAdmin = role === 'pm' || role === 'admin';
  const canManage = isPmOrAdmin && !isProjectClosed;

  const hasChanges = Boolean(
    currentProject && (
      permissions.allowMemberDeleteIssue !== (currentProject.allowMemberDeleteIssue ?? false) ||
      permissions.allowMemberDeleteSubtask !== (currentProject.allowMemberDeleteSubtask ?? false) ||
      permissions.allowMemberConvertSubtask !== (currentProject.allowMemberConvertSubtask ?? true) ||
      permissions.allowMemberManageCustomFields !== (currentProject.allowMemberManageCustomFields ?? false)
    )
  );

  function handleTogglePermission(key: keyof ProjectPermissions, val: boolean) {
    if (!canManage) return;
    setPermissions((prev) => ({ ...prev, [key]: val }));
  }

  function handleCancelPermissions() {
    if (currentProject) {
      setPermissions({
        allowMemberDeleteIssue: currentProject.allowMemberDeleteIssue ?? false,
        allowMemberDeleteSubtask: currentProject.allowMemberDeleteSubtask ?? false,
        allowMemberConvertSubtask: currentProject.allowMemberConvertSubtask ?? true,
        allowMemberManageCustomFields: currentProject.allowMemberManageCustomFields ?? false,
      });
    }
    setShowConfirmModal(false);
  }

  async function handleConfirmSave() {
    if (!currentProject || !canManage) return;
    setSavingPermission(true);
    setError(null);
    try {
      const res = await projectService.updateProjectPermissions(currentProject.id, permissions);
      if (res?.data) {
        updateProject(currentProject.id, permissions);
      }
      setShowConfirmModal(false);
      showToast('Lưu quyền thành công', 3000);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể cập nhật quyền hạn dự án');
      handleCancelPermissions();
    } finally {
      setSavingPermission(false);
    }
  }

  async function loadData() {
    if (!currentProject) return;
    setLoading(true);
    setError(null);
    try {
      const [membersRes, invitesRes] = await Promise.all([
        memberService.getMembers(currentProject.id),
        invitationService.getInvitations(currentProject.id).catch(() => ({ data: [] })),
      ]);

      const activeUsers: User[] = (membersRes?.data || []).map((m: any) => {
        const name = m.fullName || m.email || 'Thành viên';
        return {
          id: String(m.userId),
          name,
          email: m.email,
          initials: name.slice(0, 2).toUpperCase(),
          avatarUrl: m.avatarUrl || undefined,
          role: (m.role?.toLowerCase() || 'member') as Role,
          status: 'Active' as const,
        };
      });

      const pendingUsers: User[] = (invitesRes?.data || [])
        .filter((inv: any) => inv.status === 'PENDING')
        .map((inv: any) => ({
          id: `inv-${inv.id}`,
          name: inv.email.split('@')[0],
          email: inv.email,
          initials: inv.email.slice(0, 2).toUpperCase(),
          role: (inv.role?.toLowerCase() || 'member') as Role,
          status: 'Pending' as const,
        }));

      setMembers([...activeUsers, ...pendingUsers]);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể tải danh sách thành viên');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [currentProject?.id]);

  useEffect(() => {
    const handleProjectChanged = (e: Event) => {
      const detail = (e as CustomEvent<IssueEventDetail>).detail || {};
      if (detail.projectId && currentProject?.id && detail.projectId !== currentProject.id) return;
      loadData();
    };
    window.addEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
    return () => window.removeEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
  }, [currentProject?.id]);

  async function handleInvite(email: string, inviteRole: Role): Promise<boolean> {
    if (!currentProject || inviting) return false;
    setError(null);

    const check = validateInviteCandidate(email, members);
    if (!check.valid) {
      setError(check.message);
      return false;
    }

    setInviting(true);
    try {
      await invitationService.inviteMember(currentProject.id, check.normalizedEmail, inviteRole);
      setShowInvite(false);
      showToast(`Đã gửi lời mời tham gia dự án tới email ${check.normalizedEmail}`, 4000);
      await loadData();
      return true;
    } catch (err: any) {
      setError(resolveInviteErrorMessage(err));
      return false;
    } finally {
      setInviting(false);
    }
  }

  async function handleCancelInvitation(pendingMember: User) {
    if (!currentProject || cancellingId) return;
    setError(null);
    setCancellingId(pendingMember.id);
    try {
      const invitationId = extractInvitationId(pendingMember.id);
      await invitationService.cancelInvitation(currentProject.id, invitationId);
      showToast(`Đã thu hồi lời mời đối với email ${pendingMember.email}`, 3500);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể thu hồi lời mời.');
    } finally {
      setCancellingId(null);
    }
  }

  async function handleRemove() {
    if (!removeTarget || !currentProject) return;
    setError(null);
    try {
      await memberService.removeMember(currentProject.id, removeTarget.id);
      setRemoveTarget(null);
      setConfirmText('');
      await loadData();
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'PROJECT_CLOSED') {
        setError('Dự án đã đóng, không thể sửa đổi thành viên.');
        setRemoveTarget(null);
        setConfirmText('');
      } else if (code === 'LAST_PM_REMOVAL') {
        setError('Không thể xoá Project Manager duy nhất trong dự án.');
        setRemoveTarget(null);
        setConfirmText('');
      } else {
        setError(err?.response?.data?.message || err?.message || 'Không thể xoá thành viên.');
      }
    }
  }

  async function changeRole(userId: string, newRole: Role) {
    if (!currentProject) return;
    setError(null);
    try {
      await memberService.updateMemberRole(currentProject.id, userId, newRole);
      await loadData();
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'PROJECT_CLOSED') {
        setError('Dự án đã đóng, không thể sửa đổi thành viên.');
      } else if (code === 'LAST_PM_REMOVAL') {
        setError('Không thể hạ vai trò của Project Manager duy nhất trong dự án.');
      } else {
        setError(err?.response?.data?.message || err?.message || 'Không thể thay đổi vai trò.');
      }
    }
  }

  if (!currentProject) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-sm text-[#6B6B70]">
        Chưa có dự án nào được chọn. Vui lòng chọn hoặc tạo dự án mới từ danh sách dự án.
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-4xl mx-auto px-4 py-6 sm:px-6 sm:py-8 md:px-8 md:py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-[#1A1A1A]">Thành viên & Vai trò</h1>
              {isProjectClosed && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                  <Lock className="w-3 h-3 text-amber-700" />
                  Dự án đã đóng (Chỉ xem)
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#6B6B70] mt-0.5 leading-relaxed">
              {members.filter((m) => m.status === 'Active').length} thành viên đang hoạt động ·{' '}
              {members.filter((m) => m.status === 'Pending').length} lời mời đang chờ
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowInvite(true)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] bg-[#E53E3E] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-[#C53030] transition-colors shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" /> Mời thành viên
            </button>
          )}
        </div>

        {isProjectClosed && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Dự án này đã đóng (CLOSED). Danh sách thành viên và phân quyền đang ở chế độ chỉ xem, không thể mời, chỉnh sửa hoặc xóa.
            </span>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Invite panel */}
        {showInvite && canManage && (
          <InviteMemberPanel
            onClose={() => setShowInvite(false)}
            onInvite={handleInvite}
            submitting={inviting}
          />
        )}

        {/* Members table */}
        {loading ? (
          <div className="p-8 text-center text-xs text-[#6B6B70]">
            Đang tải danh sách thành viên…
          </div>
        ) : (
          <MemberTable
            members={members}
            canManage={canManage}
            onChangeRole={changeRole}
            onRemoveMember={(m) => setRemoveTarget(m)}
            onCancelInvitation={handleCancelInvitation}
            cancellingId={cancellingId}
          />
        )}

        {/* High-Impact Project Permissions (Phân quyền tác động lớn - GitHub style) */}
        <div className="mt-12 pt-8 border-t border-[#E5E5E7]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#1A1A1A] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#1A1A1A]" />
                Quyền thao tác dự án (Project Permissions)
              </h2>
              <p className="text-xs text-[#6B6B70] mt-1">
                Cấu hình các quyền hạn có mức độ ảnh hưởng lớn đến dữ liệu dự án. Quản lý dự án (PM) luôn có toàn quyền thực hiện.
              </p>
            </div>
            {canManage && (
              <div className="flex items-center gap-2 shrink-0">
                {hasChanges && (
                  <button
                    type="button"
                    onClick={handleCancelPermissions}
                    disabled={savingPermission}
                    className="px-3 py-1.5 text-xs text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F0F0F1] rounded-lg transition-colors font-medium"
                  >
                    Hủy
                  </button>
                )}
                <button
                  type="button"
                  disabled={!hasChanges || savingPermission}
                  onClick={() => setShowConfirmModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1A1A1A] hover:bg-black disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  {savingPermission ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang lưu…</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Lưu</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="border border-[#E5E5E7] rounded-xl overflow-hidden bg-white divide-y divide-[#E5E5E7] shadow-sm">
            {/* Item 1: Allow delete issues */}
            <div className="p-4 flex items-start gap-3 hover:bg-[#F9FAFB] transition-colors">
              <input
                type="checkbox"
                id="perm-delete-issue"
                disabled={!canManage || savingPermission}
                checked={Boolean(permissions.allowMemberDeleteIssue)}
                onChange={(e) => handleTogglePermission('allowMemberDeleteIssue', e.target.checked)}
                className="mt-0.5 rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0 disabled:opacity-50 cursor-pointer"
              />
              <div className="flex-1">
                <label
                  htmlFor="perm-delete-issue"
                  className={`text-xs font-semibold text-[#1A1A1A] block ${
                    canManage ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  Cho phép thành viên xóa công việc (Allow members to delete issues)
                </label>
                <p className="text-[11px] text-[#6B6B70] mt-0.5 leading-relaxed">
                  Khi bật, người tạo (Reporter) hoặc người thực hiện (Assignee) có thể xóa công việc vĩnh viễn khỏi dự án. Khi tắt, chỉ Quản lý dự án (PM) mới có quyền xóa.
                </p>
              </div>
            </div>

            {/* Item 2: Allow delete subtasks */}
            <div className="p-4 flex items-start gap-3 hover:bg-[#F9FAFB] transition-colors">
              <input
                type="checkbox"
                id="perm-delete-subtask"
                disabled={!canManage || savingPermission}
                checked={Boolean(permissions.allowMemberDeleteSubtask)}
                onChange={(e) => handleTogglePermission('allowMemberDeleteSubtask', e.target.checked)}
                className="mt-0.5 rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0 disabled:opacity-50 cursor-pointer"
              />
              <div className="flex-1">
                <label
                  htmlFor="perm-delete-subtask"
                  className={`text-xs font-semibold text-[#1A1A1A] block ${
                    canManage ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  Cho phép thành viên xóa công việc con (Allow members to delete subtasks)
                </label>
                <p className="text-[11px] text-[#6B6B70] mt-0.5 leading-relaxed">
                  Khi bật, thành viên có thể xóa các công việc con (subtask) khỏi công việc cha. Khi tắt, chỉ Quản lý dự án (PM) mới có thể xóa subtask.
                </p>
              </div>
            </div>

            {/* Item 3: Allow convert to subtask */}
            <div className="p-4 flex items-start gap-3 hover:bg-[#F9FAFB] transition-colors">
              <input
                type="checkbox"
                id="perm-convert-subtask"
                disabled={!canManage || savingPermission}
                checked={Boolean(permissions.allowMemberConvertSubtask)}
                onChange={(e) => handleTogglePermission('allowMemberConvertSubtask', e.target.checked)}
                className="mt-0.5 rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0 disabled:opacity-50 cursor-pointer"
              />
              <div className="flex-1">
                <label
                  htmlFor="perm-convert-subtask"
                  className={`text-xs font-semibold text-[#1A1A1A] block ${
                    canManage ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  Cho phép thành viên chuyển đổi công việc thành subtask (Allow convert to subtask)
                </label>
                <p className="text-[11px] text-[#6B6B70] mt-0.5 leading-relaxed">
                  Cho phép thành viên thay đổi loại công việc và chuyển thành subtask lồng dưới một công việc khác.
                </p>
              </div>
            </div>

            {/* Item 4: Allow manage custom fields */}
            <div className="p-4 flex items-start gap-3 hover:bg-[#F9FAFB] transition-colors">
              <input
                type="checkbox"
                id="perm-manage-cf"
                disabled={!canManage || savingPermission}
                checked={Boolean(permissions.allowMemberManageCustomFields)}
                onChange={(e) => handleTogglePermission('allowMemberManageCustomFields', e.target.checked)}
                className="mt-0.5 rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0 disabled:opacity-50 cursor-pointer"
              />
              <div className="flex-1">
                <label
                  htmlFor="perm-manage-cf"
                  className={`text-xs font-semibold text-[#1A1A1A] block ${
                    canManage ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  Cho phép thành viên tạo & quản lý trường tùy chỉnh (Allow manage custom fields)
                </label>
                <p className="text-[11px] text-[#6B6B70] mt-0.5 leading-relaxed">
                  Cho phép thành viên dự án tạo mới, chỉnh sửa và xóa các trường thông tin tùy chỉnh trong dự án.
                </p>
              </div>
            </div>
          </div>

          {!isProjectClosed && !isPmOrAdmin && (
            <p className="text-[11px] text-[#9B9B9F] mt-2.5 italic">
              * Bạn đang truy cập với vai trò thành viên thông thường. Chỉ Quản lý dự án (PM) mới có quyền thay đổi các cài đặt này.
            </p>
          )}
        </div>
      </div>

      {/* Remove confirm dialog */}
      {removeTarget && (
        <div
          className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 modal-backdrop"
          onClick={() => {
            setRemoveTarget(null);
            setConfirmText('');
          }}
        >
          <div
            className="bg-white border border-[#E5E5E7] rounded-xl p-6 w-full max-w-md shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 mb-4">
              <div className="w-9 h-9 rounded-full bg-[#FDECEC] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-[#E53E3E]" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1A1A]">Xóa thành viên khỏi dự án</h3>
                <p className="text-xs text-[#6B6B70] mt-0.5">
                  Thao tác này sẽ hủy quyền truy cập của{' '}
                  <strong className="text-[#1A1A1A]">{removeTarget.name}</strong> vào dự án ngay
                  lập tức.
                </p>
              </div>
            </div>
            <p className="text-xs text-[#6B6B70] mb-3">Nhập lại chính xác tên thành viên để xác nhận:</p>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={removeTarget.name}
              className="w-full px-3 py-2.5 border border-[#E5E5E7] rounded-lg text-sm text-[#1A1A1A] focus:outline-none focus:border-[#E53E3E] transition-colors mb-4"
            />
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => {
                  setRemoveTarget(null);
                  setConfirmText('');
                }}
                className="px-4 py-2 border border-[#E5E5E7] text-xs text-[#6B6B70] rounded-lg hover:bg-[#F7F7F8] transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={confirmText !== removeTarget.name}
                onClick={handleRemove}
                className="px-4 py-2 bg-[#E53E3E] text-white text-xs font-medium rounded-lg hover:bg-[#C53030] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permission Confirm Modal */}
      <ConfirmModal
        isOpen={showConfirmModal}
        title="Xác nhận cập nhật quyền dự án"
        message="Bạn có chắc chắn muốn lưu các thay đổi về quyền thao tác dự án? Các thiết lập này sẽ có hiệu lực ngay lập tức đối với tất cả thành viên trong dự án."
        confirmLabel="Xác nhận"
        cancelLabel="Hủy"
        isDanger={false}
        onConfirm={handleConfirmSave}
        onCancel={handleCancelPermissions}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 bg-[#1A1A1A] text-white text-xs font-medium rounded-xl shadow-2xl border border-white/10 toast-enter">
          <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

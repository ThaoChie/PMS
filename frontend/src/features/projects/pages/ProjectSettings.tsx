import { useState, useEffect } from 'react';
import { Sliders, ArrowRight, Lock } from 'lucide-react';
import type { Role, Screen } from '../../../types';
import EditProjectForm from '../components/EditProjectForm';
import CloseProjectPanel from '../components/CloseProjectPanel';
import ProjectBadge from '../components/ProjectBadge';
import { useProjectStore } from '../../../store/projectStore';
import { projectService } from '../../../services/projectService';
import { toast } from '../../../store/toastStore';

interface ProjectSettingsProps {
  role: Role;
  onNavigate?: (screen: Screen) => void;
}

export default function ProjectSettings({ role, onNavigate }: ProjectSettingsProps) {
  const { currentProject, updateProject } = useProjectStore();
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isProjectClosed = Boolean(
    currentProject?.status === 'Closed' || (currentProject as any)?.status === 'CLOSED',
  );
  const isPmOrAdmin = role === 'pm' || role === 'admin';
  const canEdit = !isProjectClosed && isPmOrAdmin;

  useEffect(() => {
    setError(null);
    setStatusMsg(null);
  }, [currentProject?.id]);

  if (!currentProject) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-sm text-[#6B6B70]">
        Chưa có dự án nào được chọn. Vui lòng chọn hoặc tạo dự án mới từ danh sách dự án.
      </div>
    );
  }

  async function handleSave(name: string, description: string, color?: string, icon?: string): Promise<boolean> {
    if (!currentProject || !canEdit) return false;
    setError(null);
    setStatusMsg(null);
    try {
      await projectService.updateProject(currentProject.id, { name, description, color, icon });
      updateProject(currentProject.id, { name, description, color, icon });
      const msg = 'Đã cập nhật thông tin và nhận diện dự án thành công';
      setStatusMsg(msg);
      toast.success(msg);
      setTimeout(() => setStatusMsg(null), 3000);
      return true;
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể cập nhật dự án';
      setError(msg);
      toast.error(msg);
      return false;
    }
  }

  async function handleCloseProject(): Promise<void> {
    if (!currentProject || !canEdit) return;
    setError(null);
    try {
      await projectService.closeProject(currentProject.id);
      updateProject(currentProject.id, { status: 'Closed' });
      const msg = 'Dự án đã được đóng thành công';
      setStatusMsg(msg);
      toast.success(msg);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể đóng dự án';
      setError(msg);
      toast.error(msg);
      throw err;
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6 sm:py-8 md:px-8 md:py-10">
        <div className="mb-8 flex items-center gap-3.5">
          <ProjectBadge
            color={currentProject.color}
            icon={currentProject.icon}
            projectKey={currentProject.key}
            size="lg"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-[#1A1A1A]">{currentProject.name}</h1>
              {isProjectClosed ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                  <Lock className="w-3 h-3 text-amber-700" />
                  Dự án đã đóng (Chỉ xem)
                </span>
              ) : !isPmOrAdmin ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-300">
                  <Lock className="w-3 h-3 text-gray-600" />
                  Chế độ chỉ xem
                </span>
              ) : null}
            </div>
            <p className="text-xs font-mono text-[#9B9B9F] mt-0.5">{currentProject.key}</p>
          </div>
        </div>

        {isProjectClosed ? (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Dự án này đã đóng (CLOSED). Toàn bộ thông tin cài đặt đang ở chế độ chỉ xem, không thể chỉnh sửa.
            </span>
          </div>
        ) : !isPmOrAdmin ? (
          <div className="mb-4 p-3 bg-[#F7F7F8] border border-[#E5E5E7] text-[#4A4A4F] rounded-xl text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-[#6B6B70]" />
            <span>
              Bạn đang ở <strong>chế độ chỉ xem</strong>. Chỉ Quản lý dự án (PM) hoặc Quản trị viên (Admin) mới có quyền chỉnh sửa cài đặt dự án.
            </span>
          </div>
        ) : null}

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-xl text-xs font-medium">
            {error}
          </div>
        )}

        {statusMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-medium">
            {statusMsg}
          </div>
        )}

        {/* Edit project general info & Branding */}
        <EditProjectForm project={currentProject} canEdit={canEdit} onSave={handleSave} />

        {/* Dedicated Custom Fields Screen Link (PM / Admin) */}
        {isPmOrAdmin && (
          <div className="bg-white border border-[#E5E5E7] rounded-xl p-5 shadow-sm mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#FAF9F8] border border-[#E5E5E7] flex items-center justify-center text-[#1A1A1A] shrink-0">
                <Sliders className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#1A1A1A]">Quản lý trường tùy chỉnh</h3>
                <p className="text-xs text-[#6B6B70] mt-0.5">
                  Cấu hình các trường dữ liệu mở rộng cho công việc (Sprint, Module, Release,...)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('custom-fields')}
              className="flex items-center justify-center gap-1.5 px-4 py-2 border border-[#E5E5E7] rounded-lg text-xs font-medium text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors shadow-xs whitespace-nowrap shrink-0 self-end sm:self-auto"
            >
              <span>Vào màn quản lý</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#6B6B70]" />
            </button>
          </div>
        )}

        {/* Danger zone */}
        {canEdit && currentProject.status !== 'Closed' && (
          <CloseProjectPanel project={currentProject} onCloseProject={handleCloseProject} />
        )}
      </div>
    </div>
  );
}

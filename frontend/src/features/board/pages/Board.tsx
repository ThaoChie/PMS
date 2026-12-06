import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertCircle,
  User as UserIcon,
  Search,
  FolderKanban,
  Mail,
  Loader2,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { useProjectStore } from '../../../store/projectStore';
import { useAuthStore } from '../../../store/authStore';
import { toast } from '../../../store/toastStore';
import { issueService } from '../../../services/issueService';
import { workflowService } from '../../../services/workflowService';
import { mapUserResponseToUser } from '../../../store/authStore';
import { ISSUE_CHANGED_EVENT, type IssueEventDetail } from '../../../utils/issueEvents';
import type { Issue, IssueStatus, Role, Screen, WorkflowStatus } from '../../../types';
import KanbanColumn from '../components/KanbanColumn';
import {
  executePendingBoardTransition,
  findTransitionForTargetStatus,
} from '../utils/boardTransition';
import {
  applyOptimisticStatusToIssues,
  buildDoneStatusNameSet,
} from '../utils/subtaskProgress';
import TransitionModal from '../../workflow/components/TransitionModal';

interface BoardProps {
  role: Role;
  onSelectIssue: (id: string) => void;
  onNavigate?: (screen: Screen) => void;
}

function EmptyProjectBoardState({ onNavigate }: { onNavigate?: (screen: Screen) => void }) {
  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-3xl mx-auto px-8 py-16">
        <div className="py-16 px-8 text-center border border-[#E5E5E7] rounded-xl bg-white">
          <div className="w-11 h-11 rounded-full bg-[#F7F7F8] border border-[#E5E5E7] flex items-center justify-center mx-auto mb-3 text-[#6B6B70]">
            <FolderKanban className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#1A1A1A] mb-1">Chưa chọn dự án</h3>
          <p className="text-xs text-[#6B6B70] max-w-md mx-auto leading-relaxed">
            Bạn chưa tham gia hoặc chưa chọn dự án nào. Vui lòng chọn một dự án từ menu góc trên
            bên trái, tạo dự án mới hoặc kiểm tra lời mời tham gia dự án.
          </p>
          {onNavigate && (
            <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="px-3.5 py-1.5 bg-[#1A1A1A] text-white text-xs font-medium rounded-lg hover:bg-black transition-colors inline-flex items-center gap-1.5"
              >
                <FolderKanban className="w-3.5 h-3.5" /> Danh sách dự án
              </button>
              <button
                type="button"
                onClick={() => onNavigate('invitations')}
                className="px-3.5 py-1.5 border border-[#E5E5E7] text-[#1A1A1A] text-xs font-medium rounded-lg hover:bg-[#F7F7F8] transition-colors inline-flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" /> Lời mời dự án
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function mapRawIssueToIssue(item: any, fallbackProjectId: string): Issue {
  return {
    id: String(item.id),
    key: item.key || item.issueKey || '',
    summary: item.summary || '',
    description: item.description || '',
    type: item.type,
    status: item.status,
    statusCategory: item.statusCategory,
    priority: item.priority,
    assignee: item.assignee ? mapUserResponseToUser(item.assignee) : undefined,
    reporter: mapUserResponseToUser(item.reporter),
    labels: item.labels || [],
    estimates: item.estimates,
    dueDate: item.dueDate,
    environment: item.environment,
    attachments: item.attachments || [],
    subtasks: item.subtasks || [],
    linkedIssues: item.linkedIssues || [],
    comments: item.comments || [],
    projectId: String(item.projectId || fallbackProjectId),
    createdAt: item.createdAt || '',
    updatedAt: item.updatedAt || '',
    version: item.version,
  };
}

export default function Board({ role, onSelectIssue, onNavigate }: BoardProps) {
  const { currentProject } = useProjectStore();
  const currentUser = useAuthStore((s) => s.user);
  const effectiveRole = (currentProject?.myRole || role || '').toLowerCase();
  const isPmOrAdmin =
    effectiveRole === 'pm' ||
    effectiveRole === 'admin' ||
    currentUser?.role === 'admin';
  const isProjectClosed = Boolean(
    currentProject?.status === 'Closed' ||
    (currentProject as any)?.status === 'CLOSED'
  );

  const [statuses, setStatuses] = useState<WorkflowStatus[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [totalProjectIssues, setTotalProjectIssues] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [draggedIssue, setDraggedIssue] = useState<Issue | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingBoardTransition, setPendingBoardTransition] = useState<{
    issueKey: string;
    targetTrans: any;
    fromStatus: string;
    toStatus: string;
  } | null>(null);

  // Quick Filters
  const [onlyMyIssues, setOnlyMyIssues] = useState(false);
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const loadSeqRef = React.useRef(0);

  const resetQuickFilters = useCallback(() => {
    setOnlyMyIssues(false);
    setSelectedType('ALL');
    setSearchKeyword('');
  }, []);

  // Tự động đặt lại toàn bộ bộ lọc nhanh khi chuyển sang dự án khác
  useEffect(() => {
    resetQuickFilters();
    setIssues([]);
    setTotalProjectIssues(0);
  }, [currentProject?.id, resetQuickFilters]);

  const loadData = useCallback(async (silent = false) => {
    if (!currentProject) return;
    const reqId = ++loadSeqRef.current;
    if (!silent) {
      setLoading(true);
    }
    setErrorMessage(null);

    try {
      // 1. Load workflow statuses
      const wfRes = await workflowService.getWorkflow(currentProject.id);
      if (reqId !== loadSeqRef.current) return;
      const stList: WorkflowStatus[] = wfRes?.data?.statuses || [];
      if (stList.length > 0) {
        setStatuses([...stList].sort((a, b) => a.position - b.position));
      } else {
        setStatuses([
          { id: '1', name: 'To Do', category: 'TODO', position: 0, isInitial: true },
          { id: '2', name: 'In Progress', category: 'IN_PROGRESS', position: 1, isInitial: false },
          { id: '3', name: 'Pending Approval', category: 'IN_PROGRESS', position: 2, isInitial: false },
          { id: '4', name: 'Done', category: 'DONE', position: 3, isInitial: false },
        ]);
      }

      // 2. Load all issues across all pages for the Kanban board
      const { items: dedupedRaw, totalElements } = await issueService.getAllIssues(
        currentProject.id,
        { sort: 'updatedAt,desc' },
      );
      if (reqId !== loadSeqRef.current) return;

      const list: Issue[] = dedupedRaw.map((item: any) =>
        mapRawIssueToIssue(item, currentProject.id)
      );
      setIssues(list);
      setTotalProjectIssues(Math.max(totalElements, list.length));
    } catch (err: any) {
      if (reqId !== loadSeqRef.current) return;
      setErrorMessage(err?.message || 'Không thể tải dữ liệu bảng công việc');
    } finally {
      if (reqId === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [currentProject]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Lắng nghe sự kiện thay đổi công việc để cập nhật bảng Kanban real-time
  useEffect(() => {
    const handleIssuesChanged = (e: Event) => {
      const detail = (e as CustomEvent<IssueEventDetail>)?.detail;
      if (!detail?.projectId || !currentProject?.id || String(detail.projectId) === String(currentProject.id)) {
        loadData(true);
      }
    };

    window.addEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
    return () => window.removeEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
  }, [loadData, currentProject]);

  // Tập tên trạng thái nhóm DONE của workflow để IssueCard tính chính xác tiến độ subtask
  const doneStatusNames = useMemo(() => buildDoneStatusNameSet(statuses), [statuses]);

  // Filter issues based on quick filters
  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      // 1. My issues filter
      if (onlyMyIssues) {
        if (!currentUser?.id || !issue.assignee || String(issue.assignee.id) !== String(currentUser.id)) {
          return false;
        }
      }

      // 2. Type filter
      if (selectedType !== 'ALL') {
        const iType = (issue.type || '').toUpperCase();
        const sType = selectedType.toUpperCase();
        if (sType === 'SUB-TASK' || sType === 'SUB_TASK') {
          if (iType !== 'SUB-TASK' && iType !== 'SUB_TASK') return false;
        } else if (iType !== sType) {
          return false;
        }
      }

      // 3. Keyword filter
      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        const matchKey = (issue.key || '').toLowerCase().includes(kw);
        const matchSummary = (issue.summary || '').toLowerCase().includes(kw);
        const matchLabels = (issue.labels || []).some((l) => l.toLowerCase().includes(kw));
        if (!matchKey && !matchSummary && !matchLabels) return false;
      }

      return true;
    });
  }, [issues, onlyMyIssues, selectedType, searchKeyword, currentUser?.id]);

  const isDroppingRef = React.useRef(false);

  // Handle Drag & Drop with API transition and revert on failure
  async function handleDrop(targetStatusName: string) {
    setDragOver(null);
    if (isProjectClosed) return;
    if (!draggedIssue) return;
    if (draggedIssue.status?.toLowerCase() === targetStatusName.toLowerCase()) {
      setDraggedIssue(null);
      return;
    }
    if (isDroppingRef.current) return;
    isDroppingRef.current = true;

    const prevStatus = draggedIssue.status;
    const prevCategory = draggedIssue.statusCategory;
    const issueKey = draggedIssue.key;
    const targetCategory = statuses.find(
      (s) => s.name.toLowerCase() === targetStatusName.toLowerCase(),
    )?.category;

    try {
      // Find available transitions for this issue first
      const transRes = await workflowService.getTransitions(issueKey);
      const availableTrans: any[] = transRes?.data || [];

      const targetTrans = findTransitionForTargetStatus(availableTrans, targetStatusName);

      if (!targetTrans) {
        // Check if issue is already at targetStatus in DB (e.g. concurrent or prior update)
        // Ten dung la getIssue (getIssueDetail khong ton tai -> TypeError dong bo,
        // khong bi .catch() bat, lam hong luong keo-tha tren bang Kanban).
        const currentDetail = await issueService.getIssue(issueKey).catch(() => null);
        const currentDbStatus = currentDetail?.data?.status;
        if (currentDbStatus && currentDbStatus.toLowerCase() === targetStatusName.toLowerCase()) {
          toast.success(`Đã chuyển trạng thái ${issueKey} sang "${targetStatusName}"`);
          loadData();
          return;
        }

        const wfLatest = currentProject?.id
          ? await workflowService.getWorkflow(currentProject.id).catch(() => null)
          : null;
        const allWfTransitions: any[] = wfLatest?.data?.transitions || [];
        const requiresPmApproval = allWfTransitions.some((t: any) => {
          const fromName = String(t.from || t.fromStatusName || t.fromStatus || '').trim().toLowerCase();
          const toName = String(t.to || t.toStatusName || t.toStatus || '').trim().toLowerCase();
          const isApproval = Boolean(t.isApprovalStep) || t.type === 'APPROVE' || t.type === 'REJECT';
          return (
            isApproval &&
            fromName === prevStatus.trim().toLowerCase() &&
            toName === targetStatusName.trim().toLowerCase()
          );
        });
        if (requiresPmApproval) {
          throw new Error(`Bước chuyển từ "${prevStatus}" sang "${targetStatusName}" cần đợi PM duyệt.`);
        }

        throw new Error(`Không có luồng chuyển hợp lệ từ "${prevStatus}" sang "${targetStatusName}"`);
      }

      const reqField = (targetTrans.requiredFields || targetTrans.requiresField || '').trim();
      if (reqField) {
        // Không đổi trạng thái trước khi người dùng xác nhận nhập trường bắt buộc
        setPendingBoardTransition({
          issueKey,
          targetTrans,
          fromStatus: prevStatus,
          toStatus: targetStatusName,
        });
        return;
      }

      // Optimistic UI update khi không có trường bắt buộc (đồng bộ cả thẻ cha có subtask này)
      setIssues((prev) =>
        applyOptimisticStatusToIssues(prev, issueKey, targetStatusName, targetCategory),
      );

      await workflowService.executeTransition(issueKey, String(targetTrans.id));
      toast.success(`Đã chuyển trạng thái ${issueKey} sang "${targetStatusName}"`);

      // Refresh board data to keep all columns in sync
      loadData();
    } catch (err: any) {
      // Revert state
      setIssues((prev) =>
        applyOptimisticStatusToIssues(prev, issueKey, prevStatus, prevCategory),
      );
      const msg = err?.response?.data?.message || err?.message || 'Chuyển trạng thái không thành công';
      setErrorMessage(msg);
      toast.error(msg);
      setTimeout(() => setErrorMessage(null), 5000);
    } finally {
      setDraggedIssue(null);
      isDroppingRef.current = false;
    }
  }

  // Tải thêm công việc nếu dự án có số lượng lớn chưa tải hết
  const handleLoadMore = async () => {
    if (!currentProject || loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = Math.floor(issues.length / 500) + 1;
      const res = await issueService.getIssues(currentProject.id, {
        page: nextPage,
        size: 500,
        sort: 'updatedAt,desc',
      });
      const content = res?.data?.content || (res?.data as any) || [];
      if (Array.isArray(content) && content.length > 0) {
        const existingKeys = new Set(issues.map((i) => i.key || i.id));
        const newIssues = (content as any[])
          .filter((item: any) => !existingKeys.has(item.key || item.issueKey || String(item.id)))
          .map((item: any) => mapRawIssueToIssue(item, currentProject.id));
        setIssues((prev) => [...prev, ...newIssues]);
      }
      if (typeof res?.data?.totalElements === 'number') {
        setTotalProjectIssues(res.data.totalElements);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Không thể tải thêm công việc');
    } finally {
      setLoadingMore(false);
    }
  };

  if (!currentProject) {
    return <EmptyProjectBoardState onNavigate={onNavigate} />;
  }

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      {/* Board header */}
      <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-[#E5E5E7] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-wrap">
          <h2 className="text-sm sm:text-base font-semibold text-[#1A1A1A] truncate">Bảng công việc (Kanban)</h2>
          <span className="text-xs text-[#6B6B70] truncate">
            {currentProject ? `${currentProject.name} (${currentProject.key})` : 'Dự án'}
          </span>
          {isProjectClosed && (
            <span
              id="board-closed-badge"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 shrink-0"
            >
              <Lock className="w-3 h-3 text-amber-700" /> Dự án đã đóng (Chỉ xem)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className="text-xs text-[#6B6B70] hidden sm:inline" id="board-issue-count">
            Hiển thị {filteredIssues.length}/{totalProjectIssues || issues.length} công việc
          </span>
          {issues.length < totalProjectIssues && (
            <button
              type="button"
              id="btn-board-load-more"
              onClick={handleLoadMore}
              disabled={loadingMore}
              title={`Đang hiển thị ${issues.length}/${totalProjectIssues} công việc. Nhấp để tải thêm.`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1A1A1A] bg-[#F7F7F8] hover:bg-[#E5E5E7] border border-[#E5E5E7] rounded-lg transition-colors disabled:opacity-50"
            >
              {loadingMore ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Tải thêm ({issues.length}/{totalProjectIssues})</span>
            </button>
          )}
        </div>
      </div>

      {/* Closed Project Alert */}
      {isProjectClosed && (
        <div
          id="board-closed-alert"
          className="mx-4 sm:mx-6 mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 shadow-xs shrink-0"
        >
          <Lock className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <div className="font-semibold text-amber-900">Dự án đã đóng (CLOSED) - Chế độ chỉ xem</div>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Dự án này hiện đã ở trạng thái Đóng (CLOSED). Bảng công việc (Kanban) đang bị khóa ở chế độ chỉ xem; thao tác kéo thả chuyển trạng thái công việc đã bị vô hiệu hóa. Bạn vẫn có thể xem danh sách, lọc nhanh và mở xem chi tiết công việc.
            </p>
          </div>
        </div>
      )}

      {/* Quick Filter Bar */}
      <div className="px-4 py-2.5 sm:px-6 border-b border-[#F0F0F2] bg-[#FAF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* My issues button */}
          <button
            type="button"
            onClick={() => setOnlyMyIssues((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg border font-medium transition-all ${
              onlyMyIssues
                ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] shadow-xs'
                : 'bg-white text-[#6B6B70] border-[#E5E5E7] hover:border-[#1A1A1A] hover:text-[#1A1A1A]'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Việc của tôi</span>
          </button>

          {/* Type filter pills */}
          <div className="flex items-center gap-0.5 sm:gap-1 bg-white border border-[#E5E5E7] rounded-lg p-0.5 overflow-x-auto max-w-full">
            {['ALL', 'Story', 'Task', 'Bug', 'Epic', 'Sub-task'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`px-2 py-1.5 sm:py-1 min-h-[34px] sm:min-h-0 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedType === t
                    ? 'bg-[#1A1A1A] text-white'
                    : 'text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8]'
                }`}
              >
                {t === 'ALL' ? 'Tất cả loại' : t}
              </button>
            ))}
          </div>

          {(onlyMyIssues || selectedType !== 'ALL' || searchKeyword) && (
            <button
              type="button"
              onClick={resetQuickFilters}
              className="text-[11px] text-[#E53E3E] hover:underline ml-1 py-1"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        {/* Search input in board */}
        <div className="relative w-full sm:w-56 md:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-[#9B9B9F] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Lọc mã hoặc tiêu đề..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 sm:py-1 bg-white border border-[#E5E5E7] rounded-lg text-xs sm:text-sm text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
          />
        </div>
      </div>

      {/* Error alert */}
      {errorMessage && (
        <div className="mx-4 sm:mx-6 mt-3 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-600 hover:text-red-800 text-xs font-semibold p-1"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Empty Project Banner (0 issues) */}
      {!loading && !errorMessage && issues.length === 0 && (
        <div
          id="board-empty-project-issues"
          className="mx-4 sm:mx-6 mt-3 p-3.5 bg-[#FAF9F6] border border-[#E5E5E7] rounded-xl flex items-start gap-2.5 text-xs text-[#6B6B70] shrink-0"
        >
          <FolderKanban className="w-4 h-4 shrink-0 text-[#E53E3E] mt-0.5" />
          <div>
            <div className="font-semibold text-[#1A1A1A]">
              Dự án chưa có công việc nào
            </div>
            <p className="text-[11px] text-[#6B6B70] mt-0.5">
              {isProjectClosed
                ? 'Dự án này đã đóng và hiện chưa có công việc nào.'
                : 'Dự án chưa có công việc nào — hãy tạo công việc đầu tiên bằng nút + Tạo công việc ở góc trên bên phải.'}
            </p>
          </div>
        </div>
      )}

      {/* Filter Empty Banner (>0 issues in project, 0 matching active quick filters) */}
      {!loading && !errorMessage && issues.length > 0 && filteredIssues.length === 0 && (
        <div
          id="board-empty-filtered-issues"
          className="mx-4 sm:mx-6 mt-3 p-3 bg-[#FAF9F6] border border-[#E5E5E7] rounded-xl flex items-center justify-between gap-2 text-xs text-[#6B6B70] shrink-0"
        >
          <span>Không tìm thấy công việc nào khớp bộ lọc nhanh hiện tại.</span>
          <button
            type="button"
            onClick={resetQuickFilters}
            className="text-[#E53E3E] font-medium hover:underline shrink-0"
          >
            Xóa bộ lọc
          </button>
        </div>
      )}

      {/* Columns */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-3 sm:p-4 md:p-6">
        <div className="flex gap-3 sm:gap-4 h-full min-w-max">
          {statuses.map((col) => {
            const colIssues = filteredIssues.filter(
              (i) => i.status && i.status.toLowerCase() === col.name.toLowerCase()
            );
            const isDragTarget = dragOver === col.name;

            return (
              <div
                key={col.id || col.name}
                className="h-full flex"
              >
                <KanbanColumn
                  status={col.name as IssueStatus}
                  label={col.name}
                  issues={colIssues}
                  doneStatusNames={doneStatusNames}
                  isDragTarget={!isProjectClosed && isDragTarget}
                  isReadOnly={isProjectClosed}
                  hasBoardIssues={filteredIssues.length > 0}
                  onDragStart={isProjectClosed ? undefined : (issue) => setDraggedIssue(issue)}
                  onDragEnd={isProjectClosed ? undefined : () => setDraggedIssue(null)}
                  onDragOver={
                    isProjectClosed
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOver(col.name);
                        }
                  }
                  onDragLeave={
                    isProjectClosed
                      ? undefined
                      : (e) => {
                          e.stopPropagation();
                          setDragOver((prev) => (prev === col.name ? null : prev));
                        }
                  }
                  onDrop={
                    isProjectClosed
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDrop(col.name);
                        }
                  }
                  onSelectIssue={(id) => {
                    const found = issues.find((x) => x.id === id);
                    onSelectIssue(found ? found.key : id);
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {pendingBoardTransition && (
        <TransitionModal
          isOpen={Boolean(pendingBoardTransition)}
          transition={{
            ...pendingBoardTransition.targetTrans,
            from: pendingBoardTransition.fromStatus,
            to: pendingBoardTransition.toStatus,
          }}
          canSendFeedbackEmail={isPmOrAdmin}
          onClose={() => {
            setPendingBoardTransition(null);
          }}
          onExecute={async (fields, comment, sendEmail) => {
            if (!pendingBoardTransition) return;
            const { issueKey, targetTrans, toStatus } = pendingBoardTransition;
            const targetCategory = statuses.find(
              (s) => s.name.toLowerCase() === toStatus.toLowerCase(),
            )?.category;
            await executePendingBoardTransition({
              issueKey,
              transitionId: targetTrans.id,
              toStatus,
              targetCategory,
              fields,
              comment,
              sendEmail,
              executeTransitionFn: workflowService.executeTransition,
              applyOptimisticMove: (key, status, category) => {
                setIssues((prev) => applyOptimisticStatusToIssues(prev, key, status, category));
              },
              closeModal: () => setPendingBoardTransition(null),
              notifySuccess: (msg) => toast.success(msg),
              reloadBoard: loadData,
            });
          }}
        />
      )}
    </div>
  );
}

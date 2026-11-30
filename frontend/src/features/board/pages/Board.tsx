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
import { findTransitionForTargetStatus } from '../utils/boardTransition';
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

  const loadData = useCallback(async () => {
    if (!currentProject) return;
    setLoading(true);
    setErrorMessage(null);

    try {
      // 1. Load workflow statuses
      const wfRes = await workflowService.getWorkflow(currentProject.id);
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

      // 2. Load all issues for the Kanban board
      // Use BATCH_SIZE = 500 to fetch standard projects in 1 call, and load subsequent pages if totalPages > 1
      const BATCH_SIZE = 500;
      const issueRes = await issueService.getIssues(currentProject.id, {
        page: 1,
        size: BATCH_SIZE,
        sort: 'updatedAt,desc',
      });
      const pageData = issueRes?.data;
      const rawList: any[] = Array.isArray(pageData?.content)
        ? pageData.content
        : Array.isArray(pageData)
        ? pageData
        : [];
      const totalElements: number =
        typeof pageData?.totalElements === 'number'
          ? pageData.totalElements
          : rawList.length;
      const totalPages: number =
        typeof pageData?.totalPages === 'number'
          ? pageData.totalPages
          : 1;

      let allRawList = [...rawList];

      // If project has more issues than BATCH_SIZE, fetch remaining pages in parallel
      if (totalPages > 1) {
        const remainingPromises = [];
        for (let p = 2; p <= totalPages; p++) {
          remainingPromises.push(
            issueService.getIssues(currentProject.id, {
              page: p,
              size: BATCH_SIZE,
              sort: 'updatedAt,desc',
            })
          );
        }
        const remainingResults = await Promise.all(remainingPromises);
        for (const remRes of remainingResults) {
          const content = remRes?.data?.content || (remRes?.data as any);
          if (Array.isArray(content)) {
            allRawList.push(...content);
          }
        }
      }

      // Deduplicate by key or id to avoid any duplicates
      const seen = new Set<string>();
      const dedupedRaw: any[] = [];
      for (const item of allRawList) {
        const k = String(item.key || item.issueKey || item.id);
        if (k && !seen.has(k)) {
          seen.add(k);
          dedupedRaw.push(item);
        }
      }

      const list: Issue[] = dedupedRaw.map((item: any) =>
        mapRawIssueToIssue(item, currentProject.id)
      );
      setIssues(list);
      setTotalProjectIssues(Math.max(totalElements, list.length));
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể tải dữ liệu bảng công việc');
    } finally {
      setLoading(false);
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
        loadData();
      }
    };

    window.addEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
    return () => window.removeEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
  }, [loadData, currentProject]);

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
    const issueKey = draggedIssue.key;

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

      // Optimistic UI update khi không có trường bắt buộc
      setIssues((prev) =>
        prev.map((i) => (i.key === issueKey ? { ...i, status: targetStatusName as IssueStatus } : i))
      );

      await workflowService.executeTransition(issueKey, String(targetTrans.id));
      toast.success(`Đã chuyển trạng thái ${issueKey} sang "${targetStatusName}"`);

      // Refresh board data to keep all columns in sync
      loadData();
    } catch (err: any) {
      // Revert state
      setIssues((prev) =>
        prev.map((i) => (i.key === issueKey ? { ...i, status: prevStatus } : i))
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
              onClick={() => {
                setOnlyMyIssues(false);
                setSelectedType('ALL');
                setSearchKeyword('');
              }}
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
                  isDragTarget={!isProjectClosed && isDragTarget}
                  isReadOnly={isProjectClosed}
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
            const revertKey = pendingBoardTransition?.issueKey;
            const revertStatus = pendingBoardTransition?.fromStatus;
            setPendingBoardTransition(null);
            if (revertKey && revertStatus) {
              setIssues((prev) =>
                prev.map((i) => (i.key === revertKey ? { ...i, status: revertStatus as IssueStatus } : i))
              );
            }
            loadData();
          }}
          onExecute={async (fields, comment, sendEmail) => {
            const { issueKey, targetTrans, toStatus } = pendingBoardTransition;
            setPendingBoardTransition(null);
            try {
              await workflowService.executeTransition(issueKey, String(targetTrans.id), fields, comment, sendEmail);
              toast.success(`Đã chuyển trạng thái ${issueKey} sang "${toStatus}"`);
              loadData();
            } catch (err: any) {
              const msg = err?.response?.data?.message || err?.message || 'Chuyển trạng thái không thành công';
              toast.error(msg);
            }
          }}
        />
      )}
    </div>
  );
}

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronUp, ChevronDown, Plus, CornerDownRight, X, Loader2 } from 'lucide-react';
import type { Issue, IssueType, Project, User, CustomField } from '../../../types';
import UserAvatar from '../../../components/common/UserAvatar';
import SoftTooltip from '../../../components/common/SoftTooltip';
import CustomFieldsFormSection from './CustomFieldsFormSection';
import { issueService } from '../../../services/issueService';
import { customFieldService } from '../../../services/customFieldService';
import {
  getMissingQuickSubtaskFieldError,
  isQuickSubtaskFormValid,
} from '../utils/createIssueValidation';
import { canEditIssueOrCreateSubtask } from '../utils/issuePermissions';
import { isDueDateOverdue } from '../../../utils/dateUtils';
import { isIssueDone } from '../../dashboard/dashboardStats';
import { paginateItems } from '../../../utils/pagination';
import {
  buildStatusCategoryMap,
  getIssueTypeDisplay,
  getPriorityDisplay,
  getStatusCategoryBadgeClass,
} from '../../../constants/enums';
import { sortIssues, type SortDir, type SortField } from '../utils/issueSort';
import {
  DEFAULT_COLUMN_WIDTHS,
  computeResizedColumnWidth,
  getTotalTableWidth,
  loadSavedColumnWidths,
  saveColumnWidths,
  type IssueColumnKey,
} from '../utils/columnResize';

export type { SortField, SortDir };

export function getIssueTableEmptyMessage(hasFilters: boolean, loading?: boolean): string {
  if (loading) {
    return 'Đang tải danh sách công việc...';
  }
  return hasFilters ? 'Không có công việc nào khớp với bộ lọc' : 'Dự án chưa có công việc nào';
}

export function getAssigneeDisplayName(assignee?: any): string {
  if (!assignee) return '';
  const raw = assignee.fullName || assignee.name || assignee.email || '';
  return String(raw).trim();
}

export function getSubtaskToggleTooltip(childCount: number, isExpanded: boolean): string {
  if (childCount > 0) {
    return isExpanded ? 'Thu gọn sub-task' : 'Xem sub-task';
  }
  return isExpanded ? 'Thu gọn' : 'Xem sub-task (0)';
}

export function filterTopLevelIssues(issues: ReadonlyArray<Issue>): Issue[] {
  return issues.filter((issue) => {
    const isSubtask = issue.type?.toUpperCase() === 'SUB_TASK' || issue.type === 'Sub-task';
    if (isSubtask && (issue.parentId || issue.parentKey || issue.epicId || issue.epicLink)) {
      const parentInList = issues.some(
        (p) =>
          (issue.parentId && String(p.id) === String(issue.parentId)) ||
          (issue.parentKey && p.key === issue.parentKey) ||
          (issue.epicId && String(p.id) === String(issue.epicId)) ||
          (issue.epicLink && p.key === issue.epicLink),
      );
      if (parentInList) return false;
    }
    return true;
  });
}

interface IssueTableProps {
  issues: Issue[];
  sortField: SortField;
  sortDir: SortDir;
  onSort: (field: SortField) => void;
  onSelectIssue: (id: string) => void;
  hasFilters?: boolean;
  onClearFilters?: () => void;
  projectId?: string;
  currentProject?: Project | null;
  projects?: Project[];
  currentUser?: User | null;
  members?: Array<{ id: string; name: string }>;
  statuses?: Array<{ id: string; name: string; category?: string }>;
  loading?: boolean;
  preserveOrder?: boolean;
  onRefresh?: () => void;
  page?: number;
  pageSize?: number;
}

export function getChildIssues(parent: Issue, allIssues: Issue[]) {
  const map = new Map<string, any>();

  // 1. From parent.subtasks (bảo toàn đầy đủ type, priority, statusCategory thực tế kể cả khi đang lọc)
  (parent.subtasks || []).forEach((st) => {
    const rawAssignee = st.assignee as any;
    map.set(st.key || String(st.id), {
      id: String(st.id),
      key: st.key,
      summary: st.summary,
      type: st.type || 'SUB_TASK',
      status: st.status || 'To Do',
      statusCategory: st.statusCategory,
      assignee: rawAssignee
        ? {
            name: rawAssignee.fullName || rawAssignee.name || rawAssignee.email,
            avatarUrl: rawAssignee.avatarUrl,
            initials: rawAssignee.initials,
          }
        : undefined,
      priority: st.priority || 'MEDIUM',
      dueDate: st.dueDate,
    });
  });

  // 2. From allIssues (matching epicId/epicLink or parentId/parentKey)
  const isEpic = parent.type?.toUpperCase() === 'EPIC';
  allIssues.forEach((item) => {
    if (item.id === parent.id || item.key === parent.key) return;

    const matchesParent =
      (item.parentId && String(item.parentId) === String(parent.id)) ||
      (item.parentKey && item.parentKey === parent.key);

    const matchesEpic =
      isEpic &&
      ((item.epicId && String(item.epicId) === String(parent.id)) ||
        (item.epicLink && item.epicLink === parent.key));

    if (matchesParent || matchesEpic) {
      const rawAssignee = item.assignee as any;
      map.set(item.key || String(item.id), {
        id: String(item.id),
        key: item.key,
        summary: item.summary,
        type: item.type,
        status: item.status,
        statusCategory: item.statusCategory,
        assignee: rawAssignee
          ? {
              name: rawAssignee.fullName || rawAssignee.name || rawAssignee.email,
              avatarUrl: rawAssignee.avatarUrl,
              initials: rawAssignee.initials,
            }
          : undefined,
        priority: item.priority,
        dueDate: item.dueDate,
      });
    }
  });

  return Array.from(map.values());
}

export default function IssueTable({
  issues,
  sortField,
  sortDir,
  onSort,
  onSelectIssue,
  hasFilters = false,
  onClearFilters,
  projectId,
  currentProject = null,
  projects = [],
  currentUser = null,
  members = [],
  statuses = [],
  loading = false,
  preserveOrder = false,
  onRefresh,
  page = 1,
  pageSize = 0,
}: IssueTableProps) {
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [addingSubtaskFor, setAddingSubtaskFor] = useState<string | null>(null);
  const [subtaskSummary, setSubtaskSummary] = useState('');
  const [subtaskType, setSubtaskType] = useState<'Sub-task' | 'Bug' | 'Task'>('Sub-task');
  const [subtaskAssignee, setSubtaskAssignee] = useState('');
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [subtaskError, setSubtaskError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [columnWidths, setColumnWidths] = useState<Record<IssueColumnKey, number>>(() =>
    loadSavedColumnWidths(),
  );
  const [resizingCol, setResizingCol] = useState<IssueColumnKey | null>(null);
  const didResizeRef = useRef(false);

  function startColumnResize(colKey: IssueColumnKey, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = columnWidths[colKey];
    let latestWidths = columnWidths;
    setResizingCol(colKey);
    didResizeRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (ev: MouseEvent) => {
      const nextWidth = computeResizedColumnWidth(colKey, startWidth, ev.clientX - startX);
      latestWidths = { ...latestWidths, [colKey]: nextWidth };
      setColumnWidths(latestWidths);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setResizingCol(null);
      saveColumnWidths(latestWidths);
      setTimeout(() => {
        didResizeRef.current = false;
      }, 0);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  function resetColumnWidth(colKey: IssueColumnKey, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const next = { ...columnWidths, [colKey]: DEFAULT_COLUMN_WIDTHS[colKey] };
    setColumnWidths(next);
    saveColumnWidths(next);
  }

  useEffect(() => {
    setExpandedKeys(new Set());
    setAddingSubtaskFor(null);
  }, [projectId]);

  const [requiredCustomFields, setRequiredCustomFields] = useState<CustomField[]>([]);
  const [subtaskCustomFieldValues, setSubtaskCustomFieldValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!projectId) {
      setRequiredCustomFields([]);
      return;
    }
    let active = true;
    customFieldService
      .getCustomFields(projectId)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setRequiredCustomFields(list.filter((cf) => cf.required));
      })
      .catch(() => {
        if (active) setRequiredCustomFields([]);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const statusCategoryByName = useMemo(() => buildStatusCategoryMap(statuses), [statuses]);

  const isQuickSubtaskValid = isQuickSubtaskFormValid(
    {
      summary: subtaskSummary,
      assigneeId: subtaskAssignee,
      dueDate: subtaskDueDate,
    },
    requiredCustomFields,
    subtaskCustomFieldValues,
  );

  function SortIcon({ field }: { field: SortField }) {
    if (sortField !== field) return <ChevronUp className="w-3 h-3 text-[#D1D1D3]" />;
    return sortDir === 'asc' ? (
      <ChevronUp className="w-3 h-3 text-[#1A1A1A]" />
    ) : (
      <ChevronDown className="w-3 h-3 text-[#1A1A1A]" />
    );
  }

  function toggleExpand(key: string) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function startAddingSubtask(issue: Issue) {
    if (
      !canEditIssueOrCreateSubtask({
        issue,
        currentUser,
        currentProject,
        projects,
      })
    ) {
      return;
    }
    const key = issue.key || issue.id;
    setExpandedKeys((prev) => new Set(prev).add(key));
    setAddingSubtaskFor(key);
    setSubtaskSummary('');
    setSubtaskType('Sub-task');
    setSubtaskAssignee('');
    setSubtaskDueDate('');
    setSubtaskCustomFieldValues({});
    setSubtaskError(null);
  }

  async function handleCreateSubtask(parentIssue: Issue) {
    if (!projectId) return;
    const validationError = getMissingQuickSubtaskFieldError(
      {
        summary: subtaskSummary,
        assigneeId: subtaskAssignee,
        dueDate: subtaskDueDate,
      },
      requiredCustomFields,
      subtaskCustomFieldValues,
    );
    if (validationError) {
      setSubtaskError(validationError);
      return;
    }

    setCreating(true);
    setSubtaskError(null);
    try {
      const isEpic = parentIssue.type?.toUpperCase() === 'EPIC';
      const customFieldsPayload =
        requiredCustomFields.length > 0 ? subtaskCustomFieldValues : undefined;
      if (subtaskType === 'Sub-task') {
        await issueService.createSubtask(parentIssue.key || parentIssue.id, {
          summary: subtaskSummary.trim(),
          assigneeId: subtaskAssignee,
          dueDate: subtaskDueDate,
          ...(customFieldsPayload ? { customFields: customFieldsPayload } : {}),
        });
      } else {
        const typeToSend: IssueType = subtaskType === 'Bug' ? 'BUG' : 'TASK';
        await issueService.createIssue(projectId, {
          summary: subtaskSummary.trim(),
          type: typeToSend,
          priority: 'MEDIUM',
          assigneeId: subtaskAssignee,
          dueDate: subtaskDueDate,
          epicId: isEpic ? Number(parentIssue.id) : undefined,
          parentId: !isEpic ? Number(parentIssue.id) : undefined,
          ...(customFieldsPayload ? { customFields: customFieldsPayload } : {}),
        });
      }

      setSubtaskSummary('');
      setSubtaskAssignee('');
      setSubtaskDueDate('');
      setSubtaskCustomFieldValues({});
      setSubtaskError(null);
      setAddingSubtaskFor(null);
      setExpandedKeys((prev) => new Set(prev).add(parentIssue.key || parentIssue.id));
      if (onRefresh) {
        onRefresh();
      }
    } catch (err: any) {
      console.error('Failed to create subtask', err);
      setSubtaskError(err?.response?.data?.message || err?.message || 'Không thể tạo công việc con');
    } finally {
      setCreating(false);
    }
  }

  const renderAssigneeCell = (assignee?: any) => {
    const displayName = getAssigneeDisplayName(assignee);
    if (!assignee || !displayName) {
      return <span className="text-xs text-[#C5C5C8]">—</span>;
    }
    return (
      <div
        className="flex items-center gap-1.5 min-w-0"
        title={displayName}
      >
        <UserAvatar
          initials={assignee.initials || displayName[0]}
          name={displayName}
          avatarUrl={assignee.avatarUrl}
          size="xs"
        />
        <span className="text-xs text-[#6B6B70] truncate">{displayName}</span>
      </div>
    );
  };

  // Filter top level issues: subtasks whose parent is present in the table will be rendered nested under parent
  const topLevelIssues = filterTopLevelIssues(issues);
  const orderedIssues = useMemo(
    () => (preserveOrder ? topLevelIssues : sortIssues(topLevelIssues, sortField, sortDir)),
    [topLevelIssues, preserveOrder, sortField, sortDir],
  );
  const visibleIssues =
    pageSize > 0 ? paginateItems(orderedIssues, page, pageSize).items : orderedIssues;

  const columns: ReadonlyArray<{
    id: IssueColumnKey;
    field: SortField | null;
    label: string;
    alignRight?: boolean;
  }> = [
    { id: 'key', field: 'key', label: 'Mã' },
    { id: 'summary', field: 'summary', label: 'Tóm tắt nội dung' },
    { id: 'type', field: null, label: 'Loại' },
    { id: 'status', field: 'status', label: 'Trạng thái' },
    { id: 'assignee', field: null, label: 'Người thực hiện' },
    { id: 'priority', field: 'priority', label: 'Ưu tiên' },
    { id: 'dueDate', field: 'dueDate', label: 'Hạn chót' },
    { id: 'actions', field: null, label: '', alignRight: true },
  ];
  const totalTableWidth = getTotalTableWidth(columnWidths);

  return (
    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto bg-white epms-table-scroll">
      <table
        style={{ width: `${totalTableWidth}px`, minWidth: '100%', tableLayout: 'fixed' }}
      >
        <colgroup>
          {columns.map((col) => (
            <col key={col.id} style={{ width: `${columnWidths[col.id]}px` }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 bg-[#F7F7F8] border-b border-[#E5E5E7] z-10">
          <tr>
            {columns.map((col) => (
              <th
                key={col.id}
                style={{ width: `${columnWidths[col.id]}px` }}
                className={`relative px-4 py-2.5 text-left text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider select-none ${
                  col.alignRight ? 'text-right' : ''
                } ${col.field ? 'cursor-pointer hover:text-[#6B6B70]' : ''}`}
                onClick={() => {
                  if (didResizeRef.current) return;
                  if (col.field) onSort(col.field);
                }}
              >
                <div className="flex items-center gap-1 pr-2 overflow-hidden">
                  <span className="truncate">{col.label}</span>
                  {col.field && <SortIcon field={col.field} />}
                </div>
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={`Thay đổi độ rộng cột ${col.label || col.id}`}
                  title="Kéo để thay đổi độ rộng cột (nhấp đúp để đặt lại)"
                  onMouseDown={(e) => startColumnResize(col.id, e)}
                  onDoubleClick={(e) => resetColumnWidth(col.id, e)}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-0 right-0 h-full w-2 cursor-col-resize group/resizer flex items-center justify-center ${
                    resizingCol === col.id ? 'bg-[#E53E3E]/15' : 'hover:bg-[#E5E5E7]/70'
                  }`}
                >
                  <span
                    className={`w-[2px] h-4 rounded-full transition-colors ${
                      resizingCol === col.id
                        ? 'bg-[#E53E3E]'
                        : 'bg-[#E5E5E7] group-hover/resizer:bg-[#9B9B9F]'
                    }`}
                  />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0F0F1]">
          {visibleIssues.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-16 text-center">
                <p className="text-sm text-[#6B6B70]">
                  {getIssueTableEmptyMessage(hasFilters, loading)}
                </p>
                {!loading && hasFilters && onClearFilters && (
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="mt-2 text-xs text-[#E53E3E] hover:text-[#C53030]"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </td>
            </tr>
          ) : (
            visibleIssues.map((issue) => {
              const issueKey = issue.key || issue.id;
              const isEpic = issue.type?.toUpperCase() === 'EPIC';
              const canHaveSubtasks =
                isEpic ||
                issue.type?.toUpperCase() === 'TASK' ||
                issue.type?.toUpperCase() === 'STORY' ||
                issue.type?.toUpperCase() === 'BUG' ||
                issue.type === 'Task' ||
                issue.type === 'Story' ||
                issue.type === 'Bug';
              const children = getChildIssues(issue, issues);
              const isExpanded = expandedKeys.has(issueKey);
              const canEditRow = canEditIssueOrCreateSubtask({
                issue,
                currentUser,
                currentProject,
                projects,
              });
              const canQuickAdd = canHaveSubtasks && canEditRow;
              const canExpand = canHaveSubtasks || children.length > 0 || addingSubtaskFor === issueKey;

              return (
                <React.Fragment key={issue.id}>
                  {/* Parent Row */}
                  <tr
                    className="hover:bg-[#F7F7F8] cursor-pointer transition-colors group"
                    onClick={() => onSelectIssue(issue.key || issue.id)}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-xs font-mono text-[#6B6B70] font-semibold">
                        {issue.key}
                      </span>
                    </td>
                    <td className="px-4 py-3 overflow-hidden" title={issue.summary}>
                      <span className="block truncate text-xs text-[#1A1A1A] group-hover:text-[#E53E3E] transition-colors">
                        {issue.summary}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap overflow-hidden">
                      {(() => {
                        const typeCfg = getIssueTypeDisplay(issue.type);
                        return (
                          <span
                            title={typeCfg.title}
                            className={`inline-block whitespace-nowrap text-[10px] font-medium px-1.5 py-0.5 rounded border ${typeCfg.badgeClass}`}
                          >
                            {typeCfg.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 overflow-hidden">
                      <span
                        title={issue.status}
                        className={`inline-block max-w-full truncate whitespace-nowrap text-[10px] font-medium px-2 py-0.5 rounded-full border ${getStatusCategoryBadgeClass(
                          issue.status,
                          issue.statusCategory,
                          statusCategoryByName,
                        )}`}
                      >
                        {issue.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 overflow-hidden">{renderAssigneeCell(issue.assignee)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {(() => {
                        const priorityCfg = getPriorityDisplay(issue.priority);
                        return (
                          <span
                            className={`inline-block whitespace-nowrap text-[10px] font-medium px-1.5 py-0.5 rounded border ${priorityCfg.badgeClass}`}
                          >
                            {priorityCfg.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      {issue.dueDate ? (
                        <span
                          className={`text-xs ${
                            isDueDateOverdue(issue.dueDate) && !isIssueDone(issue)
                              ? 'text-[#E53E3E] font-medium'
                              : 'text-[#6B6B70]'
                          }`}
                        >
                          {issue.dueDate}
                        </span>
                      ) : (
                        <span className="text-xs text-[#C5C5C8]">—</span>
                      )}
                    </td>
                    {/* End of row: 2 Buttons (Quick Add & Expand/Collapse) */}
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div
                        className="flex items-center justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Button 1: Quick add "+" button (chỉ hiện khi dự án đang mở và người dùng có quyền chỉnh sửa) */}
                        {canQuickAdd && (
                          <SoftTooltip label="Tạo nhanh subtask / bug">
                            <button
                              type="button"
                              onClick={() => startAddingSubtask(issue)}
                              className="p-1.5 text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#EBEBEC] rounded-md transition-colors"
                              aria-label="Tạo nhanh subtask / bug"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </SoftTooltip>
                        )}

                        {/* Button 2: Expand/Collapse Toggle Button ("^ ngược" / Chevron) */}
                        {canExpand ? (
                          (() => {
                            const toggleLabel = getSubtaskToggleTooltip(children.length, isExpanded);
                            return (
                              <SoftTooltip label={toggleLabel}>
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(issueKey)}
                                  className={`px-2 py-1 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors ${
                                    isExpanded
                                      ? 'bg-[#E5E5E7] text-[#1A1A1A]'
                                      : 'text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F0F0F1]'
                                  }`}
                                  aria-label={toggleLabel}
                                >
                                  <span
                                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full border ${
                                      children.length > 0
                                        ? 'bg-white text-[#4A4A4F] border-[#D1D1D3]'
                                        : 'bg-[#F7F7F8] text-[#9B9B9F] border-[#E5E5E7]'
                                    }`}
                                  >
                                    {children.length}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </SoftTooltip>
                            );
                          })()
                        ) : (
                          <span className="w-6 shrink-0" />
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Inline Quick Add Form */}
                  {addingSubtaskFor === issueKey && (
                    <tr key={`quick-add-${issueKey}`} className="bg-[#FAF9F8]/70 border-y border-[#E5E5E7]/80">
                      <td colSpan={8} className="p-3 sm:p-4 pl-6 sm:pl-10">
                        <div className="bg-white border border-[#E5E5E7] rounded-xl p-3 sm:p-4 shadow-sm max-w-4xl space-y-3 animate-in fade-in duration-150">
                          {/* Card Header */}
                          <div className="flex items-center justify-between pb-2 border-b border-[#F0F0F1]">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-md bg-[#F0F0F1] flex items-center justify-center text-[#6B6B70]">
                                <CornerDownRight className="w-3.5 h-3.5" />
                              </div>
                              <span className="text-xs font-semibold text-[#1A1A1A]">
                                Tạo công việc con cho
                              </span>
                              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-[#FAF9F8] text-[#1A1A1A] border border-[#E5E5E7]">
                                {issue.key}
                              </span>
                              <span className="hidden sm:inline text-xs text-[#9B9B9F] truncate max-w-xs">
                                — {issue.summary}
                              </span>
                            </div>

                            <div className="flex items-center gap-3">
                              <span className="hidden md:inline text-[11px] text-[#9B9B9F]">
                                Nhấn <kbd className="px-1.5 py-0.5 bg-[#F0F0F1] rounded text-[10px] font-mono text-[#6B6B70] border border-[#E5E5E7]">Enter</kbd> để tạo, <kbd className="px-1.5 py-0.5 bg-[#F0F0F1] rounded text-[10px] font-mono text-[#6B6B70] border border-[#E5E5E7]">Esc</kbd> để hủy
                              </span>
                              <button
                                type="button"
                                onClick={() => setAddingSubtaskFor(null)}
                                className="w-6 h-6 rounded-md flex items-center justify-center text-[#9B9B9F] hover:text-[#1A1A1A] hover:bg-[#F0F0F1] transition-colors"
                                title="Đóng"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Form Controls */}
                          {subtaskError && (
                            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                              {subtaskError}
                            </div>
                          )}

                          <div className="space-y-2.5">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                              {/* Type selector */}
                              <div className="sm:w-44 shrink-0">
                                <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                                  Loại công việc
                                </label>
                                <select
                                  value={subtaskType}
                                  onChange={(e) => setSubtaskType(e.target.value as any)}
                                  className="w-full h-9 px-3 bg-white border border-[#E5E5E7] hover:border-[#C5C5C8] rounded-lg text-xs font-medium text-[#1A1A1A] focus:outline-none focus:ring-1 focus:ring-[#1A1A1A] focus:border-[#1A1A1A] transition-colors"
                                >
                                  <option value="Sub-task">Sub-task (Tác vụ con)</option>
                                  {isEpic && <option value="Bug">Bug (Lỗi phát sinh)</option>}
                                  {isEpic && <option value="Task">Task (Công việc)</option>}
                                </select>
                              </div>

                              {/* Summary Input */}
                              <div className="flex-1 min-w-[240px]">
                                <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                                  Tiêu đề công việc con <span className="text-[#E53E3E]">*</span>
                                </label>
                                <input
                                  type="text"
                                  autoFocus
                                  required
                                  value={subtaskSummary}
                                  onChange={(e) => {
                                    setSubtaskSummary(e.target.value);
                                    if (subtaskError) setSubtaskError(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleCreateSubtask(issue);
                                    }
                                    if (e.key === 'Escape') {
                                      setAddingSubtaskFor(null);
                                    }
                                  }}
                                  placeholder="Nhập tiêu đề công việc con..."
                                  className="w-full h-9 px-3.5 bg-white border border-[#E5E5E7] hover:border-[#C5C5C8] rounded-lg text-xs text-[#1A1A1A] placeholder:text-[#9B9B9F] focus:outline-none focus:ring-1 focus:ring-[#1A1A1A] focus:border-[#1A1A1A] transition-colors"
                                />
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                              {/* Assignee selector */}
                              <div className="sm:w-52 shrink-0">
                                <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                                  Người thực hiện <span className="text-[#E53E3E]">*</span>
                                </label>
                                <select
                                  value={subtaskAssignee}
                                  required
                                  aria-label="Người thực hiện"
                                  onChange={(e) => {
                                    setSubtaskAssignee(e.target.value);
                                    if (subtaskError) setSubtaskError(null);
                                  }}
                                  className="w-full h-9 px-3 bg-white border border-[#E5E5E7] hover:border-[#C5C5C8] rounded-lg text-xs text-[#4A4A4F] focus:outline-none focus:ring-1 focus:ring-[#1A1A1A] focus:border-[#1A1A1A] transition-colors"
                                >
                                  <option value="">-- Chọn người thực hiện --</option>
                                  {members.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Due date input */}
                              <div className="sm:w-44 shrink-0">
                                <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                                  Hạn chót <span className="text-[#E53E3E]">*</span>
                                </label>
                                <input
                                  type="date"
                                  required
                                  aria-label="Hạn chót"
                                  value={subtaskDueDate}
                                  onChange={(e) => {
                                    setSubtaskDueDate(e.target.value);
                                    if (subtaskError) setSubtaskError(null);
                                  }}
                                  className="w-full h-9 px-3 bg-white border border-[#E5E5E7] hover:border-[#C5C5C8] rounded-lg text-xs text-[#4A4A4F] focus:outline-none focus:ring-1 focus:ring-[#1A1A1A] focus:border-[#1A1A1A] transition-colors"
                                />
                              </div>

                              <div className="flex-1" />

                              {/* Action Buttons */}
                              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                                <button
                                  type="button"
                                  disabled={!isQuickSubtaskValid || creating}
                                  onClick={() => handleCreateSubtask(issue)}
                                  className="h-9 px-4 bg-[#E53E3E] hover:bg-[#C53030] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium rounded-lg transition-colors shadow-xs flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  {creating ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Đang tạo…</span>
                                    </>
                                  ) : (
                                    <span>Tạo</span>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingSubtaskFor(null);
                                    setSubtaskError(null);
                                  }}
                                  className="h-9 px-3 text-xs font-medium text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F0F0F1] rounded-lg transition-colors"
                                >
                                  Hủy
                                </button>
                              </div>
                            </div>

                            {requiredCustomFields.length > 0 && (
                              <CustomFieldsFormSection
                                fields={requiredCustomFields}
                                values={subtaskCustomFieldValues}
                                onChange={(key, val) => {
                                  setSubtaskCustomFieldValues((prev) => ({ ...prev, [key]: val }));
                                  if (subtaskError) setSubtaskError(null);
                                }}
                                compact
                              />
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Expanded Children / Subtasks Rows */}
                  {isExpanded &&
                    children.map((child: any) => (
                      <tr
                        key={`child-${child.key || child.id}`}
                        className="bg-[#FAFAFB] hover:bg-[#F2F2F5] border-t border-[#F0F0F1] cursor-pointer transition-colors group"
                        onClick={() => onSelectIssue(child.key || String(child.id))}
                      >
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 pl-6">
                            <CornerDownRight className="w-3.5 h-3.5 text-[#9B9B9F] shrink-0" />
                            <span className="text-[11px] font-mono text-[#6B6B70] font-medium">
                              {child.key}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 pl-8 overflow-hidden" title={child.summary}>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#B0B0B5] shrink-0" />
                            <span className="text-xs text-[#4A4A4F] group-hover:text-[#E53E3E] transition-colors truncate">
                              {child.summary}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap overflow-hidden">
                          {(() => {
                            const typeCfg = getIssueTypeDisplay(child.type);
                            return (
                              <span
                                title={typeCfg.title}
                                className={`inline-block whitespace-nowrap text-[10px] font-medium px-1.5 py-0.5 rounded border ${typeCfg.badgeClass}`}
                              >
                                {typeCfg.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-2.5 overflow-hidden">
                          <span
                            title={child.status}
                            className={`inline-block max-w-full truncate whitespace-nowrap text-[10px] font-medium px-2 py-0.5 rounded-full border ${getStatusCategoryBadgeClass(
                              child.status,
                              child.statusCategory,
                              statusCategoryByName,
                            )}`}
                          >
                            {child.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 overflow-hidden">{renderAssigneeCell(child.assignee)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {(() => {
                            const priorityCfg = getPriorityDisplay(child.priority);
                            return (
                              <span
                                className={`inline-block whitespace-nowrap text-[10px] font-medium px-1.5 py-0.5 rounded border ${priorityCfg.badgeClass}`}
                              >
                                {priorityCfg.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-2.5">
                          {child.dueDate ? (
                            <span
                              className={`text-xs ${
                                isDueDateOverdue(child.dueDate) && !isIssueDone(child)
                                  ? 'text-[#E53E3E] font-medium'
                                  : 'text-[#6B6B70]'
                              }`}
                            >
                              {child.dueDate}
                            </span>
                          ) : (
                            <span className="text-xs text-[#C5C5C8]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <span className="text-[10px] text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity pr-1">
                            {getIssueTypeDisplay(child.type).label}
                          </span>
                        </td>
                      </tr>
                    ))}

                  {/* Empty state when expanded but has 0 subtasks */}
                  {isExpanded && children.length === 0 && addingSubtaskFor !== issueKey && (
                    <tr key={`empty-${issueKey}`} className="bg-[#FAFAFB] border-t border-[#F0F0F1]">
                      <td colSpan={8} className="px-8 py-2.5 text-xs text-[#9B9B9F] italic">
                        <div className="flex items-center gap-2">
                          <CornerDownRight className="w-3.5 h-3.5 text-[#C5C5C8]" />
                          {canQuickAdd ? (
                            <>
                              <span>Chưa có công việc con nào. Nhấn nút</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startAddingSubtask(issue);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-[#1A1A1A] bg-[#EBEBEC] hover:bg-[#DCDCE0] rounded transition-colors"
                              >
                                <Plus className="w-3 h-3" /> Tạo nhanh
                              </button>
                              <span>để thêm mới.</span>
                            </>
                          ) : (
                            <span>Chưa có công việc con nào.</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

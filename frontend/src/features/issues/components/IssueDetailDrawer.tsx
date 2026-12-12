import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, ChevronDown, AlertTriangle, Share2, Trash2, RefreshCw, Pencil, Copy, Check, ExternalLink, GitFork, History, MessageSquare, Eye, EyeOff } from 'lucide-react';
import { issueService } from '../../../services/issueService';
import { workflowService } from '../../../services/workflowService';
import { memberService } from '../../../services/memberService';
import { projectService } from '../../../services/projectService';
import { useProjectStore } from '../../../store/projectStore';
import { mapUserResponseToUser, useAuthStore } from '../../../store/authStore';
import { getLocalTodayKey } from '../../../utils/dateUtils';
import { toast } from '../../../store/toastStore';
import type { Role, Issue, CustomField, Project } from '../../../types';
import { ISSUE_PRIORITY_OPTIONS } from '../../../constants/enums';
import AttributesPanel from './AttributesPanel';
import CustomFieldsFormSection from './CustomFieldsFormSection';
import SubtaskSection from './SubtaskSection';
import LinkedIssuesSection from './LinkedIssuesSection';
import AttachmentSection from './AttachmentSection';
import ConvertIssueModal from './ConvertIssueModal';
import ShareIssueModal from './ShareIssueModal';
import CommentSection from '../../comments/components/CommentSection';
import WorklogSection from '../../worklog/components/WorklogSection';
import TransitionModal from '../../workflow/components/TransitionModal';
import IssueHistoryTimeline from './IssueHistoryTimeline';
import { buildIssueDetailPath, resolveIssueProject } from '../../../constants/routes';
import { ISSUE_CHANGED_EVENT, notifyIssueChanged, type IssueEventDetail } from '../../../utils/issueEvents';
import { subscribeToProjectEvents } from '../../../services/projectEventStream';
import {
  executeInlineIssueUpdate,
  isConcurrentModificationError,
} from '../utils/inlineUpdate';

const STATUS_BADGE: Record<string, string> = {
  'To Do': 'text-gray-700 bg-gray-100 border-gray-300',
  'In Progress': 'text-blue-700 bg-blue-50 border-blue-200',
  'Pending Approval': 'text-blue-700 bg-blue-50 border-blue-200',
  'Done': 'text-emerald-700 bg-emerald-50 border-emerald-200',
};

function getStatusBadgeClass(status: string, statusCategory?: string): string {
  const cat = statusCategory?.toUpperCase();
  if (cat === 'DONE') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (cat === 'IN_PROGRESS') return 'text-blue-700 bg-blue-50 border-blue-200';
  if (cat === 'TODO') return 'text-gray-700 bg-gray-100 border-gray-300';
  return STATUS_BADGE[status] || 'text-gray-700 bg-gray-100 border-gray-300';
}

interface IssueDetailDrawerProps {
  issueId: string;
  role: Role;
  onClose: () => void;
  onSelectSubtask?: (key: string) => void;
  onUpdated?: () => void;
}

export default function IssueDetailDrawer({
  issueId,
  role,
  onClose,
  onSelectSubtask,
  onUpdated,
}: IssueDetailDrawerProps) {
  const { projects, currentProject } = useProjectStore();
  // All hooks must be declared before any conditional return statements!
  const [issue, setIssue] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(true);
  const [transitions, setTransitions] = useState<any[]>([]);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [pendingTransition, setPendingTransition] = useState<any | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [concurrentConflict, setConcurrentConflict] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activityTab, setActivityTab] = useState<'comments' | 'history'>('comments');

  const currentUser = useAuthStore((s) => s.user);
  const [fetchedIssueProject, setFetchedIssueProject] = useState<Project | null>(null);
  const isSubtask = issue?.type?.toUpperCase() === 'SUB_TASK' || issue?.type === 'Sub-task' || !!issue?.parentId;
  const resolvedStoreProject = issue ? resolveIssueProject(issue, projects) : null;
  const issueProject = issue
    ? (resolvedStoreProject ||
      (fetchedIssueProject && String(fetchedIssueProject.id) === String(issue.projectId)
        ? fetchedIssueProject
        : null))
    : currentProject;

  useEffect(() => {
    const pid = issue?.projectId;
    if (!pid || resolvedStoreProject) return;
    let cancelled = false;
    projectService
      .getProject(String(pid))
      .then((res) => {
        if (cancelled) return;
        const raw: any = res?.data;
        if (raw) {
          setFetchedIssueProject({
            ...raw,
            id: String(raw.id),
            key: raw.projectKey || raw.key || '',
            myRole: raw.myRole ? String(raw.myRole).toLowerCase() : undefined,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [issue?.projectId, resolvedStoreProject]);
  const isProjectContextPending = Boolean(issue?.projectId && !issueProject);
  const isProjectClosed = issueProject?.status?.toUpperCase() === 'CLOSED';
  const isReadOnlyContext = isProjectClosed || isProjectContextPending;
  const resolvedRole = (
    issueProject?.myRole ||
    (currentUser?.role?.toUpperCase() === 'ADMIN' ? 'admin' : undefined) ||
    'member'
  ).toLowerCase();
  const isPmOrAdmin = resolvedRole === 'pm' || resolvedRole === 'admin';
  const isReporterOrAssignee = Boolean(
    currentUser?.id &&
      (String(issue?.reporter?.id) === String(currentUser.id) ||
        String(issue?.assignee?.id) === String(currentUser.id))
  );
  const isCurrentAssignee = Boolean(
    currentUser?.id && String(issue?.assignee?.id) === String(currentUser.id)
  );
  const canAssign = !isReadOnlyContext && (isPmOrAdmin || isCurrentAssignee);
  const canEdit = !isReadOnlyContext && (isPmOrAdmin || isReporterOrAssignee);
  const canTransition = !isReadOnlyContext;
  const canComment = !isReadOnlyContext;
  const canDelete =
    canEdit &&
    (isPmOrAdmin ||
      (isSubtask
        ? Boolean(issueProject?.allowMemberDeleteSubtask)
        : Boolean(issueProject?.allowMemberDeleteIssue)));
  const canConvert = canEdit && (isPmOrAdmin || Boolean(issueProject?.allowMemberConvertSubtask));

  // Edit form state (for full form toggle)
  const [isEditing, setIsEditing] = useState(false);
  const [projectMembers, setProjectMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [projectEpics, setProjectEpics] = useState<Array<{ key: string; summary: string }>>([]);
  const [editForm, setEditForm] = useState({
    summary: '',
    description: '',
    type: 'TASK' as any,
    priority: 'MEDIUM' as any,
    assigneeId: '',
    dueDate: '',
    estimates: '',
    environment: '',
    labels: '',
    epicLink: '',
  });
  const [editCustomFields, setEditCustomFields] = useState<Record<string, string>>({});

  // Direct inline editing states
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryValue, setSummaryValue] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionValue, setDescriptionValue] = useState('');
  const [showTypeMenu, setShowTypeMenu] = useState(false);
  const isSelfUpdatingRef = useRef(false);

  const fetchDetail = useCallback(async () => {
    if (!issueId) return;
    setLoading(true);
    setErrorMessage(null);
    setConcurrentConflict(false);

    try {
      const res = await issueService.getIssue(issueId);
      const raw = res?.data as any;
      if (!raw) return;

      const loaded: Issue = {
        id: String(raw.id),
        key: raw.key || raw.issueKey || '',
        summary: raw.summary || '',
        description: raw.description || '',
        type: raw.type,
        status: raw.status,
        statusCategory: raw.statusCategory,
        priority: raw.priority,
        assignee: raw.assignee ? mapUserResponseToUser(raw.assignee) : undefined,
        reporter: mapUserResponseToUser(raw.reporter),
        labels: raw.labels || [],
        estimates: raw.estimates,
        dueDate: raw.dueDate,
        environment: raw.environment,
        attachments: raw.attachments || [],
        subtasks: raw.subtasks || [],
        linkedIssues: raw.linkedIssues || [],
        comments: raw.comments || [],
        projectId: String(raw.projectId || ''),
        projectKey: raw.projectKey,
        projectName: raw.projectName,
        epicLink: raw.epicLink || undefined,
        epicId: raw.epicId,
        parentId: raw.parentId,
        parentKey: raw.parentKey,
        createdAt: raw.createdAt || '',
        updatedAt: raw.updatedAt || '',
        version: raw.version,
        isWatching: Boolean(raw.isWatching ?? raw.watching),
        customFields: (raw.customFields || []).map((cf: any) => ({
          id: cf.id || cf.fieldId,
          fieldId: cf.fieldId || cf.id,
          fieldKey: cf.fieldKey,
          name: cf.name || cf.fieldName || cf.fieldKey,
          fieldName: cf.fieldName || cf.name || cf.fieldKey,
          type: cf.type,
          required: cf.required,
          options: cf.options,
          value: cf.value,
        })),
      };

      setIssue(loaded);
      setSummaryValue(loaded.summary);
      setDescriptionValue(loaded.description || '');
      setEditForm({
        summary: loaded.summary || '',
        description: loaded.description || '',
        type: loaded.type || 'TASK',
        priority: loaded.priority || 'MEDIUM',
        assigneeId: loaded.assignee?.id || '',
        dueDate: loaded.dueDate || '',
        estimates: loaded.estimates || '',
        environment: loaded.environment || '',
        labels: (loaded.labels || []).join(', '),
        epicLink: loaded.epicLink || '',
      });

      // Load available transitions
      const transRes = await workflowService.getTransitions(loaded.key);
      setTransitions(transRes?.data || []);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể tải chi tiết công việc');
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExternalIssueChange = (e: Event) => {
      if (isSelfUpdatingRef.current) return;
      const detail = (e as CustomEvent<IssueEventDetail>).detail;
      const matchesKey =
        Boolean(detail?.issueKey && issue?.key) &&
        detail.issueKey!.toUpperCase() === issue!.key.toUpperCase();
      const matchesId =
        Boolean(detail?.issueId && issue?.id) &&
        String(detail.issueId) === String(issue!.id);
      const isProjectWideSync =
        !detail?.issueKey &&
        !detail?.issueId &&
        (!detail?.projectId || !issue?.projectId || String(detail.projectId) === String(issue.projectId));

      if (matchesKey || matchesId || isProjectWideSync) {
        if (isEditing || editingSummary || editingDescription) {
          setConcurrentConflict(true);
          return;
        }
        fetchDetail();
      }
    };
    window.addEventListener(ISSUE_CHANGED_EVENT, handleExternalIssueChange);
    return () => window.removeEventListener(ISSUE_CHANGED_EVENT, handleExternalIssueChange);
  }, [issue?.key, issue?.id, issue?.projectId, fetchDetail, isEditing, editingSummary, editingDescription]);

  useEffect(() => {
    if (!issue?.projectId || issue.projectId === currentProject?.id) return;
    return subscribeToProjectEvents(issue.projectId, (detail) => {
      notifyIssueChanged(detail);
    });
  }, [issue?.projectId, currentProject?.id]);

  useEffect(() => {
    if (issue?.projectId) {
      memberService
        .getMembers(issue.projectId)
        .then((res) => {
          const raw = res?.data || [];
          const list = Array.isArray(raw) ? raw : (raw as any).content || [];
          setProjectMembers(
            list.map((m: any) => ({
              id: String(m.user?.id || m.userId || m.id),
              name: m.user?.fullName || m.fullName || m.user?.email || m.email || 'Thành viên',
            }))
          );
        })
        .catch(() => setProjectMembers([]));

      issueService
        .getIssues(issue.projectId, { type: 'EPIC', size: 100 })
        .then((res) => {
          const raw: any = res?.data;
          const list = Array.isArray(raw) ? raw : raw?.content || [];
          setProjectEpics(
            list.map((ep: any) => ({
              key: ep.key || ep.issueKey,
              summary: ep.summary || '',
            }))
          );
        })
        .catch(() => setProjectEpics([]));
    }
  }, [issue?.projectId]);

  // Loading spinner view
  if (!issue && loading) {
    return (
      <div className="fixed right-0 top-14 bottom-0 w-[440px] bg-white border-l border-[#E5E5E7] z-40 flex items-center justify-center shadow-xl">
        <RefreshCw className="w-5 h-5 animate-spin text-[#6B6B70]" />
      </div>
    );
  }

  if (!issue) return null;

  async function handleExecuteTransition(
    transition: any,
    fields?: Record<string, any>,
    comment?: string,
    sendEmail?: boolean,
    rethrowOnError = false,
  ) {
    if (!issue) return;
    const reqField = (transition.requiredFields || transition.requiresField || '').trim();
    if (reqField && !fields) {
      setPendingTransition(transition);
      setShowStatusMenu(false);
      return;
    }

    setActionLoading(true);
    setShowStatusMenu(false);
    isSelfUpdatingRef.current = true;
    try {
      await workflowService.executeTransition(issue.key, String(transition.id), fields, comment, sendEmail);
      await fetchDetail();
      onUpdated?.();
    } catch (err: any) {
      if (isConcurrentModificationError(err)) {
        setConcurrentConflict(true);
      } else if (!rethrowOnError) {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Chuyển trạng thái thất bại');
      }
      if (rethrowOnError) {
        throw err;
      }
    } finally {
      isSelfUpdatingRef.current = false;
      setActionLoading(false);
    }
  }



  async function handleInlineUpdate(
    updates: Partial<{
      summary: string;
      description: string;
      type: any;
      priority: any;
      assigneeId: number | null;
      dueDate: string | null;
      estimates: string | null;
      environment: string | null;
      customFields: Record<string, string>;
    }>
  ) {
    if (!issue) return;
    setActionLoading(true);
    setErrorMessage(null);
    isSelfUpdatingRef.current = true;
    try {
      await executeInlineIssueUpdate({
        issueKey: issue.key,
        currentVersion: issue.version,
        updates,
        updateFn: (key, payload, version) => issueService.updateIssue(key, payload, version),
        fetchLatestFn: async (key) => {
          const latestRes = await issueService.getIssue(key);
          return latestRes?.data as Issue | undefined;
        },
      });
      await fetchDetail();
      onUpdated?.();
    } catch (err: any) {
      if (isConcurrentModificationError(err)) {
        setConcurrentConflict(true);
      } else {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Cập nhật công việc thất bại');
      }
    } finally {
      isSelfUpdatingRef.current = false;
      setActionLoading(false);
    }
  }

  async function handleSaveSummary() {
    if (!issue || !summaryValue.trim() || summaryValue.trim() === issue.summary) {
      setEditingSummary(false);
      setSummaryValue(issue?.summary || '');
      return;
    }
    if (summaryValue.trim().length > 255) {
      toast.error('Tên công việc không được vượt quá 255 ký tự.');
      return;
    }
    setEditingSummary(false);
    await handleInlineUpdate({ summary: summaryValue.trim() });
  }

  async function handleSaveDescription() {
    setEditingDescription(false);
    if (!issue || descriptionValue === (issue.description || '')) {
      return;
    }
    await handleInlineUpdate({ description: descriptionValue });
  }

  async function handleUpdateField(field: string, value: any) {
    if (!issue) return;
    if (field === 'epicLink') {
      setActionLoading(true);
      setErrorMessage(null);
      isSelfUpdatingRef.current = true;
      try {
        await issueService.setEpic(issue.key, value || null);
        await fetchDetail();
        onUpdated?.();
      } catch (err: any) {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Không thể cập nhật liên kết Epic');
      } finally {
        isSelfUpdatingRef.current = false;
        setActionLoading(false);
      }
      return;
    }
    if (field === 'customFields') {
      await handleInlineUpdate({ customFields: value });
    } else {
      await handleInlineUpdate({ [field]: value });
    }
  }

  function handleStartEdit() {
    if (!issue) return;
    setEditForm({
      summary: issue.summary || '',
      description: issue.description || '',
      type: issue.type || 'TASK',
      priority: issue.priority || 'MEDIUM',
      assigneeId: issue.assignee?.id || '',
      dueDate: issue.dueDate || '',
      estimates: issue.estimates || '',
      environment: issue.environment || '',
      labels: (issue.labels || []).join(', '),
      epicLink: issue.epicLink || '',
    });
    const cfMap: Record<string, string> = {};
    (issue.customFields || []).forEach((cf) => {
      cfMap[cf.fieldKey] = cf.value || '';
    });
    setEditCustomFields(cfMap);
    setIsEditing(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!issue || !editForm.summary.trim()) return;
    if (editForm.summary.trim().length > 255) {
      setErrorMessage('Tên công việc không được vượt quá 255 ký tự.');
      return;
    }
    if (!editForm.assigneeId) {
      setErrorMessage('Vui lòng chọn người thực hiện.');
      return;
    }
    if (!editForm.dueDate) {
      setErrorMessage('Vui lòng chọn hạn chót.');
      return;
    }
    if (editForm.dueDate && editForm.dueDate !== (issue.dueDate || '') && editForm.dueDate < getLocalTodayKey()) {
      setErrorMessage('Hạn chót phải lớn hơn hoặc bằng ngày hiện tại.');
      return;
    }

    setActionLoading(true);
    setErrorMessage(null);
    try {
      const parsedLabels = Array.from(
        new Set(
          editForm.labels
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      const changedCustomFields: Record<string, string> = {};
      if (issue.customFields && issue.customFields.length > 0) {
        issue.customFields.forEach((cf) => {
          const oldVal = (cf.value ?? '').trim();
          const newVal = (editCustomFields[cf.fieldKey] ?? '').trim();
          if (newVal !== oldVal) {
            changedCustomFields[cf.fieldKey] = newVal;
          }
        });
      }

      const payload: any = {
        summary: editForm.summary.trim(),
        description: editForm.description || '',
        type: editForm.type,
        priority: editForm.priority,
        assigneeId: editForm.assigneeId ? Number(editForm.assigneeId) : null,
        clearAssignee: !editForm.assigneeId,
        dueDate: editForm.dueDate || null,
        clearDueDate: !editForm.dueDate,
        environment: editForm.environment ? editForm.environment.trim() : null,
        estimates: editForm.estimates ? editForm.estimates.trim() : '',
        labels: parsedLabels,
        ...(Object.keys(changedCustomFields).length > 0 ? { customFields: changedCustomFields } : {}),
        version: issue.version,
      };

      isSelfUpdatingRef.current = true;
      await issueService.updateIssue(issue.key, payload, issue.version);
      if (
        String(editForm.type || '').toUpperCase() !== 'EPIC' &&
        String(editForm.type || '').toUpperCase() !== 'SUB_TASK' &&
        editForm.epicLink !== (issue.epicLink || '')
      ) {
        await issueService.setEpic(issue.key, editForm.epicLink || null);
      }
      setIsEditing(false);
      await fetchDetail();
      onUpdated?.();
    } catch (err: any) {
      if (isConcurrentModificationError(err)) {
        setConcurrentConflict(true);
      } else {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Cập nhật công việc thất bại');
      }
    } finally {
      isSelfUpdatingRef.current = false;
      setActionLoading(false);
    }
  }

  async function handleDelete() {
    if (!issue) return;
    setActionLoading(true);
    try {
      await issueService.deleteIssue(issue.key);
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.response?.data?.message || err?.message || 'Xóa công việc thất bại');
    } finally {
      setActionLoading(false);
      setShowDeleteConfirm(false);
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 z-40 transition-opacity duration-200" onClick={onClose} />

      {/* Drawer */}
      <div
        id="issue-detail-drawer"
        className="fixed right-0 top-0 md:top-14 bottom-0 w-full sm:w-[480px] md:w-[520px] max-w-full bg-white border-l border-[#E5E5E7] z-50 flex flex-col issue-drawer shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#E5E5E7] flex items-start gap-2 sm:gap-3 shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-mono text-[#9B9B9F] font-semibold">{issue.key}</span>

              {/* Interactive Type Selector */}
              <div className="relative inline-block">
                <button
                  type="button"
                  disabled={actionLoading || !canEdit || isSubtask}
                  onClick={() => canEdit && !isSubtask && setShowTypeMenu((s) => !s)}
                  className={`text-[10px] font-medium px-2 py-1 rounded border flex items-center gap-1 transition-colors ${
                    canEdit && !isSubtask ? 'cursor-pointer hover:border-[#1A1A1A]' : 'cursor-default opacity-80'
                  } ${
                    issue.type === 'Bug' || issue.type === 'BUG'
                      ? 'text-[#E53E3E] bg-[#FDECEC] border-[#E53E3E]/20'
                      : 'text-[#6B6B70] bg-[#F7F7F8] border-[#E5E5E7]'
                  }`}
                  title={
                    !canEdit
                      ? 'Dự án đã đóng (chỉ xem)'
                      : isSubtask
                      ? "Dùng nút 'Tách thành công việc độc lập' để chuyển đổi Sub-task"
                      : 'Nhấp để đổi loại công việc'
                  }
                >
                  <span>{issue.type}</span>
                  {canEdit && !isSubtask && <ChevronDown className="w-2.5 h-2.5 opacity-60" />}
                </button>

                {showTypeMenu && (
                  <div className="absolute top-7 left-0 bg-white border border-[#E5E5E7] rounded-lg shadow-lg z-30 py-1 min-w-[130px]">
                    {(['TASK', 'BUG', 'STORY', 'EPIC'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={async () => {
                          setShowTypeMenu(false);
                          if (t !== issue.type) {
                            await handleInlineUpdate({ type: t });
                          }
                        }}
                        className={`w-full text-left px-3 py-2 text-xs sm:text-sm hover:bg-[#F7F7F8] transition-colors ${
                          issue.type === t ? 'font-semibold text-[#1A1A1A] bg-[#F0F0F1]' : 'text-[#6B6B70]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Summary Input / Display */}
            {editingSummary ? (
              <input
                type="text"
                autoFocus
                maxLength={255}
                value={summaryValue}
                onChange={(e) => setSummaryValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSaveSummary();
                  } else if (e.key === 'Escape') {
                    setSummaryValue(issue.summary);
                    setEditingSummary(false);
                  }
                }}
                onBlur={handleSaveSummary}
                className="text-sm sm:text-base font-semibold text-[#1A1A1A] w-full border border-[#1A1A1A] rounded-lg px-2.5 py-1.5 focus:outline-none bg-white shadow-inner"
              />
            ) : (
              <h3
                onClick={() => {
                  if (!canEdit) return;
                  setSummaryValue(issue.summary);
                  setEditingSummary(true);
                }}
                className={`text-sm sm:text-base font-semibold text-[#1A1A1A] leading-snug -mx-1 px-1 py-1 rounded transition-colors group flex items-start justify-between gap-2 ${
                  canEdit ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                }`}
                title={canEdit ? 'Nhấp để sửa tên công việc' : undefined}
              >
                <span className="flex-1">{issue.summary}</span>
                {canEdit && (
                  <Pencil className="w-3.5 h-3.5 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5" />
                )}
              </h3>
            )}
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 pt-0.5">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  if (isEditing) {
                    setIsEditing(false);
                  } else {
                    handleStartEdit();
                  }
                }}
                className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg transition-colors ${
                  isEditing ? 'bg-[#1A1A1A] text-white' : 'text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8]'
                }`}
                title={isEditing ? 'Hủy chỉnh sửa đầy đủ' : 'Chỉnh sửa đầy đủ công việc'}
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              disabled={actionLoading || isReadOnlyContext}
              onClick={async () => {
                if (!issue || actionLoading || isReadOnlyContext) return;
                const nextWatching = !issue.isWatching;
                try {
                  if (nextWatching) {
                    await issueService.watchIssue(issue.key);
                  } else {
                    await issueService.unwatchIssue(issue.key);
                  }
                  setIssue((prev) => (prev ? { ...prev, isWatching: nextWatching } : prev));
                  toast.success(
                    nextWatching
                      ? `Đã theo dõi công việc ${issue.key}`
                      : `Đã bỏ theo dõi công việc ${issue.key}`
                  );
                  onUpdated?.();
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || err?.message || 'Không thể cập nhật trạng thái theo dõi');
                }
              }}
              className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                issue.isWatching
                  ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                  : 'text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8]'
              }`}
              title={
                isProjectClosed
                  ? 'Dự án đã đóng — không thể thay đổi trạng thái theo dõi'
                  : issue.isWatching
                  ? 'Đang theo dõi — Nhấn để bỏ theo dõi'
                  : 'Theo dõi công việc'
              }
            >
              {issue.isWatching ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                const path = buildIssueDetailPath(issue.key, issue.projectId || currentProject?.id);
                const url = `${window.location.origin}${path}`;
                navigator.clipboard.writeText(url);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className={`w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg transition-colors ${
                copiedLink
                  ? 'text-emerald-600 bg-emerald-50'
                  : 'text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8]'
              }`}
              title={copiedLink ? 'Đã sao chép liên kết!' : 'Sao chép liên kết công việc'}
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                window.open(buildIssueDetailPath(issue.key, issue.projectId || currentProject?.id), '_blank');
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#6B6B70] hover:text-[#1A1A1A] rounded-lg hover:bg-[#F7F7F8] transition-colors"
              title="Mở trong trang riêng"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
            {canConvert && (
              <button
                type="button"
                onClick={() => setShowConvertModal(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#6B6B70] hover:text-purple-600 rounded-lg hover:bg-[#F7F7F8] transition-colors"
                title={isSubtask ? "Tách thành công việc độc lập" : "Chuyển thành Subtask"}
              >
                <GitFork className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              disabled={isReadOnlyContext}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#6B6B70] hover:text-[#1A1A1A] rounded-lg hover:bg-[#F7F7F8] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title={isProjectClosed ? "Dự án đã đóng — không thể chia sẻ công việc" : "Chia sẻ issue"}
            >
              <Share2 className="w-4 h-4" />
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#6B6B70] hover:text-[#E53E3E] rounded-lg hover:bg-[#F7F7F8] transition-colors"
                title={isSubtask ? "Xóa subtask" : "Xóa công việc"}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center text-[#6B6B70] hover:text-[#1A1A1A] rounded-lg hover:bg-[#F7F7F8] transition-colors ml-0.5"
              aria-label="Đóng chi tiết công việc"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Optimistic locking conflict warning */}
        {concurrentConflict && (
          <div className="p-3 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Dữ liệu đã bị thay đổi bởi người khác. Vui lòng tải lại!</span>
            </div>
            <button
              type="button"
              onClick={fetchDetail}
              className="px-2 py-1 bg-amber-600 text-white rounded text-[11px] font-medium"
            >
              Tải lại
            </button>
          </div>
        )}

        {/* Error message */}
        {errorMessage && (
          <div className="p-3 bg-red-50 border-b border-red-200 text-xs text-red-700 flex items-center justify-between">
            <span>{errorMessage}</span>
            <button type="button" onClick={() => setErrorMessage(null)} className="text-red-600 font-bold ml-2">
              ×
            </button>
          </div>
        )}

        {/* Status bar & Workflow Transitions */}
        <div className="px-5 py-2.5 border-b border-[#E5E5E7] flex items-center gap-3 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => canTransition && setShowStatusMenu((s) => !s)}
              disabled={actionLoading || !canTransition}
              title={!canTransition ? 'Dự án đã đóng — không thể chuyển trạng thái' : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${
                getStatusBadgeClass(issue.status, issue.statusCategory)
              }`}
            >
              {issue.status}
              {canTransition && <ChevronDown className="w-3 h-3" />}
            </button>

            {showStatusMenu && (
              <div className="absolute top-9 left-0 bg-white border border-[#E5E5E7] rounded-lg shadow-lg z-20 overflow-hidden min-w-[180px] py-1">
                <div className="px-3 py-1 text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider">
                  Chuyển trạng thái
                </div>
                {transitions.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-[#9B9B9F]">Không có luồng chuyển tiếp</div>
                ) : (
                  transitions.map((t) => {
                    const targetStatus = t.toStatusName || t.to || t.toStatus;
                    const label = targetStatus || t.name;

                    return (
                      <button
                        key={t.id}
                        type="button"
                        className="w-full text-left px-3 py-2 text-xs hover:bg-[#F7F7F8] text-[#1A1A1A] transition-colors"
                        onClick={() => handleExecuteTransition(t)}
                      >
                        <span className="font-medium">{label}</span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* Drawer Body */}
        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                Tên công việc <span className="text-[#E53E3E] font-bold">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={editForm.summary}
                onChange={(e) => setEditForm((f) => ({ ...f, summary: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Mô tả</label>
              <textarea
                rows={4}
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A] resize-y"
                placeholder="Nhập mô tả chi tiết công việc..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  Loại công việc
                </label>
                <select
                  value={editForm.type}
                  disabled={isSubtask}
                  onChange={(e) => setEditForm((f) => ({ ...f, type: e.target.value as any }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A] disabled:bg-[#F7F7F8] disabled:text-[#6B6B70]"
                >
                  {isSubtask ? (
                    <option value="SUB_TASK">Sub-task</option>
                  ) : (
                    <>
                      <option value="TASK">Task</option>
                      <option value="BUG">Bug</option>
                      <option value="STORY">Story</option>
                      <option value="EPIC">Epic</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  Mức ưu tiên
                </label>
                <select
                  value={String(editForm.priority || 'MEDIUM').toUpperCase()}
                  onChange={(e) => setEditForm((f) => ({ ...f, priority: e.target.value as any }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                >
                  {ISSUE_PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  <span>Người thực hiện</span>
                  <span className="text-[#E53E3E] font-bold">*</span>
                </label>
                <select
                  value={editForm.assigneeId}
                  disabled={!canAssign}
                  onChange={(e) => setEditForm((f) => ({ ...f, assigneeId: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A] disabled:bg-[#F7F7F8] disabled:text-[#6B6B70] disabled:cursor-not-allowed"
                >
                  {!editForm.assigneeId && <option value="">-- Chọn người thực hiện --</option>}
                  {projectMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  <span>Hạn chót</span>
                  <span className="text-[#E53E3E] font-bold">*</span>
                </label>
                <input
                  type="date"
                  value={editForm.dueDate}
                  onChange={(e) => setEditForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  Ước tính
                </label>
                <input
                  type="text"
                  value={editForm.estimates}
                  onChange={(e) => setEditForm((f) => ({ ...f, estimates: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                  placeholder="2d 4h, 30m..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  Môi trường
                </label>
                <input
                  type="text"
                  value={editForm.environment}
                  onChange={(e) => setEditForm((f) => ({ ...f, environment: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                  placeholder="Staging, Production..."
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                  Nhãn (Labels)
                </label>
                <input
                  type="text"
                  value={editForm.labels}
                  onChange={(e) => setEditForm((f) => ({ ...f, labels: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                  placeholder="frontend, urgent..."
                />
              </div>

              {String(editForm.type || '').toUpperCase() !== 'EPIC' &&
                String(editForm.type || '').toUpperCase() !== 'SUB_TASK' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">
                      Liên kết Epic
                    </label>
                    <select
                      value={editForm.epicLink}
                      onChange={(e) => setEditForm((f) => ({ ...f, epicLink: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                    >
                      <option value="">-- Không liên kết Epic --</option>
                      {projectEpics
                        .filter((ep) => ep.key !== issue.key)
                        .map((ep) => (
                          <option key={ep.key} value={ep.key}>
                            {ep.key} — {ep.summary}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
            </div>

            {issue.customFields && issue.customFields.length > 0 && (
              <CustomFieldsFormSection
                title="Trường tùy chỉnh"
                fields={issue.customFields.map(
                  (cf): CustomField => ({
                    id: Number(cf.fieldId || 0),
                    projectId: Number(issue.projectId || 0),
                    name: cf.fieldName || cf.fieldKey,
                    fieldKey: cf.fieldKey,
                    type: (cf.type as CustomField['type']) || 'TEXT',
                    required: Boolean(cf.required),
                    options: cf.options,
                    position: 0,
                  }),
                )}
                values={editCustomFields}
                onChange={(key, val) =>
                  setEditCustomFields((prev) => ({ ...prev, [key]: val }))
                }
              />
            )}

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-[#E5E5E7]">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3.5 py-1.5 border border-[#E5E5E7] rounded-lg text-xs text-[#6B6B70] hover:bg-[#F7F7F8]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="px-4 py-1.5 bg-[#1A1A1A] text-white rounded-lg text-xs font-medium hover:bg-black transition-colors disabled:opacity-50"
              >
                {actionLoading ? 'Đang lưu…' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* Description (Interactive Click-to-Edit) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider">
                  Mô tả
                </h4>
                {canEdit && !editingDescription && (
                  <button
                    type="button"
                    onClick={() => {
                      setDescriptionValue(issue.description || '');
                      setEditingDescription(true);
                    }}
                    className="text-[11px] text-[#6B6B70] hover:text-[#1A1A1A] flex items-center gap-1 hover:underline"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Chỉnh sửa</span>
                  </button>
                )}
              </div>

              {editingDescription ? (
                <div className="space-y-2">
                  <textarea
                    autoFocus
                    rows={5}
                    value={descriptionValue}
                    onChange={(e) => setDescriptionValue(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        handleSaveDescription();
                      } else if (e.key === 'Escape') {
                        setEditingDescription(false);
                      }
                    }}
                    placeholder="Nhập mô tả chi tiết công việc..."
                    className="w-full text-xs text-[#1A1A1A] leading-relaxed p-3 border border-[#1A1A1A] rounded-lg focus:outline-none bg-white resize-y shadow-inner"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDescription(false)}
                      className="px-3 py-1 border border-[#E5E5E7] rounded-lg text-xs text-[#6B6B70] hover:bg-[#F7F7F8]"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={handleSaveDescription}
                      className="px-3.5 py-1 bg-[#1A1A1A] text-white rounded-lg text-xs font-medium hover:bg-black transition-colors disabled:opacity-50"
                    >
                      {actionLoading ? 'Đang lưu…' : 'Lưu mô tả'}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => {
                    if (!canEdit) return;
                    setDescriptionValue(issue.description || '');
                    setEditingDescription(true);
                  }}
                  className={`text-xs text-[#1A1A1A] leading-relaxed whitespace-pre-wrap bg-[#F7F7F8] rounded-lg p-3 border border-[#E5E5E7] transition-colors ${
                    canEdit ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                  }`}
                  title={canEdit ? 'Nhấp để chỉnh sửa mô tả' : undefined}
                >
                  {issue.description ? (
                    issue.description
                  ) : (
                    <span className="text-[#9B9B9F] italic">
                      {canEdit ? '+ Thêm mô tả chi tiết cho công việc này...' : 'Không có mô tả'}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Details / Attributes (Interactive Panel) */}
            <div>
              <h4 className="text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider mb-2">
                Chi tiết công việc
              </h4>
              <AttributesPanel
                issue={issue}
                projectMembers={projectMembers}
                projectEpics={projectEpics}
                canEdit={canEdit}
                canAssign={canAssign}
                onUpdateField={handleUpdateField}
              />
            </div>

            {/* Subtasks */}
            <SubtaskSection
              subtasks={issue.subtasks}
              issueKey={issue.key}
              issueType={issue.type}
              projectId={issue.projectId}
              projectMembers={projectMembers}
              canEdit={canEdit}
              canDeleteSubtask={canEdit && (isPmOrAdmin || Boolean(issueProject?.allowMemberDeleteSubtask))}
              onSelectSubtask={onSelectSubtask}
              onSubtaskCreated={async () => {
                await fetchDetail();
                onUpdated?.();
              }}
            />

            {/* Linked issues */}
            <LinkedIssuesSection
              issueKey={issue.key}
              linkedIssues={issue.linkedIssues || []}
              canEdit={canEdit}
              onSelectIssue={onSelectSubtask}
              onChanged={async () => {
                await fetchDetail();
                onUpdated?.();
              }}
            />

            {/* Tệp đính kèm */}
            <AttachmentSection
              issueKey={issue.key}
              attachments={issue.attachments || []}
              canEdit={canEdit}
              onChanged={async () => {
                await fetchDetail();
                onUpdated?.();
              }}
            />

            {/* Thời gian làm việc (UC008) */}
            <WorklogSection
              issueKey={issue.key}
              estimates={issue.estimates}
              assigneeId={issue.assignee?.id}
              role={resolvedRole as Role}
              canEdit={!isReadOnlyContext}
              isProjectClosed={isProjectClosed}
              onChanged={async () => {
                await fetchDetail();
                onUpdated?.();
              }}
            />

            {/* Tab switch for Activity & Comments */}
            <div>
              <div className="flex items-center gap-4 border-b border-[#E5E5E7] mb-3">
                <button
                  type="button"
                  onClick={() => setActivityTab('comments')}
                  className={`pb-2 text-xs font-semibold flex items-center gap-1.5 transition-colors border-b-2 -mb-px ${
                    activityTab === 'comments'
                      ? 'border-[#1A1A1A] text-[#1A1A1A]'
                      : 'border-transparent text-[#9B9B9F] hover:text-[#1A1A1A]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Bình luận {issue.comments ? `(${issue.comments.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setActivityTab('history')}
                  className={`pb-2 text-xs font-semibold flex items-center gap-1.5 transition-colors border-b-2 -mb-px ${
                    activityTab === 'history'
                      ? 'border-[#1A1A1A] text-[#1A1A1A]'
                      : 'border-transparent text-[#9B9B9F] hover:text-[#1A1A1A]'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Lịch sử / Hoạt động
                </button>
              </div>

              {activityTab === 'comments' ? (
                <CommentSection
                  issueKey={issue.key}
                  projectId={issue.projectId}
                  role={resolvedRole as Role}
                  canEdit={canComment}
                  hideHeader
                  onChanged={() => onUpdated?.()}
                />
              ) : (
                <IssueHistoryTimeline issueKey={issue.key} refreshTrigger={issue.version} />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Convert Issue Modal */}
      {showConvertModal && (
        <ConvertIssueModal
          issueKey={issue.key}
          isSubtask={isSubtask}
          onClose={() => setShowConvertModal(false)}
          onSuccess={async () => {
            await fetchDetail();
            onUpdated?.();
          }}
        />
      )}

      {/* Share Modal */}
      {showShareModal && (
        <ShareIssueModal
          issueKey={issue.key}
          issueSummary={issue.summary}
          projectId={issue.projectId || currentProject?.id}
          isProjectClosed={isProjectClosed}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            className="bg-white rounded-xl p-5 max-w-sm w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-[#1A1A1A] mb-2">Xác nhận xóa công việc</h3>
            <p className="text-xs text-[#6B6B70] leading-relaxed mb-4">
              Bạn có chắc chắn muốn xóa công việc <span className="font-semibold text-[#1A1A1A]">{issue.key}</span>?
              Mọi công việc con (sub-tasks) liên quan cũng sẽ được xóa mềm.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3 py-1.5 border border-[#E5E5E7] text-xs text-[#6B6B70] rounded-lg hover:bg-[#F7F7F8]"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleDelete}
                className="px-3 py-1.5 bg-[#E53E3E] text-white text-xs font-medium rounded-lg hover:bg-[#C53030]"
              >
                {actionLoading ? 'Đang xóa…' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Transition Modal for Required Fields (e.g. resolution) */}
      {pendingTransition && (
        <TransitionModal
          isOpen={Boolean(pendingTransition)}
          transition={{
            ...pendingTransition,
            from: issue.status,
            to: pendingTransition.toStatusName || pendingTransition.to || pendingTransition.toStatus,
          }}
          canSendFeedbackEmail={isPmOrAdmin}
          onClose={() => setPendingTransition(null)}
          onExecute={async (fields, comment, sendEmail) => {
            const trans = pendingTransition;
            await handleExecuteTransition(trans, fields, comment, sendEmail, true);
            setPendingTransition(null);
          }}
        />
      )}
    </>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  Share2,
  Trash2,
  ExternalLink,
  ChevronDown,
  Pencil,
  Loader2,
  AlertCircle,
  FileText,
  GitFork,
  History,
  MessageSquare,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import { useProjectStore } from '../../../store/projectStore';
import { issueService } from '../../../services/issueService';
import { workflowService } from '../../../services/workflowService';
import { memberService } from '../../../services/memberService';
import { projectService } from '../../../services/projectService';
import { mapUserResponseToUser, useAuthStore } from '../../../store/authStore';
import type { Issue, Role, CustomField } from '../../../types';
import { ISSUE_PRIORITY_OPTIONS } from '../../../constants/enums';
import AttributesPanel from '../components/AttributesPanel';
import CustomFieldsFormSection from '../components/CustomFieldsFormSection';
import SubtaskSection from '../components/SubtaskSection';
import LinkedIssuesSection from '../components/LinkedIssuesSection';
import AttachmentSection from '../components/AttachmentSection';
import ConvertIssueModal from '../components/ConvertIssueModal';
import ShareIssueModal from '../components/ShareIssueModal';
import CommentSection from '../../comments/components/CommentSection';
import WorklogSection from '../../worklog/components/WorklogSection';
import TransitionModal from '../../workflow/components/TransitionModal';
import IssueHistoryTimeline from '../components/IssueHistoryTimeline';
import ConfirmModal from '../../../components/common/ConfirmModal';
import { toast } from '../../../store/toastStore';
import { ISSUE_CHANGED_EVENT, notifyIssueChanged, type IssueEventDetail } from '../../../utils/issueEvents';
import { subscribeToProjectEvents } from '../../../services/projectEventStream';
import { buildIssueDetailPath, resolveIssueProject } from '../../../constants/routes';
import { getLocalTodayKey } from '../../../utils/dateUtils';
import { executeInlineIssueUpdate, isConcurrentModificationError } from '../utils/inlineUpdate';

interface IssueDetailPageProps {
  issueKey: string;
  role?: Role;
  onBack?: () => void;
  onSelectSubtask?: (key: string) => void;
}

export default function IssueDetailPage({
  issueKey,
  role = 'pm',
  onBack,
  onSelectSubtask,
}: IssueDetailPageProps) {
  const { projects, currentProject, setCurrentProject } = useProjectStore();

  const [issue, setIssue] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [projectMembers, setProjectMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [transitions, setTransitions] = useState<any[]>([]);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [pendingTransition, setPendingTransition] = useState<any | null>(null);
  const [showTypeMenu, setShowTypeMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [concurrentConflict, setConcurrentConflict] = useState(false);
  const [projectEpics, setProjectEpics] = useState<Array<{ key: string; summary: string }>>([]);
  const [isEditing, setIsEditing] = useState(false);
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
  const [activityTab, setActivityTab] = useState<'comments' | 'history'>('comments');
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const [initialCommentCount, setInitialCommentCount] = useState<number>(0);

  const currentUser = useAuthStore((s) => s.user);
  const [fetchedIssueProject, setFetchedIssueProject] = useState<any | null>(null);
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

  async function handleDelete() {
    if (!issue || actionLoading) return;
    setActionLoading(true);
    try {
      await issueService.deleteIssue(issue.key);
      setShowDeleteConfirm(false);
      toast.success(`Đã xóa ${isSubtask ? 'subtask' : 'công việc'} ${issue.key}`);
      onBack?.();
    } catch (err: any) {
      setShowDeleteConfirm(false);
      setErrorMessage(err?.response?.data?.message || err?.message || 'Xóa công việc thất bại');
    } finally {
      setActionLoading(false);
    }
  }

  // Inline editing
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryValue, setSummaryValue] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionValue, setDescriptionValue] = useState('');

  const fetchDetail = useCallback(async () => {
    if (!issueKey) return;
    setLoading(true);
    setErrorMessage(null);
    setIsForbidden(false);

    try {
      const res = await issueService.getIssue(issueKey);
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
      setInitialCommentCount(
        raw.commentCount != null
          ? Number(raw.commentCount)
          : Array.isArray(raw.comments)
          ? raw.comments.length
          : 0
      );
      setSummaryValue(loaded.summary);
      setDescriptionValue(loaded.description || '');

      const transRes = await workflowService.getTransitions(loaded.key);
      setTransitions(transRes?.data || []);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setIsForbidden(true);
        setErrorMessage(
          err?.response?.data?.message ||
            'Bạn chưa phải thành viên của dự án này nên không có quyền xem chi tiết hoặc thao tác trên công việc này. Vui lòng liên hệ Quản lý dự án (PM) để được thêm vào dự án.'
        );
      } else {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Không thể tải chi tiết công việc');
      }
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    setCommentCount(null);
    fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    const handleIssueChanged = (e: Event) => {
      const detail = (e as CustomEvent<IssueEventDetail>).detail || {};
      if (detail.projectId && issue?.projectId && detail.projectId !== issue.projectId) {
        return;
      }
      if (detail.issueKey && detail.issueKey.toUpperCase() !== issueKey.toUpperCase()) {
        return;
      }
      if (!detail.issueKey && detail.issueId && issue?.id && String(detail.issueId) !== String(issue.id)) {
        return;
      }
      if (isEditing || editingSummary || editingDescription) {
        setConcurrentConflict(true);
        return;
      }
      fetchDetail();
    };
    window.addEventListener(ISSUE_CHANGED_EVENT, handleIssueChanged);
    return () => window.removeEventListener(ISSUE_CHANGED_EVENT, handleIssueChanged);
  }, [fetchDetail, issueKey, issue?.id, issue?.projectId, isEditing, editingSummary, editingDescription]);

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

  useEffect(() => {
    const matched = resolveIssueProject(issue, projects);
    if (!matched) return;
    if (!currentProject || String(currentProject.id) !== String(matched.id)) {
      setCurrentProject(matched);
    }
    if (typeof window !== 'undefined' && issue?.key) {
      const expectedPath = buildIssueDetailPath(issue.key, matched.id);
      const isIssuePath =
        window.location.pathname.startsWith('/issues/') ||
        /^\/projects\/[^/]+\/issues\/[^/]+/.test(window.location.pathname);
      if (isIssuePath && window.location.pathname !== expectedPath) {
        window.history.replaceState({}, '', expectedPath);
      }
    }
  }, [issue, projects, currentProject, setCurrentProject]);

  function handleCopyLink() {
    const path = buildIssueDetailPath(issue?.key || issueKey, issue?.projectId || currentProject?.id);
    const url = `${window.location.origin}${path}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  }

  async function handleInlineUpdate(updates: any) {
    if (!issue) return;
    setActionLoading(true);
    setErrorMessage(null);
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
    } catch (err: any) {
      if (isConcurrentModificationError(err)) {
        setConcurrentConflict(true);
      } else {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Cập nhật công việc thất bại');
      }
    } finally {
      setActionLoading(false);
    }
  }

  /** Chuyển trạng thái theo đúng transition đã cấu hình trong Workflow (BR-WF-01) */
  async function handleStatusTransition(
    transition: any,
    fields?: Record<string, any>,
    comment?: string,
    sendEmail?: boolean,
    rethrowOnError = false,
  ) {
    if (!issue || !transition?.id) return;
    const reqField = (transition.requiredFields || transition.requiresField || '').trim();
    if (reqField && !fields) {
      setPendingTransition(transition);
      setShowStatusMenu(false);
      return;
    }

    setActionLoading(true);
    setShowStatusMenu(false);
    try {
      await workflowService.executeTransition(issue.key, String(transition.id), fields, comment, sendEmail);
      await fetchDetail();
    } catch (err: any) {
      if (rethrowOnError) {
        throw err;
      }
      setErrorMessage(err?.response?.data?.message || err?.message || 'Không thể chuyển trạng thái');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleUpdateField(field: string, value: any) {
    if (!issue) return;
    if (field === 'epicLink') {
      setActionLoading(true);
      setErrorMessage(null);
      try {
        await issueService.setEpic(issue.key, value || null);
        await fetchDetail();
      } catch (err: any) {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Không thể cập nhật liên kết Epic');
      } finally {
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
    } catch (err: any) {
      if (isConcurrentModificationError(err)) {
        setConcurrentConflict(true);
      } else {
        setErrorMessage(err?.response?.data?.message || err?.message || 'Cập nhật công việc thất bại');
      }
    } finally {
      setActionLoading(false);
    }
  }

  if (loading && !issue) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-xs text-[#9B9B9F] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#1A1A1A]" />
        <span>Đang tải thông tin công việc {issueKey}…</span>
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <AlertCircle className="w-10 h-10 text-red-500 mb-2" />
        <h2 className="text-base font-semibold text-[#1A1A1A] mb-1">
          {isForbidden ? 'Không có quyền truy cập công việc' : 'Không tìm thấy công việc'}
        </h2>
        <p className="text-xs text-[#6B6B70] mb-4 max-w-md">
          {errorMessage || `Không tồn tại công việc với mã ${issueKey}`}
        </p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-4 py-2 border border-[#E5E5E7] rounded-lg text-xs font-medium text-[#1A1A1A] hover:bg-[#F7F7F8]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-[#F7F7F8]">
      {/* Top Bar / Breadcrumb */}
      <div className="bg-white border-b border-[#E5E5E7] px-8 py-3.5 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-1.5 rounded-lg border border-[#E5E5E7] text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors"
                title="Quay lại danh sách"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="flex items-center gap-2 text-xs text-[#6B6B70]">
              <span>Dự án</span>
              <span>/</span>
              <span className="font-medium text-[#1A1A1A]">
                {resolveIssueProject(issue, projects)?.name ||
                  issue.projectName ||
                  issue.projectKey ||
                  currentProject?.name ||
                  issue.projectId}
              </span>
              <span>/</span>
              <span className="font-mono font-semibold text-[#1A1A1A] bg-[#F0F0F1] px-1.5 py-0.5 rounded">
                {issue.key}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => (isEditing ? setIsEditing(false) : handleStartEdit())}
                className={`p-1.5 border rounded-lg transition-colors flex items-center gap-1 text-xs font-medium ${
                  isEditing
                    ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                    : 'border-[#E5E5E7] text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8]'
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
                  notifyIssueChanged({ projectId: issue.projectId, issueKey: issue.key, action: 'update' });
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || err?.message || 'Không thể cập nhật trạng thái theo dõi');
                }
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed ${
                issue.isWatching
                  ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                  : 'bg-white border-[#E5E5E7] text-[#1A1A1A] hover:bg-[#F7F7F8]'
              }`}
              title={
                isProjectClosed
                  ? 'Dự án đã đóng — không thể thay đổi trạng thái theo dõi'
                  : issue.isWatching
                  ? 'Đang theo dõi — Nhấn để bỏ theo dõi'
                  : 'Theo dõi công việc'
              }
            >
              {issue.isWatching ? <Eye className="w-3.5 h-3.5 text-blue-600" /> : <EyeOff className="w-3.5 h-3.5 text-[#6B6B70]" />}
              <span>{issue.isWatching ? 'Đang theo dõi' : 'Theo dõi'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shadow-sm ${
                copiedLink
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-[#E5E5E7] text-[#1A1A1A] hover:bg-[#F7F7F8]'
              }`}
              title="Sao chép liên kết công việc"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Đã sao chép link</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#6B6B70]" />
                  <span>Sao chép link</span>
                </>
              )}
            </button>

            {canConvert && (
              <button
                type="button"
                onClick={() => setShowConvertModal(true)}
                className="px-2.5 py-1.5 border border-[#E5E5E7] text-[#6B6B70] hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors flex items-center gap-1 text-xs font-medium"
                title={isSubtask ? "Tách thành công việc độc lập" : "Chuyển thành Subtask"}
              >
                <GitFork className="w-3.5 h-3.5" />
                <span>{isSubtask ? 'Tách việc' : 'Chuyển Subtask'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              disabled={isReadOnlyContext}
              className="p-1.5 border border-[#E5E5E7] text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title={isProjectClosed ? "Dự án đã đóng — không thể chia sẻ công việc" : "Chia sẻ issue"}
            >
              <Share2 className="w-4 h-4" />
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="p-1.5 border border-[#E5E5E7] text-[#9B9B9F] hover:text-[#E53E3E] hover:bg-red-50 rounded-lg transition-colors"
                title={isSubtask ? "Xóa subtask" : "Xóa công việc"}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-6xl mx-auto px-8 py-6">
        {concurrentConflict && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-xs text-amber-800 rounded-lg flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Dữ liệu đã bị thay đổi bởi người khác. Vui lòng tải lại!</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setConcurrentConflict(false);
                setIsEditing(false);
                setEditingSummary(false);
                setEditingDescription(false);
                fetchDetail();
              }}
              className="px-2.5 py-1 bg-amber-600 text-white rounded text-[11px] font-medium hover:bg-amber-700"
            >
              Tải lại
            </button>
          </div>
        )}
        {isProjectClosed && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>Dự án đã <strong>Đóng</strong> — Công việc đang ở chế độ chỉ xem (read-only).</span>
          </div>
        )}
        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            {isEditing && canEdit ? (
              <form onSubmit={handleSaveEdit} className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E5E5E7]">
                  <h3 className="text-sm font-semibold text-[#1A1A1A]">Chỉnh sửa công việc {issue.key}</h3>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="text-xs text-[#6B6B70] hover:text-[#1A1A1A]"
                  >
                    Đóng
                  </button>
                </div>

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
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Loại công việc</label>
                    <select
                      value={editForm.type}
                      disabled={isSubtask}
                      onChange={(e) => setEditForm((f) => ({ ...f, type: e.target.value as any }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A] disabled:bg-[#F7F7F8]"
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
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Mức ưu tiên</label>
                    <select
                      value={String(editForm.priority || 'MEDIUM').toUpperCase()}
                      onChange={(e) => setEditForm((f) => ({ ...f, priority: e.target.value as any }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                    >
                      {ISSUE_PRIORITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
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
                        <option key={m.id} value={m.id}>{m.name}</option>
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
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Ước tính</label>
                    <input
                      type="text"
                      value={editForm.estimates}
                      onChange={(e) => setEditForm((f) => ({ ...f, estimates: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                      placeholder="2d 4h, 30m..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Môi trường</label>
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
                    <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Nhãn (Labels)</label>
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
                        <label className="block text-xs font-semibold text-[#1A1A1A] mb-1.5">Liên kết Epic</label>
                        <select
                          value={editForm.epicLink}
                          onChange={(e) => setEditForm((f) => ({ ...f, epicLink: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                        >
                          <option value="">-- Không liên kết Epic --</option>
                          {projectEpics
                            .filter((ep) => ep.key !== issue.key)
                            .map((ep) => (
                              <option key={ep.key} value={ep.key}>{ep.key} — {ep.summary}</option>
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
                    onChange={(key, val) => setEditCustomFields((prev) => ({ ...prev, [key]: val }))}
                  />
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E5E7]">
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
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              {/* Type and Key */}
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs font-mono font-semibold text-[#9B9B9F]">{issue.key}</span>

                <div className="relative inline-block">
                  <button
                    type="button"
                    disabled={actionLoading || !canEdit || isSubtask}
                    onClick={() => canEdit && !isSubtask && setShowTypeMenu((s) => !s)}
                    title={
                      !canEdit
                        ? 'Dự án đã đóng (chỉ xem)'
                        : isSubtask
                        ? "Dùng nút 'Tách việc' để chuyển đổi Sub-task"
                        : 'Nhấp để đổi loại công việc'
                    }
                    className={`text-xs font-medium px-2 py-0.5 rounded border border-[#E5E5E7] flex items-center gap-1.5 bg-[#F7F7F8] ${
                      canEdit && !isSubtask ? 'hover:border-[#1A1A1A] cursor-pointer' : 'opacity-80 cursor-default'
                    }`}
                  >
                    <span>{issue.type}</span>
                    {canEdit && !isSubtask && <ChevronDown className="w-3 h-3 text-[#9B9B9F]" />}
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
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-[#F7F7F8] ${
                            issue.type === t ? 'font-semibold text-[#1A1A1A] bg-[#F0F0F1]' : 'text-[#6B6B70]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Workflow status transition badge */}
                <div className="relative inline-block ml-auto">
                  <button
                    type="button"
                    disabled={actionLoading || !canTransition}
                    onClick={() => canTransition && setShowStatusMenu((s) => !s)}
                    title={!canTransition ? 'Dự án đã đóng — không thể chuyển trạng thái' : undefined}
                    className={`flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${
                      issue.statusCategory?.toUpperCase() === 'DONE'
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        : issue.statusCategory?.toUpperCase() === 'IN_PROGRESS'
                        ? 'text-blue-700 bg-blue-50 border-blue-200 hover:bg-blue-100'
                        : 'text-gray-700 bg-gray-100 border-gray-300 hover:bg-gray-200'
                    }`}
                  >
                    <span>{issue.status}</span>
                    {canTransition && <ChevronDown className="w-3 h-3 text-[#6B6B70]" />}
                  </button>

                  {showStatusMenu && (
                    <div className="absolute top-8 right-0 bg-white border border-[#E5E5E7] rounded-lg shadow-lg z-30 py-1 min-w-[180px]">
                      {transitions.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-[#9B9B9F]">
                          Không có luồng chuyển tiếp
                        </div>
                      ) : (
                        transitions.map((t: any) => {
                          const targetStatus = t.toStatusName || t.to || t.toStatus;
                          const label = targetStatus || t.name;

                          return (
                            <button
                              key={t.id || targetStatus}
                              type="button"
                              onClick={() => handleStatusTransition(t)}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-[#F7F7F8] text-[#1A1A1A] transition-colors"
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

              {/* Summary */}
              {editingSummary ? (
                <input
                  type="text"
                  autoFocus
                  maxLength={255}
                  value={summaryValue}
                  onChange={(e) => setSummaryValue(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      setEditingSummary(false);
                      if (summaryValue.trim() && summaryValue.trim() !== issue.summary) {
                        await handleInlineUpdate({ summary: summaryValue.trim() });
                      }
                    } else if (e.key === 'Escape') {
                      setSummaryValue(issue.summary);
                      setEditingSummary(false);
                    }
                  }}
                  onBlur={async () => {
                    setEditingSummary(false);
                    if (summaryValue.trim() && summaryValue.trim() !== issue.summary) {
                      await handleInlineUpdate({ summary: summaryValue.trim() });
                    }
                  }}
                  className="text-lg font-bold text-[#1A1A1A] w-full border border-[#1A1A1A] rounded-lg px-3 py-1.5 focus:outline-none mb-4"
                />
              ) : (
                <h1
                  onClick={() => canEdit && setEditingSummary(true)}
                  className={`text-lg font-bold text-[#1A1A1A] -mx-2 px-2 py-1 rounded-lg transition-colors group flex items-start justify-between gap-2 mb-4 ${
                    canEdit ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                  }`}
                  title={canEdit ? 'Nhấp để sửa tóm tắt' : undefined}
                >
                  <span className="flex-1">{issue.summary}</span>
                  {canEdit && (
                    <Pencil className="w-4 h-4 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1" />
                  )}
                </h1>
              )}

              {/* Description */}
              <div className="pt-3 border-t border-[#F0F0F1]">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-[#9B9B9F] uppercase tracking-wider">
                    Mô tả chi tiết
                  </h3>
                  {canEdit && !editingDescription && (
                    <button
                      type="button"
                      onClick={() => setEditingDescription(true)}
                      className="text-xs text-[#0052CC] hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Chỉnh sửa</span>
                    </button>
                  )}
                </div>

                {editingDescription ? (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      autoFocus
                      value={descriptionValue}
                      onChange={(e) => setDescriptionValue(e.target.value)}
                      placeholder="Mô tả chi tiết yêu cầu, các bước tái hiện, tiêu chí nghiệm thu..."
                      className="w-full p-3 border border-[#1A1A1A] rounded-lg text-xs text-[#1A1A1A] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDescriptionValue(issue.description || '');
                          setEditingDescription(false);
                        }}
                        className="px-3 py-1 text-xs border border-[#E5E5E7] rounded-md text-[#6B6B70] hover:bg-[#F7F7F8]"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={async () => {
                          setEditingDescription(false);
                          if (descriptionValue !== (issue.description || '')) {
                            await handleInlineUpdate({ description: descriptionValue });
                          }
                        }}
                        className="px-3.5 py-1 text-xs bg-[#1A1A1A] text-white rounded-md font-medium hover:bg-black"
                      >
                        Lưu mô tả
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => canEdit && setEditingDescription(true)}
                    className={`p-3 bg-[#FAF9F8] rounded-lg border border-[#E5E5E7] transition-colors text-xs text-[#1A1A1A] min-h-[60px] ${
                      canEdit ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    {issue.description ? (
                      <p className="whitespace-pre-wrap">{issue.description}</p>
                    ) : (
                      <span className="text-[#9B9B9F] italic">
                        {canEdit ? '+ Thêm mô tả chi tiết cho công việc này…' : 'Không có mô tả'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            )}

            {/* Subtasks Section */}
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              <SubtaskSection
                subtasks={issue.subtasks}
                issueKey={issue.key}
                issueType={issue.type}
                projectId={issue.projectId}
                projectMembers={projectMembers}
                canEdit={canEdit}
                canDeleteSubtask={canEdit && (isPmOrAdmin || Boolean(issueProject?.allowMemberDeleteSubtask))}
                onSelectSubtask={onSelectSubtask}
                onSubtaskCreated={fetchDetail}
              />
            </div>

            {/* Linked Issues Section */}
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              <LinkedIssuesSection
                issueKey={issue.key}
                linkedIssues={issue.linkedIssues || []}
                canEdit={canEdit}
                onSelectIssue={onSelectSubtask}
                onChanged={fetchDetail}
              />
            </div>

            {/* Tệp đính kèm Section */}
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              <AttachmentSection
                issueKey={issue.key}
                attachments={issue.attachments || []}
                canEdit={canEdit}
                onChanged={fetchDetail}
              />
            </div>

            {/* Thời gian làm việc (UC008) */}
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              <WorklogSection
                issueKey={issue.key}
                estimates={issue.estimates}
                assigneeId={issue.assignee?.id}
                role={resolvedRole as Role}
                canEdit={!isReadOnlyContext}
                isProjectClosed={isProjectClosed}
                onChanged={fetchDetail}
              />
            </div>

            {/* Hoạt động & Bình luận (UC007) */}
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-6 shadow-sm">
              <div className="flex items-center gap-4 border-b border-[#E5E5E7] mb-4">
                <button
                  type="button"
                  onClick={() => setActivityTab('comments')}
                  className={`pb-2.5 text-sm font-semibold flex items-center gap-2 transition-colors border-b-2 -mb-px ${
                    activityTab === 'comments'
                      ? 'border-[#1A1A1A] text-[#1A1A1A]'
                      : 'border-transparent text-[#9B9B9F] hover:text-[#1A1A1A]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  Bình luận ({commentCount ?? initialCommentCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActivityTab('history')}
                  className={`pb-2.5 text-sm font-semibold flex items-center gap-2 transition-colors border-b-2 -mb-px ${
                    activityTab === 'history'
                      ? 'border-[#1A1A1A] text-[#1A1A1A]'
                      : 'border-transparent text-[#9B9B9F] hover:text-[#1A1A1A]'
                  }`}
                >
                  <History className="w-4 h-4" />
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
                  onCountChange={setCommentCount}
                />
              ) : (
                <IssueHistoryTimeline issueKey={issue.key} refreshTrigger={issue.version} />
              )}
            </div>
          </div>

          {/* Right Column (Attributes / Custom Fields Panel) */}
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E5E7] rounded-xl p-5 shadow-sm">
              <h3 className="text-xs font-semibold text-[#9B9B9F] uppercase tracking-wider mb-3">
                Chi tiết công việc
              </h3>
              <AttributesPanel
                issue={issue}
                projectMembers={projectMembers}
                projectEpics={projectEpics}
                canEdit={canEdit}
                canAssign={canAssign}
                onUpdateField={handleUpdateField}
              />
            </div>
          </div>
        </div>
      </div>

      {showShareModal && (
        <ShareIssueModal
          issueKey={issue.key}
          issueSummary={issue.summary}
          projectId={issue.projectId || currentProject?.id}
          isProjectClosed={isProjectClosed}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showConvertModal && (
        <ConvertIssueModal
          issueKey={issue.key}
          isSubtask={isSubtask}
          onClose={() => setShowConvertModal(false)}
          onSuccess={fetchDetail}
        />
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
            await handleStatusTransition(trans, fields, comment, sendEmail, true);
            setPendingTransition(null);
          }}
        />
      )}

      {/* Delete Confirmation Popup */}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        title={isSubtask ? 'Xác nhận xóa subtask' : 'Xác nhận xóa công việc'}
        message={`Bạn có chắc chắn muốn xóa ${isSubtask ? 'subtask' : 'công việc'} "${issue.summary}" (${issue.key})?`}
        confirmLabel={actionLoading ? 'Đang xóa…' : 'Xác nhận xóa'}
        cancelLabel="Hủy"
        isDanger
        onConfirm={handleDelete}
        onCancel={() => {
          if (!actionLoading) setShowDeleteConfirm(false);
        }}
      />
    </div>
  );
}

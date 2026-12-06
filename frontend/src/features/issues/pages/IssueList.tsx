import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  SlidersHorizontal,
  RefreshCw,
  Bookmark,
  ChevronDown,
  Check,
  X,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useProjectStore } from '../../../store/projectStore';
import { useAuthStore } from '../../../store/authStore';
import { issueService } from '../../../services/issueService';
import { memberService } from '../../../services/memberService';
import { workflowService } from '../../../services/workflowService';
import { searchService, type IssueSearchCriteria } from '../../../services/searchService';
import { filterService } from '../../../services/filterService';
import { toast } from '../../../store/toastStore';
import { MESSAGES } from '../../../constants/messages';
import { ISSUE_LIST_QUICK_FILTERS } from '../../../constants/enums';
import { ISSUE_CHANGED_EVENT, type IssueEventDetail } from '../../../utils/issueEvents';
import { useDebounce } from '../../../hooks/useDebounce';
import { filtersToSearchParams, searchParamsToFilters } from '../../../utils/searchParams';
import {
  getCreatedDateRangeError,
  getUpdatedDateRangeError,
} from '../../../utils/dateUtils';
import { paginateItems } from '../../../utils/pagination';
import { shouldResetFiltersOnProjectSwitch } from '../../../utils/filterNavigation';
import { isProjectStatusClosed } from '../utils/issuePermissions';
import type { Issue, SavedFilter } from '../../../types';
import IssueTable, {
  filterTopLevelIssues,
  type SortField,
  type SortDir,
} from '../components/IssueTable';
import ExportButton from '../components/ExportButton';
import AdvancedSearchPanel, {
  EMPTY_CRITERIA,
  type AdvancedSearchCriteria,
} from '../../search/components/AdvancedSearchPanel';
import {
  buildSearchCriteriaPayload,
  hasActiveSearchFilters,
  normalizeAdvancedCriteria,
} from '../../search/utils/advancedSearchCriteria';
import SaveFilterModal, { type SaveFilterData } from '../../filters/components/SaveFilterModal';
import { mapSavedFilter } from '../../filters';

function mapIssue(item: any, fallbackProjectId?: string): Issue {
  return {
    id: String(item.id),
    key: item.key || item.issueKey || '',
    summary: item.summary || '',
    description: item.description || '',
    type: item.type,
    status: item.status,
    statusCategory: item.statusCategory,
    priority: item.priority,
    assignee: item.assignee
      ? {
          id: String(item.assignee.id),
          name: item.assignee.fullName || item.assignee.name || item.assignee.email,
          email: item.assignee.email,
          avatarUrl: item.assignee.avatarUrl,
          role: 'member',
        }
      : undefined,
    reporter: item.reporter
      ? {
          id: String(item.reporter.id),
          name: item.reporter.fullName || item.reporter.name || item.reporter.email,
          email: item.reporter.email,
          avatarUrl: item.reporter.avatarUrl,
          role: 'member',
        }
      : { id: '0', name: 'Unknown', email: '', role: 'member' },
    labels: item.labels || [],
    estimates: item.estimates,
    dueDate: item.dueDate,
    environment: item.environment,
    attachments: item.attachments || [],
    subtasks: item.subtasks || [],
    linkedIssues: item.linkedIssues || [],
    comments: item.comments || [],
    projectId: String(item.projectId || fallbackProjectId || ''),
    epicLink: item.epicLink,
    epicId: item.epicId,
    parentId: item.parentId,
    parentKey: item.parentKey,
    customFields: item.customFields || [],
    createdAt: item.createdAt || '',
    updatedAt: item.updatedAt || '',
    version: item.version,
  } as Issue;
}

/** Đọc tiêu chí lọc từ query string của URL (để chia sẻ/bookmark được link bộ lọc) */
function criteriaFromUrl(): { criteria: AdvancedSearchCriteria; quick: string; filterId: string | null } {
  if (typeof window === 'undefined') return { criteria: EMPTY_CRITERIA, quick: '', filterId: null };
  const searchParams = new URLSearchParams(window.location.search);
  const filterId = searchParams.get('filterId');
  const raw = searchParamsToFilters(searchParams);

  return {
    criteria: normalizeAdvancedCriteria(raw),
    quick: typeof raw.quick === 'string' ? raw.quick : '',
    filterId,
  };
}

const QUICK_FILTER_LABELS: Record<string, string> = {
  MY_OPEN: 'Công việc của tôi',
  'MY-ISSUES': 'Công việc của tôi',
  WATCHING: 'Đang theo dõi',
  REPORTED_BY_ME: 'Tôi đã báo cáo',
  'REPORTED-BY-ME': 'Tôi đã báo cáo',
  OPEN: 'Đang mở',
  DONE: 'Đã hoàn thành',
  CRITICAL: 'Khẩn cấp',
  RECENTLY_VIEWED: 'Xem gần đây',
  RECENTLY_CREATED: 'Mới tạo',
  RECENTLY_UPDATED: 'Cập nhật gần đây',
  'RECENTLY-UPDATED': 'Cập nhật gần đây',
};

interface IssueListProps {
  onSelectIssue: (id: string) => void;
}

export default function IssueList({ onSelectIssue }: IssueListProps) {
  const { projects, currentProject } = useProjectStore();
  const currentUser = useAuthStore((s) => s.user);
  const initial = useMemo(() => criteriaFromUrl(), []);

  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sortField, setSortField] = useState<SortField>('key');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [hasColumnSortOverride, setHasColumnSortOverride] = useState(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [criteria, setCriteria] = useState<AdvancedSearchCriteria>(initial.criteria);
  const [activeQuick, setActiveQuick] = useState<string>(initial.quick);
  const [members, setMembers] = useState<Array<{ id: string; name: string }>>([]);
  const [statuses, setStatuses] = useState<Array<{ id: string; name: string; category?: string }>>([]);
  const [availableLabels, setAvailableLabels] = useState<string[]>([]);
  const [showSaveFilter, setShowSaveFilter] = useState(false);

  // Bộ lọc đã lưu
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [loadingFilters, setLoadingFilters] = useState(false);
  const [resolvingInitialFilter, setResolvingInitialFilter] = useState<boolean>(
    () => Boolean(initial.filterId),
  );
  const [activeSavedFilter, setActiveSavedFilter] = useState<SavedFilter | null>(null);
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const filterDropdownRef = useRef<HTMLDivElement>(null);

  // Gõ từ khóa thì chờ 400ms mới gọi API để đỡ gọi liên tục
  const debouncedKeyword = useDebounce(criteria.keyword, 400);

  const hasFilters = hasActiveSearchFilters(criteria, activeQuick);

  const dateRangeError = getCreatedDateRangeError(criteria.fromDate, criteria.toDate);
  const updatedDateRangeError = getUpdatedDateRangeError(
    criteria.updatedFromDate,
    criteria.updatedToDate,
  );
  const activeDateRangeError = dateRangeError || updatedDateRangeError;
  const hasInvalidDateRange = Boolean(activeDateRangeError);

  const effectiveProjectIds = useMemo(
    () =>
      criteria.projectIds.length > 0
        ? criteria.projectIds
        : currentProject?.id
          ? [String(currentProject.id)]
          : [],
    [criteria.projectIds, currentProject?.id],
  );

  /** Tiêu chí gửi lên backend (POST /issues/search) */
  const searchCriteria: IssueSearchCriteria = useMemo(
    () =>
      buildSearchCriteriaPayload({
        criteria,
        debouncedKeyword,
        activeQuick,
        fallbackProjectId: currentProject?.id,
      }),
    [criteria, debouncedKeyword, activeQuick, currentProject?.id],
  );

  const useServerSearch =
    criteria.projectIds.length > 0 ||
    Object.keys(searchCriteria).some((k) => k !== 'projectIds');

  const loadSeqRef = useRef(0);
  const prevProjectIdRef = useRef<string | number | undefined>(currentProject?.id);

  // Tự động đặt lại toàn bộ điều kiện lọc khi chuyển sang dự án khác (giữ nguyên URL filter khi tải trang ban đầu)
  useEffect(() => {
    const nextProjectId = currentProject?.id;
    const prevProjectId = prevProjectIdRef.current;
    if (nextProjectId !== undefined && nextProjectId !== null && nextProjectId !== '') {
      prevProjectIdRef.current = nextProjectId;
    }
    if (shouldResetFiltersOnProjectSwitch(prevProjectId, nextProjectId)) {
      setCriteria(EMPTY_CRITERIA);
      setActiveQuick('');
      setActiveSavedFilter(null);
      setFilterDropdownOpen(false);
      setIssues([]);
      setLoadFailed(false);
      setHasColumnSortOverride(false);
      setPage(1);
    }
  }, [currentProject?.id]);

  const loadIssues = useCallback(async () => {
    const reqId = ++loadSeqRef.current;
    if (resolvingInitialFilter) {
      setLoading(true);
      return;
    }
    if (hasInvalidDateRange) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadFailed(false);
    try {
      let list: any[] = [];
      if (useServerSearch || !currentProject) {
        // UC011: tìm kiếm nâng cao chạy ở backend (kể cả khi chưa chọn dự án ở sidebar)
        const res = await searchService.searchAllIssues(searchCriteria);
        list = res.items;
      } else {
        const res = await issueService.getAllIssues(currentProject.id, {
          sort: 'issueKey,asc',
        });
        list = res.items;
      }
      if (reqId !== loadSeqRef.current) return;
      setIssues(
        Array.isArray(list)
          ? list.map((item) => mapIssue(item, currentProject?.id || (item?.projectId ? String(item.projectId) : '')))
          : [],
      );
    } catch {
      if (reqId !== loadSeqRef.current) return;
      setIssues([]);
      setLoadFailed(true);
    } finally {
      if (reqId === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [currentProject, resolvingInitialFilter, hasInvalidDateRange, useServerSearch, searchCriteria]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  useEffect(() => {
    setPage(1);
  }, [currentProject?.id, searchCriteria, sortField, sortDir, pageSize]);

  const topLevelIssues = useMemo(() => filterTopLevelIssues(issues), [issues]);
  const paginated = useMemo(
    () => paginateItems(topLevelIssues, page, pageSize),
    [topLevelIssues, page, pageSize],
  );

  // Lắng nghe sự kiện thay đổi công việc (tạo mới, cập nhật, xóa) để cập nhật danh sách real-time tự động
  useEffect(() => {
    const handleIssuesChanged = (e: Event) => {
      const detail = (e as CustomEvent<IssueEventDetail>)?.detail;
      if (!detail?.projectId || !currentProject?.id || String(detail.projectId) === String(currentProject.id)) {
        if (detail?.action === 'create' && detail?.issue && currentProject?.id) {
          const mapped = mapIssue(detail.issue, currentProject.id);
          setIssues((prev) => {
            if (prev.some((item) => String(item.id) === String(mapped.id) || item.key === mapped.key)) {
              return prev;
            }
            return [mapped, ...prev];
          });
        } else if (detail?.action === 'delete' && detail?.issueKey) {
          setIssues((prev) => prev.filter((item) => item.key !== detail.issueKey && item.id !== detail.issueId));
        }
        loadIssues();
      }
    };

    window.addEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
    return () => window.removeEventListener(ISSUE_CHANGED_EVENT, handleIssuesChanged);
  }, [loadIssues, currentProject]);

  // Lấy danh sách bộ lọc đã lưu
  const loadSavedFilters = useCallback(async () => {
    setLoadingFilters(true);
    try {
      const res = await filterService.getSavedFilters();
      const raw: any = res?.data;
      const list: any[] = Array.isArray(raw) ? raw : raw?.content || [];
      const mapped = list.map(mapSavedFilter);
      setSavedFilters(mapped);
      return mapped;
    } catch {
      setSavedFilters([]);
      return [];
    } finally {
      setLoadingFilters(false);
    }
  }, []);

  // Áp dụng bộ lọc đã lưu vào state
  const applySavedFilter = useCallback((f: SavedFilter, notify: boolean = true) => {
    setActiveSavedFilter(f);
    const c = (f.filters || {}) as Record<string, any>;
    setCriteria(normalizeAdvancedCriteria(c));
    setActiveQuick(typeof c.quick === 'string' ? c.quick : '');

    if (notify) {
      toast.success(`Đã áp dụng bộ lọc "${f.name}"`);
    }
  }, []);

  // Tải danh sách bộ lọc và kiểm tra URL filterId khi mount
  useEffect(() => {
    loadSavedFilters()
      .then((list) => {
        const urlParams = new URLSearchParams(window.location.search);
        const fid = urlParams.get('filterId') || initial.filterId;
        if (fid && list.length > 0) {
          const found = list.find((f) => String(f.id) === String(fid));
          if (found) {
            applySavedFilter(found, false);
          }
        }
      })
      .finally(() => {
        setResolvingInitialFilter(false);
      });
  }, [loadSavedFilters, initial.filterId, applySavedFilter]);

  // Lắng nghe sự kiện popstate để nhận filterId / quick khi chuyển trang
  useEffect(() => {
    function handlePopState() {
      const urlParams = new URLSearchParams(window.location.search);
      const fid = urlParams.get('filterId');
      if (fid && savedFilters.length > 0) {
        const found = savedFilters.find((f) => String(f.id) === String(fid));
        if (found) {
          applySavedFilter(found, false);
        }
        return;
      }
      const quickParam = urlParams.get('quick');
      if (quickParam !== null) {
        setActiveQuick(quickParam);
        setActiveSavedFilter(null);
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [savedFilters, applySavedFilter]);

  // Click ngoài đóng dropdown bộ lọc đã lưu
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(event.target as Node)) {
        setFilterDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const effectiveProjectKey = effectiveProjectIds.join(',');

  // Lấy thành viên, trạng thái workflow và nhãn theo các dự án đang chọn
  useEffect(() => {
    if (effectiveProjectIds.length === 0) {
      setMembers([]);
      setStatuses([]);
      setAvailableLabels([]);
      return;
    }
    let active = true;
    const isMulti = effectiveProjectIds.length > 1;
    const projectKeyMap = new Map(projects.map((p) => [String(p.id), p.key || p.name]));

    Promise.all(
      effectiveProjectIds.map((pid) => memberService.getMembers(pid).catch(() => null)),
    ).then((responses) => {
      if (!active) return;
      const memberMap = new Map<string, { id: string; name: string }>();
      responses.forEach((res) => {
        const raw: any = res?.data || [];
        const list: any[] = Array.isArray(raw) ? raw : raw.content || [];
        list.forEach((m: any) => {
          const id = String(m.user?.id || m.userId || m.id);
          const name = m.user?.fullName || m.fullName || m.user?.email || m.email || 'Thành viên';
          if (id && !memberMap.has(id)) {
            memberMap.set(id, { id, name });
          }
        });
      });
      setMembers(Array.from(memberMap.values()));
    });

    Promise.all(
      effectiveProjectIds.map(async (pid) => ({
        pid,
        res: await workflowService.getWorkflow(pid).catch(() => null),
      })),
    ).then((results) => {
      if (!active) return;
      const merged: Array<{ id: string; name: string; category?: string }> = [];
      const seenIds = new Set<string>();
      results.forEach(({ pid, res }) => {
        const list: any[] = (res?.data?.statuses as any[]) || [];
        const pKey = projectKeyMap.get(String(pid));
        list.forEach((s: any) => {
          const id = String(s.id);
          if (seenIds.has(id)) return;
          seenIds.add(id);
          const name = isMulti && pKey ? `${s.name} (${pKey})` : s.name;
          merged.push({ id, name, category: s.category });
        });
      });
      setStatuses(merged);
    });

    searchService
      .getAvailableLabels(effectiveProjectIds)
      .then((list) => {
        if (active) setAvailableLabels(list);
      })
      .catch(() => {
        if (active) setAvailableLabels([]);
      });

    return () => {
      active = false;
    };
  }, [effectiveProjectKey, projects]);

  const mergedPanelLabels = useMemo(() => {
    const set = new Set<string>(availableLabels);
    issues.forEach((i) => (i.labels || []).forEach((lbl) => lbl && set.add(lbl)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [availableLabels, issues]);

  // Kiểm tra xem tiêu chí hiện tại có bị sửa khác so với bộ lọc đã lưu hay không
  const isFilterModified = useMemo(() => {
    if (!activeSavedFilter) return false;
    const f = (activeSavedFilter.filters || {}) as Record<string, any>;
    const norm = (arr?: any[]) => (arr || []).map(String).sort().join(',');
    if (norm(criteria.projectIds) !== norm(f.projectIds || f.projectId ? (Array.isArray(f.projectIds) ? f.projectIds : [f.projectId]) : [])) return true;
    if ((criteria.keyword || '') !== (f.keyword || '')) return true;
    if (norm(criteria.types) !== norm(f.types || f.type)) return true;
    if (norm(criteria.statusIds) !== norm(f.statusIds || f.statuses || f.status)) return true;
    if (norm(criteria.priorities) !== norm(f.priorities || f.priority)) return true;
    if (norm(criteria.assigneeIds) !== norm(f.assigneeIds || f.assignee)) return true;
    if (norm(criteria.reporterIds) !== norm(f.reporterIds || f.reporter)) return true;
    if (norm(criteria.labels) !== norm(f.labels || f.label)) return true;
    if ((criteria.fromDate || '') !== (f.fromDate || '')) return true;
    if ((criteria.toDate || '') !== (f.toDate || '')) return true;
    if ((criteria.updatedFromDate || '') !== (f.updatedFromDate || '')) return true;
    if ((criteria.updatedToDate || '') !== (f.updatedToDate || '')) return true;
    if ((activeQuick || '') !== (f.quick || '')) return true;
    return false;
  }, [activeSavedFilter, criteria, activeQuick]);

  // Đồng bộ tiêu chí lọc vào URL để chia sẻ / bookmark link (UC011)
  useEffect(() => {
    if (typeof window === 'undefined' || resolvingInitialFilter || hasInvalidDateRange) return;
    const params = filtersToSearchParams({
      projectIds: criteria.projectIds,
      keyword: criteria.keyword,
      types: criteria.types,
      statusIds: criteria.statusIds,
      priorities: criteria.priorities,
      assigneeIds: criteria.assigneeIds,
      reporterIds: criteria.reporterIds,
      labels: criteria.labels,
      fromDate: criteria.fromDate,
      toDate: criteria.toDate,
      updatedFromDate: criteria.updatedFromDate,
      updatedToDate: criteria.updatedToDate,
      quick: activeQuick,
      ...(activeSavedFilter && !isFilterModified ? { filterId: activeSavedFilter.id } : {}),
    });
    const query = params.toString();
    window.history.replaceState(
      {},
      '',
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
  }, [criteria, activeQuick, activeSavedFilter, isFilterModified, resolvingInitialFilter, hasInvalidDateRange]);

  function handleSort(field: SortField) {
    setHasColumnSortOverride(true);
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }

  function patchCriteria(patch: Partial<AdvancedSearchCriteria>) {
    setCriteria((c) => ({ ...c, ...patch }));
  }

  function clearFilters() {
    setCriteria(EMPTY_CRITERIA);
    setActiveQuick('');
    setActiveSavedFilter(null);
    setHasColumnSortOverride(false);
  }

  function handleClearSavedFilter() {
    setActiveSavedFilter(null);
    clearFilters();
  }

  async function handleSaveFilter(data: SaveFilterData | string) {
    if (activeDateRangeError) {
      toast.error(activeDateRangeError);
      return;
    }
    try {
      const payload =
        typeof data === 'string'
          ? { name: data, filters: searchCriteria }
          : {
              name: data.name,
              filters: searchCriteria,
              emailSubscription: data.emailSubscription,
              frequency: data.frequency,
              sendHour: data.sendHour,
            };
      const res = await filterService.createFilter(payload);
      toast.success(MESSAGES.FILTER.CREATE_SUCCESS);
      const list = await loadSavedFilters();
      if (res?.data?.id) {
        const newlyCreated = list.find((item) => String(item.id) === String(res.data.id));
        if (newlyCreated) {
          setActiveSavedFilter(newlyCreated);
        }
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
    }
  }

  async function handleUpdateCurrentFilter() {
    if (!activeSavedFilter) return;
    if (activeDateRangeError) {
      toast.error(activeDateRangeError);
      return;
    }
    try {
      await filterService.updateFilter(activeSavedFilter.id, { filters: searchCriteria });
      toast.success(`Đã cập nhật bộ lọc "${activeSavedFilter.name}"`);
      const list = await loadSavedFilters();
      const updated = list.find((item) => String(item.id) === String(activeSavedFilter.id));
      if (updated) {
        setActiveSavedFilter(updated);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
    }
  }

  function isOwner(f: SavedFilter): boolean {
    return !!currentUser?.id && String(f.owner?.id) === String(currentUser.id);
  }

  return (
    <div className="h-full flex bg-white overflow-hidden relative">
      {filterPanelOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40 md:hidden transition-opacity"
            onClick={() => setFilterPanelOpen(false)}
          />
          <AdvancedSearchPanel
            criteria={criteria}
            onChange={patchCriteria}
            projects={projects}
            statuses={statuses}
            members={members}
            labels={mergedPanelLabels}
            hasFilters={hasFilters}
            onClearFilters={clearFilters}
            onSaveFilter={() => {
              if (activeDateRangeError) {
                toast.error(activeDateRangeError);
                return;
              }
              setShowSaveFilter(true);
            }}
            onClose={() => setFilterPanelOpen(false)}
          />
        </>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top toolbar */}
        <div className="px-4 py-2.5 sm:px-6 sm:py-3 border-b border-[#E5E5E7] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={() => setFilterPanelOpen((o) => !o)}
              className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-md border text-xs sm:text-sm flex items-center gap-1.5 transition-colors shrink-0 ${
                filterPanelOpen
                  ? 'border-[#1A1A1A] bg-[#F7F7F8] text-[#1A1A1A]'
                  : 'border-[#E5E5E7] text-[#6B6B70] hover:border-[#C5C5C8]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Bộ lọc</span>
              {hasFilters && <span className="w-1.5 h-1.5 rounded-full bg-[#E53E3E]" />}
            </button>

            {/* Bộ lọc đã lưu Selector / Dropdown */}
            <div className="relative shrink-0" ref={filterDropdownRef}>
              {activeSavedFilter ? (
                <div className="flex items-center gap-1.5 bg-[#F7F7F8] border border-[#1A1A1A] rounded-md px-2 py-1 text-xs">
                  <Bookmark className="w-3.5 h-3.5 text-[#E53E3E] fill-[#E53E3E]" />
                  <span
                    className="font-medium text-[#1A1A1A] max-w-[130px] truncate"
                    title={activeSavedFilter.name}
                  >
                    {activeSavedFilter.name}
                  </span>
                  {isFilterModified && (
                    <span
                      className="text-[10px] text-[#E53E3E] font-medium"
                      title="Bộ lọc đã thay đổi tiêu chí so với bản lưu"
                    >
                      (đã sửa)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setFilterDropdownOpen((o) => !o)}
                    className="text-[#6B6B70] hover:text-[#1A1A1A]"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSavedFilter}
                    title="Bỏ áp dụng bộ lọc đã lưu"
                    className="text-[#9B9B9F] hover:text-[#E53E3E] ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setFilterDropdownOpen((o) => !o)}
                  className={`p-1.5 rounded-md border text-xs flex items-center gap-1.5 transition-colors ${
                    filterDropdownOpen
                      ? 'border-[#1A1A1A] bg-[#F7F7F8] text-[#1A1A1A]'
                      : 'border-[#E5E5E7] text-[#6B6B70] hover:border-[#C5C5C8] hover:text-[#1A1A1A]'
                  }`}
                  title="Chọn bộ lọc đã lưu"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Bộ lọc đã lưu</span>
                  <ChevronDown className="w-3 h-3 text-[#9B9B9F]" />
                </button>
              )}

              {filterDropdownOpen && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white border border-[#E5E5E7] rounded-xl shadow-lg py-1.5 z-40 text-xs">
                  <div className="px-3 py-1.5 text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider border-b border-[#F0F0F1] flex items-center justify-between">
                    <span>Bộ lọc của bạn ({savedFilters.length})</span>
                    {loadingFilters && (
                      <span className="text-[10px] lowercase text-[#6B6B70]">đang tải...</span>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto py-1">
                    {savedFilters.length === 0 ? (
                      <p className="px-3 py-3 text-center text-[#9B9B9F] text-xs">
                        Chưa có bộ lọc nào được lưu
                      </p>
                    ) : (
                      savedFilters.map((f) => {
                        const isSelected = activeSavedFilter?.id === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              applySavedFilter(f);
                              setFilterDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#F7F7F8] transition-colors ${
                              isSelected ? 'bg-[#FDECEC]/50 font-medium' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Bookmark
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSelected ? 'text-[#E53E3E] fill-[#E53E3E]' : 'text-[#9B9B9F]'
                                }`}
                              />
                              <span className="truncate text-[#1A1A1A]">{f.name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {!isOwner(f) && (
                                <span className="text-[9px] px-1 py-0.5 rounded bg-[#F7F7F8] border border-[#E5E5E7] text-[#6B6B70]">
                                  chia sẻ
                                </span>
                              )}
                              {isSelected && <Check className="w-3.5 h-3.5 text-[#E53E3E]" />}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-[#F0F0F1] pt-1 mt-1 space-y-0.5">
                    {activeSavedFilter && isFilterModified && isOwner(activeSavedFilter) && (
                      <button
                        type="button"
                        disabled={hasInvalidDateRange}
                        onClick={() => {
                          if (activeDateRangeError) {
                            toast.error(activeDateRangeError);
                            return;
                          }
                          handleUpdateCurrentFilter();
                          setFilterDropdownOpen(false);
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs text-[#E53E3E] hover:bg-[#FDECEC] font-medium flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Cập nhật "{activeSavedFilter.name}"
                      </button>
                    )}

                    {hasFilters && (
                      <button
                        type="button"
                        disabled={hasInvalidDateRange}
                        onClick={() => {
                          if (activeDateRangeError) {
                            toast.error(activeDateRangeError);
                            return;
                          }
                          setShowSaveFilter(true);
                          setFilterDropdownOpen(false);
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs text-[#1A1A1A] hover:bg-[#F7F7F8] flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-[#6B6B70]" />
                        + Lưu bộ lọc hiện tại...
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setFilterDropdownOpen(false);
                        window.history.pushState({}, '', '/saved-filters');
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs text-[#6B6B70] hover:bg-[#F7F7F8] flex items-center justify-between"
                    >
                      <span>Quản lý tất cả bộ lọc</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {activeQuick &&
              !activeSavedFilter &&
              !ISSUE_LIST_QUICK_FILTERS.some(
                (q) => q.id.toUpperCase() === activeQuick.trim().toUpperCase(),
              ) && (
                <div className="flex items-center gap-1.5 bg-[#FDECEC] border border-[#E53E3E]/40 text-[#E53E3E] rounded-md px-2.5 py-1 text-xs font-medium shrink-0">
                  <span>
                    {QUICK_FILTER_LABELS[activeQuick.trim().toUpperCase()] || activeQuick}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveQuick('')}
                    title="Bỏ bộ lọc nhanh"
                    className="text-[#E53E3E]/80 hover:text-[#E53E3E]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

            <input
              type="text"
              value={criteria.keyword}
              onChange={(e) => patchCriteria({ keyword: e.target.value })}
              placeholder={MESSAGES.SEARCH.KEYWORD_PLACEHOLDER}
              className="px-3 py-1.5 border border-[#E5E5E7] rounded-md text-xs sm:text-sm text-[#1A1A1A] placeholder:text-[#9B9B9F] w-full sm:w-auto sm:flex-1 min-w-[180px] focus:outline-none focus:border-[#1A1A1A]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <span
              id="issue-list-total-count"
              className="text-xs text-[#6B6B70] bg-[#F7F7F8] border border-[#E5E5E7] px-2.5 py-1 rounded-md hidden sm:inline"
            >
              Tổng: <strong className="text-[#1A1A1A]">{issues.length}</strong> công việc
            </span>
            {/* Xuất dữ liệu theo đúng bộ lọc đang áp dụng (UC010) */}
            <ExportButton
              criteria={searchCriteria}
              issues={issues}
              projectId={criteria.projectIds.length > 0 ? undefined : currentProject?.id}
            />
          </div>
        </div>

        {/* Bộ lọc nhanh mặc định theo đặc tả UC011 */}
        <div
          id="issue-list-quick-filters"
          className="px-4 py-2 sm:px-6 border-b border-[#F0F0F2] bg-[#FAF9F6] flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          <span className="text-[10px] font-semibold text-[#9B9B9F] uppercase tracking-wider mr-1 shrink-0">
            Lọc nhanh:
          </span>
          {ISSUE_LIST_QUICK_FILTERS.map((qf) => {
            const isSelected = activeQuick.trim().toUpperCase() === qf.id.toUpperCase();
            return (
              <button
                key={qf.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  const next =
                    activeQuick.trim().toUpperCase() === qf.id ? '' : qf.id;
                  setActiveQuick(next);
                  if (next === 'RECENTLY_CREATED' || next === 'RECENTLY_UPDATED') {
                    setHasColumnSortOverride(false);
                  }
                }}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                  isSelected
                    ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                    : 'bg-white text-[#6B6B70] border-[#E5E5E7] hover:border-[#1A1A1A] hover:text-[#1A1A1A]'
                }`}
              >
                {qf.label}
              </button>
            );
          })}
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-[11px] text-[#E53E3E] hover:text-[#C53030] font-medium whitespace-nowrap pl-2 shrink-0"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        {isProjectStatusClosed(currentProject) && (
          <div
            id="issue-list-closed-alert"
            className="mx-4 sm:mx-6 mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 shrink-0"
          >
            <Lock className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <div className="font-semibold text-amber-900">
                Dự án đã đóng (CLOSED) - Chế độ chỉ xem
              </div>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Dự án này hiện đã ở trạng thái Đóng (CLOSED). Danh sách công việc đang ở chế độ chỉ xem; thao tác tạo công việc mới hoặc tạo nhanh công việc con đã bị vô hiệu hóa.
              </p>
            </div>
          </div>
        )}

        {activeDateRangeError && (
          <p role="alert" className="px-6 py-2 text-xs text-[#E53E3E] bg-[#FDECEC] border-b border-[#FBD5D5]">
            {activeDateRangeError}
          </p>
        )}

        {loadFailed && (
          <p className="px-6 py-2 text-xs text-[#E53E3E] bg-[#FDECEC] border-b border-[#FBD5D5]">
            {MESSAGES.SEARCH.FAILED}
          </p>
        )}

        {/* Table view */}
        <IssueTable
          issues={issues}
          sortField={sortField}
          sortDir={sortDir}
          onSort={handleSort}
          onSelectIssue={onSelectIssue}
          hasFilters={hasFilters}
          onClearFilters={clearFilters}
          projectId={currentProject?.id}
          currentProject={currentProject}
          projects={projects}
          currentUser={currentUser}
          members={members}
          statuses={statuses}
          loading={loading}
          preserveOrder={
            ['RECENTLY_CREATED', 'RECENTLY_UPDATED', 'RECENTLY-UPDATED'].includes(
              activeQuick.trim().toUpperCase(),
            ) && !hasColumnSortOverride
          }
          onRefresh={loadIssues}
          page={paginated.page}
          pageSize={pageSize}
        />

        {issues.length > 0 && (
          <div
            id="issue-list-pagination"
            className="px-4 py-2.5 sm:px-6 border-t border-[#E5E5E7] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6B70] shrink-0"
          >
            <div>
              Hiển thị{' '}
              <strong className="text-[#1A1A1A]">
                {paginated.startIndex}–{paginated.endIndex}
              </strong>{' '}
              trong tổng số <strong className="text-[#1A1A1A]">{paginated.totalItems}</strong> công việc
              {issues.length !== paginated.totalItems && (
                <span className="text-[#9B9B9F]"> ({issues.length} gồm việc con)</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="issue-list-page-size" className="text-[11px] text-[#6B6B70]">
                Hiển thị:
              </label>
              <select
                id="issue-list-page-size"
                aria-label="Số dòng mỗi trang"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1 border border-[#E5E5E7] rounded-md bg-white text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
              >
                <option value={20}>20 / trang</option>
                <option value={50}>50 / trang</option>
                <option value={100}>100 / trang</option>
                <option value={0}>Tất cả ({paginated.totalItems})</option>
              </select>

              {paginated.totalPages > 1 && (
                <div className="flex items-center gap-1 ml-1">
                  <button
                    type="button"
                    disabled={paginated.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 border border-[#E5E5E7] rounded-md bg-white text-[#1A1A1A] hover:bg-[#F7F7F8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Trang trước
                  </button>
                  <span className="px-2 text-xs text-[#1A1A1A] font-medium">
                    Trang {paginated.page} / {paginated.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={paginated.page >= paginated.totalPages}
                    onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
                    className="px-2.5 py-1 border border-[#E5E5E7] rounded-md bg-white text-[#1A1A1A] hover:bg-[#F7F7F8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <SaveFilterModal
        isOpen={showSaveFilter}
        onClose={() => setShowSaveFilter(false)}
        onSave={handleSaveFilter}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { PROJECT_CHANGED_EVENT } from '../../../utils/issueEvents';
import {
  Mail,
  Users,
  Trash2,
  Share2,
  Bookmark,
  Filter as FilterIcon,
  Pencil,
  ArrowRight,
  Search,
} from 'lucide-react';
import UserAvatar from '../../../components/common/UserAvatar';
import LoadingSkeleton from '../../../components/common/LoadingSkeleton';
import EmptyState from '../../../components/common/EmptyState';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmModal from '../../../components/common/ConfirmModal';
import type { SavedFilter, SavedFilterCriteria, User } from '../../../types';
import { filterService } from '../../../services/filterService';
import { memberService } from '../../../services/memberService';
import { workflowService } from '../../../services/workflowService';
import { mapUserResponseToUser, useAuthStore } from '../../../store/authStore';
import { mapMemberToUser } from '../../../utils/member';
import { useProjectStore } from '../../../store/projectStore';
import { toast } from '../../../store/toastStore';
import { MESSAGES } from '../../../constants/messages';
import {
  extractFilterProjectIds,
  intersectFilterMembers,
  mergeUniqueMembers,
} from '../utils/filterShareMembers';
import { buildCriteriaChips } from '../utils/filterCriteriaChips';
import { navigateToSavedFilter } from '../../../utils/filterNavigation';
import ShareFilterModal from '../components/ShareFilterModal';
import SubscribeModal from '../components/SubscribeModal';
import EditFilterModal from '../components/EditFilterModal';
import { formatSendHour } from '../utils/digestSchedule';

export function mapSavedFilter(raw: any): SavedFilter {
  let criteria: SavedFilterCriteria = {};
  if (raw?.filters && typeof raw.filters === 'object') {
    criteria = raw.filters as SavedFilterCriteria;
  } else if (typeof raw?.criteria === 'string' && raw.criteria.trim()) {
    try {
      criteria = JSON.parse(raw.criteria);
    } catch {
      criteria = {};
    }
  }

  const freq = String(raw?.frequency || '').toLowerCase();

  return {
    id: String(raw?.id ?? ''),
    name: raw?.name || '',
    owner: mapUserResponseToUser(raw?.owner),
    sharedWith: Array.isArray(raw?.sharedWith)
      ? raw.sharedWith.map((u: any) => mapUserResponseToUser(u))
      : [],
    emailSubscription: !!raw?.emailSubscription,
    frequency: freq === 'daily' ? 'daily' : freq === 'weekly' ? 'weekly' : undefined,
    sendHour: typeof raw?.sendHour === 'number' ? raw.sendHour : undefined,
    filters: criteria || {},
    isShared: Boolean(raw?.isShared ?? raw?.shared) || (Array.isArray(raw?.sharedWith) && raw.sharedWith.length > 0),
  };
}

export default function SavedFilters() {
  const currentUser = useAuthStore((s) => s.user);
  const currentProject = useProjectStore((s) => s.currentProject);
  const projects = useProjectStore((s) => s.projects);

  const [filters, setFilters] = useState<SavedFilter[]>([]);
  const [statusNameMap, setStatusNameMap] = useState<Record<string, string>>({});
  const [shareMembers, setShareMembers] = useState<User[]>([]);
  const [shareMembersLoading, setShareMembersLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingFilter, setEditingFilter] = useState<SavedFilter | null>(null);
  const [sharingFilter, setSharingFilter] = useState<SavedFilter | null>(null);
  const [subscribingFilter, setSubscribingFilter] = useState<SavedFilter | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'mine' | 'shared'>('all');

  const fetchFilters = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await filterService.getSavedFilters();
      const raw: any = res?.data;
      const list: any[] = Array.isArray(raw) ? raw : raw?.content || [];
      setFilters(list.map(mapSavedFilter));
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFilters();
  }, [fetchFilters]);

  useEffect(() => {
    const handleProjectChanged = () => {
      fetchFilters();
    };
    window.addEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
    return () => window.removeEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
  }, [fetchFilters]);

  useEffect(() => {
    const hasStatusIds = filters.some((f) => (f.filters?.statusIds || []).length > 0);
    if (!hasStatusIds) return;

    const projectIdSet = new Set<string>();
    filters.forEach((f) => {
      extractFilterProjectIds(f).forEach((pid) => projectIdSet.add(pid));
    });
    if (projectIdSet.size === 0) {
      if (currentProject?.id) projectIdSet.add(String(currentProject.id));
      projects.forEach((p) => projectIdSet.add(String(p.id)));
    }
    if (projectIdSet.size === 0) return;

    let active = true;
    Promise.all(
      Array.from(projectIdSet).map((pid) =>
        workflowService
          .getWorkflow(pid)
          .then((res) => (res?.data?.statuses || []) as Array<{ id: string | number; name: string }>)
          .catch(() => [] as Array<{ id: string | number; name: string }>),
      ),
    ).then((lists) => {
      if (!active) return;
      const nextMap: Record<string, string> = {};
      lists.forEach((statuses) => {
        statuses.forEach((st) => {
          if (st?.id !== undefined && st?.name) {
            nextMap[String(st.id)] = st.name;
          }
        });
      });
      setStatusNameMap(nextMap);
    });

    return () => {
      active = false;
    };
  }, [filters, currentProject?.id, projects]);

  useEffect(() => {
    if (!sharingFilter) {
      setShareMembers([]);
      setShareMembersLoading(false);
      return;
    }

    const filterProjectIds = extractFilterProjectIds(sharingFilter);
    const targetProjectIds =
      filterProjectIds.length > 0
        ? filterProjectIds
        : projects.length > 0
          ? projects.map((p) => String(p.id))
          : currentProject?.id
            ? [String(currentProject.id)]
            : [];

    if (targetProjectIds.length === 0) {
      setShareMembers([]);
      setShareMembersLoading(false);
      return;
    }

    let active = true;
    setShareMembersLoading(true);
    Promise.all(
      targetProjectIds.map((pid) =>
        memberService
          .getMembers(pid)
          .then((res) => {
            const raw: any = res?.data;
            const list: any[] = Array.isArray(raw) ? raw : raw?.content || [];
            return list.map(mapMemberToUser);
          })
          .catch(() => [] as User[]),
      ),
    )
      .then((memberLists) => {
        if (!active) return;
        const resolved =
          filterProjectIds.length > 0
            ? intersectFilterMembers(memberLists, currentUser?.id)
            : mergeUniqueMembers(memberLists, currentUser?.id);
        setShareMembers(resolved);
      })
      .finally(() => {
        if (active) setShareMembersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sharingFilter, projects, currentProject?.id, currentUser?.id]);

  function isOwner(f: SavedFilter): boolean {
    return !!currentUser?.id && String(f.owner?.id) === String(currentUser.id);
  }

  async function handleDelete() {
    if (!deletingId) return;
    setBusyId(deletingId);
    try {
      await filterService.deleteFilter(deletingId);
      toast.success(MESSAGES.FILTER.DELETE_SUCCESS);
      setDeletingId(null);
      await fetchFilters();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
    } finally {
      setBusyId(null);
    }
  }

  async function handleEdit(id: string, name: string) {
    setBusyId(id);
    try {
      await filterService.updateFilter(id, { name });
      toast.success('Cập nhật tên bộ lọc thành công');
      await fetchFilters();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
      throw err;
    } finally {
      setBusyId(null);
    }
  }

  async function handleShare(userIds: string[]) {
    if (!sharingFilter) return;
    setBusyId(sharingFilter.id);
    try {
      await filterService.shareFilter(sharingFilter.id, userIds);
      toast.success(MESSAGES.FILTER.SHARE_SUCCESS);
      await fetchFilters();
      setSharingFilter(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
      throw err;
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubscribe(frequency: 'daily' | 'weekly', sendHour: number) {
    if (!subscribingFilter) return;
    setBusyId(subscribingFilter.id);
    try {
      await filterService.updateSubscription(subscribingFilter.id, true, frequency, sendHour);
      toast.success(MESSAGES.FILTER.SUBSCRIBE_SUCCESS);
      await fetchFilters();
      setSubscribingFilter(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
      throw err;
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnsubscribe(f: SavedFilter) {
    setBusyId(f.id);
    try {
      await filterService.updateSubscription(f.id, false);
      toast.success(MESSAGES.FILTER.UNSUBSCRIBE_SUCCESS);
      await fetchFilters();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || MESSAGES.COMMON.ACTION_FAILED);
    } finally {
      setBusyId(null);
    }
  }

  function handleApply(f: SavedFilter) {
    navigateToSavedFilter(f, currentProject?.id);
    toast.success(`Đang mở công việc theo bộ lọc "${f.name}"`);
  }

  function handleGoToIssues() {
    const pid = currentProject?.id;
    const path = pid ? `/projects/${pid}/issues` : '/issues';
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }

  const getFilterProjectLabel = useCallback(
    (f: SavedFilter): string => {
      const pids = extractFilterProjectIds(f);
      if (pids.length === 0) return 'Tất cả dự án';
      if (pids.length === 1) {
        const proj = projects.find((p) => String(p.id) === pids[0]);
        return proj ? `${proj.name} (${proj.key})` : `Dự án #${pids[0]}`;
      }
      const names = pids.map((pid) => {
        const proj = projects.find((p) => String(p.id) === pid);
        return proj ? proj.key || proj.name : `#${pid}`;
      });
      return `Dự án: ${names.join(', ')}`;
    },
    [projects],
  );

  const filteredList = useMemo(() => {
    return filters.filter((f) => {
      // Tab filter
      if (activeTab === 'mine' && !isOwner(f)) return false;
      if (activeTab === 'shared' && isOwner(f)) return false;

      // Text search
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchesName = f.name.toLowerCase().includes(query);
        const matchesOwner = f.owner?.name?.toLowerCase().includes(query);
        const matchesProject = getFilterProjectLabel(f).toLowerCase().includes(query);
        const matchesChips = buildCriteriaChips(f.filters, statusNameMap).some((c) => c.toLowerCase().includes(query));
        return matchesName || matchesOwner || matchesProject || matchesChips;
      }
      return true;
    });
  }, [filters, activeTab, searchQuery, currentUser?.id, statusNameMap, getFilterProjectLabel]);

  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-4xl mx-auto px-8 py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-bold text-[#1A1A1A]">{MESSAGES.FILTER.PAGE_TITLE}</h1>
            <p className="text-sm text-[#6B6B70] mt-0.5">
              Quản lý các bộ lọc tìm kiếm, chia sẻ cho thành viên và đăng ký nhận email định kỳ
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoToIssues}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1A1A1A] text-white text-xs font-medium rounded-lg hover:bg-black transition-colors shrink-0 self-start sm:self-auto"
          >
            <span>Đến danh sách công việc</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Filter toolbar: Search & Tabs */}
        {filters.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6">
            <div className="flex items-center border border-[#E5E5E7] rounded-lg p-0.5 bg-[#F7F7F8] shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'all'
                    ? 'bg-white text-[#1A1A1A] shadow-sm'
                    : 'text-[#6B6B70] hover:text-[#1A1A1A]'
                }`}
              >
                Tất cả ({filters.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'mine'
                    ? 'bg-white text-[#1A1A1A] shadow-sm'
                    : 'text-[#6B6B70] hover:text-[#1A1A1A]'
                }`}
              >
                Của tôi ({filters.filter(isOwner).length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('shared')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'shared'
                    ? 'bg-white text-[#1A1A1A] shadow-sm'
                    : 'text-[#6B6B70] hover:text-[#1A1A1A]'
                }`}
              >
                Được chia sẻ ({filters.filter((f) => !isOwner(f)).length})
              </button>
            </div>

            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#9B9B9F] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm bộ lọc theo tên, tiêu chí..."
                className="w-full pl-8 pr-3 py-1.5 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] placeholder:text-[#9B9B9F] focus:outline-none focus:border-[#1A1A1A]"
              />
            </div>
          </div>
        )}

        {loading && <LoadingSkeleton lines={4} />}

        {!loading && loadFailed && (
          <ErrorState
            title={MESSAGES.FILTER.LOAD_FAILED}
            message={MESSAGES.COMMON.NETWORK_ERROR}
            onRetry={fetchFilters}
          />
        )}

        {!loading && !loadFailed && filters.length === 0 && (
          <EmptyState
            icon={<FilterIcon className="w-6 h-6 text-[#9B9B9F]" />}
            title="Chưa có bộ lọc nào được lưu"
            description={MESSAGES.FILTER.EMPTY}
            actionText="Tạo bộ lọc từ danh sách công việc"
            onAction={handleGoToIssues}
          />
        )}

        {!loading && !loadFailed && filters.length > 0 && filteredList.length === 0 && (
          <div className="py-12 text-center text-xs text-[#9B9B9F]">
            Không tìm thấy bộ lọc nào phù hợp với điều kiện tìm kiếm.
          </div>
        )}

        {!loading && !loadFailed && filteredList.length > 0 && (
          <div className="space-y-3">
            {filteredList.map((f) => {
              const chips = buildCriteriaChips(f.filters, statusNameMap);
              const owner = isOwner(f);
              const busy = busyId === f.id;

              return (
                <div
                  key={f.id}
                  className="bg-white border border-[#E5E5E7] rounded-xl p-5 hover:border-[#C5C5C8] transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-2 mb-1">
                        <Bookmark className="w-3.5 h-3.5 text-[#E53E3E] shrink-0" />
                        <h3 className="text-sm font-semibold text-[#1A1A1A]">{f.name}</h3>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E5E5E7] text-[#4A4A4F] font-medium">
                          {getFilterProjectLabel(f)}
                        </span>
                        {!owner ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F7F7F8] border border-[#E5E5E7] text-[#6B6B70]">
                            được chia sẻ với tôi
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F7F7F8] border border-[#E5E5E7] text-[#6B6B70]">
                            tôi sở hữu
                          </span>
                        )}
                        {f.isShared && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EBF5FF] text-[#2B6CB0]">
                            đã chia sẻ
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {chips.length === 0 ? (
                          <span className="text-[10px] text-[#9B9B9F]">
                            Bộ lọc không có điều kiện cụ thể (hiển thị tất cả)
                          </span>
                        ) : (
                          chips.map((chip) => (
                            <span
                              key={chip}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-[#F7F7F8] border border-[#E5E5E7] text-[#6B6B70]"
                            >
                              {chip}
                            </span>
                          ))
                        )}
                      </div>

                      <div className="flex items-center gap-4 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <UserAvatar
                            initials={f.owner?.initials}
                            name={f.owner?.name}
                            avatarUrl={f.owner?.avatarUrl}
                            size="xs"
                          />
                          <span className="text-xs text-[#6B6B70]">Tạo bởi: {f.owner?.name}</span>
                        </div>

                        {f.sharedWith.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#9B9B9F]" />
                            <div className="flex -space-x-1.5">
                              {f.sharedWith.slice(0, 3).map((u) => (
                                <div key={u.id} className="ring-1 ring-white rounded-full">
                                  <UserAvatar initials={u.initials} name={u.name} size="xs" />
                                </div>
                              ))}
                            </div>
                            <span className="text-xs text-[#6B6B70]">
                              Chia sẻ với {f.sharedWith.length} người
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-3 shrink-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={!!f.emailSubscription}
                          aria-label={f.emailSubscription ? 'Tắt đăng ký nhận email' : 'Bật đăng ký nhận email'}
                          title={f.emailSubscription ? 'Tắt đăng ký nhận email' : 'Bật đăng ký nhận email'}
                          disabled={busy}
                          onClick={() =>
                            f.emailSubscription ? handleUnsubscribe(f) : setSubscribingFilter(f)
                          }
                          className="shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <div
                            className={`w-8 h-4 rounded-full transition-colors relative ${
                              f.emailSubscription ? 'bg-[#1A1A1A]' : 'bg-[#E5E5E7]'
                            }`}
                          >
                            <div
                              className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                                f.emailSubscription ? 'translate-x-4' : 'translate-x-0.5'
                              }`}
                            />
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          title={f.emailSubscription ? 'Chỉnh sửa lịch nhận email' : 'Đăng ký nhận email'}
                          onClick={() => setSubscribingFilter(f)}
                          className={`flex items-center gap-1 text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                            f.emailSubscription
                              ? 'text-[#1A1A1A] hover:text-[#E53E3E]'
                              : 'text-[#6B6B70] hover:text-[#1A1A1A]'
                          }`}
                        >
                          <Mail className="w-3 h-3" />
                          <span>
                            {f.emailSubscription
                              ? `Đã đăng ký (${f.frequency === 'daily' ? 'hàng ngày' : 'hàng tuần'} · ${formatSendHour(f.sendHour)})`
                              : 'Đăng ký nhận email'}
                          </span>
                          {f.emailSubscription && <Pencil className="w-3 h-3 text-[#9B9B9F]" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title="Áp dụng bộ lọc này để xem công việc"
                          onClick={() => handleApply(f)}
                          className="flex items-center gap-1 px-3 py-1.5 bg-[#1A1A1A] text-white rounded-lg text-xs font-medium hover:bg-black transition-colors"
                        >
                          <FilterIcon className="w-3 h-3" />
                          <span>Áp dụng</span>
                        </button>

                        <button
                          type="button"
                          disabled={!owner || busy}
                          title={owner ? 'Đổi tên bộ lọc' : MESSAGES.FILTER.OWNER_ONLY}
                          onClick={() => setEditingFilter(f)}
                          className="text-[#9B9B9F] hover:text-[#1A1A1A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded hover:bg-[#F7F7F8]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={!owner || busy}
                          title={owner ? 'Chia sẻ bộ lọc' : MESSAGES.FILTER.OWNER_ONLY}
                          onClick={() => setSharingFilter(f)}
                          className="text-[#9B9B9F] hover:text-[#1A1A1A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded hover:bg-[#F7F7F8]"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          disabled={!owner || busy}
                          title={owner ? 'Xóa bộ lọc' : MESSAGES.FILTER.OWNER_ONLY}
                          onClick={() => setDeletingId(f.id)}
                          className="text-[#9B9B9F] hover:text-[#E53E3E] transition-colors disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded hover:bg-[#FDECEC]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ShareFilterModal
        isOpen={!!sharingFilter}
        filterName={sharingFilter?.name || ''}
        initialUserIds={sharingFilter?.sharedWith?.map((u) => u.id) || []}
        users={shareMembers}
        loading={shareMembersLoading}
        onClose={() => setSharingFilter(null)}
        onShare={handleShare}
      />

      <SubscribeModal
        isOpen={!!subscribingFilter}
        filterName={subscribingFilter?.name || ''}
        initialFrequency={subscribingFilter?.frequency || 'weekly'}
        initialSendHour={subscribingFilter?.sendHour}
        onClose={() => setSubscribingFilter(null)}
        onSubscribe={handleSubscribe}
      />

      <EditFilterModal
        isOpen={!!editingFilter}
        filter={editingFilter}
        onClose={() => setEditingFilter(null)}
        onSave={handleEdit}
      />

      <ConfirmModal
        isOpen={!!deletingId}
        title={MESSAGES.FILTER.PAGE_TITLE}
        message={MESSAGES.FILTER.DELETE_CONFIRM}
        confirmLabel="Xóa"
        isDanger
        onConfirm={handleDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}

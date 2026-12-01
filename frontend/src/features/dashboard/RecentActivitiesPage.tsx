import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Activity, RefreshCw } from 'lucide-react';
import type { NotificationItem, Screen } from '../../types';
import { dashboardService } from '../../services/dashboardService';
import { useProjectStore } from '../../store/projectStore';
import { activityToItem } from './activityUtils';
import { formatRelativeTime } from '../../utils/date';
import { useNow } from '../../hooks/useNow';
import { MESSAGES } from '../../constants/messages';
import ErrorState from '../../components/common/ErrorState';

interface RecentActivitiesPageProps {
  onSelectIssue: (issueKey: string) => void;
  onNavigate?: (screen: Screen) => void;
}

export default function RecentActivitiesPage({
  onSelectIssue,
  onNavigate,
}: RecentActivitiesPageProps) {
  const currentProject = useProjectStore((s) => s.currentProject);
  const [activities, setActivities] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const now = useNow(30000);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await dashboardService.getDashboardData(currentProject?.id);
      const raw = res?.data?.recentActivities || [];
      setActivities(raw.map(activityToItem));
    } catch {
      setLoadFailed(true);
      setActivities([]);
    } finally {
      setLoading(false);
    }
  }, [currentProject?.id]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-4xl mx-auto px-4 py-6 sm:px-6 sm:py-8 md:px-8 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#6B6B70] hover:text-[#1A1A1A] bg-[#F7F7F8] hover:bg-[#E5E5E7] rounded-lg transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Tổng quan</span>
              </button>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-[#1A1A1A] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#E53E3E]" />
                <span>Hoạt động gần đây</span>
              </h1>
              <p className="text-xs text-[#6B6B70] mt-0.5">
                Tổng hợp tối đa 20 sự kiện mới nhất trên các công việc bạn báo cáo, thực hiện hoặc theo dõi
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchActivities}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1A1A] border border-[#E5E5E7] hover:bg-[#F7F7F8] rounded-lg transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {loadFailed ? (
          <ErrorState
            title="Không thể tải danh sách hoạt động gần đây"
            message={MESSAGES.COMMON.NETWORK_ERROR}
            onRetry={fetchActivities}
          />
        ) : loading ? (
          <div className="border border-[#E5E5E7] rounded-xl divide-y divide-[#F0F0F1]">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="px-5 py-4 animate-pulse space-y-2">
                <div className="h-3.5 w-2/3 bg-[#F0F0F2] rounded" />
                <div className="h-3 w-1/2 bg-[#F7F7F8] rounded" />
              </div>
            ))}
          </div>
        ) : activities.length === 0 ? (
          <div className="border border-[#E5E5E7] rounded-xl py-14 text-center text-xs text-[#9B9B9F]">
            Chưa có hoạt động nào trên các công việc liên quan đến bạn
          </div>
        ) : (
          <div className="border border-[#E5E5E7] rounded-xl divide-y divide-[#F0F0F1] overflow-hidden">
            {activities.map((item) => {
              const clickable = Boolean(item.issueKey && !item.issueKey.startsWith('#'));
              const content = (
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    {item.issueKey && !item.issueKey.startsWith('#') ? (
                      <span className="text-[11px] font-mono font-medium text-[#6B6B70] bg-[#F7F7F8] border border-[#E5E5E7] px-1.5 py-0.5 rounded">
                        {item.issueKey}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="text-[11px] text-[#9B9B9F] shrink-0">
                      {formatRelativeTime(item.createdAt, now)}
                    </span>
                  </div>
                  <p
                    className={`text-xs sm:text-sm text-[#1A1A1A] ${
                      clickable ? 'group-hover:text-[#E53E3E] transition-colors' : ''
                    }`}
                  >
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="text-xs text-[#6B6B70] mt-0.5 truncate">
                      {item.description}
                    </p>
                  )}
                </div>
              );

              if (clickable) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectIssue(item.issueKey!)}
                    className="w-full flex items-start gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-[#F7F7F8] transition-colors cursor-pointer group"
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div key={item.id} className="flex items-start gap-3 px-4 sm:px-5 py-3.5">
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

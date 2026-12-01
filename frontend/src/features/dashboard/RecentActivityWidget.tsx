import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { NotificationItem } from '../../types';
import { formatRelativeTime } from '../../utils/date';
import { useNow } from '../../hooks/useNow';

interface RecentActivityWidgetProps {
  notifications: NotificationItem[];
  onSelectIssue?: (issueKey: string) => void;
  onNavigate?: (screen: any) => void;
}

export const RecentActivityWidget: React.FC<RecentActivityWidgetProps> = ({
  notifications,
  onSelectIssue,
  onNavigate,
}) => {
  // Nhịp đồng hồ 30 giây: "x phút trước" tự tăng, không đứng yên tới khi tải lại trang
  const now = useNow(30000);
  return (
    <div className="border border-[#E5E5E7] rounded-xl overflow-hidden">
      <div className="px-5 py-3 border-b border-[#E5E5E7] flex items-center justify-between">
        <h2 className="text-xs font-semibold text-[#1A1A1A]">Hoạt động gần đây</h2>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('activities')}
            className="text-[10px] text-[#6B6B70] hover:text-[#E53E3E] flex items-center gap-1 transition-colors"
          >
            Xem tất cả <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
      {notifications.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#9B9B9F]">
          Không có hoạt động gần đây
        </div>
      ) : (
        <div className="divide-y divide-[#F0F0F1]">
          {notifications.map((n) => {
            const clickable = Boolean(n.issueKey && !n.issueKey.startsWith('#') && onSelectIssue);
            const content = (
              <>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {n.issueKey && !n.issueKey.startsWith('#') && (
                      <span className="text-[10px] font-mono text-[#9B9B9F] shrink-0">
                        {n.issueKey}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs text-[#1A1A1A] ${
                      clickable ? 'group-hover:text-[#E53E3E] transition-colors' : ''
                    } line-clamp-2`}
                  >
                    {n.title}
                  </p>
                  {n.description && (
                    <p className="text-[10px] text-[#6B6B70] mt-0.5 line-clamp-1">
                      {n.description}
                    </p>
                  )}
                  <p className="text-[10px] text-[#9B9B9F] mt-1">
                    {formatRelativeTime(n.createdAt, now)}
                  </p>
                </div>
              </>
            );

            if (clickable) {
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectIssue!(n.issueKey!)}
                  className="w-full flex items-start gap-3 px-4 sm:px-5 py-3 text-left hover:bg-[#F7F7F8] transition-colors cursor-pointer group"
                >
                  {content}
                </button>
              );
            }

            return (
              <div key={n.id} className="flex items-start gap-3 px-4 sm:px-5 py-3">
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

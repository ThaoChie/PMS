import React from 'react';
import { Mail, Check, X, Clock } from 'lucide-react';
import type { ProjectInvitation } from '../../../types';
import { formatDateTime } from '../../../utils/date';

interface InvitationCardProps {
  invitation: ProjectInvitation;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
  processingAction?: 'accept' | 'decline' | null;
}

const ROLE_NAMES: Record<string, string> = {
  pm: 'Quản lý dự án (PM)',
  developer: 'Lập trình viên (Developer)',
  qa: 'Kiểm thử viên (QA)',
  member: 'Thành viên',
  admin: 'Quản trị viên',
  viewer: 'Người xem',
};

export default function InvitationCard({
  invitation,
  onAccept,
  onDecline,
  processingAction = null,
}: InvitationCardProps) {
  const roleKey = (invitation.role || '').toLowerCase();
  const displayRole = ROLE_NAMES[roleKey] || invitation.role;
  const isBusy = processingAction !== null;
  const formattedExpiry = invitation.expiresAt ? formatDateTime(invitation.expiresAt) : '';

  return (
    <div className="flex items-center justify-between p-4 bg-white border border-[#E5E5E7] rounded-xl hover:border-[#C5C5C8] transition-colors">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-[#F7F7F8] border border-[#E5E5E7] flex items-center justify-center text-[#6B6B70]">
          <Mail className="w-4 h-4" />
        </div>
        <div>
          <p className="text-xs font-semibold text-[#1A1A1A]">
            {invitation.projectName ? (
              <>
                Dự án <span className="text-[#C5221F] font-bold">{invitation.projectName}</span>
                {invitation.projectKey ? (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-[#F7F7F8] border border-[#E5E5E7] rounded text-[#6B6B70]">
                    {invitation.projectKey}
                  </span>
                ) : null}{' '}
                ·{' '}
              </>
            ) : invitation.projectKey ? (
              <>
                Mã dự án <span className="font-bold text-[#1E293B]">{invitation.projectKey}</span> ·{' '}
              </>
            ) : null}
            Vai trò: <span className="text-[#1E293B] font-medium">{displayRole}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6B6B70] mt-0.5">
            <span>
              Người gửi: {invitation.inviter?.name || invitation.inviterName || 'Quản trị viên'}
            </span>
            {formattedExpiry ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Hết hạn: {formattedExpiry}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDecline(invitation.id)}
          className="flex items-center gap-1 px-3 py-1.5 border border-[#E5E5E7] text-xs font-medium text-[#6B6B70] hover:text-[#E53E3E] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <X className="w-3.5 h-3.5" />
          {processingAction === 'decline' ? 'Đang từ chối…' : 'Từ chối'}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onAccept(invitation.id)}
          className="flex items-center gap-1 px-3 py-1.5 bg-[#E53E3E] text-white text-xs font-medium rounded-lg hover:bg-[#C53030] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Check className="w-3.5 h-3.5" />
          {processingAction === 'accept' ? 'Đang chấp nhận…' : 'Chấp nhận'}
        </button>
      </div>
    </div>
  );
}

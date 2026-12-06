import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Send,
  Share2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Search,
  Lock,
} from 'lucide-react';
import { issueService } from '../../../services/issueService';
import { userService } from '../../../services/userService';
import { toast } from '../../../store/toastStore';
import { User } from '../../../types';

interface ShareIssueModalProps {
  issueKey: string;
  issueSummary: string;
  projectId?: string;
  isProjectClosed?: boolean;
  onClose: () => void;
  onShare?: (recipients: string[], note?: string) => Promise<any> | void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ShareIssueModal({
  issueKey,
  issueSummary,
  projectId,
  isProjectClosed = false,
  onClose,
  onShare,
}: ShareIssueModalProps) {
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [emailsInput, setEmailsInput] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [serverWarnings, setServerWarnings] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Internal user suggestions & project member IDs
  const [projectMemberEmails, setProjectMemberEmails] = useState<Set<string>>(new Set());
  const [knownInternalEmails, setKnownInternalEmails] = useState<Set<string>>(new Set());
  const [systemUsers, setSystemUsers] = useState<User[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Load project members once to know who belongs to the project
  useEffect(() => {
    let active = true;
    if (!projectId) return;
    userService
      .searchUsers('', projectId)
      .then((res) => {
        if (!active) return;
        const members = res?.data || [];
        setProjectMemberEmails(new Set(members.map((u) => u.email.toLowerCase())));
        setKnownInternalEmails((prev) => {
          const next = new Set(prev);
          members.forEach((u) => next.add(u.email.toLowerCase()));
          return next;
        });
        setSystemUsers(members);
      })
      .catch(() => {
        // Ignore silent suggestion fetch errors
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  // Search system users when user types in recipient field
  useEffect(() => {
    const query = emailsInput.split(/[,;\n]/).pop()?.trim() || '';
    if (!showSuggestions && !query) return;

    const timer = setTimeout(() => {
      setIsSearchingUsers(true);
      userService
        .searchUsers(query)
        .then((res) => {
          const list = res?.data || [];
          setKnownInternalEmails((prev) => {
            const next = new Set(prev);
            list.forEach((u) => next.add(u.email.toLowerCase()));
            return next;
          });
          setSystemUsers(list);
        })
        .catch(() => {
          // Ignore silent suggestion fetch errors
        })
        .finally(() => setIsSearchingUsers(false));
    }, 250);

    return () => clearTimeout(timer);
  }, [emailsInput, showSuggestions]);

  const filteredSuggestions = useMemo(() => {
    const selectedSet = new Set(selectedRecipients.map((e) => e.toLowerCase()));
    const query = (emailsInput.split(/[,;\n]/).pop()?.trim() || '').toLowerCase();
    return systemUsers
      .filter((u) => !selectedSet.has(u.email.toLowerCase()))
      .filter((u) => {
        const displayName = (u.name || (u as any).fullName || '').toLowerCase();
        return (
          !query ||
          displayName.includes(query) ||
          u.email.toLowerCase().includes(query)
        );
      })
      .slice(0, 8);
  }, [systemUsers, selectedRecipients, emailsInput]);

  const nonMemberSelected = useMemo(() => {
    if (!projectId || projectMemberEmails.size === 0) return [];
    return selectedRecipients.filter((email) => {
      const lower = email.toLowerCase();
      return knownInternalEmails.has(lower) && !projectMemberEmails.has(lower);
    });
  }, [selectedRecipients, projectId, projectMemberEmails, knownInternalEmails]);

  function addRecipient(email: string) {
    const clean = email.trim();
    if (!clean) return;
    if (!selectedRecipients.some((r) => r.toLowerCase() === clean.toLowerCase())) {
      setSelectedRecipients((prev) => [...prev, clean]);
    }
    setEmailsInput('');
    setErrorMessage(null);
  }

  function removeRecipient(email: string) {
    setSelectedRecipients((prev) => prev.filter((r) => r !== email));
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      const pending = emailsInput.trim().replace(/[,;]+$/, '');
      if (pending && EMAIL_REGEX.test(pending)) {
        e.preventDefault();
        addRecipient(pending);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (isProjectClosed) {
      setErrorMessage('Dự án đã đóng, không thể chia sẻ công việc.');
      return;
    }

    const typedList = emailsInput
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const recipientList = Array.from(new Set([...selectedRecipients, ...typedList]));

    if (recipientList.length === 0) {
      setErrorMessage('Vui lòng chọn hoặc nhập ít nhất một địa chỉ email để chia sẻ.');
      return;
    }

    for (const r of recipientList) {
      if (!EMAIL_REGEX.test(r)) {
        setErrorMessage(`Địa chỉ email "${r}" không đúng định dạng hợp lệ.`);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      let warnings: string[] = [];
      if (onShare) {
        const res = await onShare(recipientList, note);
        warnings = (res?.data as any)?.warnings || [];
      } else {
        const res = await issueService.shareIssue(issueKey, recipientList, note);
        warnings = (res?.data as any)?.warnings || [];
      }

      setServerWarnings(warnings);
      setSent(true);
      toast.success(`Đã gửi email chia sẻ công việc ${issueKey} thành công!`);
      if (warnings.length === 0) {
        setTimeout(() => {
          setSent(false);
          onClose();
        }, 1500);
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể chia sẻ công việc. Vui lòng kiểm tra lại.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 modal-backdrop px-4"
      onClick={!isSubmitting ? onClose : undefined}
    >
      <div
        className="bg-white border border-[#E5E5E7] rounded-xl w-full max-w-md shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E5E7]">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#E53E3E]" />
            <h3 className="text-sm font-semibold text-[#1A1A1A]">Chia sẻ {issueKey}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-[#9B9B9F] hover:text-[#1A1A1A] transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {sent ? (
          <div className="p-6 text-center flex flex-col items-center justify-center space-y-3 bg-emerald-50/40">
            <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-emerald-800">Chia sẻ thành công!</h4>
              <p className="text-xs text-emerald-700 mt-1 max-w-xs">
                Email thông báo kèm liên kết truy cập công việc <strong>{issueKey}</strong> đã được gửi tới người nhận.
              </p>
            </div>

            {serverWarnings.length > 0 && (
              <div className="w-full text-left p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Lưu ý quyền truy cập:</span>
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {serverWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {serverWarnings.length > 0 && (
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-4 py-1.5 bg-[#1A1A1A] text-white text-xs font-medium rounded-lg hover:bg-black transition-colors cursor-pointer"
              >
                Đóng
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <p className="text-xs text-[#6B6B70] leading-relaxed">
              Gửi liên kết và tóm tắt của <strong>{issueSummary}</strong> tới người dùng nội bộ hoặc email bên ngoài.
            </p>

            {isProjectClosed && (
              <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Dự án đã <strong>Đóng</strong>. Không thể chia sẻ công việc hoặc gửi lời mời trên dự án đã đóng.
                </span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <div className="flex-1 whitespace-pre-line">{errorMessage}</div>
              </div>
            )}

            <div className="relative">
              <label className="block text-xs font-medium text-[#1A1A1A] mb-1.5">
                Người nhận (tìm tài khoản nội bộ hoặc nhập email) <span className="text-red-500">*</span>
              </label>

              {selectedRecipients.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {selectedRecipients.map((email) => {
                    const isOut = nonMemberSelected.includes(email);
                    return (
                      <span
                        key={email}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                          isOut
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : 'bg-[#F7F7F8] border-[#E5E5E7] text-[#1A1A1A]'
                        }`}
                      >
                        <span>{email}</span>
                        <button
                          type="button"
                          onClick={() => removeRecipient(email)}
                          className="text-[#9B9B9F] hover:text-[#E53E3E]"
                          disabled={isSubmitting || isProjectClosed}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#9B9B9F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={emailsInput}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    setEmailsInput(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Tìm tên/email nội bộ hoặc nhập alice@gmail.com..."
                  className="w-full pl-8 pr-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#E53E3E] transition-colors disabled:bg-gray-100"
                  disabled={isSubmitting || isProjectClosed}
                  autoFocus
                />
              </div>

              {showSuggestions && !isProjectClosed && (filteredSuggestions.length > 0 || isSearchingUsers) && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-[#E5E5E7] rounded-lg shadow-lg max-h-44 overflow-y-auto">
                  {isSearchingUsers && filteredSuggestions.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-[#9B9B9F] flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" /> Đang tìm người dùng...
                    </div>
                  ) : (
                    filteredSuggestions.map((u) => {
                      const inProject =
                        projectMemberEmails.size === 0 ||
                        projectMemberEmails.has(u.email.toLowerCase());
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            addRecipient(u.email);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-[#F7F7F8] flex items-center justify-between gap-2 border-b border-[#F0F0F2] last:border-b-0"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#1A1A1A] truncate">
                              {u.name || (u as any).fullName || u.email}
                            </div>
                            <div className="text-[11px] text-[#6B6B70] truncate">{u.email}</div>
                          </div>
                          {projectId && (
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                inProject
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {inProject ? 'Trong dự án' : 'Ngoài dự án'}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              <p className="text-[11px] text-[#9B9B9F] mt-1">
                Chọn từ gợi ý hoặc nhập nhiều email cách nhau bằng dấu phẩy (,).
              </p>

              {nonMemberSelected.length > 0 && (
                <div className="mt-2 flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Người nhận <strong>{nonMemberSelected.join(', ')}</strong> chưa thuộc dự án này. Hệ thống sẽ gửi thông báo nhưng <strong>không tự động thêm vào dự án</strong>; họ cần được PM cấp quyền mới xem được công việc.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1A1A1A] mb-1.5">
                Ghi chú thêm (tùy chọn)
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nội dung lời nhắn hoặc chỉ dẫn bổ sung..."
                rows={3}
                className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#E53E3E] transition-colors resize-none disabled:bg-gray-100"
                disabled={isSubmitting || isProjectClosed}
              />
            </div>

            <div className="flex items-start gap-2 p-2.5 bg-[#F7F7F8] rounded-lg text-[11px] text-[#6B6B70]">
              <Info className="w-3.5 h-3.5 text-[#9B9B9F] shrink-0 mt-0.5" />
              <span>
                Người nhận cần đăng ký/đăng nhập tài khoản và là thành viên dự án trước khi truy cập chi tiết công việc.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E5E7]">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3.5 py-1.5 border border-[#E5E5E7] text-xs text-[#6B6B70] rounded-lg hover:bg-[#F7F7F8] transition-colors disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isProjectClosed}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-[#E53E3E] text-white text-xs font-medium rounded-lg hover:bg-[#C53030] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang gửi...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" /> Gửi
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

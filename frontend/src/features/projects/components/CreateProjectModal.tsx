import React, { useState, useRef, useEffect } from 'react';
import { X, Plus, CheckCircle2, AlertCircle, Sparkles, Check } from 'lucide-react';
import { projectService } from '../../../services/projectService';
import { useProjectStore, mapProjectResponseToProject } from '../../../store/projectStore';
import { PROJECT_COLORS, PROJECT_ICONS } from '../constants/projectBranding';
import { isValidEmail } from '../../../utils/invitationStatus';

interface CreateProjectModalProps {
  onClose: () => void;
  onSubmitSuccess?: (createdProject?: any) => void;
}

export function generateBaseKey(name: string): string {
  if (!name || !name.trim()) return '';
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .trim();

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const acronym = words
      .map((w) => w[0].toUpperCase())
      .join('')
      .replace(/[^A-Z0-9]/g, '');
    if (acronym.length >= 2 && acronym.length <= 6) {
      return acronym;
    }
  }

  const raw = clean.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (raw.length >= 2) {
    return raw.slice(0, 6);
  }
  return raw.padEnd(2, 'P');
}

export default function CreateProjectModal({ onClose, onSubmitSuccess }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [color, setColor] = useState('#1A1A1A');
  const [icon, setIcon] = useState('folder');
  const [isKeyManuallyEdited, setIsKeyManuallyEdited] = useState(false);
  const [keyWarning, setKeyWarning] = useState<{ message: string; suggested?: string } | null>(null);
  const [description, setDescription] = useState('');
  const [memberEmails, setMemberEmails] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [inviteResults, setInviteResults] = useState<Record<string, string> | null>(null);

  const suggestTimerRef = useRef<any>(null);
  const checkTimerRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    };
  }, []);

  function handleNameChange(n: string) {
    setName(n);
    if (n.trim()) {
      setNameError(null);
    }
    if (!isKeyManuallyEdited) {
      const localBase = generateBaseKey(n);
      setKey(localBase);
      setKeyWarning(null);

      // Debounce server call to ensure unique suggestion across all users
      if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
      if (n.trim()) {
        suggestTimerRef.current = setTimeout(async () => {
          try {
            const res = await projectService.suggestProjectKey(n.trim());
            const uniqueKey = res?.data?.suggestedKey;
            if (uniqueKey && !isKeyManuallyEdited) {
              setKey(uniqueKey);
              setKeyWarning(null);
            }
          } catch {
            // Keep local key on network failure
          }
        }, 200);
      }
    }
  }

  function handleKeyChange(val: string) {
    const sanitized = val.toUpperCase().slice(0, 10).replace(/[^A-Z0-9]/g, '');
    setKey(sanitized);
    setIsKeyManuallyEdited(true);
    setError(null);

    // Debounce check key availability
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    if (sanitized.length >= 2) {
      checkTimerRef.current = setTimeout(async () => {
        try {
          const res = await projectService.checkProjectKey(sanitized);
          if (res?.data && !res.data.available) {
            setKeyWarning({
              message: `Mã '${sanitized}' đã tồn tại trong hệ thống.`,
              suggested: res.data.suggestedKey,
            });
          } else {
            setKeyWarning(null);
          }
        } catch {
          // ignore
        }
      }, 300);
    } else {
      setKeyWarning(null);
    }
  }

  function addEmail() {
    setMemberEmails((es) => [...es, '']);
  }

  function updateEmail(i: number, val: string) {
    setMemberEmails((es) => es.map((e, idx) => (idx === i ? val : e)));
  }

  function removeEmail(i: number) {
    setMemberEmails((es) => es.filter((_, idx) => idx !== i));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setNameError('Tên dự án không được để trống');
      return;
    }
    if (key.trim().length < 2) {
      return;
    }
    setSaving(true);
    setError(null);
    setNameError(null);
    try {
      const validEmails = Array.from(
        new Set(memberEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      );
      for (const em of validEmails) {
        if (!isValidEmail(em)) {
          setError(`Email '${em}' không đúng định dạng.`);
          setSaving(false);
          return;
        }
      }
      const res = await projectService.createProject({
        name: name.trim(),
        projectKey: key.trim().toUpperCase(),
        description: description.trim(),
        color,
        icon,
        initialEmails: validEmails,
      });

      if (res?.data) {
        const createdProject = mapProjectResponseToProject(res.data);
        useProjectStore.getState().addProject(createdProject);

        if (res.data.inviteResults && Object.keys(res.data.inviteResults).length > 0) {
          setInviteResults(res.data.inviteResults);
          onSubmitSuccess?.(createdProject);
        } else {
          onSubmitSuccess?.(createdProject);
          onClose();
        }
      }
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const status = err?.response?.status;
      const msg = err?.response?.data?.message || err?.message || '';

      if (code === 'PROJECT_KEY_EXISTS' || status === 409 || msg.includes('đã tồn tại')) {
        try {
          const sugRes = await projectService.suggestProjectKey(key || name);
          const sugKey = sugRes?.data?.suggestedKey;
          if (sugKey) {
            setError(`Mã dự án '${key}' đã tồn tại trong hệ thống.`);
            setKeyWarning({
              message: `Mã '${key}' đã tồn tại trong hệ thống.`,
              suggested: sugKey,
            });
            return;
          }
        } catch {
          // fallback
        }
        setError(`Mã dự án '${key}' đã tồn tại trong hệ thống. Vui lòng chọn mã khác.`);
      } else {
        setError(msg || 'Không thể tạo dự án. Vui lòng thử lại.');
      }
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'w-full px-3 py-2.5 border border-[#E5E5E7] rounded-lg text-sm text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A] transition-colors placeholder:text-[#9B9B9F]';

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 modal-backdrop p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E5E5E7] rounded-xl w-full max-w-md shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E5E5E7]">
          <h2 className="text-sm sm:text-base font-semibold text-[#1A1A1A]">Tạo dự án mới</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu tạo dự án"
            className="w-11 h-11 flex items-center justify-center rounded-lg text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {inviteResults ? (
          <div className="px-6 py-5 space-y-4">
            <div className="flex items-center gap-2 text-emerald-600 font-semibold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Dự án đã được tạo thành công!</span>
            </div>
            <p className="text-xs text-[#6B6B70]">Kết quả gửi lời mời thành viên ban đầu:</p>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {Object.entries(inviteResults).map(([email, status]) => (
                <div
                  key={email}
                  className="flex items-center justify-between p-2.5 bg-[#F7F7F8] rounded-lg text-xs"
                >
                  <span className="font-mono text-[#1A1A1A] truncate">{email}</span>
                  <span
                    className={`font-medium ${
                      status === 'SUCCESS' ? 'text-emerald-600' : 'text-[#E53E3E]'
                    }`}
                  >
                    {status === 'SUCCESS'
                      ? 'Đã gửi lời mời'
                      : status === 'USER_NOT_FOUND'
                      ? 'Email này không tồn tại'
                      : status === 'MEMBER_ALREADY_EXISTS'
                      ? 'Đã là thành viên'
                      : status === 'CONFLICT' || status === 'INVITATION_ALREADY_PENDING'
                      ? 'Đã có lời mời đang chờ'
                      : status === 'TOO_MANY_REQUESTS'
                      ? 'Gửi lời mời quá nhanh'
                      : status}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-[#1A1A1A] text-white text-xs font-medium rounded-lg hover:bg-[#333] transition-colors"
              >
                Xong
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="px-6 py-5 space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs font-medium flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
                {keyWarning?.suggested && (
                  <button
                    type="button"
                    onClick={() => {
                      setKey(keyWarning.suggested!);
                      setKeyWarning(null);
                      setError(null);
                    }}
                    className="font-semibold text-red-900 underline shrink-0 hover:text-black"
                  >
                    Dùng {keyWarning.suggested}
                  </button>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#1A1A1A] mb-1.5">
                Tên dự án <span className="text-[#E53E3E] font-bold">*</span>
              </label>
              <input
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ví dụ: Thiết kế di động"
                className={`${inputCls} ${nameError ? 'border-[#E53E3E] focus:border-[#E53E3E]' : ''}`}
                maxLength={100}
                required
                autoFocus
              />
              {nameError && (
                <p className="text-xs text-[#E53E3E] mt-1">{nameError}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#1A1A1A]">
                  Mã dự án (Key) <span className="text-[#E53E3E] font-bold">*</span>
                </label>
                {!isKeyManuallyEdited && (
                  <span className="text-[10px] text-[#059669] flex items-center gap-1 font-medium">
                    <Sparkles className="w-3 h-3" /> Tự động sinh mã khả dụng
                  </span>
                )}
              </div>
              <input
                value={key}
                onChange={(e) => handleKeyChange(e.target.value)}
                placeholder="Ví dụ: TEST1"
                className={`${inputCls} font-mono uppercase ${
                  key.trim().length === 1
                    ? 'border-[#E53E3E] focus:border-[#E53E3E]'
                    : keyWarning
                    ? 'border-amber-400 focus:border-amber-500'
                    : ''
                }`}
                maxLength={10}
                required
              />

              {key.trim().length === 1 ? (
                <p className="text-xs text-[#E53E3E] mt-1">
                  Mã dự án phải có tối thiểu 2 ký tự (2–10 ký tự chữ hoa/số).
                </p>
              ) : keyWarning ? (
                <div className="flex items-center justify-between gap-2 mt-1.5 p-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">{keyWarning.message}</span>
                  </div>
                  {keyWarning.suggested && (
                    <button
                      type="button"
                      onClick={() => {
                        setKey(keyWarning.suggested!);
                        setKeyWarning(null);
                        setError(null);
                      }}
                      className="font-semibold text-amber-900 underline hover:text-black shrink-0"
                    >
                      Dùng {keyWarning.suggested}
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[10px] text-[#9B9B9F] mt-1">
                  Từ 2–10 ký tự chữ hoa/số. Dùng làm tiền tố mã công việc (ví dụ TEST-1).
                </p>
              )}
            </div>

            {/* Color selection */}
            <div>
              <label className="block text-xs font-medium text-[#1A1A1A] mb-1.5">
                Màu sắc nhận diện
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {PROJECT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.label}
                    onClick={() => setColor(c.value)}
                    style={{ backgroundColor: c.value }}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                      color === c.value
                        ? 'ring-2 ring-offset-2 ring-[#1A1A1A] scale-110'
                        : 'hover:scale-105 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {color === c.value && <Check className="w-3 h-3 text-white stroke-[3]" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-[#1A1A1A] mb-1.5">
                Mô tả dự án <span className="text-[10px] text-[#9B9B9F] font-normal">(tùy chọn)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả ngắn gọn về mục tiêu và phạm vi của dự án"
                rows={3}
                className={`${inputCls} resize-none`}
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-[#1A1A1A] mb-1">
                Mời thành viên ban đầu <span className="text-[10px] text-[#9B9B9F] font-normal">(tùy chọn)</span>
              </label>
              <p className="text-[11px] text-[#6B6B70] mb-2 leading-relaxed">
                Hệ thống sẽ gửi email lời mời tham gia dự án tới các địa chỉ email hợp lệ (bao gồm cả email chưa đăng ký tài khoản).
              </p>
              <div className="space-y-2">
                {memberEmails.map((email, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => updateEmail(i, e.target.value)}
                      placeholder="dongnghiep@company.com"
                      className={`${inputCls} flex-1`}
                    />
                    {memberEmails.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeEmail(i)}
                        className="text-[#9B9B9F] hover:text-[#E53E3E] transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addEmail}
                  className="flex items-center gap-1.5 text-xs text-[#6B6B70] hover:text-[#1A1A1A] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm email khác
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 min-h-[44px] border border-[#E5E5E7] text-xs sm:text-sm text-[#6B6B70] rounded-lg hover:bg-[#F7F7F8] transition-colors"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim() || key.trim().length < 2 || !!keyWarning}
                className="px-4 py-2 min-h-[44px] bg-[#E53E3E] text-white text-xs sm:text-sm font-medium rounded-lg hover:bg-[#C53030] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {saving ? 'Đang tạo…' : 'Tạo dự án'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

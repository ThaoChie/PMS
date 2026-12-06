import React, { useState } from 'react';
import type { Issue } from '../../../types';
import { ISSUE_PRIORITY_OPTIONS } from '../../../constants/enums';
import { isDueDateOverdue, getLocalTodayKey } from '../../../utils/dateUtils';
import { parseDuration } from '../../../utils/duration';
import { isIssueDone } from '../../dashboard/dashboardStats';
import UserAvatar from '../../../components/common/UserAvatar';
import PriorityTag from '../../../components/common/PriorityTag';
import { toast } from '../../../store/toastStore';
import { issueService } from '../../../services/issueService';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import { parseNumberBounds, validateNumberValue } from '../../projects/utils/customFieldValidation';
import { Paperclip, Pencil, UserMinus, Calendar, Clock, Monitor } from 'lucide-react';

interface AttributesPanelProps {
  issue: Issue;
  projectMembers?: Array<{ id: string; name: string }>;
  projectEpics?: Array<{ key: string; summary: string }>;
  canEdit?: boolean;
  canAssign?: boolean;
  onUpdateField?: (field: string, value: any) => Promise<void>;
}

export default function AttributesPanel({
  issue,
  projectMembers = [],
  projectEpics = [],
  canEdit = true,
  canAssign,
  onUpdateField,
}: AttributesPanelProps) {
  const allowAssign = canAssign ?? canEdit;
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editingCustomField, setEditingCustomField] = useState<string | null>(null);

  function AttrRow({
    label,
    required = false,
    children,
  }: {
    label: React.ReactNode;
    required?: boolean;
    children: React.ReactNode;
  }) {
    return (
      <div className="flex items-center gap-3 py-2 px-3 border-b border-[#F0F0F1] last:border-0 hover:bg-[#FAF9F8] transition-colors">
        <span
          className="text-xs text-[#9B9B9F] w-32 shrink-0 flex items-center gap-1 min-w-0"
          title={typeof label === 'string' ? label : undefined}
        >
          <span className="truncate">{label}</span>
          {required && <span className="text-[#E53E3E] font-bold shrink-0">*</span>}
        </span>
        <div className="flex-1 text-xs text-[#1A1A1A] min-w-0">{children}</div>
      </div>
    );
  }

  return (
    <div className="border border-[#E5E5E7] rounded-lg overflow-hidden bg-white shadow-sm">
      {/* Assignee */}
      <AttrRow label="Người thực hiện">
        {editingField === 'assignee' && allowAssign && onUpdateField ? (
          <select
            autoFocus
            defaultValue={issue.assignee?.id || ''}
            onChange={async (e) => {
              const val = e.target.value;
              setEditingField(null);
              await onUpdateField('assigneeId', val ? Number(val) : null);
            }}
            onBlur={() => setEditingField(null)}
            className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-1 focus:outline-none"
          >
            <option value="">-- Chưa phân công --</option>
            {projectMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            disabled={!allowAssign}
            onClick={() => allowAssign && onUpdateField && setEditingField('assignee')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              allowAssign && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={allowAssign ? 'Nhấp để thay đổi người thực hiện' : 'Chỉ PM hoặc Người thực hiện hiện tại mới có quyền phân công'}
          >
            <div className="flex items-center gap-2 min-w-0">
              {issue.assignee ? (
                <>
                  <UserAvatar initials={issue.assignee.initials} size="xs" />
                  <span className="truncate">{issue.assignee.name}</span>
                </>
              ) : (
                <div className="flex items-center gap-1.5 text-[#9B9B9F]">
                  <UserMinus className="w-3.5 h-3.5" />
                  <span className="italic">Chưa phân công</span>
                </div>
              )}
            </div>
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Reporter (informational) */}
      <AttrRow label="Người báo cáo" required={true}>
        <div className="flex items-center gap-2 py-1">
          <UserAvatar initials={issue.reporter.initials} size="xs" />
          <span className="truncate">{issue.reporter.name}</span>
        </div>
      </AttrRow>

      {/* Priority */}
      <AttrRow label="Độ ưu tiên">
        {editingField === 'priority' && canEdit && onUpdateField ? (
          <select
            autoFocus
            defaultValue={String(issue.priority || 'MEDIUM').toUpperCase()}
            onChange={async (e) => {
              const val = e.target.value;
              setEditingField(null);
              await onUpdateField('priority', val);
            }}
            onBlur={() => setEditingField(null)}
            className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-1 focus:outline-none"
          >
            {ISSUE_PRIORITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onUpdateField && setEditingField('priority')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={canEdit ? 'Nhấp để thay đổi mức ưu tiên' : undefined}
          >
            <PriorityTag priority={issue.priority} />
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Due Date */}
      <AttrRow label="Hạn chót">
        {editingField === 'dueDate' && canEdit && onUpdateField ? (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              autoFocus
              min={getLocalTodayKey()}
              defaultValue={issue.dueDate || ''}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setEditingField(null);
                }
              }}
              onBlur={async (e) => {
                setEditingField(null);
                const val = e.target.value;
                if (val && val !== (issue.dueDate || '') && val < getLocalTodayKey()) {
                  toast.error('Hạn chót phải lớn hơn hoặc bằng ngày hiện tại.');
                  return;
                }
                if (val !== (issue.dueDate || '')) {
                  await onUpdateField('dueDate', val || null);
                }
              }}
              className="text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-0.5 focus:outline-none"
            />
            {issue.dueDate && (
              <button
                type="button"
                onClick={async () => {
                  setEditingField(null);
                  await onUpdateField('dueDate', null);
                }}
                className="text-[11px] text-[#E53E3E] hover:underline px-1"
                title="Xóa hạn chót"
              >
                Xóa
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onUpdateField && setEditingField('dueDate')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={canEdit ? 'Nhấp để đặt hạn chót' : undefined}
          >
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#9B9B9F]" />
              {issue.dueDate ? (
                <span
                  className={
                    isDueDateOverdue(issue.dueDate) && !isIssueDone(issue)
                      ? 'text-[#E53E3E] font-medium'
                      : 'text-[#1A1A1A]'
                  }
                >
                  {issue.dueDate}
                </span>
              ) : (
                <span className="text-[#9B9B9F] italic">+ Thêm hạn chót</span>
              )}
            </div>
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Estimates */}
      <AttrRow label="Ước tính">
        {editingField === 'estimates' && canEdit && onUpdateField ? (
          <input
            type="text"
            autoFocus
            defaultValue={issue.estimates || ''}
            placeholder="Ví dụ: 2d 4h, 30m"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                setEditingField(null);
              }
            }}
            onBlur={async (e) => {
              setEditingField(null);
              const val = e.target.value.trim();
              if (val && !/^(?:\d+(?:[.,]\d+)?\s*(?:d(?:ays?)?|ngày|h(?:(?:ou)?rs?)?|tiếng|giờ|m(?:in(?:ute)?s?)?|phút)?\s*)+$/i.test(val)) {
                toast.error('Định dạng ước tính không hợp lệ (ví dụ: 2d 4h, 30m).');
                return;
              }
              if (val && parseDuration(val) <= 0) {
                toast.error('Thời gian ước tính phải lớn hơn 0.');
                return;
              }
              if (val !== (issue.estimates || '')) {
                await onUpdateField('estimates', val || null);
              }
            }}
            className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-0.5 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onUpdateField && setEditingField('estimates')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={canEdit ? 'Nhấp để cập nhật ước tính thời gian' : undefined}
          >
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#9B9B9F]" />
              {issue.estimates ? (
                <span>{issue.estimates}</span>
              ) : (
                <span className="text-[#9B9B9F] italic">+ Thêm ước tính</span>
              )}
            </div>
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Environment */}
      <AttrRow label="Môi trường">
        {editingField === 'environment' && canEdit && onUpdateField ? (
          <input
            type="text"
            autoFocus
            defaultValue={issue.environment || ''}
            placeholder="Ví dụ: Staging, Production"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                setEditingField(null);
              }
            }}
            onBlur={async (e) => {
              setEditingField(null);
              const val = e.target.value.trim();
              if (val !== (issue.environment || '')) {
                await onUpdateField('environment', val || null);
              }
            }}
            className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-0.5 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onUpdateField && setEditingField('environment')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={canEdit ? 'Nhấp để cập nhật môi trường' : undefined}
          >
            <div className="flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-[#9B9B9F]" />
              {issue.environment ? (
                <span className="truncate">{issue.environment}</span>
              ) : (
                <span className="text-[#9B9B9F] italic">+ Thêm môi trường</span>
              )}
            </div>
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Resolution */}
      {issue.resolution && (
        <AttrRow label="Kết quả xử lý">
          <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
            {issue.resolution}
          </span>
        </AttrRow>
      )}

      {/* Custom Fields */}
      {issue.customFields && issue.customFields.map((cf) => {
        const fieldName = cf.name || cf.fieldName || cf.fieldKey;
        const isEditing = editingCustomField === cf.fieldKey;
        const optionsList = cf.options ? cf.options.split(',').map((s) => s.trim()).filter(Boolean) : [];

        return (
          <AttrRow key={cf.fieldKey} label={fieldName} required={cf.required}>
            {isEditing && canEdit && onUpdateField ? (
              cf.type === 'DROPDOWN' || (cf.type as string) === 'SELECT' ? (
                <select
                  autoFocus
                  defaultValue={cf.value || ''}
                  onChange={async (e) => {
                    const val = e.target.value;
                    setEditingCustomField(null);
                    await onUpdateField('customFields', { [cf.fieldKey]: val });
                  }}
                  onBlur={() => setEditingCustomField(null)}
                  className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-1 focus:outline-none"
                >
                  <option value="">-- Chọn {fieldName} --</option>
                  {optionsList.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : cf.type === 'CHECKBOX' ? (
                <div className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    autoFocus
                    defaultChecked={cf.value === 'true'}
                    onChange={async (e) => {
                      const checked = e.target.checked;
                      setEditingCustomField(null);
                      await onUpdateField('customFields', { [cf.fieldKey]: String(checked) });
                    }}
                    onBlur={() => setEditingCustomField(null)}
                    className="rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0"
                  />
                  <span className="text-xs text-[#6B6B70]">{cf.value === 'true' ? 'Đã bật' : 'Chưa bật'}</span>
                </div>
              ) : (
                (() => {
                  const bounds = cf.type === 'NUMBER' ? parseNumberBounds(cf.options) : {};
                  const isIncompatibleOldValue =
                    Boolean(cf.value) &&
                    ((cf.type === 'NUMBER' && Number.isNaN(Number(cf.value))) ||
                      (cf.type === 'DATE' && !/^\d{4}-\d{2}-\d{2}$/.test(String(cf.value))));

                  const trySaveCustomValue = async (val: string) => {
                    if (cf.type === 'NUMBER') {
                      const numErr = validateNumberValue(fieldName, val, cf.options);
                      if (numErr) {
                        toast.error(numErr);
                        return;
                      }
                    }
                    await onUpdateField('customFields', { [cf.fieldKey]: val });
                  };

                  return (
                    <div className="space-y-1">
                      <input
                        type={cf.type === 'NUMBER' ? 'number' : cf.type === 'DATE' ? 'date' : 'text'}
                        min={bounds.min}
                        max={bounds.max}
                        autoFocus
                        defaultValue={isIncompatibleOldValue ? '' : (cf.value || '')}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter') {
                            const val = (e.target as HTMLInputElement).value;
                            setEditingCustomField(null);
                            await trySaveCustomValue(val);
                          } else if (e.key === 'Escape') {
                            setEditingCustomField(null);
                          }
                        }}
                        onBlur={async (e) => {
                          const val = e.target.value;
                          setEditingCustomField(null);
                          if (val !== (cf.value || '') && (!isIncompatibleOldValue || val !== '')) {
                            await trySaveCustomValue(val);
                          }
                        }}
                        placeholder={`Nhập ${fieldName}...`}
                        className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-1 focus:outline-none"
                      />
                      {isIncompatibleOldValue && (
                        <p className="text-[10px] text-amber-700">
                          Giá trị cũ "{cf.value}" không khớp kiểu dữ liệu mới, vui lòng nhập lại.
                        </p>
                      )}
                    </div>
                  );
                })()
              )
            ) : (
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  if (canEdit && onUpdateField) {
                    setEditingCustomField(cf.fieldKey);
                  }
                }}
                className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
                  canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                }`}
                title={canEdit ? `Nhấp để sửa ${fieldName}` : undefined}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                  {cf.value ? (
                    cf.type === 'CHECKBOX' ? (
                      <span className={`text-xs font-medium ${cf.value === 'true' ? 'text-emerald-600' : 'text-[#9B9B9F]'}`}>
                        {cf.value === 'true' ? '✓ Có' : '✗ Không'}
                      </span>
                    ) : (
                      <span className="truncate">{cf.value}</span>
                    )
                  ) : (
                    <span className="text-[#9B9B9F] italic truncate">+ Thêm {fieldName}</span>
                  )}
                </div>
                {canEdit && onUpdateField && (
                  <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
                )}
              </button>
            )}
          </AttrRow>
        );
      })}

      {/* Labels */}
      <AttrRow label="Nhãn">
        {editingField === 'labels' && canEdit && onUpdateField ? (
          <input
            type="text"
            autoFocus
            defaultValue={(issue.labels || []).join(', ')}
            placeholder="frontend, urgent (cách nhau bằng dấu phẩy)"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                setEditingField(null);
              }
            }}
            onBlur={async (e) => {
              setEditingField(null);
              const parsed = Array.from(
                new Set(
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              );
              const prev = (issue.labels || []).join(',');
              if (parsed.join(',') !== prev) {
                await onUpdateField('labels', parsed);
              }
            }}
            className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-0.5 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && onUpdateField && setEditingField('labels')}
            className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
              canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
            }`}
            title={canEdit ? 'Nhấp để thêm hoặc sửa nhãn' : undefined}
          >
            <div className="flex flex-wrap gap-1 min-w-0">
              {issue.labels && issue.labels.length > 0 ? (
                issue.labels.map((l) => (
                  <span
                    key={l}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-[#F7F7F8] border border-[#E5E5E7] text-[#6B6B70]"
                  >
                    {l}
                  </span>
                ))
              ) : (
                <span className="text-[#9B9B9F] italic">+ Thêm nhãn</span>
              )}
            </div>
            {canEdit && onUpdateField && (
              <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
            )}
          </button>
        )}
      </AttrRow>

      {/* Epic Link */}
      {String(issue.type || '').toUpperCase() !== 'EPIC' &&
        String(issue.type || '').toUpperCase() !== 'SUB_TASK' && (
          <AttrRow label="Liên kết Epic">
            {editingField === 'epicLink' && canEdit && onUpdateField ? (
              <select
                autoFocus
                defaultValue={issue.epicLink || ''}
                onChange={async (e) => {
                  const val = e.target.value;
                  setEditingField(null);
                  if (val !== (issue.epicLink || '')) {
                    await onUpdateField('epicLink', val || null);
                  }
                }}
                onBlur={() => setEditingField(null)}
                className="w-full text-xs text-[#1A1A1A] bg-white border border-[#1A1A1A] rounded px-2 py-1 focus:outline-none"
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
            ) : (
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => canEdit && onUpdateField && setEditingField('epicLink')}
                className={`flex items-center justify-between w-full text-left py-1 px-1.5 -mx-1.5 rounded transition-colors group ${
                  canEdit && onUpdateField ? 'hover:bg-[#F0F0F1] cursor-pointer' : 'cursor-default'
                }`}
                title={canEdit ? 'Nhấp để chọn hoặc gỡ Epic' : undefined}
              >
                {issue.epicLink ? (
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-700 font-medium">
                    {issue.epicLink}
                  </span>
                ) : (
                  <span className="text-[#9B9B9F] italic">+ Liên kết Epic</span>
                )}
                {canEdit && onUpdateField && (
                  <Pencil className="w-3 h-3 text-[#9B9B9F] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-1" />
                )}
              </button>
            )}
          </AttrRow>
        )}

      {/* Attachments */}
      {issue.attachments && issue.attachments.length > 0 && (
        <AttrRow label="Tệp đính kèm">
          <div className="space-y-1 py-1">
            {issue.attachments.map((a, idx) => {
              // Backend tra ve object AttachmentResponse, khong phai chuoi.
              // Render thang object se lam React vo trang ("Objects are not valid as a React child").
              const isText = typeof a === 'string';
              const name = isText ? a : a?.fileName || a?.fileUrl || 'Tệp đính kèm';
              const href = isText ? undefined : a?.fileUrl;
              const key = isText ? `${a}-${idx}` : String(a?.id ?? a?.fileUrl ?? idx);

              const content = (
                <>
                  <Paperclip className="w-3 h-3 shrink-0" />
                  <span className="text-[11px] truncate">{name}</span>
                </>
              );

              const resolvedHref = href ? resolveMediaUrl(href) : undefined;
              return resolvedHref ? (
                <a
                  key={key}
                  href={resolvedHref}
                  onClick={async (e) => {
                    e.preventDefault();
                    try {
                      const blob = await issueService.downloadAttachmentBlob(resolvedHref);
                      const blobUrl = URL.createObjectURL(blob);
                      const link = document.createElement('a');
                      link.href = blobUrl;
                      link.download = name;
                      document.body.appendChild(link);
                      link.click();
                      link.remove();
                      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
                    } catch (err: any) {
                      toast.error(err?.message || 'Không thể tải tệp đính kèm');
                    }
                  }}
                  title={name}
                  className="flex items-center gap-1.5 text-[#6B6B70] hover:text-[#1A1A1A] hover:underline cursor-pointer"
                >
                  {content}
                </a>
              ) : (
                <div
                  key={key}
                  title={name}
                  className="flex items-center gap-1.5 text-[#6B6B70]"
                >
                  {content}
                </div>
              );
            })}
          </div>
        </AttrRow>
      )}
    </div>
  );
}

import React from 'react';
import { Bookmark, X } from 'lucide-react';
import { ISSUE_TYPE_OPTIONS, PRIORITY_OPTIONS } from '../../../constants/enums';
import { MESSAGES } from '../../../constants/messages';
import {
  getCreatedDateRangeError,
  getUpdatedDateRangeError,
} from '../../../utils/dateUtils';
import {
  EMPTY_CRITERIA,
  type AdvancedSearchCriteria,
} from '../utils/advancedSearchCriteria';

export { EMPTY_CRITERIA, type AdvancedSearchCriteria };

interface AdvancedSearchPanelProps {
  criteria: AdvancedSearchCriteria;
  onChange: (patch: Partial<AdvancedSearchCriteria>) => void;
  /** Dự án mà người dùng có quyền truy cập (UC011) */
  projects?: Array<{ id: string; key?: string; name: string }>;
  /** Trạng thái lấy từ Workflow của dự án hiện tại / các dự án đã chọn */
  statuses: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string }>;
  /** Nhãn có sẵn trong dự án */
  labels?: string[];
  hasFilters: boolean;
  onClearFilters: () => void;
  onSaveFilter?: () => void;
  onClose?: () => void;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const LABEL_CLASS =
  'block text-[10px] font-medium text-[#9B9B9F] uppercase tracking-wider mb-2';
const INPUT_CLASS =
  'w-full px-2.5 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] placeholder:text-[#9B9B9F] focus:outline-none focus:border-[#1A1A1A] bg-white transition-colors';

interface CheckboxFilterSectionProps {
  title: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  selected: string[];
  emptyText?: string;
  maxHeightClass?: string;
  onToggle: (value: string) => void;
}

function CheckboxFilterSection({
  title,
  options,
  selected,
  emptyText,
  maxHeightClass = '',
  onToggle,
}: CheckboxFilterSectionProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-[10px] font-medium text-[#9B9B9F] uppercase tracking-wider">
          {title}
        </label>
        {selected.length > 0 && (
          <span className="text-[10px] text-[#E53E3E] font-medium">{selected.length}</span>
        )}
      </div>
      {options.length === 0 ? (
        <p className="text-[10px] text-[#9B9B9F]">{emptyText || 'Không có tùy chọn nào'}</p>
      ) : (
        <div className={`space-y-1 ${maxHeightClass ? `${maxHeightClass} overflow-y-auto pr-1` : ''}`}>
          {options.map((opt) => (
            <label
              key={opt.value}
              className="flex items-center gap-2 text-xs text-[#1A1A1A] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={selected.includes(opt.value)}
                onChange={() => onToggle(opt.value)}
                className="rounded border-[#E5E5E7] shrink-0"
              />
              <span className="truncate" title={opt.label}>
                {opt.label}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

interface DateRangeFilterSectionProps {
  title: string;
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  fromValue: string;
  toValue: string;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}

function DateRangeFilterSection({
  title,
  fromId,
  toId,
  fromLabel,
  toLabel,
  fromValue,
  toValue,
  error,
  onFromChange,
  onToChange,
}: DateRangeFilterSectionProps) {
  const inputCls = error
    ? `${INPUT_CLASS} border-[#E53E3E] focus:border-[#E53E3E]`
    : INPUT_CLASS;

  return (
    <div>
      <label className={LABEL_CLASS}>{title}</label>
      <div className="space-y-2">
        <div>
          <label
            htmlFor={fromId}
            className="block text-[11px] font-medium text-[#6B6B70] mb-1"
          >
            {fromLabel}
          </label>
          <input
            id={fromId}
            aria-label={fromLabel}
            type="date"
            value={fromValue}
            max={toValue || undefined}
            onChange={(e) => onFromChange(e.target.value)}
            aria-invalid={Boolean(error)}
            className={inputCls}
          />
        </div>
        <div>
          <label
            htmlFor={toId}
            className="block text-[11px] font-medium text-[#6B6B70] mb-1"
          >
            {toLabel}
          </label>
          <input
            id={toId}
            aria-label={toLabel}
            type="date"
            value={toValue}
            min={fromValue || undefined}
            onChange={(e) => onToChange(e.target.value)}
            aria-invalid={Boolean(error)}
            className={inputCls}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[11px] text-[#E53E3E] leading-snug">
          {error}
        </p>
      )}
    </div>
  );
}

export default function AdvancedSearchPanel({
  criteria,
  onChange,
  projects = [],
  statuses,
  members,
  labels = [],
  hasFilters,
  onClearFilters,
  onSaveFilter,
  onClose,
}: AdvancedSearchPanelProps) {
  const createdDateError = getCreatedDateRangeError(criteria.fromDate, criteria.toDate);
  const updatedDateError = getUpdatedDateRangeError(
    criteria.updatedFromDate,
    criteria.updatedToDate,
  );
  const combinedDateError = createdDateError || updatedDateError;

  const projectOptions = projects.map((p) => ({
    value: String(p.id),
    label: p.key ? `${p.key} - ${p.name}` : p.name,
  }));
  const statusOptions = statuses.map((s) => ({
    value: String(s.id),
    label: s.name,
  }));
  const memberOptions = members.map((m) => ({
    value: String(m.id),
    label: m.name,
  }));
  // Bao gồm cả nhãn đang được chọn (từ URL/bộ lọc đã lưu) dù chưa có trong danh sách tải về
  const mergedLabelNames = Array.from(new Set([...labels, ...criteria.labels])).sort((a, b) =>
    a.localeCompare(b, 'vi'),
  );
  const labelOptions = mergedLabelNames.map((lbl) => ({
    value: lbl,
    label: lbl,
  }));

  return (
    <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white border-r border-[#E5E5E7] flex flex-col overflow-y-auto shadow-2xl md:shadow-none md:static md:w-64 md:z-auto shrink-0">
      <div className="px-4 py-3 border-b border-[#E5E5E7] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#1A1A1A]">{MESSAGES.SEARCH.PANEL_TITLE}</span>
        <div className="flex items-center gap-2">
          {hasFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="text-[10px] text-[#E53E3E] hover:text-[#C53030]"
            >
              {MESSAGES.SEARCH.CLEAR_ALL}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] md:hidden"
              aria-label="Đóng bộ lọc"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-5 flex-1">
        {/* Từ khóa */}
        <div>
          <label className={LABEL_CLASS}>{MESSAGES.SEARCH.KEYWORD_LABEL}</label>
          <input
            value={criteria.keyword}
            onChange={(e) => onChange({ keyword: e.target.value })}
            placeholder={MESSAGES.SEARCH.KEYWORD_PLACEHOLDER}
            className={INPUT_CLASS}
          />
        </div>

        {/* Dự án (chọn nhiều trong phạm vi quyền) */}
        <CheckboxFilterSection
          title="Dự án"
          options={projectOptions}
          selected={criteria.projectIds}
          emptyText="Chưa có dự án khả dụng"
          maxHeightClass="max-h-36"
          onToggle={(val) => onChange({ projectIds: toggle(criteria.projectIds, val) })}
        />

        {/* Loại công việc (chọn nhiều) */}
        <CheckboxFilterSection
          title={MESSAGES.SEARCH.TYPE_LABEL}
          options={ISSUE_TYPE_OPTIONS}
          selected={criteria.types}
          onToggle={(val) => onChange({ types: toggle(criteria.types, val) })}
        />

        {/* Trạng thái — lấy từ workflow của dự án */}
        <CheckboxFilterSection
          title={MESSAGES.SEARCH.STATUS_LABEL}
          options={statusOptions}
          selected={criteria.statusIds}
          emptyText="Chưa tải được trạng thái của dự án"
          maxHeightClass="max-h-36"
          onToggle={(val) => onChange({ statusIds: toggle(criteria.statusIds, val) })}
        />

        {/* Độ ưu tiên (chọn nhiều) */}
        <CheckboxFilterSection
          title={MESSAGES.SEARCH.PRIORITY_LABEL}
          options={PRIORITY_OPTIONS}
          selected={criteria.priorities}
          onToggle={(val) => onChange({ priorities: toggle(criteria.priorities, val) })}
        />

        {/* Nhãn (Label - chọn nhiều) */}
        <CheckboxFilterSection
          title="Nhãn (Label)"
          options={labelOptions}
          selected={criteria.labels}
          emptyText="Dự án chưa có nhãn nào"
          maxHeightClass="max-h-36"
          onToggle={(val) => onChange({ labels: toggle(criteria.labels, val) })}
        />

        {/* Người thực hiện (chọn nhiều) */}
        <CheckboxFilterSection
          title={MESSAGES.SEARCH.ASSIGNEE_LABEL}
          options={memberOptions}
          selected={criteria.assigneeIds}
          emptyText="Chưa có thành viên nào"
          maxHeightClass="max-h-36"
          onToggle={(val) => onChange({ assigneeIds: toggle(criteria.assigneeIds, val) })}
        />

        {/* Người báo cáo (chọn nhiều) */}
        <CheckboxFilterSection
          title="Người báo cáo"
          options={memberOptions}
          selected={criteria.reporterIds}
          emptyText="Chưa có thành viên nào"
          maxHeightClass="max-h-36"
          onToggle={(val) => onChange({ reporterIds: toggle(criteria.reporterIds, val) })}
        />

        {/* Khoảng ngày tạo */}
        <DateRangeFilterSection
          title="Ngày tạo"
          fromId="filter-created-from"
          toId="filter-created-to"
          fromLabel="Từ ngày"
          toLabel="Đến ngày"
          fromValue={criteria.fromDate}
          toValue={criteria.toDate}
          error={createdDateError}
          onFromChange={(val) => onChange({ fromDate: val })}
          onToChange={(val) => onChange({ toDate: val })}
        />

        {/* Khoảng ngày cập nhật */}
        <DateRangeFilterSection
          title="Ngày cập nhật"
          fromId="filter-updated-from"
          toId="filter-updated-to"
          fromLabel="Cập nhật từ ngày"
          toLabel="Cập nhật đến ngày"
          fromValue={criteria.updatedFromDate}
          toValue={criteria.updatedToDate}
          error={updatedDateError}
          onFromChange={(val) => onChange({ updatedFromDate: val })}
          onToChange={(val) => onChange({ updatedToDate: val })}
        />
      </div>

      {onSaveFilter && (
        <div className="p-4 border-t border-[#E5E5E7]">
          <button
            type="button"
            disabled={!hasFilters || Boolean(combinedDateError)}
            onClick={onSaveFilter}
            title={combinedDateError || undefined}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1A1A1A] text-white text-xs font-medium rounded-lg hover:bg-black transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Bookmark className="w-3.5 h-3.5" /> Lưu bộ lọc này
          </button>
        </div>
      )}
    </aside>
  );
}

import React from 'react';
import type { CustomField } from '../../../types';
import { parseNumberBounds, validateNumberValue } from '../../projects/utils/customFieldValidation';

interface CustomFieldsFormSectionProps {
  fields: CustomField[];
  values: Record<string, string>;
  onChange: (fieldKey: string, value: string) => void;
  title?: string;
  compact?: boolean;
}

export default function CustomFieldsFormSection({
  fields,
  values,
  onChange,
  title,
  compact = false,
}: CustomFieldsFormSectionProps) {
  if (!fields || fields.length === 0) return null;

  const inputCls = compact
    ? 'w-full h-8 px-2.5 bg-white border border-[#E5E5E7] rounded-md text-xs text-[#1A1A1A] placeholder:text-[#9B9B9F] focus:outline-none focus:border-[#1A1A1A]'
    : 'w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]';

  return (
    <div className={compact ? 'space-y-2 pt-1' : 'pt-2 border-t border-[#F0F0F1] space-y-3'}>
      {title && (
        <p className="text-[11px] font-semibold text-[#6B6B70] uppercase tracking-wider">
          {title}
        </p>
      )}
      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
        {fields.map((cf) => {
          const val = values[cf.fieldKey] ?? '';
          const options = cf.options
            ? cf.options.split(',').map((o) => o.trim()).filter(Boolean)
            : [];

          return (
            <div key={cf.fieldKey}>
              <label className="block text-[11px] font-medium text-[#1A1A1A] mb-1">
                {cf.name}
                {cf.required && <span className="text-[#E53E3E] font-bold ml-0.5">*</span>}
              </label>

              {cf.type === 'DROPDOWN' || (cf.type as string) === 'SELECT' ? (
                <select
                  value={val}
                  onChange={(e) => onChange(cf.fieldKey, e.target.value)}
                  className={inputCls}
                >
                  <option value="">-- Chọn {cf.name} --</option>
                  {options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : cf.type === 'CHECKBOX' ? (
                <label className="flex items-center gap-2 text-xs text-[#1A1A1A] cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={val === 'true'}
                    onChange={(e) => onChange(cf.fieldKey, String(e.target.checked))}
                    className="rounded border-[#E5E5E7] text-[#1A1A1A] focus:ring-0"
                  />
                  <span>Có / Đã xác nhận</span>
                </label>
              ) : (
                (() => {
                  const bounds = cf.type === 'NUMBER' ? parseNumberBounds(cf.options) : {};
                  const numErr = cf.type === 'NUMBER' ? validateNumberValue(cf.name, val, cf.options) : null;
                  return (
                    <div>
                      <input
                        type={cf.type === 'NUMBER' ? 'number' : cf.type === 'DATE' ? 'date' : 'text'}
                        min={bounds.min}
                        max={bounds.max}
                        value={val}
                        onChange={(e) => onChange(cf.fieldKey, e.target.value)}
                        placeholder={`Nhập ${cf.name.toLowerCase()}...`}
                        className={inputCls}
                      />
                      {numErr && <p className="text-[10px] text-[#E53E3E] mt-0.5">{numErr}</p>}
                    </div>
                  );
                })()
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

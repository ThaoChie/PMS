import type { CustomFieldType } from '../../../types';

export interface CustomFieldFormInput {
  name: string;
  fieldKey: string;
  type: CustomFieldType;
  required: boolean;
  options: string;
  defaultValue: string;
  description: string;
  minVal: string;
  maxVal: string;
}

export const CUSTOM_FIELD_MAX_NAME_LENGTH = 100;
export const CUSTOM_FIELD_MAX_KEY_LENGTH = 50;
export const CUSTOM_FIELD_MAX_DESC_LENGTH = 255;

export function generateAutoFieldKey(name: string): string {
  const slug = name
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!slug) return '';
  const padded = slug.length === 1 ? `${slug}_field` : slug;
  return padded.slice(0, CUSTOM_FIELD_MAX_KEY_LENGTH);
}

export function parseDropdownOptions(raw: string): string[] {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseNumberBounds(options?: string): { min?: number; max?: number } {
  if (!options) return {};
  const result: { min?: number; max?: number } = {};
  for (const part of String(options).split(/[,;]/)) {
    const [k, v] = part.split(/[=:]/).map((s) => s.trim());
    if (!k || v === undefined || v === '') continue;
    const num = Number(v);
    if (!Number.isFinite(num)) continue;
    if (k.toLowerCase() === 'min') result.min = num;
    if (k.toLowerCase() === 'max') result.max = num;
  }
  return result;
}

export function validateNumberValue(
  fieldName: string,
  rawValue: string,
  options?: string,
): string | null {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return `Trường "${fieldName}" phải là giá trị số hợp lệ.`;
  }
  const { min, max } = parseNumberBounds(options);
  if (min !== undefined && num < min) {
    return `Giá trị của trường "${fieldName}" không được nhỏ hơn ${min}.`;
  }
  if (max !== undefined && num > max) {
    return `Giá trị của trường "${fieldName}" không được lớn hơn ${max}.`;
  }
  return null;
}

export function validateCustomFieldForm(
  form: CustomFieldFormInput,
  isCreate: boolean,
): string | null {
  const trimmedName = form.name.trim();
  if (!trimmedName) {
    return 'Vui lòng nhập tên trường';
  }
  if (trimmedName.length > CUSTOM_FIELD_MAX_NAME_LENGTH) {
    return `Tên trường không được vượt quá ${CUSTOM_FIELD_MAX_NAME_LENGTH} ký tự`;
  }

  if (isCreate) {
    const key = form.fieldKey.trim();
    if (!/^[a-z0-9_]{2,50}$/.test(key)) {
      return 'Mã trường (Field Key) phải từ 2–50 ký tự, chỉ gồm chữ thường, số và dấu gạch dưới';
    }
  }

  if (form.description.trim().length > CUSTOM_FIELD_MAX_DESC_LENGTH) {
    return `Mô tả không được vượt quá ${CUSTOM_FIELD_MAX_DESC_LENGTH} ký tự`;
  }

  let dropdownOptions: string[] = [];
  if (form.type === 'DROPDOWN') {
    dropdownOptions = parseDropdownOptions(form.options);
    if (dropdownOptions.length === 0) {
      return 'Trường danh sách chọn (Dropdown) phải có ít nhất 1 lựa chọn hợp lệ';
    }
    const seen = new Set<string>();
    for (const opt of dropdownOptions) {
      const lower = opt.toLowerCase();
      if (seen.has(lower)) {
        return `Danh sách lựa chọn không được chứa giá trị trùng lặp: "${opt}"`;
      }
      seen.add(lower);
    }
  }

  let minNum: number | null = null;
  let maxNum: number | null = null;
  if (form.type === 'NUMBER') {
    if (form.minVal.trim() !== '') {
      minNum = Number(form.minVal.trim());
      if (!Number.isFinite(minNum)) {
        return 'Giá trị tối thiểu (Min) phải là số hợp lệ';
      }
    }
    if (form.maxVal.trim() !== '') {
      maxNum = Number(form.maxVal.trim());
      if (!Number.isFinite(maxNum)) {
        return 'Giá trị tối đa (Max) phải là số hợp lệ';
      }
    }
    if (minNum !== null && maxNum !== null && minNum > maxNum) {
      return 'Giá trị tối thiểu (Min) không được lớn hơn giá trị tối đa (Max)';
    }
  }

  const trimmedDefault = form.defaultValue.trim();
  if (trimmedDefault !== '') {
    if (form.type === 'DROPDOWN') {
      if (!dropdownOptions.includes(trimmedDefault)) {
        return `Giá trị mặc định "${trimmedDefault}" phải nằm trong danh sách các lựa chọn`;
      }
    } else if (form.type === 'NUMBER') {
      const defNum = Number(trimmedDefault);
      if (!Number.isFinite(defNum)) {
        return 'Giá trị mặc định của trường Số phải là giá trị số hợp lệ';
      }
      if (minNum !== null && defNum < minNum) {
        return `Giá trị mặc định không được nhỏ hơn giá trị tối thiểu (${minNum})`;
      }
      if (maxNum !== null && defNum > maxNum) {
        return `Giá trị mặc định không được lớn hơn giá trị tối đa (${maxNum})`;
      }
    } else if (form.type === 'DATE') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDefault) || Number.isNaN(Date.parse(trimmedDefault))) {
        return 'Giá trị mặc định của trường Ngày tháng phải có định dạng hợp lệ (YYYY-MM-DD)';
      }
    } else if (form.type === 'CHECKBOX') {
      if (trimmedDefault !== 'true' && trimmedDefault !== 'false') {
        return 'Giá trị mặc định của trường Hộp kiểm phải là Có hoặc Không';
      }
      if (form.required && trimmedDefault === 'false') {
        return 'Trường Hộp kiểm bắt buộc không thể có giá trị mặc định là Không (false)';
      }
    }
  }

  return null;
}

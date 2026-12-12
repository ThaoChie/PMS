import type { CustomField } from '../../../types';
import { validateNumberValue } from '../../projects/utils/customFieldValidation';

export interface CreateIssueFormFields {
  projectId: string | number;
  type: string;
  summary: string;
  assigneeId: string | number;
  dueDate: string;
}

function isCustomFieldValueFilled(cf: CustomField, rawValue?: string): boolean {
  if (cf.type === 'CHECKBOX') {
    return rawValue === 'true';
  }
  return Boolean(rawValue && rawValue.trim());
}

/**
 * Returns the Vietnamese validation message for the first missing required field,
 * or null if all required fields are filled.
 */
export function getMissingCreateIssueFieldError(
  form: CreateIssueFormFields,
  customFields: CustomField[],
  customFieldValues: Record<string, string>,
): string | null {
  if (!String(form.projectId ?? '').trim()) {
    return 'Vui lòng chọn dự án.';
  }
  if (!String(form.type ?? '').trim()) {
    return 'Vui lòng chọn loại công việc.';
  }
  if (!form.summary || !form.summary.trim()) {
    return 'Vui lòng nhập tên công việc.';
  }
  if (!String(form.assigneeId ?? '').trim()) {
    return 'Vui lòng chọn người thực hiện.';
  }
  if (!form.dueDate || !form.dueDate.trim()) {
    return 'Vui lòng chọn hạn chót.';
  }

  for (const cf of customFields) {
    const rawVal = customFieldValues[cf.fieldKey];
    if (cf.required && !isCustomFieldValueFilled(cf, rawVal)) {
      return `Trường "${cf.name}" là bắt buộc.`;
    }
    if (cf.type === 'NUMBER' && rawVal && rawVal.trim()) {
      const numErr = validateNumberValue(cf.name, rawVal, cf.options);
      if (numErr) return numErr;
    }
  }

  return null;
}

export function isCreateIssueFormValid(
  form: CreateIssueFormFields,
  customFields: CustomField[],
  customFieldValues: Record<string, string>,
): boolean {
  return getMissingCreateIssueFieldError(form, customFields, customFieldValues) === null;
}

export interface QuickSubtaskFormFields {
  summary: string;
  assigneeId: string | number;
  dueDate: string;
}

/**
 * Returns the Vietnamese validation message for the first missing required field
 * in quick sub-task creation, or null if all required fields are filled.
 */
export function getMissingQuickSubtaskFieldError(
  form: QuickSubtaskFormFields,
  customFields: CustomField[] = [],
  customFieldValues: Record<string, string> = {},
): string | null {
  if (!form.summary || !form.summary.trim()) {
    return 'Vui lòng nhập tiêu đề công việc con.';
  }
  if (!String(form.assigneeId ?? '').trim()) {
    return 'Vui lòng chọn người thực hiện.';
  }
  if (!form.dueDate || !form.dueDate.trim()) {
    return 'Vui lòng chọn hạn chót.';
  }
  for (const cf of customFields) {
    const rawVal = customFieldValues[cf.fieldKey];
    if (cf.required && !isCustomFieldValueFilled(cf, rawVal)) {
      return `Trường "${cf.name}" là bắt buộc.`;
    }
    if (cf.type === 'NUMBER' && rawVal && rawVal.trim()) {
      const numErr = validateNumberValue(cf.name, rawVal, cf.options);
      if (numErr) return numErr;
    }
  }
  return null;
}

export function isQuickSubtaskFormValid(
  form: QuickSubtaskFormFields,
  customFields: CustomField[] = [],
  customFieldValues: Record<string, string> = {},
): boolean {
  return getMissingQuickSubtaskFieldError(form, customFields, customFieldValues) === null;
}

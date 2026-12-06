import React, { useState, useEffect, useCallback } from 'react';
import { PROJECT_CHANGED_EVENT, type IssueEventDetail } from '../../../utils/issueEvents';
import {
  Plus,
  Pencil,
  Trash2,
  Sliders,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
  Type,
  Hash,
  Calendar,
  ListFilter,
  CheckSquare,
  Lock,
} from 'lucide-react';
import { useProjectStore } from '../../../store/projectStore';
import { customFieldService } from '../../../services/customFieldService';
import ConfirmModal from '../../../components/common/ConfirmModal';
import type { CustomField, CustomFieldType, Role } from '../../../types';
import {
  CUSTOM_FIELD_MAX_DESC_LENGTH,
  CUSTOM_FIELD_MAX_KEY_LENGTH,
  CUSTOM_FIELD_MAX_NAME_LENGTH,
  generateAutoFieldKey,
  parseDropdownOptions,
  parseNumberBounds,
  validateCustomFieldForm,
} from '../utils/customFieldValidation';

interface CustomFieldsSettingsProps {
  role?: Role;
}

export default function CustomFieldsSettings({ role = 'pm' }: CustomFieldsSettingsProps) {
  const { currentProject } = useProjectStore();
  const isProjectClosed = Boolean(
    currentProject?.status === 'Closed' || (currentProject as any)?.status === 'CLOSED',
  );
  const canEdit =
    !isProjectClosed &&
    (role === 'admin' || role === 'pm' || Boolean(currentProject?.allowMemberManageCustomFields));

  const [fields, setFields] = useState<CustomField[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<number | null>(null);
  const [originalEditType, setOriginalEditType] = useState<CustomFieldType | null>(null);
  const [pendingDeleteField, setPendingDeleteField] = useState<CustomField | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [formData, setFormData] = useState<{
    name: string;
    fieldKey: string;
    type: CustomFieldType;
    required: boolean;
    options: string;
    defaultValue: string;
    description: string;
    minVal: string;
    maxVal: string;
  }>({
    name: '',
    fieldKey: '',
    type: 'DROPDOWN',
    required: false,
    options: '',
    defaultValue: '',
    description: '',
    minVal: '',
    maxVal: '',
  });

  const loadFields = useCallback(async () => {
    if (!currentProject) return;
    setLoading(true);
    setError(null);
    try {
      const res = await customFieldService.getCustomFields(currentProject.id);
      setFields(res?.data || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể tải danh sách trường tùy chỉnh');
    } finally {
      setLoading(false);
    }
  }, [currentProject]);

  useEffect(() => {
    loadFields();
  }, [loadFields]);

  useEffect(() => {
    const handleProjectChanged = (e: Event) => {
      const detail = (e as CustomEvent<IssueEventDetail>).detail || {};
      if (detail.projectId && currentProject?.id && detail.projectId !== currentProject.id) return;
      loadFields();
    };
    window.addEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
    return () => window.removeEventListener(PROJECT_CHANGED_EVENT, handleProjectChanged);
  }, [loadFields, currentProject?.id]);

  function showSuccess(msg: string) {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  }

  function closeModal() {
    setIsModalOpen(false);
    setModalError(null);
    setOriginalEditType(null);
  }

  function openCreateModal() {
    if (!canEdit) return;
    setEditingFieldId(null);
    setOriginalEditType(null);
    setFormData({
      name: '',
      fieldKey: '',
      type: 'DROPDOWN',
      required: false,
      options: '',
      defaultValue: '',
      description: '',
      minVal: '',
      maxVal: '',
    });
    setModalError(null);
    setIsModalOpen(true);
  }

  function openEditModal(field: CustomField) {
    if (!canEdit) return;
    const normalizedType: CustomFieldType =
      (field.type as string)?.toUpperCase() === 'SELECT' ? 'DROPDOWN' : field.type;
    setEditingFieldId(field.id);
    setOriginalEditType(normalizedType);
    let minVal = '';
    let maxVal = '';
    if (normalizedType === 'NUMBER' && field.options) {
      const bounds = parseNumberBounds(field.options);
      if (bounds.min !== undefined) minVal = String(bounds.min);
      if (bounds.max !== undefined) maxVal = String(bounds.max);
    }
    setFormData({
      name: field.name,
      fieldKey: field.fieldKey,
      type: normalizedType,
      required: field.required,
      options: field.options || '',
      defaultValue: field.defaultValue || '',
      description: field.description || '',
      minVal,
      maxVal,
    });
    setModalError(null);
    setIsModalOpen(true);
  }

  function handleNameChange(name: string) {
    setFormData((prev) => {
      if (editingFieldId === null) {
        return { ...prev, name, fieldKey: generateAutoFieldKey(name) };
      }
      return { ...prev, name };
    });
  }

  function handleTypeChange(nextType: CustomFieldType) {
    setModalError(null);
    setFormData((prev) => {
      if (prev.type === nextType) return prev;
      return {
        ...prev,
        type: nextType,
        options: '',
        minVal: '',
        maxVal: '',
        defaultValue: '',
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!currentProject || !canEdit) return;

    const validationErr = validateCustomFieldForm(formData, editingFieldId === null);
    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    let finalOptions = '';
    if (formData.type === 'NUMBER') {
      const opts: string[] = [];
      if (formData.minVal.trim()) opts.push(`min=${formData.minVal.trim()}`);
      if (formData.maxVal.trim()) opts.push(`max=${formData.maxVal.trim()}`);
      finalOptions = opts.join(',');
    } else if (formData.type === 'DROPDOWN') {
      finalOptions = parseDropdownOptions(formData.options).join(', ');
    }

    setSaving(true);
    setModalError(null);
    try {
      if (editingFieldId !== null) {
        await customFieldService.updateCustomField(currentProject.id, editingFieldId, {
          name: formData.name.trim(),
          type: formData.type,
          required: formData.required,
          options: finalOptions || undefined,
          defaultValue: formData.defaultValue.trim() || undefined,
          description: formData.description.trim() || undefined,
        });
        showSuccess(`Đã cập nhật trường "${formData.name}" thành công!`);
      } else {
        await customFieldService.createCustomField(currentProject.id, {
          name: formData.name.trim(),
          fieldKey: formData.fieldKey.trim() || undefined,
          type: formData.type,
          required: formData.required,
          options: finalOptions || undefined,
          defaultValue: formData.defaultValue.trim() || undefined,
          description: formData.description.trim() || undefined,
        });
        showSuccess(`Đã thêm trường "${formData.name}" thành công!`);
      }

      closeModal();
      await loadFields();
    } catch (err: any) {
      setModalError(err?.response?.data?.message || err?.message || 'Không thể lưu trường tùy chỉnh');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(field: CustomField) {
    if (!currentProject || !canEdit) return;
    setPendingDeleteField(field);
  }

  async function confirmDeleteField() {
    if (!currentProject || !pendingDeleteField) return;
    setDeleting(true);
    setError(null);
    try {
      await customFieldService.deleteCustomField(currentProject.id, pendingDeleteField.id);
      showSuccess(`Đã xoá trường "${pendingDeleteField.name}" thành công!`);
      setPendingDeleteField(null);
      await loadFields();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể xoá trường');
    } finally {
      setDeleting(false);
    }
  }

  function getTypeIcon(type: CustomFieldType) {
    switch (type) {
      case 'TEXT':
        return <Type className="w-3.5 h-3.5 text-blue-500" />;
      case 'NUMBER':
        return <Hash className="w-3.5 h-3.5 text-purple-500" />;
      case 'DATE':
        return <Calendar className="w-3.5 h-3.5 text-emerald-500" />;
      case 'DROPDOWN':
      case 'SELECT' as CustomFieldType:
        return <ListFilter className="w-3.5 h-3.5 text-amber-500" />;
      case 'CHECKBOX':
        return <CheckSquare className="w-3.5 h-3.5 text-rose-500" />;
      default:
        return <Sliders className="w-3.5 h-3.5 text-gray-400" />;
    }
  }

  function getTypeLabel(type: CustomFieldType) {
    switch (type) {
      case 'TEXT':
        return 'Văn bản (Text)';
      case 'NUMBER':
        return 'Số (Number)';
      case 'DATE':
        return 'Ngày tháng (Date)';
      case 'DROPDOWN':
      case 'SELECT' as CustomFieldType:
        return 'Danh sách chọn (Dropdown)';
      case 'CHECKBOX':
        return 'Hộp kiểm (Checkbox)';
      default:
        return type;
    }
  }

  if (!currentProject) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center text-sm text-[#6B6B70]">
        Chưa có dự án nào được chọn. Vui lòng chọn dự án để quản lý trường tùy chỉnh.
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-white">
      <div className="max-w-5xl xl:max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-[#F0F0F1]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF9F8] border border-[#E5E5E7] flex items-center justify-center text-[#1A1A1A] shrink-0 shadow-xs">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-[#1A1A1A]">Quản lý trường tùy chỉnh</h1>
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-[#F0F0F1] text-[#6B6B70] border border-[#E5E5E7]">
                  {currentProject.key}
                </span>
                {isProjectClosed ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                    <Lock className="w-3 h-3 text-amber-700" />
                    Dự án đã đóng (Chỉ xem)
                  </span>
                ) : !canEdit ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-300">
                    <Lock className="w-3 h-3 text-gray-600" />
                    Chế độ chỉ xem
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
            {canEdit && (
              <button
                id="cf-btn-add"
                type="button"
                onClick={openCreateModal}
                className="h-9 px-4 bg-[#E53E3E] hover:bg-[#C53030] text-white text-xs font-medium rounded-lg transition-colors shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Thêm trường thông tin</span>
              </button>
            )}
          </div>
        </div>

        {/* Closed Project / Non-permitted Member Alert */}
        {isProjectClosed ? (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Dự án này đã đóng (CLOSED). Bạn chỉ có thể xem danh sách trường tùy chỉnh, không thể thêm, chỉnh sửa hoặc xóa.
            </span>
          </div>
        ) : !canEdit ? (
          <div className="mb-4 p-3 bg-[#F7F7F8] border border-[#E5E5E7] text-[#4A4A4F] rounded-lg text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0 text-[#6B6B70]" />
            <span>
              Bạn đang ở <strong>chế độ chỉ xem</strong>. Chỉ Quản lý dự án (PM) hoặc thành viên được cấp quyền mới có thể thêm, chỉnh sửa hoặc xóa trường tùy chỉnh.
            </span>
          </div>
        ) : null}

        {/* Notifications */}
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-green-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Table or Empty State */}
        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#9B9B9F] gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Đang tải danh sách trường tùy chỉnh…</span>
          </div>
        ) : fields.length === 0 ? (
          <div className="py-16 px-4 text-center border-2 border-dashed border-[#E5E5E7] rounded-xl bg-[#FAF9F8]">
            <div className="w-12 h-12 rounded-xl bg-white border border-[#E5E5E7] flex items-center justify-center mx-auto mb-3 text-[#9B9B9F] shadow-xs">
              <Sliders className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-[#1A1A1A] mb-1">
              Chưa có trường tùy chỉnh nào
            </h3>
            <p className="text-xs text-[#6B6B70] max-w-md mx-auto mb-5 leading-relaxed">
              Bạn có thể tạo các trường dữ liệu mở rộng cho dự án này như Sprint, Module, Release, Mức độ ưu tiên nâng cao,...
            </p>
            {canEdit && (
              <button
                id="cf-btn-add-empty"
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1A1A1A] hover:bg-black text-white text-xs font-medium rounded-lg transition-colors shadow-xs whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tạo trường thông tin đầu tiên</span>
              </button>
            )}
          </div>
        ) : (
          <div className="border border-[#E5E5E7] rounded-xl overflow-hidden shadow-sm bg-white">
            <div className="px-5 py-3.5 bg-[#FAF9F8] border-b border-[#E5E5E7] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="text-xs font-semibold text-[#1A1A1A]">
                Danh sách trường dữ liệu ({fields.length})
              </span>
              <span className="text-[11px] text-[#9B9B9F]">
                Tự động hiển thị trong chi tiết công việc và màn tạo công việc
              </span>
            </div>

            <div className="divide-y divide-[#F0F0F1]">
              {fields.map((f) => (
                <div
                  key={f.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F8] transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 pr-4 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#1A1A1A]">{f.name}</span>
                      <code className="text-[10px] font-mono bg-[#F0F0F1] px-2 py-0.5 rounded text-[#6B6B70] border border-[#E5E5E7]">
                        {f.fieldKey}
                      </code>
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        {getTypeIcon(f.type)}
                        <span>{getTypeLabel(f.type)}</span>
                      </span>
                      {f.required ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600 font-medium border border-red-200">
                          Bắt buộc
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-50 text-gray-500 border border-gray-200">
                          Tùy chọn
                        </span>
                      )}
                    </div>

                    {(f.type === 'DROPDOWN' || (f.type as string) === 'SELECT') && f.options && (
                      <p className="text-xs text-[#6B6B70]">
                        <span className="font-medium text-[#1A1A1A]">Các lựa chọn:</span>{' '}
                        {f.options.split(',').map((opt, i) => (
                          <span
                            key={i}
                            className="inline-block bg-[#F7F7F8] border border-[#E5E5E7] text-[11px] text-[#1A1A1A] px-1.5 py-0.5 rounded mr-1.5 mt-0.5"
                          >
                            {opt.trim()}
                          </span>
                        ))}
                      </p>
                    )}

                    {f.type === 'NUMBER' && f.options && (
                      <p className="text-xs text-[#6B6B70]">
                        <span className="font-medium text-[#1A1A1A]">Giới hạn số:</span>{' '}
                        <span className="inline-block font-mono text-[11px] bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded">
                          {f.options}
                        </span>
                      </p>
                    )}

                    {f.defaultValue && (
                      <p className="text-xs text-[#6B6B70]">
                        <span className="font-medium text-[#1A1A1A]">Mặc định:</span>{' '}
                        <span className="font-mono text-[11px] bg-[#F7F7F8] px-1.5 py-0.5 rounded">
                          {f.defaultValue}
                        </span>
                      </p>
                    )}

                    {f.description && (
                      <p className="text-xs text-[#9B9B9F] italic">{f.description}</p>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0 self-end sm:self-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F0F0F1] w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => openEditModal(f)}
                        className="p-2 text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F0F0F1] rounded-lg transition-colors"
                        title="Chỉnh sửa trường"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(f)}
                        className="p-2 text-[#6B6B70] hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Xoá trường"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Modal Add / Edit Custom Field */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E5E5E7] sticky top-0 bg-white z-10">
                <h3 className="text-sm sm:text-base font-semibold text-[#1A1A1A]">
                  {editingFieldId !== null ? 'Chỉnh sửa trường tùy chỉnh' : 'Thêm trường tùy chỉnh mới'}
                </h3>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Đóng"
                  className="w-10 h-10 flex items-center justify-center text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] rounded-lg transition-colors"
                >
                  <X className="w-5 h-5 sm:w-4 sm:h-4" />
                </button>
              </div>

              <form onSubmit={handleSave} noValidate className="p-4 sm:p-5 space-y-4">
                {modalError && (
                  <div className="p-2.5 bg-red-50 border border-red-200 text-red-600 rounded-lg text-xs">
                    {modalError}
                  </div>
                )}

                {editingFieldId !== null && originalEditType && formData.type !== originalEditType && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                    <span>
                      Lưu ý: Thay đổi kiểu dữ liệu từ <strong>{getTypeLabel(originalEditType)}</strong> sang{' '}
                      <strong>{getTypeLabel(formData.type)}</strong> có thể khiến giá trị cũ trên các công việc hiện có không tương thích với kiểu mới.
                    </span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#1A1A1A]">
                      Tên trường <span className="text-red-500">*</span>
                    </label>
                    <span className={`text-[10px] ${formData.name.trim().length > CUSTOM_FIELD_MAX_NAME_LENGTH ? 'text-red-600 font-semibold' : 'text-[#9B9B9F]'}`}>
                      {formData.name.trim().length}/{CUSTOM_FIELD_MAX_NAME_LENGTH}
                    </span>
                  </div>
                  <input
                    id="cf-input-name"
                    type="text"
                    required
                    placeholder="Ví dụ: Sprint, Module, Release, Mức độ tác động..."
                    value={formData.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#1A1A1A]">
                      Mã trường (Field Key) <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-[#9B9B9F]">
                      {formData.fieldKey.length}/{CUSTOM_FIELD_MAX_KEY_LENGTH}
                    </span>
                  </div>
                  <input
                    id="cf-input-key"
                    type="text"
                    required
                    maxLength={CUSTOM_FIELD_MAX_KEY_LENGTH}
                    disabled={editingFieldId !== null}
                    placeholder="sprint, module_name, release_ver..."
                    value={formData.fieldKey}
                    onChange={(e) =>
                      setFormData((f) => ({
                        ...f,
                        fieldKey: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, CUSTOM_FIELD_MAX_KEY_LENGTH),
                      }))
                    }
                    className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs font-mono text-[#1A1A1A] bg-white disabled:bg-[#F7F7F8] disabled:text-[#9B9B9F] focus:outline-none focus:border-[#1A1A1A]"
                  />
                  <p className="text-[10px] text-[#9B9B9F] mt-1">
                    Từ 2–50 ký tự (chữ thường, số, dấu gạch dưới).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1A1A1A] mb-1">
                      Kiểu dữ liệu <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="cf-select-type"
                      value={formData.type}
                      onChange={(e) => handleTypeChange(e.target.value as CustomFieldType)}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                    >
                      <option value="DROPDOWN">Danh sách chọn (Dropdown)</option>
                      <option value="TEXT">Văn bản ngắn (Text)</option>
                      <option value="NUMBER">Số (Number)</option>
                      <option value="DATE">Ngày tháng (Date)</option>
                      <option value="CHECKBOX">Hộp kiểm (Checkbox)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1A1A1A] mb-1">
                      Quy tắc bắt buộc
                    </label>
                    <label className="flex items-center gap-2 mt-2 cursor-pointer">
                      <input
                        id="cf-check-required"
                        type="checkbox"
                        checked={formData.required}
                        onChange={(e) =>
                          setFormData((f) => ({ ...f, required: e.target.checked }))
                        }
                        className="rounded border-[#C5C5C8] text-[#1A1A1A] focus:ring-0"
                      />
                      <span className="text-xs text-[#1A1A1A]">Bắt buộc nhập</span>
                    </label>
                  </div>
                </div>

                {formData.type === 'DROPDOWN' && (
                  <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-lg">
                    <label className="block text-xs font-medium text-[#1A1A1A] mb-1">
                      Danh sách các lựa chọn (Options) <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="cf-input-options"
                      type="text"
                      required
                      placeholder="Sprint 1, Sprint 2, Sprint 3"
                      value={formData.options}
                      onChange={(e) => setFormData((f) => ({ ...f, options: e.target.value }))}
                      className="w-full px-3 py-2 bg-white border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                    />
                    <p className="text-[10px] text-amber-700 mt-1">
                      Nhập các giá trị cách nhau bằng dấu phẩy (,). Ví dụ: Sprint 1, Sprint 2, Sprint 3
                    </p>
                  </div>
                )}

                {formData.type === 'NUMBER' && (
                  <div className="p-3 bg-purple-50/60 border border-purple-200/80 rounded-lg space-y-2">
                    <div className="text-xs font-medium text-[#1A1A1A]">
                      Quy tắc giới hạn số (Validation Rules)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                          Giá trị tối thiểu (Min)
                        </label>
                        <input
                          id="cf-num-min"
                          type="number"
                          placeholder="Ví dụ: 0"
                          value={formData.minVal}
                          onChange={(e) => setFormData((f) => ({ ...f, minVal: e.target.value }))}
                          className="w-full px-3 py-1.5 bg-white border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B6B70] mb-1">
                          Giá trị tối đa (Max)
                        </label>
                        <input
                          id="cf-num-max"
                          type="number"
                          placeholder="Ví dụ: 100"
                          value={formData.maxVal}
                          onChange={(e) => setFormData((f) => ({ ...f, maxVal: e.target.value }))}
                          className="w-full px-3 py-1.5 bg-white border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-purple-700">
                      Thiết lập khoảng giá trị hợp lệ mà người dùng được phép nhập cho trường này.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#1A1A1A] mb-1">
                    Giá trị mặc định (tùy chọn)
                  </label>
                  {formData.type === 'DROPDOWN' ? (
                    <select
                      id="cf-input-default"
                      value={formData.defaultValue}
                      onChange={(e) => setFormData((f) => ({ ...f, defaultValue: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                    >
                      <option value="">-- Không có giá trị mặc định --</option>
                      {parseDropdownOptions(formData.options).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : formData.type === 'CHECKBOX' ? (
                    <select
                      id="cf-input-default"
                      value={formData.defaultValue}
                      onChange={(e) => setFormData((f) => ({ ...f, defaultValue: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] bg-white focus:outline-none focus:border-[#1A1A1A]"
                    >
                      <option value="">-- Không có giá trị mặc định --</option>
                      <option value="true">Có (Đã chọn)</option>
                      <option value="false">Không (Bỏ chọn)</option>
                    </select>
                  ) : (
                    <input
                      id="cf-input-default"
                      type={formData.type === 'NUMBER' ? 'number' : formData.type === 'DATE' ? 'date' : 'text'}
                      min={formData.type === 'NUMBER' && formData.minVal !== '' ? formData.minVal : undefined}
                      max={formData.type === 'NUMBER' && formData.maxVal !== '' ? formData.maxVal : undefined}
                      placeholder={
                        formData.type === 'NUMBER'
                          ? 'Nhập số mặc định...'
                          : formData.type === 'DATE'
                          ? ''
                          : 'Nhập giá trị mặc định...'
                      }
                      value={formData.defaultValue}
                      onChange={(e) => setFormData((f) => ({ ...f, defaultValue: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#1A1A1A]">
                      Mô tả / Hướng dẫn điền (tùy chọn)
                    </label>
                    <span className={`text-[10px] ${formData.description.trim().length > CUSTOM_FIELD_MAX_DESC_LENGTH ? 'text-red-600 font-semibold' : 'text-[#9B9B9F]'}`}>
                      {formData.description.trim().length}/{CUSTOM_FIELD_MAX_DESC_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="cf-input-desc"
                    rows={2}
                    placeholder="Ghi chú hướng dẫn cho thành viên khi nhập trường này..."
                    value={formData.description}
                    onChange={(e) => setFormData((f) => ({ ...f, description: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E5E7]">
                  <button
                    id="cf-btn-cancel"
                    type="button"
                    onClick={closeModal}
                    className="px-4 py-2 min-h-[44px] border border-[#E5E5E7] rounded-lg text-xs sm:text-sm text-[#6B6B70] hover:text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors"
                  >
                    Hủy
                  </button>
                  <button
                    id="cf-btn-submit"
                    type="submit"
                    disabled={saving}
                    className="flex items-center gap-1.5 px-4 py-2 min-h-[44px] bg-[#E53E3E] hover:bg-[#C53030] disabled:opacity-50 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors shadow-sm"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingFieldId !== null ? 'Lưu thay đổi' : 'Tạo trường'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ConfirmModal
          isOpen={Boolean(pendingDeleteField)}
          title="Xóa trường tùy chỉnh"
          message={
            pendingDeleteField
              ? `Bạn có chắc chắn muốn xoá trường "${pendingDeleteField.name}" (${pendingDeleteField.fieldKey}) không? Mọi dữ liệu đã nhập cho trường này trong các công việc sẽ bị xóa vĩnh viễn.`
              : ''
          }
          confirmLabel={deleting ? 'Đang xóa…' : 'Xóa trường'}
          isDanger
          onConfirm={confirmDeleteField}
          onCancel={() => {
            if (!deleting) setPendingDeleteField(null);
          }}
        />
      </div>
    </div>
  );
}

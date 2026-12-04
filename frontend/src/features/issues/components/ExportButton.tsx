import React, { useEffect, useRef, useState } from 'react';
import { Download, ChevronDown, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { exportService } from '../../../services/exportService';
import { toast } from '../../../store/toastStore';
import { extractExportErrorMessage } from '../utils/exportError';

interface ExportButtonProps {
  /** Xuất theo cách riêng (vd tab Báo cáo lỗi). Có thể trả Promise: nút sẽ hiện "Đang xuất…" và báo lỗi nếu hỏng. */
  onExport?: (format: 'xlsx' | 'csv') => void | Promise<void>;
  criteria?: any;
  /** Giữ lại để tương thích chữ ký cũ; không dùng làm fallback giả mạo thành công khi API lỗi */
  issues?: any[];
  projectId?: string | number;
  formats?: Array<'xlsx' | 'csv'>;
}

export default function ExportButton({
  onExport,
  criteria,
  projectId,
  formats = ['xlsx', 'csv'],
}: ExportButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Tự động đóng menu khi bấm chuột ra ngoài hoặc nhấn Esc
  useEffect(() => {
    if (!open) return;

    function handleMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function handleExport(format: 'xlsx' | 'csv') {
    setOpen(false);
    setLoading(true);
    try {
      if (onExport) {
        await onExport(format);
      } else {
        const hasCriteriaProjects =
          Array.isArray(criteria?.projectIds) && criteria.projectIds.length > 0;
        const exportCriteria = {
          ...(criteria || {}),
          ...(!hasCriteriaProjects && projectId ? { projectIds: [Number(projectId)] } : {}),
        };
        await exportService.exportIssues(exportCriteria, format);
      }
      toast.success(`Xuất dữ liệu ${format.toUpperCase()} thành công!`);
    } catch (err: any) {
      console.error('Export error:', err);
      const errorMessage = await extractExportErrorMessage(err, format);
      toast.error(errorMessage, 'Lỗi xuất tệp');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        disabled={loading}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E5E7] bg-white text-xs text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors disabled:opacity-60"
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 text-[#6B6B70] animate-spin" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#6B6B70]" />
        )}
        <span>{loading ? 'Đang xuất…' : 'Xuất dữ liệu'}</span>
        <ChevronDown className="w-3 h-3 text-[#9B9B9F]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1 w-40 bg-white border border-[#E5E5E7] rounded-lg shadow-lg z-30 py-1 overflow-hidden fade-in"
        >
          {formats.includes('xlsx') && (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExport('xlsx')}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Excel (.xlsx)
            </button>
          )}
          {formats.includes('csv') && (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleExport('csv')}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-[#1A1A1A] hover:bg-[#F7F7F8] transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              CSV (.csv)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

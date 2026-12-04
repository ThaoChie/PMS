import React, { useState, useEffect, useRef } from 'react';
import { X, Mail, Clock } from 'lucide-react';
import {
  DEFAULT_DIGEST_SEND_HOUR,
  DIGEST_HOUR_OPTIONS,
  describeDigestSchedule,
} from '../utils/digestSchedule';

interface SubscribeModalProps {
  isOpen: boolean;
  filterName: string;
  initialFrequency?: 'daily' | 'weekly';
  initialSendHour?: number;
  onClose: () => void;
  onSubscribe: (frequency: 'daily' | 'weekly', sendHour: number) => Promise<void> | void;
}

export default function SubscribeModal({
  isOpen,
  filterName,
  initialFrequency = 'weekly',
  initialSendHour = DEFAULT_DIGEST_SEND_HOUR,
  onClose,
  onSubscribe,
}: SubscribeModalProps) {
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>(initialFrequency);
  const [sendHour, setSendHour] = useState<number>(initialSendHour);
  const [saving, setSaving] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setFrequency(initialFrequency);
      setSendHour(initialSendHour ?? DEFAULT_DIGEST_SEND_HOUR);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, initialFrequency, initialSendHour]);

  if (!isOpen) return null;

  async function handleConfirm() {
    if (saving) return;
    setSaving(true);
    try {
      await onSubscribe(frequency, sendHour);
      onClose();
    } catch {
      // Keep modal open with user's selections intact when request fails
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 modal-backdrop">
      <div className="bg-white rounded-xl shadow-xl max-w-sm w-full overflow-hidden border border-[#E5E5E7]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E5E7]">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#E53E3E]" />
            <h3 className="text-sm font-semibold text-[#1A1A1A]">Đăng ký nhận email</h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="text-[#9B9B9F] hover:text-[#1A1A1A] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#6B6B70]">
            Nhận tổng hợp kết quả của bộ lọc <strong>{filterName}</strong> qua email định kỳ.
          </p>

          <div>
            <label className="block text-xs font-medium text-[#1A1A1A] mb-1.5">Tần suất gửi</label>
            <select
              value={frequency}
              disabled={saving}
              onChange={(e) => setFrequency(e.target.value as 'daily' | 'weekly')}
              className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A] bg-white disabled:opacity-60"
            >
              <option value="daily">Hàng ngày (Daily digest)</option>
              <option value="weekly">Hàng tuần (Thứ 2 hàng tuần)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="subscribe-send-hour"
              className="block text-xs font-medium text-[#1A1A1A] mb-1.5 flex items-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 text-[#6B6B70]" />
              <span>Khung giờ gửi (giờ Việt Nam)</span>
            </label>
            <select
              id="subscribe-send-hour"
              value={sendHour}
              disabled={saving}
              onChange={(e) => setSendHour(Number(e.target.value))}
              className="w-full px-3 py-2 border border-[#E5E5E7] rounded-lg text-xs text-[#1A1A1A] focus:outline-none focus:border-[#1A1A1A] bg-white disabled:opacity-60"
            >
              {DIGEST_HOUR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] text-[#6B6B70] bg-[#FAF9F6] border border-[#E5E5E7] rounded-lg px-3 py-2 leading-relaxed">
            {describeDigestSchedule(frequency, sendHour)}
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-1.5 border border-[#E5E5E7] text-xs text-[#6B6B70] rounded-lg hover:bg-[#F7F7F8] disabled:opacity-40"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirm}
              className="px-4 py-1.5 bg-[#E53E3E] text-white text-xs font-medium rounded-lg hover:bg-[#C53030] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Đang lưu...' : 'Đăng ký'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

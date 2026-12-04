export const DEFAULT_DIGEST_SEND_HOUR = 8;

export const DIGEST_HOUR_OPTIONS: Array<{ value: number; label: string }> = Array.from(
  { length: 24 },
  (_, hour) => {
    const formatted = `${String(hour).padStart(2, '0')}:00`;
    return {
      value: hour,
      label:
        hour === DEFAULT_DIGEST_SEND_HOUR
          ? `${formatted} sáng (Giờ hành chính mặc định)`
          : formatted,
    };
  },
);

export function formatSendHour(sendHour?: number | null): string {
  const normalized =
    typeof sendHour === 'number' && Number.isInteger(sendHour) && sendHour >= 0 && sendHour <= 23
      ? sendHour
      : DEFAULT_DIGEST_SEND_HOUR;
  return `${String(normalized).padStart(2, '0')}:00`;
}

export function describeDigestSchedule(
  frequency: 'daily' | 'weekly',
  sendHour?: number | null,
): string {
  const hourText = formatSendHour(sendHour);
  if (frequency === 'weekly') {
    return `Email tổng hợp sẽ được gửi định kỳ hàng tuần (chu kỳ 7 ngày) lúc ${hourText} (giờ Việt Nam, UTC+7).`;
  }
  return `Email tổng hợp sẽ được gửi định kỳ hàng ngày lúc ${hourText} (giờ Việt Nam, UTC+7).`;
}

/**
 * Duration parsing and formatting utilities (đồng bộ 100% với DurationParser.java ở Backend)
 * Supports formats like "2h30m", "1.5h", "1d 4h", "45m", "2 giờ", "30 phút", "120"
 * Assumes 1d = 8h work day (480m)
 */

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 8 * MINUTES_PER_HOUR;

export function parseDuration(input?: string | null): number {
  if (!input) return 0;
  const cleaned = input.trim().toLowerCase();
  if (!cleaned || cleaned.includes('-')) return 0;

  // If input is purely digits, assume minutes
  if (/^\d+$/.test(cleaned)) {
    return parseInt(cleaned, 10);
  }

  // If decimal without unit (e.g. "1.5" or "2,5"), treat as hours
  if (/^\d+[.,]\d+$/.test(cleaned)) {
    const hrs = parseFloat(cleaned.replace(',', '.'));
    return Math.round(hrs * MINUTES_PER_HOUR);
  }

  let totalMinutes = 0;
  const regex = /(\d+(?:[.,]\d+)?)\s*(d(?:ays?)?|ngày|h(?:(?:ou)?rs?)?|tiếng|giờ|m(?:in(?:ute)?s?)?|phút)?/g;
  let match: RegExpExecArray | null;
  let end = 0;
  let hasMatch = false;

  while ((match = regex.exec(cleaned)) !== null) {
    if (match[0] === '') {
      regex.lastIndex += 1;
      continue;
    }
    if (cleaned.slice(end, match.index).trim() !== '') {
      return 0;
    }
    hasMatch = true;
    end = match.index + match[0].length;

    const value = parseFloat(match[1].replace(',', '.'));
    const unit = match[2];

    if (!unit) {
      totalMinutes += value <= 8 ? value * MINUTES_PER_HOUR : value;
    } else if (unit.startsWith('d') || unit === 'ngày') {
      totalMinutes += value * MINUTES_PER_DAY;
    } else if (unit.startsWith('h') || unit === 'tiếng' || unit === 'giờ') {
      totalMinutes += value * MINUTES_PER_HOUR;
    } else if (unit.startsWith('m') || unit === 'phút') {
      totalMinutes += value;
    } else {
      return 0;
    }
  }

  if (!hasMatch || cleaned.slice(end).trim() !== '') {
    return 0;
  }

  return Math.round(totalMinutes);
}

export function formatDuration(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '0m';

  const days = Math.floor(minutes / (8 * 60));
  const remainingMinutesAfterDays = minutes % (8 * 60);
  const hours = Math.floor(remainingMinutesAfterDays / 60);
  const remainingMinutes = remainingMinutesAfterDays % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (remainingMinutes > 0 || parts.length === 0) parts.push(`${remainingMinutes}m`);

  return parts.join(' ');
}

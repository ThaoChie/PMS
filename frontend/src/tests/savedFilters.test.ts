import { describe, it, expect } from 'vitest';
import { mapSavedFilter } from '../features/filters';
import { formatEmailFrequencyBadge } from '../features/dashboard/SavedFiltersWidget';
import { describeDigestSchedule, formatSendHour } from '../features/filters/utils/digestSchedule';
import {
  buildQuickFilterIssuesPath,
  buildSavedFilterIssuesPath,
} from '../utils/filterNavigation';

describe('Saved Filters feature', () => {
  it('mapSavedFilter parses string criteria into filters object', () => {
    const raw = {
      id: 12,
      name: 'High Priority Bugs',
      criteria: JSON.stringify({
        keyword: 'login crash',
        types: ['BUG'],
        priorities: ['HIGH', 'HIGHEST'],
      }),
      owner: { id: 1, fullName: 'John Doe', email: 'john@example.com' },
      sharedWith: [],
      emailSubscription: true,
      frequency: 'DAILY',
      isShared: false,
    };

    const mapped = mapSavedFilter(raw);
    expect(mapped.id).toBe('12');
    expect(mapped.name).toBe('High Priority Bugs');
    expect(mapped.filters.keyword).toBe('login crash');
    expect(mapped.filters.types).toEqual(['BUG']);
    expect(mapped.filters.priorities).toEqual(['HIGH', 'HIGHEST']);
    expect(mapped.emailSubscription).toBe(true);
    expect(mapped.frequency).toBe('daily');
    expect(mapped.isShared).toBe(false);
  });

  it('mapSavedFilter handles raw object filters without failing', () => {
    const raw = {
      id: '25',
      name: 'All Tasks',
      filters: {
        types: ['TASK'],
        statusIds: [1, 2],
      },
      owner: { id: 2, fullName: 'Jane Doe', email: 'jane@example.com' },
      sharedWith: [{ id: 3, fullName: 'Bob', email: 'bob@example.com' }],
      emailSubscription: false,
      frequency: null,
      isShared: true,
    };

    const mapped = mapSavedFilter(raw);
    expect(mapped.id).toBe('25');
    expect(mapped.filters.types).toEqual(['TASK']);
    expect(mapped.filters.statusIds).toEqual([1, 2]);
    expect(mapped.sharedWith).toHaveLength(1);
    expect(mapped.sharedWith[0].name).toBe('Bob');
    expect(mapped.emailSubscription).toBe(false);
    expect(mapped.frequency).toBeUndefined();
    expect(mapped.isShared).toBe(true);
  });

  it('mapSavedFilter falls back to empty object on invalid criteria JSON', () => {
    const raw = {
      id: 99,
      name: 'Corrupt Filter',
      criteria: '{not-valid-json',
      owner: null,
    };

    const mapped = mapSavedFilter(raw);
    expect(mapped.id).toBe('99');
    expect(mapped.name).toBe('Corrupt Filter');
    expect(mapped.filters).toEqual({});
  });

  it('buildSavedFilterIssuesPath preserves project scope and filterId query parameter', () => {
    const raw = {
      id: 42,
      name: 'Lỗi ưu tiên cao',
      criteria: JSON.stringify({
        projectIds: [7],
        types: ['BUG'],
        priorities: ['HIGH'],
      }),
    };
    const mapped = mapSavedFilter(raw);

    expect(buildSavedFilterIssuesPath(mapped, '99')).toBe('/projects/7/issues?filterId=42');
    expect(buildSavedFilterIssuesPath({ id: '42', filters: {} }, '99')).toBe(
      '/projects/99/issues?filterId=42',
    );
    expect(buildSavedFilterIssuesPath({ id: '42', filters: {} })).toBe('/issues?filterId=42');
  });

  it('buildQuickFilterIssuesPath preserves project scope and quick filter parameter', () => {
    expect(buildQuickFilterIssuesPath('MY_OPEN', '2')).toBe('/projects/2/issues?quick=MY_OPEN');
    expect(buildQuickFilterIssuesPath('WATCHING', '2')).toBe('/projects/2/issues?quick=WATCHING');
    expect(buildQuickFilterIssuesPath('MY_OPEN')).toBe('/issues?quick=MY_OPEN');
  });

  it('displays exact Vietnamese email frequency badge for DAILY vs WEEKLY subscriptions', () => {
    const dailyMapped = mapSavedFilter({
      id: 1,
      name: 'Việc ưu tiên cao',
      emailSubscription: true,
      frequency: 'DAILY',
    });
    const weeklyMapped = mapSavedFilter({
      id: 2,
      name: 'Báo cáo tuần',
      emailSubscription: true,
      frequency: 'WEEKLY',
    });

    expect(dailyMapped.frequency).toBe('daily');
    expect(weeklyMapped.frequency).toBe('weekly');
    expect(formatEmailFrequencyBadge(dailyMapped.frequency)).toBe('email hàng ngày');
    expect(formatEmailFrequencyBadge('DAILY', 8)).toBe('email hàng ngày · 08:00');
    expect(formatEmailFrequencyBadge(weeklyMapped.frequency)).toBe('email hàng tuần');
    expect(formatEmailFrequencyBadge('WEEKLY', 9)).toBe('email hàng tuần · 09:00');
  });

  it('formats and describes fixed Vietnam digest schedules clearly', () => {
    expect(formatSendHour(undefined)).toBe('08:00');
    expect(formatSendHour(14)).toBe('14:00');
    expect(describeDigestSchedule('daily', 8)).toContain('hàng ngày lúc 08:00 (giờ Việt Nam, UTC+7)');
    expect(describeDigestSchedule('weekly', 8)).toContain('Thứ 2 hàng tuần lúc 08:00 (giờ Việt Nam, UTC+7)');
  });
});

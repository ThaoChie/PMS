import { describe, it, expect } from 'vitest';
import { ISSUE_LIST_QUICK_FILTERS } from '../constants/enums';
import {
  EMPTY_CRITERIA,
  buildSearchCriteriaPayload,
  hasActiveSearchFilters,
  normalizeAdvancedCriteria,
} from '../features/search/utils/advancedSearchCriteria';
import { getUpdatedDateRangeError } from '../utils/dateUtils';
import { filtersToSearchParams, searchParamsToFilters } from '../utils/searchParams';

describe('advancedSearchCriteria & UC011 quick filters', () => {
  it('provides all 7 default UC011 quick filters', () => {
    expect(ISSUE_LIST_QUICK_FILTERS.map((q) => q.id)).toEqual([
      'MY_OPEN',
      'REPORTED_BY_ME',
      'OPEN',
      'DONE',
      'RECENTLY_VIEWED',
      'RECENTLY_CREATED',
      'RECENTLY_UPDATED',
    ]);
  });

  it('normalizes, checks active state, and round-trips all UC011 criteria via URL params', () => {
    const raw = {
      projectIds: ['1', '3'],
      keyword: 'bug',
      types: ['BUG'],
      statusIds: ['10'],
      priorities: ['HIGHEST'],
      assigneeIds: ['5', '6'],
      reporterIds: ['7', '8'],
      labels: ['backend', 'urgent'],
      fromDate: '2026-12-01',
      toDate: '2026-12-05',
      updatedFromDate: '2026-12-02',
      updatedToDate: '2026-12-06',
      quick: 'RECENTLY_UPDATED',
    };

    const params = filtersToSearchParams(raw);
    const parsed = searchParamsToFilters(params);
    const normalized = normalizeAdvancedCriteria(parsed);

    expect(normalized).toEqual({
      projectIds: ['1', '3'],
      keyword: 'bug',
      types: ['BUG'],
      statusIds: ['10'],
      priorities: ['HIGHEST'],
      assigneeIds: ['5', '6'],
      reporterIds: ['7', '8'],
      labels: ['backend', 'urgent'],
      fromDate: '2026-12-01',
      toDate: '2026-12-05',
      updatedFromDate: '2026-12-02',
      updatedToDate: '2026-12-06',
    });

    expect(hasActiveSearchFilters(EMPTY_CRITERIA)).toBe(false);
    expect(hasActiveSearchFilters({ ...EMPTY_CRITERIA, labels: ['urgent'] })).toBe(true);
    expect(hasActiveSearchFilters({ ...EMPTY_CRITERIA, reporterIds: ['7'] })).toBe(true);
    expect(hasActiveSearchFilters({ ...EMPTY_CRITERIA, projectIds: ['3'] })).toBe(true);
    expect(hasActiveSearchFilters({ ...EMPTY_CRITERIA, updatedFromDate: '2026-12-01' })).toBe(true);
    expect(hasActiveSearchFilters(EMPTY_CRITERIA, 'RECENTLY_VIEWED')).toBe(true);
  });

  it('buildSearchCriteriaPayload uses multi-project selection when provided and fallbackProjectId otherwise', () => {
    const multi = buildSearchCriteriaPayload({
      criteria: {
        ...EMPTY_CRITERIA,
        projectIds: ['2', '4'],
        assigneeIds: ['10', '11'],
        reporterIds: ['12'],
        labels: ['ui', 'api'],
        updatedFromDate: '2026-12-01',
        updatedToDate: '2026-12-04',
      },
      debouncedKeyword: 'login',
      activeQuick: 'MY_OPEN',
      fallbackProjectId: '1',
    });

    expect(multi.projectIds).toEqual([2, 4]);
    expect(multi.assigneeIds).toEqual([10, 11]);
    expect(multi.reporterIds).toEqual([12]);
    expect(multi.labels).toEqual(['ui', 'api']);
    expect(multi.updatedFromDate).toBe('2026-12-01');
    expect(multi.updatedToDate).toBe('2026-12-04');
    expect(multi.quick).toBe('MY_OPEN');

    const singleFallback = buildSearchCriteriaPayload({
      criteria: EMPTY_CRITERIA,
      debouncedKeyword: '',
      fallbackProjectId: '9',
    });
    expect(singleFallback.projectIds).toEqual([9]);
  });

  it('validates updatedFromDate <= updatedToDate', () => {
    expect(getUpdatedDateRangeError('2026-12-10', '2026-12-05')).toBe(
      'Ngày cập nhật bắt đầu không được lớn hơn ngày cập nhật kết thúc',
    );
    expect(getUpdatedDateRangeError('2026-12-05', '2026-12-10')).toBeNull();
    expect(getUpdatedDateRangeError('2026-12-05', '2026-12-05')).toBeNull();
  });
});

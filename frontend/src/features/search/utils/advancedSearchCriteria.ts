import type { IssueSearchCriteria } from '../../../services/searchService';

/** Tiêu chí lọc nâng cao — tên field khớp IssueSearchRequest của backend */
export interface AdvancedSearchCriteria {
  projectIds: string[];
  keyword: string;
  types: string[];
  statusIds: string[];
  priorities: string[];
  assigneeIds: string[];
  reporterIds: string[];
  labels: string[];
  fromDate: string;
  toDate: string;
  updatedFromDate: string;
  updatedToDate: string;
}

export const EMPTY_CRITERIA: AdvancedSearchCriteria = {
  projectIds: [],
  keyword: '',
  types: [],
  statusIds: [],
  priorities: [],
  assigneeIds: [],
  reporterIds: [],
  labels: [],
  fromDate: '',
  toDate: '',
  updatedFromDate: '',
  updatedToDate: '',
};

function toStringArray(v: any): string[] {
  if (v === undefined || v === null || v === '') return [];
  return Array.isArray(v) ? v.map(String).filter(Boolean) : [String(v)];
}

/**
 * Chuẩn hóa tiêu chí lọc từ URL query hoặc SavedFilter.filters (hỗ trợ khóa cũ/mới).
 */
export function normalizeAdvancedCriteria(raw: Record<string, any> = {}): AdvancedSearchCriteria {
  return {
    projectIds: toStringArray(raw.projectIds || raw.projectId),
    keyword: typeof raw.keyword === 'string' ? raw.keyword : '',
    types: toStringArray(raw.types || raw.type),
    statusIds: toStringArray(raw.statusIds || raw.statuses || raw.status),
    priorities: toStringArray(raw.priorities || raw.priority),
    assigneeIds: toStringArray(raw.assigneeIds || raw.assignee),
    reporterIds: toStringArray(raw.reporterIds || raw.reporter),
    labels: toStringArray(raw.labels || raw.label),
    fromDate: typeof raw.fromDate === 'string' ? raw.fromDate : '',
    toDate: typeof raw.toDate === 'string' ? raw.toDate : '',
    updatedFromDate: typeof raw.updatedFromDate === 'string' ? raw.updatedFromDate : '',
    updatedToDate: typeof raw.updatedToDate === 'string' ? raw.updatedToDate : '',
  };
}

export function hasActiveSearchFilters(
  criteria: AdvancedSearchCriteria,
  activeQuick?: string,
): boolean {
  return Boolean(
    criteria.projectIds.length ||
      criteria.keyword ||
      criteria.types.length ||
      criteria.statusIds.length ||
      criteria.priorities.length ||
      criteria.assigneeIds.length ||
      criteria.reporterIds.length ||
      criteria.labels.length ||
      criteria.fromDate ||
      criteria.toDate ||
      criteria.updatedFromDate ||
      criteria.updatedToDate ||
      activeQuick,
  );
}

export function buildSearchCriteriaPayload(params: {
  criteria: AdvancedSearchCriteria;
  debouncedKeyword: string;
  activeQuick?: string;
  fallbackProjectId?: string | number | null;
}): IssueSearchCriteria {
  const { criteria, debouncedKeyword, activeQuick, fallbackProjectId } = params;
  const projectIds =
    criteria.projectIds.length > 0
      ? criteria.projectIds.map(Number)
      : fallbackProjectId
        ? [Number(fallbackProjectId)]
        : undefined;

  return {
    ...(projectIds && projectIds.length > 0 ? { projectIds } : {}),
    ...(debouncedKeyword.trim() ? { keyword: debouncedKeyword.trim() } : {}),
    ...(criteria.types.length ? { types: criteria.types } : {}),
    ...(criteria.statusIds.length ? { statusIds: criteria.statusIds.map(Number) } : {}),
    ...(criteria.priorities.length ? { priorities: criteria.priorities } : {}),
    ...(criteria.assigneeIds.length ? { assigneeIds: criteria.assigneeIds.map(Number) } : {}),
    ...(criteria.reporterIds.length ? { reporterIds: criteria.reporterIds.map(Number) } : {}),
    ...(criteria.labels.length ? { labels: criteria.labels } : {}),
    ...(criteria.fromDate ? { fromDate: criteria.fromDate } : {}),
    ...(criteria.toDate ? { toDate: criteria.toDate } : {}),
    ...(criteria.updatedFromDate ? { updatedFromDate: criteria.updatedFromDate } : {}),
    ...(criteria.updatedToDate ? { updatedToDate: criteria.updatedToDate } : {}),
    ...(activeQuick ? { quick: activeQuick as any } : {}),
  };
}

import type { SavedFilter } from '../types';

export function buildSavedFilterIssuesPath(
  filter: Pick<SavedFilter, 'id' | 'filters'>,
  fallbackProjectId?: string | number | null,
): string {
  const pid =
    filter?.filters?.projectIds?.[0] ||
    (filter?.filters as any)?.projectId ||
    fallbackProjectId;
  const encodedId = encodeURIComponent(String(filter.id));
  return pid
    ? `/projects/${encodeURIComponent(String(pid))}/issues?filterId=${encodedId}`
    : `/issues?filterId=${encodedId}`;
}

export function navigateToSavedFilter(
  filter: Pick<SavedFilter, 'id' | 'filters'>,
  fallbackProjectId?: string | number | null,
): string {
  const path = buildSavedFilterIssuesPath(filter, fallbackProjectId);
  if (typeof window !== 'undefined') {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  return path;
}

export function buildQuickFilterIssuesPath(
  quick: string,
  projectId?: string | number | null,
): string {
  const encodedQuick = encodeURIComponent(quick);
  return projectId
    ? `/projects/${encodeURIComponent(String(projectId))}/issues?quick=${encodedQuick}`
    : `/issues?quick=${encodedQuick}`;
}

export function navigateToIssuesQuickFilter(
  quick: string,
  projectId?: string | number | null,
): string {
  const path = buildQuickFilterIssuesPath(quick, projectId);
  if (typeof window !== 'undefined') {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
  return path;
}

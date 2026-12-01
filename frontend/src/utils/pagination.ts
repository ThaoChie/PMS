import type { ApiResponse, PageWrapper } from '../types';

export const DEFAULT_FETCH_BATCH_SIZE = 500;

function extractPageContent<T>(pageData: PageWrapper<T> | T[] | any): T[] {
  if (Array.isArray(pageData?.content)) return pageData.content;
  if (Array.isArray(pageData)) return pageData;
  return [];
}

/**
 * Fetches all pages from a 1-based paginated endpoint in bounded parallel batches
 * and deduplicates items while preserving order.
 */
export async function collectAllPages<T>(
  fetchPage: (page: number, size: number) => Promise<ApiResponse<PageWrapper<T>> | any>,
  options?: {
    batchSize?: number;
    concurrency?: number;
    getKey?: (item: T) => string;
  },
): Promise<{ items: T[]; totalElements: number }> {
  const batchSize = options?.batchSize ?? DEFAULT_FETCH_BATCH_SIZE;
  const concurrency = Math.max(1, options?.concurrency ?? 5);
  const getKey =
    options?.getKey ??
    ((item: any) => String(item?.key || item?.issueKey || item?.id || ''));

  const firstRes = await fetchPage(1, batchSize);
  const pageData = firstRes?.data;
  const firstItems = extractPageContent<T>(pageData);

  const totalElements =
    typeof pageData?.totalElements === 'number' ? pageData.totalElements : firstItems.length;
  const reportedSize =
    typeof pageData?.size === 'number' && pageData.size > 0
      ? pageData.size
      : firstItems.length || batchSize;
  const totalPages =
    typeof pageData?.totalPages === 'number' && pageData.totalPages > 0
      ? pageData.totalPages
      : reportedSize > 0
      ? Math.ceil(totalElements / reportedSize)
      : 1;

  const allRaw: T[] = [...firstItems];
  if (totalPages > 1) {
    const requestSize =
      typeof pageData?.size === 'number' && pageData.size > 0 ? pageData.size : batchSize;
    const pages: number[] = [];
    for (let p = 2; p <= totalPages; p++) {
      pages.push(p);
    }
    for (let i = 0; i < pages.length; i += concurrency) {
      const chunk = pages.slice(i, i + concurrency);
      const responses = await Promise.all(chunk.map((p) => fetchPage(p, requestSize)));
      for (const res of responses) {
        allRaw.push(...extractPageContent<T>(res?.data));
      }
    }
  }

  const seen = new Set<string>();
  const deduped: T[] = [];
  for (const item of allRaw) {
    const key = getKey(item);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    deduped.push(item);
  }

  return {
    items: deduped,
    totalElements: Math.max(totalElements, deduped.length),
  };
}

export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

/**
 * Slices a list for 1-based UI pagination while clamping page bounds.
 * Pass `pageSize <= 0` to display all items on a single page.
 */
export function paginateItems<T>(
  items: ReadonlyArray<T>,
  page: number,
  pageSize: number,
): PaginatedSlice<T> {
  const totalItems = items.length;
  const effectiveSize = pageSize > 0 ? pageSize : Math.max(totalItems, 1);
  const totalPages = Math.max(1, Math.ceil(totalItems / effectiveSize));
  const clampedPage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (clampedPage - 1) * effectiveSize;
  const slice = items.slice(startIdx, startIdx + effectiveSize);
  return {
    items: slice,
    page: clampedPage,
    pageSize: effectiveSize,
    totalItems,
    totalPages,
    startIndex: totalItems === 0 ? 0 : startIdx + 1,
    endIndex: startIdx + slice.length,
  };
}

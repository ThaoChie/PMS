import { describe, it, expect, vi } from 'vitest';
import { collectAllPages, paginateItems } from '../utils/pagination';

describe('collectAllPages', () => {
  it('collects all pages beyond 100 issues when API returns pages of 100 (106 -> 107)', async () => {
    const allIssues = Array.from({ length: 107 }, (_, i) => ({
      id: i + 1,
      key: `PMS-${i + 1}`,
      summary: `Issue ${i + 1}`,
    }));

    const fetchPage = vi.fn(async (page: number) => {
      const serverPageSize = 100;
      const start = (page - 1) * serverPageSize;
      return {
        data: {
          content: allIssues.slice(start, start + serverPageSize),
          page,
          size: serverPageSize,
          totalElements: allIssues.length,
          totalPages: Math.ceil(allIssues.length / serverPageSize),
        },
      };
    });

    const result = await collectAllPages(fetchPage);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 1, 500);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2, 100);
    expect(result.items).toHaveLength(107);
    expect(result.totalElements).toBe(107);
    expect(result.items[106].key).toBe('PMS-107');
  });

  it('collects across > 500 issues and deduplicates overlapping keys', async () => {
    const allIssues = Array.from({ length: 620 }, (_, i) => ({
      id: i + 1,
      key: `BIG-${i + 1}`,
    }));

    const fetchPage = vi.fn(async (page: number, size: number) => {
      const start = (page - 1) * size;
      // Intentionally overlap last item of page 1 onto page 2 to verify deduplication
      const slice =
        page === 2
          ? [allIssues[start - 1], ...allIssues.slice(start, start + size)]
          : allIssues.slice(start, start + size);
      return {
        data: {
          content: slice,
          page,
          size,
          totalElements: allIssues.length,
          totalPages: Math.ceil(allIssues.length / size),
        },
      };
    });

    const result = await collectAllPages(fetchPage, { batchSize: 500 });
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(620);
    expect(result.totalElements).toBe(620);
    expect(result.items[0].key).toBe('BIG-1');
    expect(result.items[619].key).toBe('BIG-620');
  });

  it('paginateItems exposes all 106 issues cleanly across pages and supports "show all"', () => {
    const items = Array.from({ length: 106 }, (_, i) => ({ key: `T1CV-${i + 1}` }));

    const p1 = paginateItems(items, 1, 50);
    expect(p1.totalItems).toBe(106);
    expect(p1.totalPages).toBe(3);
    expect(p1.startIndex).toBe(1);
    expect(p1.endIndex).toBe(50);
    expect(p1.items[0].key).toBe('T1CV-1');

    const p3 = paginateItems(items, 3, 50);
    expect(p3.startIndex).toBe(101);
    expect(p3.endIndex).toBe(106);
    expect(p3.items).toHaveLength(6);
    expect(p3.items[5].key).toBe('T1CV-106');

    const all = paginateItems(items, 1, 0);
    expect(all.totalPages).toBe(1);
    expect(all.items).toHaveLength(106);
  });
});

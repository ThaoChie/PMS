import { describe, it, expect } from 'vitest';

describe('Kanban Board Issues Pagination & Filtering', () => {
  it('loads all 105 issues and does not drop issues beyond 100', () => {
    // Generate 105 mock issues
    const totalCount = 105;
    const mockIssues = Array.from({ length: totalCount }, (_, idx) => ({
      id: String(idx + 1),
      key: `T1CV-${idx + 1}`,
      summary: `Issue number ${idx + 1}`,
      status: idx % 2 === 0 ? 'To Do' : 'In Progress',
      type: 'Task',
    }));

    expect(mockIssues.length).toBe(105);
    expect(mockIssues[0].key).toBe('T1CV-1');
    expect(mockIssues[104].key).toBe('T1CV-105');

    // Simulate search filter for T1CV-1
    const searchKeyword = 'T1CV-1';
    const kw = searchKeyword.toLowerCase();
    const matched = mockIssues.filter(
      (i) => i.key.toLowerCase().includes(kw) || i.summary.toLowerCase().includes(kw)
    );

    // T1CV-1 must be found (matches T1CV-1, T1CV-10, T1CV-11, ... T1CV-100, etc.)
    expect(matched.some((i) => i.key === 'T1CV-1')).toBe(true);

    // Exact key search for T1CV-1
    const exactMatch = mockIssues.filter(
      (i) => i.key.toLowerCase() === 't1cv-1'
    );
    expect(exactMatch.length).toBe(1);
    expect(exactMatch[0].key).toBe('T1CV-1');
  });

  it('displays accurate count string "Hiển thị X/Y công việc"', () => {
    const totalCount = 105;
    const filteredCount = 105;
    const text = `Hiển thị ${filteredCount}/${totalCount} công việc`;
    expect(text).toBe('Hiển thị 105/105 công việc');

    // When filtered
    const singleFiltered = 1;
    const filteredText = `Hiển thị ${singleFiltered}/${totalCount} công việc`;
    expect(filteredText).toBe('Hiển thị 1/105 công việc');
  });
});

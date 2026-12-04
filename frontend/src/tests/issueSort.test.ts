import { describe, it, expect } from 'vitest';
import { compareIssueKeys, sortIssues } from '../features/issues/utils/issueSort';

const SAMPLE_FILTERED_BUGS = [
  {
    key: 'DEBUG-10',
    summary: 'Lỗi hiển thị danh sách',
    status: 'In Progress',
    priority: 'LOW',
    dueDate: '2026-12-20',
  },
  {
    key: 'DEBUG-2',
    summary: 'Fix bug đăng nhập',
    status: 'To Do',
    priority: 'HIGHEST',
    dueDate: '2026-12-05',
  },
  {
    key: 'DEBUG-1',
    summary: 'Cập nhật biểu mẫu',
    status: 'Done',
    priority: 'HIGH',
    dueDate: undefined,
  },
];

describe('issueSort - sorting filtered and searched results', () => {
  it('sorts naturally by key (DEBUG-1 < DEBUG-2 < DEBUG-10) in both directions', () => {
    expect(compareIssueKeys('DEBUG-2', 'DEBUG-10')).toBeLessThan(0);

    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'key', 'asc').map((i) => i.key)).toEqual([
      'DEBUG-1',
      'DEBUG-2',
      'DEBUG-10',
    ]);
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'key', 'desc').map((i) => i.key)).toEqual([
      'DEBUG-10',
      'DEBUG-2',
      'DEBUG-1',
    ]);
  });

  it('sorts by summary in Vietnamese alphabetical order asc/desc', () => {
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'summary', 'asc').map((i) => i.key)).toEqual([
      'DEBUG-1', // Cập nhật
      'DEBUG-2', // Fix bug
      'DEBUG-10', // Lỗi
    ]);
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'summary', 'desc').map((i) => i.key)).toEqual([
      'DEBUG-10',
      'DEBUG-2',
      'DEBUG-1',
    ]);
  });

  it('sorts by status asc/desc', () => {
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'status', 'asc').map((i) => i.status)).toEqual([
      'Done',
      'In Progress',
      'To Do',
    ]);
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'status', 'desc').map((i) => i.status)).toEqual([
      'To Do',
      'In Progress',
      'Done',
    ]);
  });

  it('sorts by priority semantic rank (LOWEST -> HIGHEST asc, HIGHEST -> LOWEST desc)', () => {
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'priority', 'asc').map((i) => i.priority)).toEqual([
      'LOW',
      'HIGH',
      'HIGHEST',
    ]);
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'priority', 'desc').map((i) => i.priority)).toEqual([
      'HIGHEST',
      'HIGH',
      'LOW',
    ]);
  });

  it('sorts by dueDate asc/desc while keeping items without dueDate at the bottom', () => {
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'dueDate', 'asc').map((i) => i.key)).toEqual([
      'DEBUG-2', // 2026-12-05
      'DEBUG-10', // 2026-12-20
      'DEBUG-1', // missing
    ]);
    expect(sortIssues(SAMPLE_FILTERED_BUGS, 'dueDate', 'desc').map((i) => i.key)).toEqual([
      'DEBUG-10', // 2026-12-20
      'DEBUG-2', // 2026-12-05
      'DEBUG-1', // missing still at bottom
    ]);
  });
});

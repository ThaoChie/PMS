import { describe, it, expect } from 'vitest';
import {
  countOpenBugs,
  countOpenIssues,
  countOverdueIssues,
  countPendingApprovalIssues,
  isIssueDone,
} from '../features/dashboard/dashboardStats';
import { getLocalTodayKey, isDueDateOverdue } from '../utils/dateUtils';

describe('dashboardStats', () => {
  it('returns 0 when all 3 BUG issues are Done (no red risk state)', () => {
    const issues = [
      { type: 'BUG', status: 'Done', statusCategory: 'DONE' },
      { type: 'BUG', status: 'Done', statusCategory: 'DONE' },
      { type: 'BUG', status: 'Hoàn thành', statusCategory: 'DONE' },
    ];
    expect(countOpenBugs(issues)).toBe(0);
  });

  it('excludes BUG issues in custom DONE statusCategory even if status name is custom', () => {
    const issues = [
      { type: 'BUG', status: 'Resolved', statusCategory: 'DONE' },
      { type: 'BUG', status: 'In Progress', statusCategory: 'IN_PROGRESS' },
      { type: 'TASK', status: 'To Do', statusCategory: 'TODO' },
    ];
    expect(countOpenBugs(issues)).toBe(1);
    expect(isIssueDone({ status: 'Resolved', statusCategory: 'DONE' })).toBe(true);
  });

  it('counts only unfinished BUG issues across statuses', () => {
    const issues = [
      { type: 'BUG', status: 'To Do' },
      { type: 'BUG', status: 'In Progress' },
      { type: 'BUG', status: 'Pending Approval' },
      { type: 'BUG', status: 'Done' },
      { type: 'STORY', status: 'To Do' },
    ];
    expect(countOpenBugs(issues)).toBe(3);
  });

  it('does not treat issues due today as overdue (even late in the day in UTC+7)', () => {
    const todayEveningLocal = new Date(2026, 10, 29, 23, 30, 0); // 2026-11-29 23:30 local
    expect(getLocalTodayKey(todayEveningLocal)).toBe('2026-11-29');

    expect(isDueDateOverdue('2026-11-29', todayEveningLocal)).toBe(false);
    expect(isDueDateOverdue('2026-11-30', todayEveningLocal)).toBe(false);
    expect(isDueDateOverdue('2026-11-28', todayEveningLocal)).toBe(true);

    const issues = [
      { type: 'TASK', status: 'To Do', dueDate: '2026-11-29' }, // due today -> not overdue
      { type: 'TASK', status: 'Done', dueDate: '2026-11-28' }, // past due but Done -> not overdue
      { type: 'BUG', status: 'In Progress', dueDate: '2026-11-28' }, // past due and open -> overdue
    ];

    expect(countOverdueIssues(issues, todayEveningLocal)).toBe(1);
    expect(countOverdueIssues([{ type: 'TASK', status: 'To Do', dueDate: '2026-11-29' }], todayEveningLocal)).toBe(0);
  });

  it('excludes custom DONE-category statuses (Hoàn tất, Closed, Resolved) from open and overdue counts', () => {
    const today = new Date(2026, 11, 1, 10, 0, 0); // 2026-12-01
    const issues = [
      { type: 'TASK', status: 'Hoàn tất', statusCategory: 'DONE', dueDate: '2026-11-28' },
      { type: 'BUG', status: 'Closed', statusCategory: 'DONE', dueDate: '2026-11-29' },
      { type: 'STORY', status: 'Resolved', statusCategory: 'DONE', dueDate: '2026-12-01' },
      { type: 'TASK', status: 'To Do', statusCategory: 'TODO', dueDate: '2026-12-01' },
      { type: 'BUG', status: 'In Progress', statusCategory: 'IN_PROGRESS', dueDate: '2026-11-30' },
    ];

    expect(countOpenIssues(issues)).toBe(2);
    expect(countOverdueIssues(issues, today)).toBe(1);
    expect(countOpenBugs(issues)).toBe(1);
  });

  it('accurately counts all 4 KPI cards when a project has > 100 issues (e.g., 120 -> 121)', () => {
    const today = new Date(2026, 11, 1, 10, 0, 0); // 2026-12-01
    // Create 120 open issues (and verify bugs, pending approval, and overdue issues beyond item 100)
    const issues = Array.from({ length: 120 }, (_, idx) => {
      if (idx === 105) {
        return {
          type: 'BUG',
          status: 'Pending Approval',
          statusCategory: 'IN_PROGRESS',
          dueDate: '2026-11-30',
        };
      }
      if (idx === 119) {
        return {
          type: 'BUG',
          status: 'Chờ xác nhận',
          statusCategory: 'IN_PROGRESS',
          dueDate: '2026-11-29',
        };
      }
      return {
        type: 'TASK',
        status: 'To Do',
        statusCategory: 'TODO',
        dueDate: '2026-12-05',
      };
    });

    expect(countOpenIssues(issues)).toBe(120);
    expect(countOpenBugs(issues)).toBe(2);
    expect(countPendingApprovalIssues(issues)).toBe(2);
    expect(countOverdueIssues(issues, today)).toBe(2);

    // Adding issue #121 increments open count from 120 to 121
    const withNewIssue = [
      ...issues,
      { type: 'TASK', status: 'To Do', statusCategory: 'TODO', dueDate: '2026-12-01' },
    ];
    expect(countOpenIssues(withNewIssue)).toBe(121);
    expect(countOverdueIssues(withNewIssue, today)).toBe(2);
  });
});

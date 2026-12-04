import { describe, it, expect } from 'vitest';
import {
  buildStatusCategoryMap,
  getIssueTypeDisplay,
  getStatusCategoryBadgeClass,
} from '../constants/enums';
import {
  getAssigneeDisplayName,
  getChildIssues,
  getIssueTableEmptyMessage,
} from '../features/issues/components/IssueTable';
import { shouldResetFiltersOnProjectSwitch } from '../utils/filterNavigation';
import type { Issue } from '../types';

describe('IssueList 8A/8B/8C/8D fixes', () => {
  it('(8A) shouldResetFiltersOnProjectSwitch only resets when switching between defined projects', () => {
    expect(shouldResetFiltersOnProjectSwitch(undefined, '2')).toBe(false);
    expect(shouldResetFiltersOnProjectSwitch(null, '2')).toBe(false);
    expect(shouldResetFiltersOnProjectSwitch('2', '2')).toBe(false);
    expect(shouldResetFiltersOnProjectSwitch(2, '2')).toBe(false);

    expect(shouldResetFiltersOnProjectSwitch('2', '5')).toBe(true);
    expect(shouldResetFiltersOnProjectSwitch(2, 5)).toBe(true);
  });

  it('(8B) getIssueTableEmptyMessage distinguishes empty project from empty filtered results', () => {
    expect(getIssueTableEmptyMessage(false)).toBe('Dự án chưa có công việc nào');
    expect(getIssueTableEmptyMessage(true)).toBe('Không có công việc nào khớp với bộ lọc');
    expect(getIssueTableEmptyMessage(false, true)).toBe('Đang tải danh sách công việc...');
  });

  it('(8C) getChildIssues preserves subtask priority, type, and statusCategory when parent is filtered alone', () => {
    const parentTask: Issue = {
      id: '5',
      key: 'DEBUG-5',
      summary: 'Parent Task',
      description: '',
      type: 'TASK',
      status: 'In Progress',
      statusCategory: 'IN_PROGRESS',
      priority: 'MEDIUM',
      reporter: { id: '1', name: 'A', role: 'member', email: 'a@example.com' },
      labels: [],
      attachments: [],
      subtasks: [
        {
          id: '6',
          key: 'DEBUG-6',
          summary: 'Urgent Subtask',
          type: 'SUB_TASK',
          priority: 'HIGHEST',
          status: 'Closed' as any,
          statusCategory: 'DONE',
          assignee: { id: '2', name: 'B', role: 'member', email: 'b@example.com', initials: 'B' },
        },
        {
          id: '7',
          key: 'DEBUG-7',
          summary: 'High Bug Child',
          type: 'BUG',
          priority: 'HIGH',
          status: 'To Do',
          statusCategory: 'TODO',
        },
      ],
      linkedIssues: [],
      comments: [],
      projectId: '1',
      createdAt: '',
      updatedAt: '',
    };

    // Filtering Type=TASK means allIssues only contains DEBUG-5, NOT DEBUG-6/DEBUG-7
    const children = getChildIssues(parentTask, [parentTask]);
    expect(children).toHaveLength(2);
    expect(children[0].priority).toBe('HIGHEST');
    expect(children[0].type).toBe('SUB_TASK');
    expect(children[0].statusCategory).toBe('DONE');
    expect(children[1].priority).toBe('HIGH');
    expect(children[1].type).toBe('BUG');
  });

  it('(8D) getIssueTypeDisplay and getStatusCategoryBadgeClass normalize types and workflow status colors', () => {
    expect(getIssueTypeDisplay('BUG').label).toBe('Bug');
    expect(getIssueTypeDisplay('TASK').label).toBe('Task');
    expect(getIssueTypeDisplay('STORY').label).toBe('Story');
    expect(getIssueTypeDisplay('EPIC').label).toBe('Epic');
    expect(getIssueTypeDisplay('SUB_TASK').label).toBe('Sub-task');
    expect(getIssueTypeDisplay('SUB-TASK').label).toBe('Sub-task');
    expect(getIssueTypeDisplay('BUG').badgeClass).toContain('#E53E3E');

    const map = buildStatusCategoryMap([
      { name: 'Closed', category: 'DONE' },
      { name: 'Hoàn tất', category: 'DONE' },
      { name: 'Đang kiểm thử', category: 'IN_PROGRESS' },
      { name: 'Mới tạo', category: 'TODO' },
    ]);

    expect(getStatusCategoryBadgeClass('Closed', 'DONE')).toContain('emerald');
    expect(getStatusCategoryBadgeClass('Hoàn tất', undefined, map)).toContain('emerald');
    expect(getStatusCategoryBadgeClass('Đang kiểm thử', undefined, map)).toContain('blue');
    expect(getStatusCategoryBadgeClass('Mới tạo', undefined, map)).toContain('gray');
  });

  it('getAssigneeDisplayName preserves full Vietnamese names instead of splitting first word', () => {
    expect(getAssigneeDisplayName({ name: 'Thị Thanh Xuân Lại' })).toBe('Thị Thanh Xuân Lại');
    expect(getAssigneeDisplayName({ fullName: 'Nguyễn Văn An', name: 'Nguyễn Văn An' })).toBe(
      'Nguyễn Văn An',
    );
    expect(getAssigneeDisplayName({ fullName: 'Nguyễn Thị Bình' })).toBe('Nguyễn Thị Bình');
    expect(getAssigneeDisplayName({ email: 'binh@example.com' })).toBe('binh@example.com');
    expect(getAssigneeDisplayName(undefined)).toBe('');
  });
});

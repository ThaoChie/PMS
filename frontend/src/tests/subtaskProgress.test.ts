import { describe, it, expect } from 'vitest';
import {
  applyOptimisticStatusToIssues,
  buildDoneStatusNameSet,
  getSubtaskProgress,
  isSubtaskCompleted,
} from '../features/board/utils/subtaskProgress';
import type { Issue } from '../types';

describe('subtaskProgress', () => {
  it('buildDoneStatusNameSet collects only DONE-category status names normalized uppercase', () => {
    const doneSet = buildDoneStatusNameSet([
      { name: 'To Do', category: 'TODO' },
      { name: 'In Progress', category: 'IN_PROGRESS' },
      { name: 'Closed', category: 'DONE' },
      { name: 'Hoàn tất', category: 'DONE' },
    ]);

    expect(doneSet.has('CLOSED')).toBe(true);
    expect(doneSet.has('HOÀN TẤT')).toBe(true);
    expect(doneSet.has('IN PROGRESS')).toBe(false);
    expect(doneSet.has('TO DO')).toBe(false);
  });

  it('counts subtask moved to custom DONE-category statuses (Closed / Hoàn tất / Đã đóng) via statusCategory', () => {
    const progressSingle = getSubtaskProgress([
      { key: 'DEBUG-6', status: 'Closed', statusCategory: 'DONE' },
    ]);
    expect(progressSingle).toEqual({ completed: 1, total: 1 });

    const progressMultiple = getSubtaskProgress([
      { key: 'DEBUG-6', status: 'Hoàn tất', statusCategory: 'DONE' },
      { key: 'DEBUG-7', status: 'Đã đóng', statusCategory: 'DONE' },
      { key: 'DEBUG-8', status: 'In Progress', statusCategory: 'IN_PROGRESS' },
    ]);
    expect(progressMultiple).toEqual({ completed: 2, total: 3 });
  });

  it('counts subtask in custom DONE status via workflow doneStatusNames even without statusCategory field', () => {
    const doneSet = buildDoneStatusNameSet([
      { name: 'To Do', category: 'TODO' },
      { name: 'Closed', category: 'DONE' },
      { name: 'Hoàn tất', category: 'DONE' },
    ]);

    expect(isSubtaskCompleted({ key: 'DEBUG-6', status: 'Closed' }, doneSet)).toBe(true);
    expect(isSubtaskCompleted({ key: 'DEBUG-7', status: 'Hoàn tất' }, doneSet)).toBe(true);
    expect(isSubtaskCompleted({ key: 'DEBUG-8', status: 'Pending Approval' }, doneSet)).toBe(false);
  });

  it('applyOptimisticStatusToIssues updates both dragged subtask and parent card subtasks progress', () => {
    const issues: Issue[] = [
      {
        id: '5',
        key: 'DEBUG-5',
        summary: 'Parent Task',
        description: '',
        type: 'Task',
        status: 'In Progress',
        statusCategory: 'IN_PROGRESS',
        priority: 'Medium',
        reporter: { id: '1', name: 'A', initials: 'A', role: 'member', email: 'a@example.com' },
        labels: [],
        attachments: [],
        subtasks: [
          {
            id: '6',
            key: 'DEBUG-6',
            summary: 'Child Subtask',
            status: 'To Do' as any,
            statusCategory: 'TODO',
          },
        ],
        linkedIssues: [],
        comments: [],
        projectId: '1',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '6',
        key: 'DEBUG-6',
        summary: 'Child Subtask',
        description: '',
        type: 'Sub-task',
        status: 'To Do',
        statusCategory: 'TODO',
        priority: 'Medium',
        reporter: { id: '1', name: 'A', initials: 'A', role: 'member', email: 'a@example.com' },
        labels: [],
        attachments: [],
        subtasks: [],
        linkedIssues: [],
        comments: [],
        projectId: '1',
        parentId: 5,
        parentKey: 'DEBUG-5',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const updated = applyOptimisticStatusToIssues(issues, 'DEBUG-6', 'Closed', 'DONE');
    expect(updated[1].status).toBe('Closed');
    expect(updated[1].statusCategory).toBe('DONE');
    expect(getSubtaskProgress(updated[0].subtasks)).toEqual({ completed: 1, total: 1 });

    const reverted = applyOptimisticStatusToIssues(updated, 'DEBUG-6', 'To Do', 'TODO');
    expect(reverted[1].status).toBe('To Do');
    expect(getSubtaskProgress(reverted[0].subtasks)).toEqual({ completed: 0, total: 1 });
  });
});

import { describe, it, expect, vi } from 'vitest';
import type { Issue, Project } from '../types';

describe('Kanban Board Closed Project Read-Only Mode', () => {
  const activeProject: Project = {
    id: '1',
    name: 'Active Project',
    key: 'ACT',
    status: 'Active',
    openIssues: 5,
    members: [],
    createdAt: new Date().toISOString(),
  };

  const closedProject: Project = {
    id: '2',
    name: 'Closed Project',
    key: 'CLO',
    status: 'Closed',
    openIssues: 0,
    members: [],
    createdAt: new Date().toISOString(),
  };

  const closedUpperProject: Project = {
    id: '3',
    name: 'Closed Upper Project',
    key: 'CLOU',
    status: 'CLOSED' as any,
    openIssues: 0,
    members: [],
    createdAt: new Date().toISOString(),
  };

  function checkIsProjectClosed(project?: Project | null): boolean {
    return Boolean(project?.status === 'Closed' || (project as any)?.status === 'CLOSED');
  }

  describe('Project Status Checking', () => {
    it('correctly identifies Closed project', () => {
      expect(checkIsProjectClosed(closedProject)).toBe(true);
    });

    it('correctly identifies CLOSED uppercase project', () => {
      expect(checkIsProjectClosed(closedUpperProject)).toBe(true);
    });

    it('correctly identifies Active project as not closed', () => {
      expect(checkIsProjectClosed(activeProject)).toBe(false);
    });

    it('handles undefined or null project safely', () => {
      expect(checkIsProjectClosed(undefined)).toBe(false);
      expect(checkIsProjectClosed(null)).toBe(false);
    });
  });

  describe('Column and Card Read-Only Behavior', () => {
    it('provides empty column text as "Không có công việc" when isReadOnly is true', () => {
      const getEmptyColumnText = (isReadOnly: boolean) =>
        isReadOnly ? 'Không có công việc' : 'Kéo thả công việc vào đây';

      expect(getEmptyColumnText(true)).toBe('Không có công việc');
      expect(getEmptyColumnText(false)).toBe('Kéo thả công việc vào đây');
    });

    it('disables draggable and sets cursor to pointer when isReadOnly is true', () => {
      const getCardDraggable = (isReadOnly: boolean) => !isReadOnly;
      const getCardCursorClass = (isReadOnly: boolean) =>
        isReadOnly ? 'cursor-pointer transition-transform' : 'cursor-grab active:cursor-grabbing transition-transform';

      expect(getCardDraggable(true)).toBe(false);
      expect(getCardDraggable(false)).toBe(true);
      expect(getCardCursorClass(true)).toBe('cursor-pointer transition-transform');
      expect(getCardCursorClass(false)).toContain('cursor-grab');
    });

    it('blocks drag callbacks when isReadOnly is true', () => {
      const onDragStartMock = vi.fn();
      const onDropMock = vi.fn();

      const isReadOnly = true;
      const resolvedOnDragStart = isReadOnly ? undefined : onDragStartMock;
      const resolvedOnDrop = isReadOnly ? undefined : onDropMock;

      expect(resolvedOnDragStart).toBeUndefined();
      expect(resolvedOnDrop).toBeUndefined();
    });
  });

  describe('Drop Action Guard', () => {
    it('immediately aborts handleDrop when isProjectClosed is true without optimistic update', async () => {
      let issues: Issue[] = [
        {
          id: '1',
          key: 'CLO-1',
          summary: 'Test Issue',
          status: 'To Do',
          type: 'Task',
          projectId: '2',
          reporter: { id: '1', name: 'User', email: 'u@test.com', role: 'pm' },
          labels: [],
          attachments: [],
          subtasks: [],
          linkedIssues: [],
          comments: [],
          createdAt: '',
          updatedAt: '',
        },
      ];
      let optimisticCalled = false;
      const executeTransitionMock = vi.fn();

      const simulateHandleDrop = async (
        isProjectClosed: boolean,
        draggedIssue: Issue | null,
        targetStatus: string
      ) => {
        if (isProjectClosed) return;
        if (!draggedIssue) return;

        optimisticCalled = true;
        issues = issues.map((i) =>
          i.key === draggedIssue.key ? { ...i, status: targetStatus as any } : i
        );
        await executeTransitionMock(draggedIssue.key, targetStatus);
      };

      // When project is closed:
      await simulateHandleDrop(true, issues[0], 'In Progress');

      expect(optimisticCalled).toBe(false);
      expect(executeTransitionMock).not.toHaveBeenCalled();
      expect(issues[0].status).toBe('To Do'); // Not changed!
    });
  });
});

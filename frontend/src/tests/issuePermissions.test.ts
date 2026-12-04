import { describe, it, expect } from 'vitest';
import {
  canEditIssueOrCreateSubtask,
  isProjectStatusClosed,
} from '../features/issues/utils/issuePermissions';
import type { Issue, Project, User } from '../types';

function makeProject(id: string, status: 'Active' | 'Closed', myRole: 'pm' | 'developer' | 'qa'): Project {
  return {
    id,
    name: `Project ${id}`,
    key: `P${id}`,
    description: '',
    status,
    color: '#1A1A1A',
    icon: 'folder',
    openIssues: 1,
    memberCount: 2,
    members: [],
    createdAt: '',
    myRole,
  };
}

function makeIssue(projectId: string, reporterId: string, assigneeId?: string): Pick<Issue, 'projectId' | 'reporter' | 'assignee'> {
  return {
    projectId,
    reporter: { id: reporterId, name: 'Reporter', role: 'member', email: 'r@example.com' },
    assignee: assigneeId
      ? { id: assigneeId, name: 'Assignee', role: 'member', email: 'a@example.com' }
      : undefined,
  };
}

describe('issuePermissions - quick add subtask & closed project guards', () => {
  const devUser: User = { id: '10', name: 'Dev', role: 'developer', email: 'dev@example.com' };
  const pmUser: User = { id: '1', name: 'PM', role: 'pm', email: 'pm@example.com' };
  const adminUser: User = { id: '99', name: 'Admin', role: 'admin', email: 'admin@example.com' };

  it('denies quick-add subtask for everyone when the project is CLOSED', () => {
    const closedProj = makeProject('5', 'Closed', 'pm');
    const issue = makeIssue('5', '1', '10');

    expect(isProjectStatusClosed(closedProj)).toBe(true);
    expect(
      canEditIssueOrCreateSubtask({
        issue,
        currentUser: pmUser,
        currentProject: closedProj,
      }),
    ).toBe(false);
    expect(
      canEditIssueOrCreateSubtask({
        issue,
        currentUser: devUser,
        currentProject: closedProj,
      }),
    ).toBe(false);
    expect(
      canEditIssueOrCreateSubtask({
        issue,
        currentUser: adminUser,
        currentProject: closedProj,
      }),
    ).toBe(false);
  });

  it('denies quick-add subtask when a regular member is neither PM, reporter, nor assignee', () => {
    const activeProj = makeProject('2', 'Active', 'developer');
    const otherUsersIssue = makeIssue('2', '20', '30');

    expect(
      canEditIssueOrCreateSubtask({
        issue: otherUsersIssue,
        currentUser: devUser,
        currentProject: activeProj,
      }),
    ).toBe(false);
  });

  it('allows quick-add subtask on active project for reporter, assignee, PM, or admin', () => {
    const activeDevProj = makeProject('2', 'Active', 'developer');
    const activePmProj = makeProject('2', 'Active', 'pm');

    expect(
      canEditIssueOrCreateSubtask({
        issue: makeIssue('2', '10', '30'),
        currentUser: devUser,
        currentProject: activeDevProj,
      }),
    ).toBe(true);

    expect(
      canEditIssueOrCreateSubtask({
        issue: makeIssue('2', '20', '10'),
        currentUser: devUser,
        currentProject: activeDevProj,
      }),
    ).toBe(true);

    expect(
      canEditIssueOrCreateSubtask({
        issue: makeIssue('2', '20', '30'),
        currentUser: pmUser,
        currentProject: activePmProj,
      }),
    ).toBe(true);
  });

  it('respects closed status of issue.projectId when viewing multi-project results', () => {
    const activeProj = makeProject('1', 'Active', 'pm');
    const closedProj = makeProject('2', 'Closed', 'pm');

    expect(
      canEditIssueOrCreateSubtask({
        issue: makeIssue('2', '1', '1'),
        currentUser: pmUser,
        currentProject: activeProj,
        projects: [activeProj, closedProj],
      }),
    ).toBe(false);
  });
});

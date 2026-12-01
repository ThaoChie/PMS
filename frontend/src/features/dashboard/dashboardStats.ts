import { isDueDateOverdue } from '../../utils/dateUtils';

export interface DashboardStatIssueLike {
  type?: string;
  status?: string;
  statusCategory?: string;
  dueDate?: string;
}

export function getIssueStatusName(
  issue: Pick<DashboardStatIssueLike, 'status'>,
): string {
  const raw =
    typeof issue.status === 'object' && issue.status !== null
      ? (issue.status as any).name
      : issue.status;
  return String(raw || '').trim().toUpperCase();
}

export function isIssueDone(issue: Pick<DashboardStatIssueLike, 'status' | 'statusCategory'>): boolean {
  const categoryFromField = String(issue.statusCategory || '').trim().toUpperCase();
  const categoryFromStatusObj =
    typeof issue.status === 'object' && issue.status !== null
      ? String((issue.status as any).category || '').trim().toUpperCase()
      : '';
  if (categoryFromField === 'DONE' || categoryFromStatusObj === 'DONE') return true;
  const statusName = getIssueStatusName(issue);
  return statusName === 'DONE' || statusName === 'HOÀN THÀNH';
}

export function countOpenIssues(issues: ReadonlyArray<DashboardStatIssueLike>): number {
  return issues.filter((issue) => !isIssueDone(issue)).length;
}

export function countOpenBugs(issues: ReadonlyArray<DashboardStatIssueLike>): number {
  return issues.filter(
    (issue) => String(issue.type || '').trim().toUpperCase() === 'BUG' && !isIssueDone(issue),
  ).length;
}

export function countPendingApprovalIssues(
  issues: ReadonlyArray<DashboardStatIssueLike>,
): number {
  return issues.filter((issue) => {
    if (isIssueDone(issue)) return false;
    const statusName = getIssueStatusName(issue);
    return (
      statusName.includes('APPROVAL') ||
      statusName.includes('XÁC NHẬN') ||
      statusName.includes('PHÊ DUYỆT')
    );
  }).length;
}

export function countOverdueIssues(
  issues: ReadonlyArray<DashboardStatIssueLike>,
  now: Date = new Date(),
): number {
  return issues.filter(
    (issue) => isDueDateOverdue(issue.dueDate, now) && !isIssueDone(issue),
  ).length;
}

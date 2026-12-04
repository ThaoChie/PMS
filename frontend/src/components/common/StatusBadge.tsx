import React from 'react';
import type { IssueStatus } from '../../types';
import { getStatusCategoryBadgeClass } from '../../constants/enums';

interface StatusBadgeProps {
  status: IssueStatus | string;
  statusCategory?: string;
  className?: string;
}

export default function StatusBadge({ status, statusCategory, className = '' }: StatusBadgeProps) {
  const badgeStyles = getStatusCategoryBadgeClass(status, statusCategory);

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${badgeStyles} ${className}`}
    >
      {status}
    </span>
  );
}

export interface TransitionOptionLike {
  id: string | number;
  name?: string;
  toStatusName?: string;
  to?: string;
}

/**
 * Matches an available workflow transition returned by the server against the target column status.
 * Strictly requires an explicit transition to the target status; never bypasses workflow rules by role.
 */
export function findTransitionForTargetStatus<T extends TransitionOptionLike>(
  availableTransitions: T[],
  targetStatusName: string,
): T | undefined {
  const targetLower = targetStatusName.trim().toLowerCase();
  if (!targetLower) return undefined;

  return availableTransitions.find((t) => {
    const dest = (t.toStatusName || t.to || '').trim().toLowerCase();
    if (dest) {
      return dest === targetLower;
    }
    return (t.name || '').trim().toLowerCase() === targetLower;
  });
}

/**
 * Executes a board transition confirmed via TransitionModal.
 * Only updates board state, closes the modal, shows success toast, and reloads once
 * AFTER the API call resolves; rejects cleanly on error so the modal stays open with user input intact.
 */
export async function executePendingBoardTransition(params: {
  issueKey: string;
  transitionId: string | number;
  toStatus: string;
  targetCategory?: string;
  fields?: Record<string, any>;
  comment?: string;
  sendEmail?: boolean;
  executeTransitionFn: (
    issueKey: string,
    transitionId: string,
    fields?: Record<string, any>,
    comment?: string,
    sendEmail?: boolean,
  ) => Promise<any>;
  applyOptimisticMove: (issueKey: string, toStatus: string, targetCategory?: string) => void;
  closeModal: () => void;
  notifySuccess: (msg: string) => void;
  reloadBoard: () => Promise<void> | void;
}): Promise<void> {
  await params.executeTransitionFn(
    params.issueKey,
    String(params.transitionId),
    params.fields,
    params.comment,
    params.sendEmail,
  );
  params.applyOptimisticMove(params.issueKey, params.toStatus, params.targetCategory);
  params.closeModal();
  params.notifySuccess(`Đã chuyển trạng thái ${params.issueKey} sang "${params.toStatus}"`);
  await params.reloadBoard();
}

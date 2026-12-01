import { describe, it, expect, vi } from 'vitest';
import {
  executePendingBoardTransition,
  findTransitionForTargetStatus,
  type TransitionOptionLike,
} from '../features/board/utils/boardTransition';
import {
  extractTransitionErrorMessage,
  submitTransitionWithGuard,
} from '../features/workflow/utils/transitionSubmit';

describe('boardTransition', () => {
  it('returns undefined when To Do has no transition to Done (blocks PM direct drag)', () => {
    const availableFromTodo: TransitionOptionLike[] = [
      { id: 10, name: 'Start Progress', toStatusName: 'In Progress' },
    ];

    expect(findTransitionForTargetStatus(availableFromTodo, 'Done')).toBeUndefined();
    expect(findTransitionForTargetStatus(availableFromTodo, 'Pending Approval')).toBeUndefined();
  });

  it('finds valid transition to Done when workflow explicitly defines it (including APPROVE)', () => {
    const availableFromPending: TransitionOptionLike[] = [
      { id: 20, name: 'Approve', toStatusName: 'Done' },
      { id: 21, name: 'Reject', toStatusName: 'In Progress' },
    ];

    const matched = findTransitionForTargetStatus(availableFromPending, 'done');
    expect(matched?.id).toBe(20);
  });

  it('does not falsely match transition name if toStatusName points to a different status', () => {
    const transitions: TransitionOptionLike[] = [
      { id: 30, name: 'Done', toStatusName: 'In Progress' },
    ];

    expect(findTransitionForTargetStatus(transitions, 'Done')).toBeUndefined();
    expect(findTransitionForTargetStatus(transitions, 'In Progress')?.id).toBe(30);
  });

  it('identifies transition with requiredFields', () => {
    const transitions: (TransitionOptionLike & { requiredFields?: string })[] = [
      { id: 40, name: 'Submit for Review', toStatusName: 'Pending Approval', requiredFields: 'Link bằng chứng' },
    ];

    const matched = findTransitionForTargetStatus(transitions, 'Pending Approval');
    expect(matched?.requiredFields).toBe('Link bằng chứng');
  });

  it('identifies transition without requiredFields for direct execution', () => {
    const transitions: (TransitionOptionLike & { requiredFields?: string })[] = [
      { id: 41, name: 'Start Work', toStatusName: 'In Progress' },
    ];

    const matched = findTransitionForTargetStatus(transitions, 'In Progress');
    expect((matched as any)?.requiredFields).toBeUndefined();
  });

  it('submitTransitionWithGuard keeps modal open, formats error, and allows retry when API fails', async () => {
    let submitting = false;
    let errorMsg: string | null = null;

    const ok = await submitTransitionWithGuard({
      isSubmitting: submitting,
      setSubmitting: (v) => {
        submitting = v;
      },
      setErrorMsg: (m) => {
        errorMsg = m;
      },
      execute: async () => {
        expect(submitting).toBe(true);
        throw new Error('Network Error');
      },
    });

    expect(ok).toBe(false);
    expect(submitting).toBe(false);
    expect(errorMsg).toBe('Mất kết nối mạng. Vui lòng kiểm tra kết nối và thử lại.');

    const blocked = await submitTransitionWithGuard({
      isSubmitting: true,
      setSubmitting: () => {},
      setErrorMsg: () => {},
      execute: async () => {
        throw new Error('Should not execute while already submitting');
      },
    });
    expect(blocked).toBe(false);

    expect(extractTransitionErrorMessage({ response: { data: { message: 'Dự án đã đóng' } } })).toBe(
      'Dự án đã đóng',
    );
  });

  it('executePendingBoardTransition keeps modal open without reload on failure and reloads once after slow success', async () => {
    const closeModal = vi.fn();
    const applyOptimisticMove = vi.fn();
    const notifySuccess = vi.fn();
    const reloadBoard = vi.fn();

    // Case A: API error -> modal remains open, no move/toast/reload
    await expect(
      executePendingBoardTransition({
        issueKey: 'DEBUG-10',
        transitionId: 99,
        toStatus: 'Done',
        targetCategory: 'DONE',
        fields: { resolution: 'Fixed' },
        comment: 'Long note preserved',
        executeTransitionFn: async () => {
          throw new Error('Network Error');
        },
        applyOptimisticMove,
        closeModal,
        notifySuccess,
        reloadBoard,
      }),
    ).rejects.toThrow('Network Error');

    expect(closeModal).not.toHaveBeenCalled();
    expect(applyOptimisticMove).not.toHaveBeenCalled();
    expect(notifySuccess).not.toHaveBeenCalled();
    expect(reloadBoard).not.toHaveBeenCalled();

    // Case B: Slow async resolution -> stays open until resolved, then moves card, closes, notifies, reloads once
    let resolveApi!: () => void;
    const apiPromise = new Promise<void>((res) => {
      resolveApi = res;
    });

    const pendingPromise = executePendingBoardTransition({
      issueKey: 'DEBUG-10',
      transitionId: 99,
      toStatus: 'Done',
      targetCategory: 'DONE',
      fields: { resolution: 'Fixed' },
      comment: 'Done cleanly',
      executeTransitionFn: () => apiPromise,
      applyOptimisticMove,
      closeModal,
      notifySuccess,
      reloadBoard,
    });

    // Still in-flight: modal must not close yet
    expect(closeModal).not.toHaveBeenCalled();
    expect(reloadBoard).not.toHaveBeenCalled();

    resolveApi();
    await pendingPromise;

    expect(applyOptimisticMove).toHaveBeenCalledTimes(1);
    expect(applyOptimisticMove).toHaveBeenCalledWith('DEBUG-10', 'Done', 'DONE');
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(notifySuccess).toHaveBeenCalledTimes(1);
    expect(reloadBoard).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect } from 'vitest';
import type { WorkflowTransition, IssueStatus } from '../types';

describe('Transition Matrix and Editor synchronization', () => {
  it('synchronizes isApprovalStep change when toggling approval in matrix', () => {
    let transitions: WorkflowTransition[] = [
      {
        id: 't-1',
        from: 'To Do' as IssueStatus,
        to: 'Done' as IssueStatus,
        name: 'Chuyển sang Done',
        isApprovalStep: true,
        type: 'APPROVE',
      },
    ];

    let selectedTransition: WorkflowTransition | null = transitions[0];

    // Helper that resolves currentSelectedTransition matching WorkflowSettings logic
    const getCurrentSelectedTransition = () => {
      if (!selectedTransition) return null;
      return (
        transitions.find(
          (t) =>
            (t.id && selectedTransition?.id && String(t.id) === String(selectedTransition.id)) ||
            (t.from &&
              t.to &&
              selectedTransition?.from &&
              selectedTransition?.to &&
              t.from.trim().toLowerCase() === selectedTransition.from.trim().toLowerCase() &&
              t.to.trim().toLowerCase() === selectedTransition.to.trim().toLowerCase())
        ) || null
      );
    };

    expect(getCurrentSelectedTransition()?.isApprovalStep).toBe(true);

    // Simulate toggle in Matrix (Duyệt PM -> Thường)
    const fromClean = 'to do';
    const toClean = 'done';
    transitions = transitions.map((t) => {
      if (t.from.toLowerCase() === fromClean && t.to.toLowerCase() === toClean) {
        const nextApproval = !t.isApprovalStep;
        return {
          ...t,
          isApprovalStep: nextApproval,
          type: nextApproval ? 'APPROVE' : 'NORMAL',
        };
      }
      return t;
    });

    // The current selected transition passed to TransitionEditor immediately reflects false
    const syncedTransition = getCurrentSelectedTransition();
    expect(syncedTransition?.isApprovalStep).toBe(false);
    expect(syncedTransition?.type).toBe('NORMAL');

    // Simulate saving from TransitionEditor with new required field without losing the matrix toggle
    const handleSaveTransition = (requiresField?: string, isApprovalStep?: boolean) => {
      const activeTrans = syncedTransition;
      if (!activeTrans) return;
      const cleanField = requiresField && requiresField.trim() ? requiresField.trim() : undefined;
      const approval = !!isApprovalStep;
      transitions = transitions.map((t) => {
        if (t.id === activeTrans.id) {
          return {
            ...t,
            requiresField: cleanField,
            isApprovalStep: approval,
            type: approval ? 'APPROVE' : 'NORMAL',
          };
        }
        return t;
      });
    };

    // Save with the synced isApprovalStep value (false)
    handleSaveTransition('Lý do hoàn thành', syncedTransition?.isApprovalStep);

    expect(transitions[0].requiresField).toBe('Lý do hoàn thành');
    expect(transitions[0].isApprovalStep).toBe(false); // Does NOT revert to true!
  });

  it('resets approval checkbox and required field when switching to another transition with the same isApprovalStep', () => {
    const transA: WorkflowTransition = {
      id: 't-a',
      from: 'In Progress' as IssueStatus,
      to: 'To Do' as IssueStatus,
      name: 'Quay lại To Do',
      isApprovalStep: false,
      type: 'NORMAL',
      requiresField: '',
    };

    const transB: WorkflowTransition = {
      id: 't-b',
      from: 'To Do' as IssueStatus,
      to: 'In Progress' as IssueStatus,
      name: 'Bắt đầu làm',
      isApprovalStep: false,
      type: 'NORMAL',
      requiresField: '',
    };

    // Simulate TransitionEditor dependency tracking
    let editIsApproval = false;
    let editRequiresField = '';
    let prevApprovalDeps: unknown[] = [];
    let prevFieldDeps: unknown[] = [];

    const depsChanged = (prev: unknown[], next: unknown[]) =>
      prev.length !== next.length || next.some((v, i) => !Object.is(v, prev[i]));

    const syncEditor = (transition: WorkflowTransition | null) => {
      const nextApprovalDeps = [
        transition?.id,
        transition?.from,
        transition?.to,
        transition?.isApprovalStep,
      ];
      if (depsChanged(prevApprovalDeps, nextApprovalDeps)) {
        prevApprovalDeps = nextApprovalDeps;
        editIsApproval = transition ? Boolean(transition.isApprovalStep) : false;
      }

      const nextFieldDeps = [
        transition?.id,
        transition?.from,
        transition?.to,
        transition?.requiresField,
      ];
      if (depsChanged(prevFieldDeps, nextFieldDeps)) {
        prevFieldDeps = nextFieldDeps;
        editRequiresField = transition ? (transition.requiresField ?? '') : '';
      }
    };

    // 1. Select transition A (NORMAL -> isApprovalStep: false)
    syncEditor(transA);
    expect(editIsApproval).toBe(false);

    // 2. User ticks approval checkbox and types required field on A WITHOUT saving
    editIsApproval = true;
    editRequiresField = 'Nháp chưa lưu';

    // 3. Switch to transition B (also NORMAL -> isApprovalStep: false)
    syncEditor(transB);
    expect(editIsApproval).toBe(false);
    expect(editRequiresField).toBe('');

    // 4. Reverse case: switch between two APPROVE transitions after unchecking without saving
    const approveA: WorkflowTransition = { ...transA, id: 't-app-a', isApprovalStep: true, type: 'APPROVE' };
    const approveB: WorkflowTransition = { ...transB, id: 't-app-b', isApprovalStep: true, type: 'APPROVE' };

    syncEditor(approveA);
    expect(editIsApproval).toBe(true);

    editIsApproval = false; // Uncheck without saving
    syncEditor(approveB);
    expect(editIsApproval).toBe(true); // Must reset back to approveB's true state
  });

  it('resets selectedTransition, saveSuccess, and errorMessage when switching to another project', () => {
    let selectedTransition: WorkflowTransition | null = {
      id: 'projA-t1',
      from: 'To Do' as IssueStatus,
      to: 'In Progress' as IssueStatus,
      name: 'Bắt đầu làm',
      isApprovalStep: false,
      type: 'NORMAL',
    };
    let saveSuccess = true;
    let errorMessage: string | null = 'Lỗi dự án A';
    let lastProjectId: string | undefined = 'project-a';

    const onProjectChange = (nextProjectId: string | undefined) => {
      if (nextProjectId !== lastProjectId) {
        lastProjectId = nextProjectId;
        selectedTransition = null;
        saveSuccess = false;
        errorMessage = null;
      }
    };

    // Switch to project B (even if project B also has To Do -> In Progress)
    onProjectChange('project-b');

    expect(selectedTransition).toBeNull();
    expect(saveSuccess).toBe(false);
    expect(errorMessage).toBeNull();
  });
});

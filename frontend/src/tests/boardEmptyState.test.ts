import { describe, it, expect } from 'vitest';
import { getKanbanEmptyColumnText } from '../features/board/components/KanbanColumn';

describe('Kanban Board empty column & project state helpers', () => {
  it('shows "Không có công việc" instead of drag-and-drop prompt when board has 0 issues', () => {
    expect(getKanbanEmptyColumnText(false, false)).toBe('Không có công việc');
    expect(getKanbanEmptyColumnText(true, false)).toBe('Không có công việc');
  });

  it('shows "Kéo thả công việc vào đây" only when board is editable and has draggable issues elsewhere', () => {
    expect(getKanbanEmptyColumnText(false, true)).toBe('Kéo thả công việc vào đây');
    expect(getKanbanEmptyColumnText(true, true)).toBe('Không có công việc');
  });
});

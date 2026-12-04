import { describe, it, expect } from 'vitest';
import { buildCriteriaChips } from '../features/filters/utils/filterCriteriaChips';

describe('buildCriteriaChips', () => {
  it('resolves statusIds to human-readable status names using statusNameMap', () => {
    const chips = buildCriteriaChips(
      { statusIds: [12, '13'] },
      { '12': 'In Progress', '13': 'Done' },
    );
    expect(chips).toEqual(['Trạng thái: In Progress', 'Trạng thái: Done']);
  });

  it('formats issue types, priorities, and quick filters in Vietnamese', () => {
    const chips = buildCriteriaChips(
      {
        types: ['BUG', 'TASK'],
        priorities: ['HIGHEST', 'HIGH'],
        statusIds: [10],
        quick: 'MY_OPEN',
      },
      { '10': 'To Do' },
    );
    expect(chips).toEqual([
      'Loại: Bug (Lỗi)',
      'Loại: Task (Tác vụ)',
      'Trạng thái: To Do',
      'Ưu tiên: Khẩn cấp nhất',
      'Ưu tiên: Cao',
      'Lọc nhanh: Việc của tôi đang mở',
    ]);
  });

  it('avoids duplicate status labels when both statuses and statusIds are present', () => {
    const chips = buildCriteriaChips(
      { types: ['TASK'], statusIds: [10], statuses: ['To Do'] },
      { '10': 'To Do' },
    );
    expect(chips).toEqual(['Loại: Task (Tác vụ)', 'Trạng thái: To Do']);
  });

  it('falls back to raw statusId string when statusNameMap does not have it', () => {
    const chips = buildCriteriaChips({ statusIds: [99] }, {});
    expect(chips).toEqual(['Trạng thái: 99']);
  });
});

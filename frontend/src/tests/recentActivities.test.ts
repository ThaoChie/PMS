import { describe, it, expect } from 'vitest';
import { activityToItem } from '../features/dashboard/activityUtils';

describe('activityToItem', () => {
  it('formats Vietnamese status change activity cleanly without duplicating issueKey', () => {
    const item = activityToItem({
      id: '1',
      actor: 'Nguyễn Phương Thảo',
      action: 'đã chuyển DEMO-1 từ To Do sang In Progress',
      issueKey: 'DEMO-1',
      issueSummary: 'Sửa lỗi đăng nhập',
      timestamp: '2026-12-01T10:00:00Z',
    });

    expect(item.title).toBe('Nguyễn Phương Thảo đã chuyển DEMO-1 từ To Do sang In Progress');
    expect(item.description).toBe('Sửa lỗi đăng nhập');
    expect(item.issueKey).toBe('DEMO-1');
  });

  it('maps raw English action codes cleanly if encountered', () => {
    const item = activityToItem({
      id: '2',
      actor: 'Trần Minh',
      action: 'CREATE_ISSUE',
      issueKey: 'DEMO-2',
      issueSummary: 'Tạo giao diện mới',
      timestamp: '2026-12-01T10:05:00Z',
    });

    expect(item.title).toBe('Trần Minh đã tạo công việc DEMO-2');
    expect(item.description).toBe('Tạo giao diện mới');
    expect(item.issueKey).toBe('DEMO-2');
  });
});

import { describe, it, expect } from 'vitest';
import {
  ISSUE_TYPE_OPTIONS,
  STANDALONE_ISSUE_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  ISSUE_PRIORITY_OPTIONS,
  getPriorityDisplay,
} from '../constants/enums';

const BACKEND_ISSUE_TYPES = ['EPIC', 'TASK', 'BUG', 'STORY', 'SUB_TASK'];
const BACKEND_PRIORITIES = ['HIGHEST', 'HIGH', 'MEDIUM', 'LOW', 'LOWEST'];

describe('issueTypeOptions', () => {
  it('ISSUE_TYPE_OPTIONS only contains values matching backend IssueType enum including STORY', () => {
    for (const opt of ISSUE_TYPE_OPTIONS) {
      expect(BACKEND_ISSUE_TYPES).toContain(opt.value);
    }
    expect(ISSUE_TYPE_OPTIONS.some((o) => o.value === 'STORY')).toBe(true);
  });

  it('STANDALONE_ISSUE_TYPE_OPTIONS includes STORY and excludes SUB_TASK', () => {
    const values = STANDALONE_ISSUE_TYPE_OPTIONS.map((o) => o.value);
    expect(values).toEqual(['TASK', 'STORY', 'BUG', 'EPIC']);
    expect(values).toContain('STORY');
    expect(values).not.toContain('SUB_TASK');
  });

  it('ISSUE_PRIORITY_OPTIONS and PRIORITY_OPTIONS match backend Priority enum in exact order', () => {
    expect(ISSUE_PRIORITY_OPTIONS.map((o) => o.value)).toEqual(BACKEND_PRIORITIES);
    expect(PRIORITY_OPTIONS.map((o) => o.value)).toEqual(BACKEND_PRIORITIES);
    expect(ISSUE_PRIORITY_OPTIONS.map((o) => o.value)).not.toContain('CRITICAL');
  });

  it('getPriorityDisplay returns Vietnamese labels and distinct colors for all 5 priorities', () => {
    const highest = getPriorityDisplay('HIGHEST');
    const high = getPriorityDisplay('HIGH');
    const medium = getPriorityDisplay('MEDIUM');
    const low = getPriorityDisplay('LOW');
    const lowest = getPriorityDisplay('LOWEST');

    expect(highest.label).toBe('Khẩn cấp nhất');
    expect(high.label).toBe('Cao');
    expect(medium.label).toBe('Trung bình');
    expect(low.label).toBe('Thấp');
    expect(lowest.label).toBe('Rất thấp');

    // Distinct colors per level
    expect(highest.badgeClass).toContain('#E53E3E');
    expect(high.badgeClass).toContain('#D97706');
    expect(medium.badgeClass).toContain('#2563EB');
    expect(low.badgeClass).not.toBe(highest.badgeClass);
    expect(low.badgeClass).not.toBe(high.badgeClass);
    expect(low.badgeClass).not.toBe(medium.badgeClass);
    expect(lowest.badgeClass).not.toBe(medium.badgeClass);

    // Case-insensitive & CRITICAL alias support
    expect(getPriorityDisplay('High').label).toBe('Cao');
    expect(getPriorityDisplay('Medium').badgeClass).toBe(medium.badgeClass);
    expect(getPriorityDisplay('CRITICAL').label).toBe('Khẩn cấp nhất');
  });
});

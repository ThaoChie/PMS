import { describe, it, expect } from 'vitest';
import {
  extractFilterProjectIds,
  intersectFilterMembers,
  mergeUniqueMembers,
} from '../features/filters/utils/filterShareMembers';
import type { SavedFilter, User } from '../types';

const makeUser = (id: string, name: string): User => ({
  id,
  name,
  email: `${id}@example.com`,
  initials: name.slice(0, 2).toUpperCase(),
});

describe('filterShareMembers', () => {
  it('extractFilterProjectIds extracts unique projectIds from filter criteria', () => {
    const filter: SavedFilter = {
      id: '10',
      name: 'Lỗi dự án DEMO',
      owner: makeUser('1', 'Owner'),
      sharedWith: [],
      emailSubscription: false,
      filters: {
        projectIds: ['5', 5 as any, '7'],
      },
    };
    expect(extractFilterProjectIds(filter)).toEqual(['5', '7']);
  });

  it('extractFilterProjectIds supports legacy single projectId field', () => {
    const filter: SavedFilter = {
      id: '11',
      name: 'Single project',
      owner: makeUser('1', 'Owner'),
      sharedWith: [],
      emailSubscription: false,
      filters: { projectId: 9 } as any,
    };
    expect(extractFilterProjectIds(filter)).toEqual(['9']);
  });

  it('intersectFilterMembers returns only members present in all projects excluding current user', () => {
    const owner = makeUser('1', 'Owner');
    const userA = makeUser('2', 'Nguyen Van A');
    const userB = makeUser('3', 'Tran Thi B');
    const userBoth = makeUser('4', 'Le Van C');

    const projectAMembers = [owner, userA, userBoth];
    const projectBMembers = [owner, userB, userBoth];

    expect(intersectFilterMembers([projectAMembers], '1')).toEqual([userA, userBoth]);
    expect(intersectFilterMembers([projectAMembers, projectBMembers], '1')).toEqual([userBoth]);
  });

  it('mergeUniqueMembers deduplicates users across projects and excludes current user', () => {
    const owner = makeUser('1', 'Owner');
    const userA = makeUser('2', 'Nguyen Van A');
    const userB = makeUser('3', 'Tran Thi B');

    expect(mergeUniqueMembers([[owner, userA], [userA, userB]], '1')).toEqual([userA, userB]);
  });
});

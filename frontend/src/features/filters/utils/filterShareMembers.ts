import type { SavedFilter, User } from '../../../types';

/**
 * Extracts unique, non-empty project IDs attached to a saved filter's criteria.
 */
export function extractFilterProjectIds(filter: SavedFilter | null | undefined): string[] {
  if (!filter?.filters) return [];
  const rawIds: Array<string | number | null | undefined> = [];
  if (Array.isArray(filter.filters.projectIds)) {
    rawIds.push(...filter.filters.projectIds);
  }
  const singlePid = (filter.filters as any)?.projectId;
  if (singlePid !== undefined && singlePid !== null && singlePid !== '') {
    rawIds.push(singlePid);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of rawIds) {
    if (id === undefined || id === null) continue;
    const str = String(id).trim();
    if (str && !seen.has(str)) {
      seen.add(str);
      result.push(str);
    }
  }
  return result;
}

/**
 * Returns users who are present in EVERY project member list (intersection),
 * excluding the current user. Matches backend BR-SRCH-02 share validation.
 */
export function intersectFilterMembers(
  memberLists: User[][],
  currentUserId?: string | number | null,
): User[] {
  if (memberLists.length === 0) return [];
  const selfId = currentUserId !== undefined && currentUserId !== null ? String(currentUserId) : null;

  const idSets = memberLists.map((list) => new Set(list.map((u) => String(u.id))));
  const seen = new Set<string>();
  const result: User[] = [];

  for (const user of memberLists[0]) {
    const uid = String(user.id);
    if (selfId && uid === selfId) continue;
    if (seen.has(uid)) continue;
    if (idSets.every((set) => set.has(uid))) {
      seen.add(uid);
      result.push(user);
    }
  }
  return result;
}

/**
 * Returns deduplicated union of users across member lists (used when filter has no project restriction),
 * excluding the current user.
 */
export function mergeUniqueMembers(
  memberLists: User[][],
  currentUserId?: string | number | null,
): User[] {
  const selfId = currentUserId !== undefined && currentUserId !== null ? String(currentUserId) : null;
  const seen = new Set<string>();
  const result: User[] = [];

  for (const list of memberLists) {
    for (const user of list) {
      const uid = String(user.id);
      if (selfId && uid === selfId) continue;
      if (!seen.has(uid)) {
        seen.add(uid);
        result.push(user);
      }
    }
  }
  return result;
}

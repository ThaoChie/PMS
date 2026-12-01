import { describe, it, expect, beforeEach } from 'vitest';
import {
  LAST_PROJECT_STORAGE_KEY,
  useProjectStore,
} from '../store/projectStore';
import type { Project } from '../types';

const mockProject1: Project = {
  id: '1',
  name: 'thiết kế hệ thống',
  key: 'TKHT',
  description: '',
  status: 'Active',
  color: '#3B82F6',
  icon: 'folder',
  openIssues: 5,
  memberCount: 2,
  createdAt: '2026-01-01',
  myRole: 'pm',
};

const mockProject2: Project = {
  id: '2',
  name: 'test',
  key: 'TEST',
  description: '',
  status: 'Active',
  color: '#EF4444',
  icon: 'folder',
  openIssues: 2,
  memberCount: 1,
  createdAt: '2026-01-02',
  myRole: 'developer',
};

describe('projectStore', () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    (globalThis as any).window = {
      location: { pathname: '/dashboard' },
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => {
          store[k] = String(v);
        },
        removeItem: (k: string) => {
          delete store[k];
        },
      },
    };
    useProjectStore.setState({
      projects: [mockProject1, mockProject2],
      currentProject: mockProject2,
      myProjectRole: 'developer',
    });
  });

  it('switches currentProject properly', () => {
    useProjectStore.getState().setCurrentProject(mockProject1);
    const state = useProjectStore.getState();
    expect(state.currentProject?.id).toBe('1');
    expect(state.currentProject?.name).toBe('thiết kế hệ thống');
    expect(state.myProjectRole).toBe('pm');
  });

  it('keeps currentProject selection when setProjects is called with matching ID (string or number)', () => {
    useProjectStore.getState().setCurrentProject(mockProject1);
    
    // Server returns list with number ID or fresh data
    const updatedList: Project[] = [
      { ...mockProject2, name: 'test updated' },
      { ...mockProject1, name: 'thiết kế hệ thống updated' },
    ];
    useProjectStore.getState().setProjects(updatedList);

    const state = useProjectStore.getState();
    expect(state.currentProject?.id).toBe('1');
    expect(state.currentProject?.name).toBe('thiết kế hệ thống updated');
  });

  it('adds new project and sets it as current project without resetting', () => {
    const newProj: Project = {
      id: '3',
      name: 'dự án mới tạo',
      key: 'DAMT',
      description: '',
      status: 'Active',
      color: '#10B981',
      icon: 'sparkles',
      openIssues: 0,
      memberCount: 1,
      createdAt: '2026-01-03',
      myRole: 'pm',
    };

    useProjectStore.getState().addProject(newProj);
    const state = useProjectStore.getState();
    expect(state.currentProject?.id).toBe('3');
    expect(state.currentProject?.name).toBe('dự án mới tạo');
    expect(state.projects[0].id).toBe('3');
  });

  it('restores non-first selected project after page reload (F5) via persisted project ID', () => {
    useProjectStore.getState().setCurrentProject(mockProject2);
    expect(window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY)).toBe('2');

    // Simulate full page reload where in-memory store resets to empty/null
    useProjectStore.setState({
      projects: [],
      currentProject: null,
      myProjectRole: 'pm',
    });

    useProjectStore.getState().setProjects([mockProject1, mockProject2]);
    const restored = useProjectStore.getState();
    expect(restored.currentProject?.id).toBe('2');
    expect(restored.currentProject?.name).toBe('test');
    expect(restored.myProjectRole).toBe('developer');
  });

  it('prefers project specified in /projects/:id/dashboard URL on reload', () => {
    window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, '1');
    (window as any).location = { pathname: '/projects/2/dashboard' };

    useProjectStore.setState({
      projects: [],
      currentProject: null,
      myProjectRole: 'pm',
    });

    useProjectStore.getState().setProjects([mockProject1, mockProject2]);
    const restored = useProjectStore.getState();
    expect(restored.currentProject?.id).toBe('2');
    expect(restored.currentProject?.key).toBe('TEST');
  });
});

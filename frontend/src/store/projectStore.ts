import { create } from 'zustand';
import type { Project, Role } from '../types';
import { projectService } from '../services/projectService';

export function mapProjectResponseToProject(raw: any): Project {
  if (!raw) return raw;
  const myRole = raw.myRole ? (raw.myRole.toLowerCase() as Role) : undefined;
  const members = (raw.members || []).map((m: any) => ({
    id: String(m.userId || m.id),
    name: m.fullName || m.name || '',
    email: m.email || '',
    avatarUrl: m.avatarUrl,
    initials: (m.fullName || m.email || 'U').slice(0, 2).toUpperCase(),
    role: m.role ? (m.role.toLowerCase() as Role) : undefined,
  }));
  const memberCount = raw.memberCount ?? (members.length > 0 ? members.length : 1);

  return {
    id: String(raw.id),
    name: raw.name || '',
    key: raw.projectKey || raw.key || '',
    description: raw.description || '',
    status: raw.status === 'CLOSED' || raw.status === 'Closed' ? 'Closed' : 'Active',
    color: raw.color || '#1A1A1A',
    icon: raw.icon || 'folder',
    openIssues: raw.openIssuesCount ?? raw.openIssues ?? 0,
    memberCount,
    members,
    createdAt: raw.createdAt || new Date().toISOString(),
    myRole,
    allowMemberDeleteIssue: raw.allowMemberDeleteIssue ?? false,
    allowMemberDeleteSubtask: raw.allowMemberDeleteSubtask ?? false,
    allowMemberConvertSubtask: raw.allowMemberConvertSubtask ?? true,
    allowMemberManageCustomFields: raw.allowMemberManageCustomFields ?? false,
  };
}

interface ProjectState {
  projects: Project[];
  currentProject: Project | null;
  myProjectRole: Role;
  isLoading: boolean;

  setCurrentProject: (project: Project | null) => void;
  setProjects: (projects: Project[]) => void;
  setMyProjectRole: (role: Role) => void;
  addProject: (project: Project) => void;
  updateProject: (id: string, data: Partial<Project>) => void;
  fetchProjects: (params?: { q?: string; sort?: string }) => Promise<Project[]>;
}

export const LAST_PROJECT_STORAGE_KEY = 'epms_current_project_id';

function readSavedProjectId(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeSavedProjectId(projectId?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (projectId) {
      window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, String(projectId));
    } else {
      window.localStorage.removeItem(LAST_PROJECT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in private/restricted environments
  }
}

function readProjectIdentifierFromLocation(): string | null {
  try {
    if (typeof window === 'undefined' || !window.location?.pathname) return null;
    const match = window.location.pathname.match(/^\/projects\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function findProjectByIdOrKey(list: Project[], idOrKey: string | null): Project | undefined {
  if (!idOrKey) return undefined;
  const normalized = idOrKey.toLowerCase();
  return list.find(
    (p) => String(p.id) === String(idOrKey) || p.key.toLowerCase() === normalized,
  );
}

function resolveTargetProject(list: Project[], currentProject: Project | null): Project | null {
  const fromUrl = findProjectByIdOrKey(list, readProjectIdentifierFromLocation());
  if (fromUrl) return fromUrl;

  if (currentProject) {
    const matchingCurrent = list.find((p) => String(p.id) === String(currentProject.id));
    if (matchingCurrent) return matchingCurrent;
  }

  const fromStorage = findProjectByIdOrKey(list, readSavedProjectId());
  if (fromStorage) return fromStorage;

  return list[0] || null;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  currentProject: null,
  myProjectRole: 'pm',
  isLoading: false,

  setCurrentProject: (currentProject) => {
    writeSavedProjectId(currentProject?.id ?? null);
    set({
      currentProject,
      myProjectRole: currentProject?.myRole || 'pm',
    });
  },
  setProjects: (projects) => {
    const target = resolveTargetProject(projects, get().currentProject);
    writeSavedProjectId(target?.id ?? null);
    set({
      projects,
      currentProject: target,
      myProjectRole: target?.myRole || 'pm',
    });
  },
  setMyProjectRole: (myProjectRole) => set({ myProjectRole }),

  addProject: (project) => {
    writeSavedProjectId(project.id);
    set((state) => ({
      projects: [project, ...state.projects.filter((p) => String(p.id) !== String(project.id))],
      currentProject: project,
      myProjectRole: project.myRole || 'pm',
    }));
  },

  updateProject: (id, data) =>
    set((state) => ({
      projects: state.projects.map((p) => (String(p.id) === String(id) ? { ...p, ...data } : p)),
      currentProject:
        state.currentProject && String(state.currentProject.id) === String(id)
          ? { ...state.currentProject, ...data }
          : state.currentProject,
    })),

  fetchProjects: async (params) => {
    set({ isLoading: true });
    try {
      const res = await projectService.getProjects(params);
      const rawList = res?.data?.content || (res?.data as any)?.items || (Array.isArray(res?.data) ? res.data : []);
      const list = rawList.map(mapProjectResponseToProject);
      const target = resolveTargetProject(list, get().currentProject);
      writeSavedProjectId(target?.id ?? null);
      set({
        projects: list,
        currentProject: target,
        myProjectRole: target?.myRole || 'pm',
        isLoading: false,
      });
      return list;
    } catch {
      set({ isLoading: false });
      return [];
    }
  },
}));

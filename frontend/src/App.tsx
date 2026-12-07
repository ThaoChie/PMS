import { useState, useEffect, useCallback } from 'react';
import type { Role, Screen, Project } from './types';

import Login from './features/auth/pages/Login';
import Register from './features/auth/pages/Register';
import ForgotPassword from './features/auth/pages/ForgotPassword';
import ResetPassword from './features/auth/pages/ResetPassword';
import Shell from './components/Shell';
import Dashboard from './components/Dashboard';
import RecentActivitiesPage from './features/dashboard/RecentActivitiesPage';
import MyProfile from './features/profile/pages/Profile';
import NotificationCenter from './components/profile/NotificationCenter';
import ProjectList from './features/projects/pages/ProjectList';
import ProjectSettings from './features/projects/pages/ProjectSettings';
import Board from './components/board/Board';
import IssueList from './components/board/IssueList';
import IssueDetail from './components/board/IssueDetail';
import SavedFilters from './components/board/SavedFilters';
import MembersRoles from './features/members/pages/Members';
import WorkflowConfig from './features/workflow/pages/WorkflowSettings';
import CustomFieldsConfig from './features/projects/pages/CustomFieldsSettings';
import Reports from './components/reports/Reports';
import CreateIssueModal from './components/shared/CreateIssueModal';
import CreateProjectModal from './components/shared/CreateProjectModal';
import QuickSearch from './components/shared/QuickSearch';
import Invitations from './features/members/pages/Invitations';
import IssueDetailPage from './features/issues/pages/IssueDetailPage';
import { ApprovalsPage } from './features/approvals';

import ToastContainer from './components/common/ToastContainer';
import { useAuthStore } from './store/authStore';
import { useProjectStore, mapProjectResponseToProject } from './store/projectStore';
import { notifyIssueChanged, notifyProjectChanged } from './utils/issueEvents';
import { subscribeToProjectEvents } from './services/projectEventStream';
import { buildIssueDetailPath } from './constants/routes';
import { projectService } from './services/projectService';

type AuthView = 'login' | 'register' | 'forgot-password' | 'reset-password';

export default function App() {
  const { user, isAuthenticated, isLoading: authLoading, bootstrap, logout } = useAuthStore();
  const { projects, currentProject, setCurrentProject, fetchProjects } = useProjectStore();

  useEffect(() => {
    if (!isAuthenticated || !user?.id || !currentProject?.id) return;
    return subscribeToProjectEvents(currentProject.id, (detail) => {
      notifyProjectChanged(detail);
      if (
        !detail.entity ||
        detail.entity === 'ISSUE' ||
        detail.action === 'UPDATE_WORKFLOW' ||
        detail.action?.includes('CUSTOM_FIELD')
      ) {
        notifyIssueChanged(detail);
      }
      if (!detail.entity || detail.entity === 'PROJECT' || detail.entity === 'PROJECT_MEMBER') {
        void fetchProjects();
      }
    });
  }, [isAuthenticated, user?.id, currentProject?.id, fetchProjects]);

  const [authView, setAuthView] = useState<AuthView>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p === '/register') return 'register';
      if (p === '/forgot-password') return 'forgot-password';
      if (p === '/reset-password' || new URLSearchParams(window.location.search).get('token')) return 'reset-password';
    }
    return 'login';
  });

  const [currentScreen, setCurrentScreen] = useState<Screen>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p === '/dashboard' || p === '/') return 'dashboard';
      if (p === '/board') return 'board';
      if (p === '/issues') return 'issues';
      if (p === '/saved-filters') return 'saved-filters';
      if (p === '/reports') return 'reports';
      if (p === '/profile') return 'profile';
      if (p === '/projects') return 'projects';
      if (p.includes('/invitations')) return 'invitations';
      if (p.includes('/notifications')) return 'notifications';
      if (p === '/activities') return 'activities';
      if (p.includes('/approvals')) return 'approvals' as Screen;

      // Issue detail initial detection: /projects/:proj/issues/:key OR /issues/:key
      const issueInitMatch = p.match(/\/issues\/([A-Za-z0-9_-]+)/);
      if (issueInitMatch && issueInitMatch[1].toLowerCase() !== 'issues') return 'issue-detail';

      if (p.match(/^\/projects\/[^/]+\/dashboard/)) return 'dashboard';
      if (p.match(/^\/projects\/[^/]+\/board/)) return 'board';
      if (p.match(/^\/projects\/[^/]+\/issues/)) return 'issues';
      if (p.match(/^\/projects\/[^/]+\/reports/)) return 'reports';
      if (p.match(/^\/projects\/[^/]+\/(?:settings\/)?members/)) return 'members-roles';
      if (p.match(/^\/projects\/[^/]+\/settings/)) return 'project-settings';
      if (p.match(/^\/projects\/[^/]+\/(workflows|workflow)/)) return 'workflow';
      if (p.match(/^\/projects\/[^/]+\/custom-fields/)) return 'custom-fields';
    }
    return 'dashboard';
  });

  const [role, setRole] = useState<Role>('member');
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [showCreateIssue, setShowCreateIssue] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [activeIssueKey, setActiveIssueKey] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const m = window.location.pathname.match(/\/issues\/([A-Za-z0-9_-]+)/);
      if (m && m[1].toLowerCase() !== 'issues') return m[1];
      const searchParams = new URLSearchParams(window.location.search);
      return searchParams.get('issue');
    }
    return null;
  });
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [projectAccessError, setProjectAccessError] = useState<{ code: 403 | 404; idOrKey: string } | null>(null);
  const [checkingProjectAccess, setCheckingProjectAccess] = useState(false);

  // Sync route from window.location
  const syncRouteFromLocation = useCallback((projectList = projects) => {
    if (typeof window === 'undefined') return;

    const pathname = window.location.pathname;
    const searchParams = new URLSearchParams(window.location.search);

    // 1. Auth routes
    if (pathname === '/register') {
      setAuthView('register');
      return;
    }
    if (pathname === '/login') {
      setAuthView('login');
      return;
    }
    if (pathname === '/forgot-password') {
      setAuthView('forgot-password');
      return;
    }
    if (pathname === '/reset-password' || searchParams.get('token')) {
      setAuthView('reset-password');
      return;
    }

    // 2. Global app routes
    if (pathname === '/dashboard' || pathname === '/') {
      setCurrentScreen('dashboard');
      return;
    }
    if (pathname === '/board') {
      setCurrentScreen('board');
      return;
    }
    if (pathname === '/issues') {
      setCurrentScreen('issues');
      return;
    }
    if (pathname === '/saved-filters') {
      setCurrentScreen('saved-filters');
      return;
    }
    if (pathname === '/reports') {
      setCurrentScreen('reports');
      return;
    }
    if (pathname === '/profile') {
      setCurrentScreen('profile');
      return;
    }
    if (pathname === '/projects') {
      setCurrentScreen('projects');
      return;
    }
    if (pathname.includes('/invitations')) {
      setCurrentScreen('invitations');
      return;
    }
    if (pathname.includes('/notifications')) {
      setCurrentScreen('notifications');
      return;
    }
    if (pathname === '/activities') {
      setCurrentScreen('activities');
      return;
    }
    if (pathname.includes('/approvals')) {
      setCurrentScreen('approvals' as Screen);
      return;
    }

    // 3. Issue detail route: /projects/:projKey/issues/:issueKey OR /issues/:issueKey OR ?issue=key
    // (Must check BEFORE /projects/:proj/issues to avoid greedily matching as issue list)
    const issueMatch = pathname.match(/\/issues\/([A-Za-z0-9_-]+)/);
    const queryIssue = searchParams.get('issue');
    const targetIssueKey = issueMatch ? issueMatch[1] : queryIssue;

    if (targetIssueKey && targetIssueKey.toLowerCase() !== 'issues') {
      const projMatch = pathname.match(/^\/projects\/([^/]+)\/issues/);
      if (projMatch && projectList && projectList.length > 0) {
        const projIdOrKey = decodeURIComponent(projMatch[1]);
        const found = projectList.find(
          (p) => String(p.id) === projIdOrKey || p.key.toLowerCase() === projIdOrKey.toLowerCase()
        );
        if (found && (!currentProject || String(currentProject.id) !== String(found.id))) {
          setCurrentProject(found);
        }
      }
      setActiveIssueKey(targetIssueKey);
      setCurrentScreen('issue-detail');
      return;
    }

    // 4. Project scoped routes (/projects/:id or /projects/:id/(dashboard|settings/members|board|issues|reports|members|settings|workflows|custom-fields))
    const projectSubMatch = pathname.match(
      /^\/projects\/([^/]+)(?:\/(dashboard|settings\/members|board|issues|reports|members|settings|workflows|workflow|custom-fields))?\/?$/,
    );
    if (projectSubMatch) {
      const projIdOrKey = decodeURIComponent(projectSubMatch[1]);
      const sub = projectSubMatch[2] || 'dashboard';
      const isListReady = Boolean(projectList) || projectsLoaded;

      const listToSearch = projectList || projects;
      const found = listToSearch.find(
        (p) => String(p.id) === projIdOrKey || p.key.toLowerCase() === projIdOrKey.toLowerCase()
      );
      if (found) {
        setProjectAccessError(null);
        setCheckingProjectAccess(false);
        if (!currentProject || String(currentProject.id) !== String(found.id)) {
          setCurrentProject(found);
        }
      } else if (!isListReady) {
        setCheckingProjectAccess(true);
      } else if (/^\d+$/.test(projIdOrKey)) {
        setCheckingProjectAccess(true);
        projectService
          .getProject(projIdOrKey)
          .then((res) => {
            setProjectAccessError(null);
            if (res?.data) {
              setCurrentProject(mapProjectResponseToProject(res.data));
            }
          })
          .catch((err: any) => {
            const status = err?.response?.status || err?.status;
            setProjectAccessError({
              code: status === 403 ? 403 : 404,
              idOrKey: projIdOrKey,
            });
          })
          .finally(() => {
            setCheckingProjectAccess(false);
          });
      } else {
        setCheckingProjectAccess(false);
        setProjectAccessError({ code: 404, idOrKey: projIdOrKey });
      }

      if (sub === 'dashboard') setCurrentScreen('dashboard');
      else if (sub === 'board') setCurrentScreen('board');
      else if (sub === 'issues') setCurrentScreen('issues');
      else if (sub === 'reports') setCurrentScreen('reports');
      else if (sub === 'members' || sub === 'settings/members') {
        if (sub === 'settings/members') {
          window.history.replaceState({}, '', `/projects/${encodeURIComponent(projIdOrKey)}/members`);
        }
        setCurrentScreen('members-roles');
      }
      else if (sub === 'settings') setCurrentScreen('project-settings');
      else if (sub === 'workflows' || sub === 'workflow') setCurrentScreen('workflow');
      else if (sub === 'custom-fields') setCurrentScreen('custom-fields');
      return;
    }

    setProjectAccessError(null);
    setCheckingProjectAccess(false);

    // Fallback: Nếu không match route nào và pathname không rỗng
    if (pathname && pathname !== '/') {
      setCurrentScreen('dashboard');
      return;
    }
  }, [projects, projectsLoaded, currentProject, setCurrentProject]);

  // Restore session & sync route on mount
  useEffect(() => {
    bootstrap();
    syncRouteFromLocation();
  }, [bootstrap, syncRouteFromLocation]);

  // Listen to popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      syncRouteFromLocation();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [syncRouteFromLocation]);

  // Sync projects when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      fetchProjects().finally(() => setProjectsLoaded(true));
    } else {
      setProjectsLoaded(false);
      setProjectAccessError(null);
    }
  }, [isAuthenticated, fetchProjects]);

  // Sync route after projects list is loaded (e.g. resolve project id in /projects/:id/...)
  useEffect(() => {
    if (projectsLoaded) {
      syncRouteFromLocation(projects);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, projectsLoaded]);

  // Sync active role with current project role
  useEffect(() => {
    if (currentProject?.myRole) {
      setRole(currentProject.myRole);
    } else if (user?.role?.toUpperCase() === 'ADMIN') {
      setRole('admin');
    } else {
      setRole('member');
    }
  }, [currentProject, user?.role]);

  // Guard: Khi chưa đăng nhập -> Nếu URL không phải trang auth, lưu lại URL đích và chuyển hướng về /login
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      const p = window.location.pathname;
      if (p !== '/login' && p !== '/register' && p !== '/forgot-password' && p !== '/reset-password') {
        const fullTarget = window.location.pathname + window.location.search + window.location.hash;
        if (fullTarget && fullTarget !== '/' && !fullTarget.startsWith('/login')) {
          sessionStorage.setItem('epms_redirect_after_login', fullTarget);
          window.history.replaceState({}, '', `/login?redirect=${encodeURIComponent(fullTarget)}`);
        } else {
          window.history.replaceState({}, '', '/login');
        }
        setAuthView('login');
      }
    }
  }, [authLoading, isAuthenticated]);

  // Guard: Khi đã đăng nhập -> Nếu URL đang là trang auth hoặc root /, chuyển hướng về trang đích đã lưu (hoặc /dashboard)
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      const p = window.location.pathname;
      if (p === '/login' || p === '/register' || p === '/forgot-password' || p === '/reset-password' || p === '/') {
        const searchParams = new URLSearchParams(window.location.search);
        const redirectParam = searchParams.get('redirect');
        const savedRedirect = sessionStorage.getItem('epms_redirect_after_login');
        const target = redirectParam || savedRedirect;

        if (target && !target.startsWith('/login') && !target.startsWith('/register')) {
          sessionStorage.removeItem('epms_redirect_after_login');
          window.history.replaceState({}, '', target);
          syncRouteFromLocation();
          return;
        }

        window.history.replaceState({}, '', '/dashboard');
        setCurrentScreen('dashboard');
      }
    }
  }, [authLoading, isAuthenticated, syncRouteFromLocation]);

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowQuickSearch((s) => !s);
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  function handleLogin() {
    setAuthView('login');
    const searchParams = new URLSearchParams(window.location.search);
    const redirectParam = searchParams.get('redirect');
    const savedRedirect = sessionStorage.getItem('epms_redirect_after_login');
    const target = redirectParam || savedRedirect;

    if (target && !target.startsWith('/login') && !target.startsWith('/register')) {
      sessionStorage.removeItem('epms_redirect_after_login');
      window.history.pushState({}, '', target);
      syncRouteFromLocation();
      return;
    }

    const p = window.location.pathname;
    if (p === '/login' || p === '/register' || p === '/forgot-password' || p === '/reset-password' || p === '/') {
      window.history.pushState({}, '', '/dashboard');
      setCurrentScreen('dashboard');
    } else {
      syncRouteFromLocation();
    }
  }

  async function handleLogout() {
    await logout();
    setAuthView('login');
    setSelectedIssueId(null);
    window.history.pushState({}, '', '/login');
  }

  function handleSelectIssue(id: string) {
    setSelectedIssueId(id);
  }

  function handleCloseIssue() {
    setSelectedIssueId(null);
    if (
      window.location.pathname.startsWith('/issues/') ||
      /^\/projects\/[^/]+\/issues\/[^/]+/.test(window.location.pathname)
    ) {
      const pid = currentProject?.id || (projects.length > 0 ? projects[0].id : null);
      if (currentScreen === 'board') {
        window.history.pushState({}, '', pid ? `/projects/${pid}/board` : '/board');
      } else if (currentScreen === 'issues') {
        window.history.pushState({}, '', pid ? `/projects/${pid}/issues` : '/issues');
      } else {
        window.history.pushState({}, '', pid ? `/projects/${pid}/board` : '/dashboard');
      }
    }
  }

  function handleCreateProject() {
    setShowCreateProject(true);
  }

  function handleNavigate(screen: Screen) {
    setProjectAccessError(null);
    setCurrentScreen(screen);
    setSelectedIssueId(null);

    const storeState = useProjectStore.getState();
    const activeProj = storeState.currentProject || currentProject;
    const activeProjects = storeState.projects.length > 0 ? storeState.projects : projects;
    const pid = activeProj?.id || (activeProjects.length > 0 ? activeProjects[0].id : null);

    switch (screen) {
      case 'dashboard':
        window.history.pushState({}, '', pid ? `/projects/${pid}/dashboard` : '/dashboard');
        break;
      case 'board':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/board`);
        } else {
          window.history.pushState({}, '', '/board');
        }
        break;
      case 'issues':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/issues`);
        } else {
          window.history.pushState({}, '', '/issues');
        }
        break;
      case 'saved-filters':
        window.history.pushState({}, '', '/saved-filters');
        break;
      case 'reports':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/reports`);
        } else {
          window.history.pushState({}, '', '/reports');
        }
        break;
      case 'profile':
        window.history.pushState({}, '', '/profile');
        break;
      case 'projects':
        window.history.pushState({}, '', '/projects');
        break;
      case 'members-roles':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/members`);
        } else {
          window.history.pushState({}, '', '/projects');
        }
        break;
      case 'project-settings':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/settings`);
        } else {
          window.history.pushState({}, '', '/projects');
        }
        break;
      case 'workflow':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/workflows`);
        } else {
          window.history.pushState({}, '', '/projects');
        }
        break;
      case 'custom-fields':
        if (pid) {
          window.history.pushState({}, '', `/projects/${pid}/custom-fields`);
        } else {
          window.history.pushState({}, '', '/projects');
        }
        break;
      case 'invitations':
        window.history.pushState({}, '', '/invitations');
        break;
      case 'notifications':
        window.history.pushState({}, '', '/notifications');
        break;
      case 'activities':
        window.history.pushState({}, '', '/activities');
        break;
      case 'approvals' as Screen:
        window.history.pushState({}, '', '/approvals');
        break;
      default:
        break;
    }
  }

  function handleSelectProject(proj: Project) {
    setProjectAccessError(null);
    setCurrentProject(proj);
    setSelectedIssueId(null);
    setActiveIssueKey(null);
    const pid = proj.id;
    if (currentScreen === 'dashboard') {
      window.history.pushState({}, '', `/projects/${pid}/dashboard`);
    } else if (currentScreen === 'board') {
      window.history.pushState({}, '', `/projects/${pid}/board`);
    } else if (currentScreen === 'issues' || currentScreen === 'issue-detail') {
      if (currentScreen === 'issue-detail') {
        setCurrentScreen('issues');
      }
      window.history.pushState({}, '', `/projects/${pid}/issues`);
    } else if (currentScreen === 'reports') {
      window.history.pushState({}, '', `/projects/${pid}/reports`);
    } else if (currentScreen === 'members-roles') {
      window.history.pushState({}, '', `/projects/${pid}/members`);
    } else if (currentScreen === 'project-settings') {
      window.history.pushState({}, '', `/projects/${pid}/settings`);
    } else if (currentScreen === 'workflow') {
      window.history.pushState({}, '', `/projects/${pid}/workflows`);
    } else if (currentScreen === 'custom-fields') {
      window.history.pushState({}, '', `/projects/${pid}/custom-fields`);
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-center max-w-sm">
          <div className="w-8 h-8 border-2 border-[#E53E3E] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-[#1E293B]">Đang khởi tạo phiên làm việc…</p>
          <p className="text-xs text-[#94A3B8]">
            Nếu hệ thống đang ở trạng thái ngủ (Render Cold Start), quá trình có thể mất ít giây.
          </p>
          <button
            type="button"
            onClick={() => useAuthStore.setState({ isLoading: false, isAuthenticated: false })}
            className="mt-1 text-xs text-[#E53E3E] font-medium hover:underline"
          >
            Bỏ qua &amp; đến màn hình Đăng nhập &rarr;
          </button>
        </div>
      </div>
    );
  }

  // Auth screens
  if (!isAuthenticated) {
    let authContent = null;
    if (authView === 'register') {
      authContent = (
        <Register
          onLogin={handleLogin}
          onBack={() => {
            setAuthView('login');
            const search = window.location.search;
            window.history.pushState({}, '', '/login' + search);
          }}
        />
      );
    } else if (authView === 'forgot-password') {
      authContent = (
        <ForgotPassword
          onBack={() => {
            setAuthView('login');
            window.history.pushState({}, '', '/login');
          }}
        />
      );
    } else if (authView === 'reset-password') {
      authContent = (
        <ResetPassword
          onSuccess={() => {
            setAuthView('login');
            window.history.pushState({}, '', '/login');
          }}
        />
      );
    } else {
      authContent = (
        <Login
          onLogin={handleLogin}
          onRegister={() => {
            setAuthView('register');
            const search = window.location.search;
            window.history.pushState({}, '', '/register' + search);
          }}
          onForgotPassword={() => {
            setAuthView('forgot-password');
            window.history.pushState({}, '', '/forgot-password');
          }}
        />
      );
    }
    return (
      <>
        {authContent}
        <ToastContainer />
      </>
    );
  }

  function renderScreen() {
    if (checkingProjectAccess && !projectAccessError) {
      return (
        <div className="h-full flex items-center justify-center p-8 text-xs text-[#6B6B70] bg-white">
          Đang kiểm tra quyền truy cập dự án…
        </div>
      );
    }
    if (projectAccessError) {
      return (
        <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-white">
          <div className="w-12 h-12 rounded-full bg-red-50 text-[#E53E3E] flex items-center justify-center text-lg font-bold mb-3">
            {projectAccessError.code}
          </div>
          <h2 className="text-base font-semibold text-[#1A1A1A] mb-1">
            {projectAccessError.code === 403
              ? 'Không có quyền truy cập dự án (403)'
              : 'Không tìm thấy dự án (404)'}
          </h2>
          <p className="text-xs text-[#6B6B70] mb-5 max-w-md">
            {projectAccessError.code === 403
              ? `Bạn không phải thành viên của dự án "${projectAccessError.idOrKey}" nên không có quyền xem dữ liệu.`
              : `Dự án "${projectAccessError.idOrKey}" không tồn tại hoặc bạn không có quyền truy cập.`}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleNavigate('projects')}
              className="px-4 py-2 bg-[#1A1A1A] text-white rounded-lg text-xs font-medium hover:bg-[#333333] transition-colors"
            >
              Danh sách dự án
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="px-4 py-2 border border-[#E5E5E7] text-[#1A1A1A] rounded-lg text-xs font-medium hover:bg-[#F7F7F8] transition-colors"
            >
              Về Tổng quan
            </button>
          </div>
        </div>
      );
    }

    switch (currentScreen) {
      case 'dashboard':
        return (
          <Dashboard
            role={role}
            onSelectIssue={handleSelectIssue}
            onNavigate={handleNavigate}
          />
        );
      case 'board':
        return (
          <Board
            role={role}
            onSelectIssue={handleSelectIssue}
            onNavigate={handleNavigate}
          />
        );
      case 'issues':
        return <IssueList onSelectIssue={handleSelectIssue} />;
      case 'saved-filters':
        return <SavedFilters />;
      case 'reports':
        return <Reports role={role} />;
      case 'profile':
        return <MyProfile />;
      case 'invitations':
        return <Invitations onNavigate={handleNavigate} />;
      case 'notifications':
        return <NotificationCenter onNavigate={handleNavigate} />;
      case 'activities':
        return <RecentActivitiesPage onSelectIssue={handleSelectIssue} onNavigate={handleNavigate} />;
      case 'projects':
        return (
          <ProjectList
            role={role}
            onCreateProject={handleCreateProject}
            onSettings={() => handleNavigate('project-settings')}
            onSelectProject={handleSelectProject}
          />
        );
      case 'project-settings':
        return <ProjectSettings role={role} onNavigate={handleNavigate} />;
      case 'custom-fields':
        return <CustomFieldsConfig role={role} />;
      case 'issue-detail':
        return (
          <IssueDetailPage
            issueKey={activeIssueKey || ''}
            role={role}
            onBack={() => {
              const pid = currentProject?.id || (projects.length > 0 ? projects[0].id : null);
              window.history.pushState({}, '', pid ? `/projects/${pid}/issues` : '/issues');
              setCurrentScreen('issues');
              setActiveIssueKey(null);
            }}
            onSelectSubtask={(key) => {
              const pid = currentProject?.id || (projects.length > 0 ? projects[0].id : null);
              window.history.pushState({}, '', buildIssueDetailPath(key, pid));
              setActiveIssueKey(key);
            }}
          />
        );
      case 'members-roles':
        return <MembersRoles role={role} />;
      case 'workflow':
        return <WorkflowConfig />;
      case ('approvals' as any):
        return <ApprovalsPage />;
      default:
        return (
          <Dashboard
            role={role}
            onSelectIssue={handleSelectIssue}
            onNavigate={handleNavigate}
          />
        );
    }
  }

  return (
    <>
      <Shell
        currentScreen={currentScreen}
        role={role}
        projects={projects}
        selectedProject={currentProject}
        currentUser={user || undefined}
        onNavigate={handleNavigate}
        onRoleChange={setRole}
        onCreateIssue={() => setShowCreateIssue(true)}
        onSearch={() => setShowQuickSearch(true)}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onLogout={handleLogout}
      >
        <div className="h-full relative">
          {renderScreen()}

          {/* Issue detail drawer */}
          {selectedIssueId && (
            <IssueDetail
              issueId={selectedIssueId}
              role={role}
              onClose={handleCloseIssue}
              onUpdated={() => notifyIssueChanged()}
            />
          )}
        </div>
      </Shell>

      {/* Modals */}
      {showCreateIssue && (
        <CreateIssueModal
          onClose={() => setShowCreateIssue(false)}
          onSubmitSuccess={() => notifyIssueChanged()}
        />
      )}
      {showCreateProject && (
        <CreateProjectModal
          onClose={() => setShowCreateProject(false)}
          onSubmitSuccess={(newProj?: any) => {
            fetchProjects().then((list) => {
              if (newProj) {
                const matched = list.find((p) => String(p.id) === String(newProj.id)) || newProj;
                handleSelectProject(matched);
              }
            });
          }}
        />
      )}
      {showQuickSearch && (
        <QuickSearch
          onClose={() => setShowQuickSearch(false)}
          onSelectIssue={(id) => {
            handleSelectIssue(id);
            setShowQuickSearch(false);
          }}
          onSelectProject={(proj) => {
            handleSelectProject(proj);
            setShowQuickSearch(false);
          }}
        />
      )}

      {/* Global Toasts */}
      <ToastContainer />
    </>
  );
}

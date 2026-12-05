import { API_BASE_URL, getAuthToken, refreshAccessToken } from '../api/axiosClient';
import type { IssueEventDetail } from '../utils/issueEvents';

/**
 * Subscribes to server-sent events (SSE) for a project using fetch + Authorization header,
 * invoking `onIssueChanged` whenever any member creates, updates, transitions, or deletes an issue.
 * Falls back to lightweight polling when SSE is disconnected and syncs on window focus.
 */
export function subscribeToProjectEvents(
  projectId: string,
  onIssueChanged: (detail: IssueEventDetail) => void,
): () => void {
  if (!projectId || typeof window === 'undefined' || typeof fetch === 'undefined') {
    return () => {};
  }

  let closed = false;
  let activeController: AbortController | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 2000;
  let isSseConnected = false;
  let hasConnectedOnce = false;

  const scheduleReconnect = () => {
    if (closed) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, backoffMs);
    backoffMs = Math.min(backoffMs * 2, 15000);
  };

  const connect = async () => {
    if (closed) return;
    const token = getAuthToken();
    if (!token) {
      return;
    }

    activeController = new AbortController();
    try {
      const url = `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}/events`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        credentials: 'include',
        signal: activeController.signal,
      });

      if (!response.ok || !response.body) {
        isSseConnected = false;
        if (response.status === 401) {
          const refreshed = await refreshAccessToken();
          if (refreshed && !closed) {
            backoffMs = 2000;
            void connect();
          } else {
            closed = true;
            clearInterval(fallbackInterval);
          }
          return;
        }
        if (response.status === 403 || response.status === 404) {
          return;
        }
        scheduleReconnect();
        return;
      }

      isSseConnected = true;
      backoffMs = 2000;
      if (hasConnectedOnce) {
        onIssueChanged({ projectId });
      }
      hasConnectedOnce = true;

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';
      let dataLines: string[] = [];

      const flushEvent = () => {
        if (
          dataLines.length > 0 &&
          (currentEvent === 'issue-changed' || currentEvent === 'project-changed')
        ) {
          const rawData = dataLines.join('\n').trim();
          if (rawData) {
            try {
              const parsed = JSON.parse(rawData) as IssueEventDetail;
              onIssueChanged({
                ...parsed,
                projectId: parsed.projectId || projectId,
              });
            } catch {
              onIssueChanged({ projectId });
            }
          }
        }
        currentEvent = 'message';
        dataLines = [];
      };

      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line === '') {
            flushEvent();
          } else if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
      }

      isSseConnected = false;
      if (!closed) {
        scheduleReconnect();
      }
    } catch {
      isSseConnected = false;
      if (!closed) {
        scheduleReconnect();
      }
    }
  };

  const handleVisibilityOrFocus = () => {
    if (closed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    onIssueChanged({ projectId });
  };

  // Fallback polling only when SSE is not connected (e.g. proxy blocks SSE)
  const fallbackInterval = setInterval(() => {
    if (closed || isSseConnected) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    onIssueChanged({ projectId });
  }, 8000);

  window.addEventListener('focus', handleVisibilityOrFocus);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  }

  void connect();

  return () => {
    closed = true;
    isSseConnected = false;
    clearInterval(fallbackInterval);
    window.removeEventListener('focus', handleVisibilityOrFocus);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  };
}

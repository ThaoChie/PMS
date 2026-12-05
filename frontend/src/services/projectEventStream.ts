import { API_BASE_URL, getAuthToken } from '../api/axiosClient';
import type { IssueEventDetail } from '../utils/issueEvents';

/**
 * Subscribes to server-sent events (SSE) for a project using fetch + Authorization header,
 * invoking `onIssueChanged` whenever any member creates, updates, transitions, or deletes an issue.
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
    if (!token) return;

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
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          return;
        }
        scheduleReconnect();
        return;
      }

      backoffMs = 2000;
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';
      let dataLines: string[] = [];

      const flushEvent = () => {
        if (dataLines.length > 0 && currentEvent === 'issue-changed') {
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

      if (!closed) {
        scheduleReconnect();
      }
    } catch {
      if (!closed) {
        scheduleReconnect();
      }
    }
  };

  void connect();

  return () => {
    closed = true;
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

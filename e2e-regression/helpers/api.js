// e2e-regression/helpers/api.js
export const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';
export let FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

export async function resolveFrontendUrl() {
  if (process.env.FRONTEND_URL) {
    FRONTEND_URL = process.env.FRONTEND_URL;
    return FRONTEND_URL;
  }
  for (const candidate of ['http://localhost:5173', 'http://localhost:5174']) {
    try {
      const res = await fetch(candidate);
      if (res.ok) {
        FRONTEND_URL = candidate;
        return FRONTEND_URL;
      }
    } catch {
      // Thử port tiếp theo
    }
  }
  return FRONTEND_URL;
}

function validateLocalhost() {
  if (process.env.ALLOW_REMOTE === '1') return;
  const url = new URL(BACKEND_URL);
  const h = url.hostname;
  if (h !== 'localhost' && h !== '127.0.0.1' && h !== '0.0.0.0' && h !== '::1') {
    throw new Error(
      `TỪ CHỐI CHẠY: Backend URL '${BACKEND_URL}' không phải localhost. Đặt ALLOW_REMOTE=1 nếu muốn chạy trên production/staging.`
    );
  }
}

validateLocalhost();

export const DEV_USERS = {
  PM: {
    email: process.env.PM_EMAIL || 'pm@epms.com',
    password: process.env.PM_PASSWORD || 'Password123@',
  },
  ADMIN: {
    email: process.env.ADMIN_EMAIL || 'admin@epms.com',
    password: process.env.ADMIN_PASSWORD || 'Password123@',
  },
  DEV: {
    email: process.env.DEV_EMAIL || 'dev@epms.com',
    password: process.env.DEV_PASSWORD || 'Password123@',
  },
  QA: {
    email: process.env.QA_EMAIL || 'qa@epms.com',
    password: process.env.QA_PASSWORD || 'Password123@',
  },
  MEMBER: {
    email: process.env.MEMBER_EMAIL || 'member@epms.com',
    password: process.env.MEMBER_PASSWORD || 'Password123@',
  },
};

export async function loginApi(email = DEV_USERS.PM.email, password = DEV_USERS.PM.password) {
  const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Đăng nhập thất bại cho ${email}: ${data.message || res.statusText}`);
  }
  return {
    accessToken: data.data.accessToken,
    user: data.data.user,
  };
}

export async function createProjectApi(token, { key, name, description }) {
  const res = await fetch(`${BACKEND_URL}/api/projects`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      projectKey: key,
      name,
      description: description || `Regression test project ${key}`,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Tạo dự án ${key} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function closeProjectApi(token, projectId) {
  const res = await fetch(`${BACKEND_URL}/api/projects/${projectId}/close`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Đóng dự án #${projectId} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function createIssueApi(
  token,
  projectId,
  { summary, type = 'TASK', priority = 'MEDIUM', assigneeId, dueDate, labels }
) {
  const res = await fetch(`${BACKEND_URL}/api/projects/${projectId}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary,
      description: `Auto-generated for E2E regression test`,
      type,
      priority,
      ...(assigneeId ? { assigneeId } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(labels ? { labels } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Tạo issue tại dự án #${projectId} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function addMemberApi(pmToken, projectId, memberAuth, role = 'DEVELOPER') {
  const email = memberAuth?.user?.email || memberAuth?.email;
  const memberToken = memberAuth?.accessToken;
  if (!email || !memberToken) {
    throw new Error('addMemberApi yêu cầu đối tượng memberAuth { user, accessToken }');
  }
  let inviteRes;
  let inviteData;
  for (let attempt = 0; attempt < 2; attempt++) {
    inviteRes = await fetch(`${BACKEND_URL}/api/projects/${projectId}/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pmToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, role }),
    });
    inviteData = await inviteRes.json();
    if (inviteRes.ok && inviteData.success) break;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!inviteRes.ok || !inviteData.success) {
    throw new Error(
      `Mời ${email} vào dự án #${projectId} thất bại: ${inviteData.message || inviteRes.statusText}`
    );
  }
  const invitationId = inviteData.data.id;
  const acceptRes = await fetch(`${BACKEND_URL}/api/invitations/${invitationId}/accept`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memberToken}`,
      'Content-Type': 'application/json',
    },
  });
  const acceptData = await acceptRes.json();
  if (!acceptRes.ok || !acceptData.success) {
    throw new Error(
      `Chấp nhận lời mời #${invitationId} thất bại: ${acceptData.message || acceptRes.statusText}`
    );
  }
  return acceptData.data;
}

export async function createSubtaskApi(token, parentIssueKey, { summary, assigneeId, dueDate, priority }) {
  const res = await fetch(`${BACKEND_URL}/api/issues/${parentIssueKey}/subtasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary,
      ...(assigneeId ? { assigneeId } : {}),
      ...(dueDate ? { dueDate } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Tạo subtask cho ${parentIssueKey} thất bại: ${data.message || res.statusText}`);
  }
  const subtask = data.data;
  if (priority && subtask?.key) {
    await updateIssueApi(token, subtask.key, { priority });
  }
  return subtask;
}

export async function getIssueApi(token, issueKey) {
  const res = await fetch(`${BACKEND_URL}/api/issues/${issueKey}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Lấy issue ${issueKey} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function updateIssueApi(token, issueKey, patch) {
  const current = await getIssueApi(token, issueKey);
  const res = await fetch(`${BACKEND_URL}/api/issues/${issueKey}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...patch,
      version: current.version,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Cập nhật issue ${issueKey} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function getTransitionsApi(token, issueKey) {
  const res = await fetch(`${BACKEND_URL}/api/issues/${issueKey}/transitions`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Lấy transitions của ${issueKey} thất bại: ${data.message || res.statusText}`);
  }
  return data.data || [];
}

export async function executeTransitionApi(token, issueKey, transitionId, fields, comment) {
  const res = await fetch(`${BACKEND_URL}/api/issues/${issueKey}/transitions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      transitionId: String(transitionId),
      ...(fields ? { fields } : {}),
      ...(comment ? { comment } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Chuyển trạng thái ${issueKey} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function updateWorkflowApi(token, projectId, { statuses, transitions }) {
  const res = await fetch(`${BACKEND_URL}/api/projects/${projectId}/workflow`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ statuses, transitions }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Cập nhật workflow dự án #${projectId} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

export async function getWorkflowApi(token, projectId) {
  const res = await fetch(`${BACKEND_URL}/api/projects/${projectId}/workflow`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(`Lấy workflow dự án #${projectId} thất bại: ${data.message || res.statusText}`);
  }
  return data.data;
}

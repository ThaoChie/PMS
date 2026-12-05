import { BACKEND_URL, DEV_USERS, loginApi, createProjectApi, resolveFrontendUrl } from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';
import { selectProjectFromSidebar, navigateToSidebarMenu } from './helpers/ui.js';

async function apiReq(method, endpoint, token, body = null) {
  const opts = {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BACKEND_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, data: json };
}

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const suffix = String(Date.now()).slice(-5);

  // =========================================================
  // 1. BUG-89: 15 concurrent transitions + simultaneous login
  // =========================================================
  console.log('=== Testing BUG-89 (Concurrent Transitions) ===');
  const proj89 = await createProjectApi(pmAuth.accessToken, {
    key: `B89${suffix}`.slice(0, 10),
    name: `Bug89 ${suffix}`,
    description: 'Concurrent transition test',
  });
  const wf89 = (await apiReq('GET', `/api/projects/${proj89.id}/workflow`, pmAuth.accessToken)).data.data;
  const todo89 = wf89.statuses.find((s) => s.category === 'TODO') || wf89.statuses[0];
  const inProg89 = wf89.statuses.find((s) => s.category === 'IN_PROGRESS') || wf89.statuses[1];
  const trans89 = wf89.transitions.find((t) => t.fromStatusId === todo89.id && t.toStatusId === inProg89.id);

  const issueKeys89 = [];
  for (let i = 0; i < 15; i++) {
    const r = await apiReq('POST', `/api/projects/${proj89.id}/issues`, pmAuth.accessToken, {
      summary: `Concurrent ${i} ${suffix}`,
      type: 'TASK',
      priority: 'MEDIUM',
    });
    issueKeys89.push(r.data.data.issueKey);
  }

  const t0 = Date.now();
  const [loginDuring, ...transResults] = await Promise.all([
    apiReq('POST', '/api/auth/login', '', { email: DEV_USERS.PM.email, password: DEV_USERS.PM.password }),
    ...issueKeys89.map((k) =>
      apiReq('POST', `/api/issues/${k}/transitions`, pmAuth.accessToken, { transitionId: trans89.id })
    ),
  ]);
  const elapsedMs = Date.now() - t0;
  const okCount = transResults.filter((r) => r.ok).length;
  const failMsgs = transResults.filter((r) => !r.ok).map((r) => `${r.status}:${r.data?.message}`);
  const bug89Pass = okCount === 15 && loginDuring.ok && elapsedMs < 15000;
  console.log(
    `BUG-89: ${bug89Pass ? 'PASS' : 'FAIL'} | ${okCount}/15 transitions OK | login=${loginDuring.status} | elapsed=${elapsedMs}ms | errors=${JSON.stringify(failMsgs)}`
  );

  // =========================================================
  // 2. BUG-90: Required Custom Fields (1B Quick Create & 1A Deadlock)
  // =========================================================
  console.log('\n=== Testing BUG-90 (Required Custom Fields) ===');
  const proj90 = await createProjectApi(pmAuth.accessToken, {
    key: `B90${suffix}`.slice(0, 10),
    name: `Bug90 ${suffix}`,
    description: 'Required custom fields test',
  });

  // Create old parent issue BEFORE adding 2 required custom fields
  const oldParentRes = await apiReq('POST', `/api/projects/${proj90.id}/issues`, pmAuth.accessToken, {
    summary: `Old Parent ${suffix}`,
    type: 'TASK',
    priority: 'MEDIUM',
    assigneeId: pmAuth.user.id,
  });
  const oldParentKey = oldParentRes.data?.data?.issueKey;

  // Create 2 required custom fields: Sprint & Module
  const cf1Res = await apiReq('POST', `/api/projects/${proj90.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Sprint',
    fieldKey: 'sprint',
    type: 'TEXT',
    required: true,
  });
  const cf2Res = await apiReq('POST', `/api/projects/${proj90.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Module',
    fieldKey: 'module',
    type: 'TEXT',
    required: true,
  });
  const cf1Id = cf1Res.data?.data?.id;
  const cf2Id = cf2Res.data?.data?.id;
  console.log(`Created required custom fields: Sprint(#${cf1Id}), Module(#${cf2Id})`);

  // 1A API check: Update ONLY Sprint on oldParentKey while Module is still empty
  const saveSprintOnly = await apiReq('PUT', `/api/issues/${oldParentKey}`, pmAuth.accessToken, {
    customFields: { [cf1Id]: 'Sprint 1' },
  });
  const saveModuleOnly = await apiReq('PUT', `/api/issues/${oldParentKey}`, pmAuth.accessToken, {
    customFields: { [cf2Id]: 'Auth' },
  });
  const bug90_1a_pass = saveSprintOnly.ok && saveModuleOnly.ok;
  console.log(
    `BUG-90 (1A - Update single required custom field on old issue): ${bug90_1a_pass ? 'PASS' : 'FAIL'} | sprintSave=${saveSprintOnly.status}(${saveSprintOnly.data?.message || 'ok'}), moduleSave=${saveModuleOnly.status}(${saveModuleOnly.data?.message || 'ok'})`
  );

  // 1B UI + API check: Quick-create subtask when project has required custom fields
  const today = new Date().toISOString().slice(0, 10);
  const subApiNoCf = await apiReq('POST', `/api/issues/${oldParentKey}/subtasks`, pmAuth.accessToken, {
    summary: `Quick Sub API ${suffix}`,
    assigneeId: pmAuth.user.id,
    dueDate: today,
  });
  console.log(
    `BUG-90 (1B API - Create subtask without required custom fields): status=${subApiNoCf.status} (${subApiNoCf.ok ? 'ALLOWED' : 'BLOCKED: ' + subApiNoCf.data?.message})`
  );

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(({ token, user }) => {
      localStorage.setItem('epms_access_token', token);
      localStorage.setItem('epms_user', JSON.stringify({
        id: String(user.id),
        name: user.fullName || user.email,
        email: user.email,
        initials: 'PM',
        role: 'pm',
        status: 'ACTIVE',
      }));
    }, { token: pmAuth.accessToken, user: pmAuth.user });
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('aside', { visible: true, timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1500));

    await selectProjectFromSidebar(page, proj90.name);
    await navigateToSidebarMenu(page, 'Danh sách công việc');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes(oldParentKey),
      12000,
      250,
      'IssueList did not show oldParentKey'
    );

    // Click "+ Tạo nhanh subtask / bug" button on oldParentKey row
    await page.evaluate((pk) => {
      const rows = Array.from(document.querySelectorAll('tr'));
      const row = rows.find((r) => (r.innerText || '').includes(pk));
      const addBtn = row?.querySelector('button[aria-label*="Tạo nhanh"]');
      if (addBtn) addBtn.click();
    }, oldParentKey);
    await new Promise((r) => setTimeout(r, 600));

    const quickUiText = await page.evaluate(() => document.body.innerText);
    const showsRequiredFieldsInUi = quickUiText.includes('Sprint') && quickUiText.includes('Module');
    console.log(
      `BUG-90 (1B UI - Quick-create subtask shows/redirects to Sprint & Module): ${showsRequiredFieldsInUi ? 'PASS' : 'FAIL'}`
    );
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

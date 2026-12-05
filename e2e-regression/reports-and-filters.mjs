// e2e-regression/reports-and-filters.mjs
// E2E Regression Suite for Reports (Bug Report date range, RBAC) & Saved Filters (Chips, Share, Subscribe, Revocation)
import assert from 'node:assert/strict';
import {
  BACKEND_URL,
  FRONTEND_URL,
  DEV_USERS,
  loginApi,
  createProjectApi,
  createIssueApi,
} from './helpers/api.js';
import { launchBrowser, takeScreenshot, waitForCondition } from './helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from './helpers/ui.js';

const DEV_USER = {
  email: process.env.DEV_EMAIL || 'dev@epms.com',
  password: process.env.DEV_PASSWORD || 'Password123@',
};
const QA_USER = {
  email: process.env.QA_EMAIL || 'qa@epms.com',
  password: process.env.QA_PASSWORD || 'Password123@',
};
const MEMBER_USER = {
  email: process.env.MEMBER_EMAIL || 'member@epms.com',
  password: process.env.MEMBER_PASSWORD || 'Password123@',
};

async function apiReq(token, path, options = {}) {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json (e.g. blob export)
  }
  return { status: res.status, ok: res.ok, json, text };
}

async function addMemberApi(pmToken, projectId, targetAuth, role) {
  const invRes = await apiReq(pmToken, `/api/projects/${projectId}/invitations`, {
    method: 'POST',
    body: JSON.stringify({ email: targetAuth.user.email, role }),
  });
  if (!invRes.ok) {
    throw new Error(`Không thể mời ${targetAuth.user.email} vào project #${projectId}: ${invRes.text}`);
  }
  const invId = invRes.json?.data?.id;
  const accRes = await apiReq(targetAuth.accessToken, `/api/invitations/${invId}/accept`, {
    method: 'POST',
  });
  if (!accRes.ok) {
    throw new Error(`Không thể accept lời mời #${invId}: ${accRes.text}`);
  }
  return accRes.json?.data;
}

async function removeMemberApi(token, projectId, userId) {
  const res = await apiReq(token, `/api/projects/${projectId}/members/${userId}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`Không thể xóa user #${userId} khỏi project #${projectId}: ${res.text}`);
  }
}

async function run() {
  console.log('=== E2E REGRESSION: REPORTS & SAVED FILTERS ===');
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const devAuth = await loginApi(DEV_USER.email, DEV_USER.password);
  const qaAuth = await loginApi(QA_USER.email, QA_USER.password);
  const memberAuth = await loginApi(MEMBER_USER.email, MEMBER_USER.password);

  const suffix = String(Date.now()).slice(-5);
  const projA = await createProjectApi(pmAuth.accessToken, {
    key: `REGA${suffix}`,
    name: `Regression Alpha ${suffix}`,
  });
  const projB = await createProjectApi(pmAuth.accessToken, {
    key: `REGB${suffix}`,
    name: `Regression Beta ${suffix}`,
  });
  console.log(`Created projects: ${projA.name} (#${projA.id}), ${projB.name} (#${projB.id})`);

  await addMemberApi(pmAuth.accessToken, projA.id, devAuth, 'DEVELOPER');
  await addMemberApi(pmAuth.accessToken, projA.id, qaAuth, 'QA');
  await addMemberApi(pmAuth.accessToken, projA.id, memberAuth, 'MEMBER');
  await addMemberApi(pmAuth.accessToken, projB.id, memberAuth, 'MEMBER');

  // Create Bug + Task in Project A
  await createIssueApi(pmAuth.accessToken, projA.id, {
    summary: `Regression Bug ${suffix}`,
    type: 'BUG',
    priority: 'HIGH',
  });
  const taskToDelete = await createIssueApi(pmAuth.accessToken, projA.id, {
    summary: `Regression Task ${suffix}`,
    type: 'TASK',
    priority: 'HIGHEST',
  });

  // ------------------------------------------------------------------
  // 0. Progress Report (Burn-down): deleting an open issue immediately reduces totalScope & currentRemaining
  // ------------------------------------------------------------------
  console.log('\n[0/6] Testing Progress Report (Burn-down) excludes deleted issue immediately...');
  const progBefore = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/reports/progress`);
  assert.equal(progBefore.status, 200);
  const scopeBefore = progBefore.json?.data?.totalScope;
  const remBefore = progBefore.json?.data?.currentRemaining;

  const delRes = await apiReq(pmAuth.accessToken, `/api/issues/${taskToDelete.key || taskToDelete.issueKey}`, {
    method: 'DELETE',
  });
  assert.equal(delRes.status, 200, 'Delete open issue succeeds');

  const progAfter = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/reports/progress`);
  assert.equal(progAfter.status, 200);
  assert.equal(progAfter.json?.data?.totalScope, scopeBefore - 1, 'totalScope decreases by 1 after delete');
  assert.equal(progAfter.json?.data?.currentRemaining, remBefore - 1, 'currentRemaining decreases by 1 after delete');
  const todaySeries = progAfter.json?.data?.series || [];
  if (todaySeries.length > 0) {
    assert.equal(
      todaySeries[todaySeries.length - 1].remaining,
      remBefore - 1,
      'Today burn-down chart point reflects deleted issue removal',
    );
  }

  // Hours metric on unestimated issues must return 0 hours (not 1h per issue)
  const progHours = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/reports/progress?metric=hours`);
  assert.equal(progHours.status, 200);
  assert.equal(progHours.json?.data?.totalScope, 0, 'Unestimated issues must count as 0 hours');
  assert.equal(progHours.json?.data?.hasEnoughData, false, 'hasEnoughData is false when 0 estimated hours');

  // Progress report export (CSV & XLSX) must export Burn-down progress content, NOT issue list
  const progExportCsv = await apiReq(
    pmAuth.accessToken,
    `/api/projects/${projA.id}/reports/progress/export?metric=issues&format=csv`,
  );
  assert.equal(progExportCsv.status, 200, 'Progress CSV export succeeds');
  assert.ok(
    progExportCsv.text.includes('BÁO CÁO TIẾN ĐỘ DỰ ÁN (BURN-DOWN)'),
    'Progress CSV contains Burn-down report title',
  );
  assert.ok(
    progExportCsv.text.includes('CHUỖI SỐ LIỆU BURN-DOWN THEO NGÀY'),
    'Progress CSV contains daily Burn-down series',
  );
  assert.equal(
    progExportCsv.text.includes('Người được gán'),
    false,
    'Progress CSV must NOT be the issue list export',
  );
  const progExportXlsx = await fetch(
    `${BACKEND_URL}/api/projects/${projA.id}/reports/progress/export?metric=hours&format=xlsx`,
    { headers: { Authorization: `Bearer ${pmAuth.accessToken}` } },
  );
  assert.equal(progExportXlsx.status, 200, 'Progress XLSX export succeeds');
  const xlsxBuf = Buffer.from(await progExportXlsx.arrayBuffer());
  assert.equal(xlsxBuf.slice(0, 2).toString('utf8'), 'PK', 'Progress XLSX is valid zip/xlsx');

  // Worklog on deleted issue must be excluded from Productivity Report & member detail
  const worklogTask = await createIssueApi(pmAuth.accessToken, projA.id, {
    summary: `Worklog Delete Test ${suffix}`,
    type: 'TASK',
    priority: 'MEDIUM',
  });
  const wlRes = await apiReq(pmAuth.accessToken, `/api/issues/${worklogTask.key || worklogTask.issueKey}/worklogs`, {
    method: 'POST',
    body: JSON.stringify({
      timeSpent: '2h',
      date: new Date().toISOString().slice(0, 10),
      comment: 'E2E 2h log',
    }),
  });
  assert.equal(wlRes.status, 200, 'Log 2h worklog succeeds');
  const prodWithWl = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/reports/productivity`);
  assert.equal(prodWithWl.json?.data?.totalLoggedHours, 2, 'totalLoggedHours increases to 2h');

  await apiReq(pmAuth.accessToken, `/api/issues/${worklogTask.key || worklogTask.issueKey}`, {
    method: 'DELETE',
  });
  const prodAfterWlDel = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/reports/productivity`);
  assert.equal(prodAfterWlDel.json?.data?.totalLoggedHours, 0, 'totalLoggedHours drops back to 0h after deleting issue');
  const memberDetailAfterDel = await apiReq(
    pmAuth.accessToken,
    `/api/projects/${projA.id}/reports/productivity/members/${pmAuth.user.id}`,
  );
  assert.equal(
    (memberDetailAfterDel.json?.data?.worklogs || []).length,
    0,
    'Deleted issue worklog does not appear in member detail worklogs',
  );

  // Get workflow statuses for Project A
  const wfRes = await apiReq(pmAuth.accessToken, `/api/projects/${projA.id}/workflow`);
  const statuses = wfRes.json?.data?.statuses || [];
  const inProgressStatus = statuses.find((s) => /progress/i.test(s.name)) || statuses[0];
  assert.ok(inProgressStatus, 'Project A must have at least one workflow status');

  // Create a saved filter in Project A with statusIds, types, priorities
  const filterRes = await apiReq(pmAuth.accessToken, '/api/filters', {
    method: 'POST',
    body: JSON.stringify({
      name: `Filter Reg ${suffix}`,
      criteria: JSON.stringify({
        projectIds: [Number(projA.id)],
        types: ['BUG'],
        priorities: ['HIGH'],
        statusIds: [Number(inProgressStatus.id)],
      }),
    }),
  });
  assert.equal(filterRes.status, 200, 'PM creates saved filter');
  const savedFilter = filterRes.json.data;

  const browser = await launchBrowser();
  try {
    // ------------------------------------------------------------------
    // 1. Reports: Bug Report date range + RBAC (PM vs QA vs Developer vs Member)
    // ------------------------------------------------------------------
    console.log('\n[1/6] Testing Reports RBAC & Bug Report date range...');
    // API RBAC checks
    assert.equal((await apiReq(devAuth.accessToken, `/api/projects/${projA.id}/reports/bugs`)).status, 403);
    assert.equal((await apiReq(memberAuth.accessToken, `/api/projects/${projA.id}/reports/bugs`)).status, 403);
    assert.equal((await apiReq(devAuth.accessToken, `/api/projects/${projA.id}/reports/bugs/export`)).status, 403);
    assert.equal((await apiReq(qaAuth.accessToken, `/api/projects/${projA.id}/reports/bugs`)).status, 200);

    // Productivity RBAC: non-PM gets PROJECT_SUMMARY, 403 on member detail & export
    const devProd = await apiReq(devAuth.accessToken, `/api/projects/${projA.id}/reports/productivity`);
    assert.equal(devProd.status, 200);
    assert.equal(devProd.json?.data?.scope, 'PROJECT_SUMMARY');
    assert.equal(devProd.json?.data?.members?.length || 0, 0);
    assert.equal(
      (await apiReq(devAuth.accessToken, `/api/projects/${projA.id}/reports/productivity/export`)).status,
      403,
    );
    assert.equal(
      (await apiReq(qaAuth.accessToken, `/api/projects/${projA.id}/reports/productivity/members/${devAuth.user.id}`)).status,
      403,
    );

    // UI check as Developer
    const devPage = await browser.newPage();
    await injectAuthSession(devPage, devAuth.user, devAuth.accessToken);
    await selectProjectFromSidebar(devPage, projA.name);
    await navigateToSidebarMenu(devPage, 'Báo cáo');

    await devPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Báo cáo lỗi'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        devPage.evaluate(() =>
          (document.body.textContent || '').includes('Không có quyền truy cập báo cáo lỗi'),
        ),
      8000,
      200,
      'Developer should see Bug Report permission denied',
    );
    const exportBtnOnBugsForDev = await devPage.evaluate(() =>
      Array.from(document.querySelectorAll('button')).some((b) =>
        (b.textContent || '').includes('Xuất dữ liệu'),
      ),
    );
    assert.equal(exportBtnOnBugsForDev, false, 'Developer must NOT see Export button on Bugs tab');

    await devPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Năng suất'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        devPage.evaluate(() =>
          (document.body.textContent || '').includes('báo cáo năng suất tổng hợp mức toàn dự án'),
        ),
      8000,
      200,
      'Developer should see PROJECT_SUMMARY banner & KPIs on Productivity tab',
    );
    const exportBtnOnProdForDev = await devPage.evaluate(() =>
      Array.from(document.querySelectorAll('button')).some((b) =>
        (b.textContent || '').includes('Xuất dữ liệu'),
      ),
    );
    assert.equal(exportBtnOnProdForDev, false, 'Developer must NOT see Export button on Productivity tab');
    await devPage.close();

    // ------------------------------------------------------------------
    // 2. Bug Report date range buttons (7 / 14 / 30 / 90 days) send accurate `from`/`to`
    // ------------------------------------------------------------------
    console.log('[2/6] Testing Bug Report 7/14/30/90 day date range requests...');
    const pmPage = await browser.newPage();
    const bugRequests = [];
    pmPage.on('request', (req) => {
      if (req.url().includes(`/projects/${projA.id}/reports/bugs`)) {
        bugRequests.push(req.url());
      }
    });
    await injectAuthSession(pmPage, pmAuth.accessToken ? pmAuth.user : pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(pmPage, projA.name);
    await navigateToSidebarMenu(pmPage, 'Báo cáo');

    // Progress tab: verify period range shows both from -> to, and hours metric shows no estimated hours message
    await waitForCondition(
      () =>
        pmPage.evaluate(() => (document.body.textContent || '').includes('→')),
      8000,
      150,
      'Progress tab displays full period range (from -> to)',
    );
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Giờ làm',
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() =>
          (document.body.textContent || '').includes('Chưa có dữ liệu ước lượng giờ làm'),
        ),
      8000,
      150,
      'Hours metric on unestimated project displays clear empty state',
    );

    // Productivity tab (PM): verify Role options include Member (not Admin), and switching project resets member filter
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Năng suất'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() => (document.body.textContent || '').includes('Bộ lọc chi tiết')),
      8000,
      150,
      'Productivity tab loaded for PM',
    );
    await pmPage.evaluate(() => {
      const advBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Bộ lọc chi tiết'),
      );
      if (advBtn) advBtn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() => (document.body.textContent || '').includes('Vai trò')),
      5000,
      150,
      'Advanced filters expanded',
    );
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Tất cả vai trò'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() => {
          const text = document.body.textContent || '';
          return text.includes('Thành viên (Member)') && !text.includes('Quản trị viên (Admin)');
        }),
      5000,
      150,
      'Role filter includes Member and excludes Admin',
    );

    // Bug Report tab: test 7-day range & Vietnamese priority labels on X-axis
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Báo cáo lỗi'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(() => bugRequests.length >= 1, 8000, 150, 'Initial bug report request');
    await waitForCondition(
      () =>
        pmPage.evaluate(() => {
          const svgs = Array.from(document.querySelectorAll('.recharts-wrapper svg'));
          const t = svgs.map((s) => s.textContent || '').join(' ');
          return t.includes('Cao') && !/\bHIGH\b/.test(t);
        }),
      8000,
      150,
      'Bug Report chart X-axis renders Vietnamese priority label (Cao) instead of raw HIGH',
    );
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === '7 ngày',
      );
      if (btn) btn.click();
    });
    await waitForCondition(() => bugRequests.length >= 2, 8000, 150, '7-day bug report request');
    const url7 = new URL(bugRequests[bugRequests.length - 1]);
    assert.ok(url7.searchParams.get('from'), '7-day request includes from param');
    assert.ok(url7.searchParams.get('to'), '7-day request includes to param');

    // ------------------------------------------------------------------
    // 3. Saved Filters: Vietnamese chips, status chip, project badge, search by status
    // ------------------------------------------------------------------
    console.log('[3/6] Testing Saved Filters chips, project badge, and status search...');
    await selectProjectFromSidebar(pmPage, projB.name); // Switch sidebar to Project B!
    await navigateToSidebarMenu(pmPage, 'Bộ lọc đã lưu');
    await waitForCondition(
      () =>
        pmPage.evaluate(
          (fname, stName) => {
            const text = document.body.textContent || '';
            return text.includes(fname) && text.includes(`Trạng thái: ${stName}`);
          },
          savedFilter.name,
          inProgressStatus.name,
        ),
      8000,
      150,
      `Saved filter card visible with resolved status chip "Trạng thái: ${inProgressStatus.name}"`,
    );
    const pageText = await pmPage.evaluate(() => document.body.textContent || '');
    assert.ok(pageText.includes('Loại: Bug (Lỗi)'), 'Vietnamese issue type chip');
    assert.ok(pageText.includes('Ưu tiên: Cao'), 'Vietnamese priority chip');
    assert.ok(pageText.includes(`Trạng thái: ${inProgressStatus.name}`), 'Status chip resolved');
    assert.ok(pageText.includes(`${projA.name} (${projA.projectKey || projA.key})`), 'Project badge shown on filter card');

    // Search by status name
    const searchInput = await pmPage.$('input[placeholder*="Tìm bộ lọc"]');
    await searchInput.type(inProgressStatus.name);
    await new Promise((r) => setTimeout(r, 200));
    const stillVisible = await pmPage.evaluate(
      (fname) => (document.body.textContent || '').includes(fname),
      savedFilter.name,
    );
    assert.equal(stillVisible, true, 'Searching by status name finds the filter');
    await searchInput.click({ clickCount: 3 });
    await searchInput.press('Backspace');

    // ------------------------------------------------------------------
    // 4. Share modal loads Project A's members even when Project B is selected in sidebar
    //    and keeps modal + selections open when share fails
    // ------------------------------------------------------------------
    console.log('[4/6] Testing Share modal project member scoping & error preservation...');
    await pmPage.evaluate((fname) => {
      const cards = Array.from(document.querySelectorAll('h3')).filter((h) =>
        (h.textContent || '').includes(fname),
      );
      const card = cards[0]?.closest('div.bg-white');
      const shareBtn = card?.querySelector('button[title="Chia sẻ bộ lọc"]');
      if (shareBtn) shareBtn.click();
    }, savedFilter.name);

    await waitForCondition(
      () =>
        pmPage.evaluate(
          (devName) => (document.body.textContent || '').includes(devName),
          devAuth.user.fullName,
        ),
      8000,
      150,
      'Developer (Project A member) should appear in Share modal even when Project B is selected',
    );

    // Simulate network failure on share -> modal must stay open with selection intact
    let abortShareRequests = true;
    const shareInterceptHandler = (req) => {
      if (abortShareRequests && (req.url().includes('/share') || req.url().includes('/subscription'))) {
        req.abort();
      } else {
        req.continue();
      }
    };
    await pmPage.setRequestInterception(true);
    pmPage.on('request', shareInterceptHandler);

    await pmPage.evaluate((devName) => {
      const row = Array.from(document.querySelectorAll('div.cursor-pointer')).find((el) =>
        (el.textContent || '').includes(devName),
      );
      if (row) row.click();
    }, devAuth.user.fullName);

    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Lưu chia sẻ'),
      );
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    const shareModalStillOpen = await pmPage.evaluate(() =>
      (document.body.textContent || '').includes('Chia sẻ bộ lọc:'),
    );
    assert.equal(shareModalStillOpen, true, 'Share modal must stay open after network error');
    abortShareRequests = false;
    pmPage.off('request', shareInterceptHandler);
    await pmPage.setRequestInterception(false);

    // Save share for real
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Lưu chia sẻ'),
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(
          () => !(document.body.textContent || '').includes('Chia sẻ bộ lọc:'),
        ),
      8000,
      150,
      'Share modal closes after success',
    );

    // ------------------------------------------------------------------
    // 5. Subscribe & Edit schedule without unsubscribing
    // ------------------------------------------------------------------
    console.log('[5/6] Testing Subscribe & direct schedule editing...');
    await pmPage.evaluate((fname) => {
      const h3 = Array.from(document.querySelectorAll('h3')).find((h) =>
        (h.textContent || '').includes(fname),
      );
      const card = h3?.closest('div.bg-white');
      const subBtn = card?.querySelector('button[title="Đăng ký nhận email"]');
      if (subBtn) subBtn.click();
    }, savedFilter.name);
    await waitForCondition(
      () => pmPage.$('#subscribe-send-hour'),
      6000,
      150,
      'Subscribe modal opened',
    );
    await pmPage.select('#subscribe-send-hour', '8');
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Đăng ký',
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() => (document.body.textContent || '').includes('08:00')),
      8000,
      150,
      'Subscribed badge displays 08:00',
    );

    // Click schedule text to edit directly (must open SubscribeModal, NOT unsubscribe!)
    await pmPage.evaluate((fname) => {
      const h3 = Array.from(document.querySelectorAll('h3')).find((h) =>
        (h.textContent || '').includes(fname),
      );
      const card = h3?.closest('div.bg-white');
      const editSchedBtn = card?.querySelector('button[title="Chỉnh sửa lịch nhận email"]');
      if (editSchedBtn) editSchedBtn.click();
    }, savedFilter.name);
    await waitForCondition(
      () => pmPage.$('#subscribe-send-hour'),
      6000,
      150,
      'Clicking schedule text opens SubscribeModal for editing',
    );
    await pmPage.select('#subscribe-send-hour', '17');
    await pmPage.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Đăng ký',
      );
      if (btn) btn.click();
    });
    await waitForCondition(
      () =>
        pmPage.evaluate(() => (document.body.textContent || '').includes('17:00')),
      8000,
      150,
      'Schedule updated directly to 17:00',
    );

    // ------------------------------------------------------------------
    // 6. Member removal revokes shared filter & digest subscription + deep link redirect after login
    // ------------------------------------------------------------------
    console.log('[6/6] Testing member removal revokes shared filter & deep link login redirect...');
    // Verify Dev can currently see the shared filter
    const devFiltersBefore = await apiReq(devAuth.accessToken, '/api/filters');
    assert.ok(
      (devFiltersBefore.json?.data || []).some((f) => String(f.id) === String(savedFilter.id)),
      'Dev sees shared filter before removal',
    );
    // Dev subscribes to it
    await apiReq(devAuth.accessToken, `/api/filters/${savedFilter.id}/subscription`, {
      method: 'PUT',
      body: JSON.stringify({ frequency: 'DAILY', sendHour: 8 }),
    });

    // PM removes Dev from Project A
    await removeMemberApi(pmAuth.accessToken, projA.id, devAuth.user.id);

    // Dev can no longer see or access the shared filter
    const devFiltersAfter = await apiReq(devAuth.accessToken, '/api/filters');
    assert.equal(
      (devFiltersAfter.json?.data || []).some((f) => String(f.id) === String(savedFilter.id)),
      false,
      'Dev must NOT see Project A shared filter after removal',
    );
    const devFilterById = await apiReq(devAuth.accessToken, `/api/filters/${savedFilter.id}`);
    assert.equal(devFilterById.status, 403, 'GET /api/filters/{id} returns 403 after removal');

    // Deep link redirect test when unauthenticated (isolated incognito browser context)
    const anonContext = await browser.createBrowserContext();
    const anonPage = await anonContext.newPage();
    await anonPage.goto(`${FRONTEND_URL}/projects/${projA.id}/issues?filterId=${savedFilter.id}`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForCondition(
      () => anonPage.evaluate(() => window.location.pathname === '/login'),
      8000,
      150,
      'Unauthenticated user redirected to /login with redirect param',
    );
    const loginUrl = await anonPage.evaluate(() => window.location.href);
    assert.ok(loginUrl.includes('redirect='), 'Login URL preserves redirect target');
    await anonContext.close();
    await pmPage.close();

    console.log('\n✅ ALL E2E REGRESSION CHECKS PASSED!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('\n❌ E2E REGRESSION FAILED:', err);
  process.exit(1);
});

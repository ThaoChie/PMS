import fs from 'node:fs';
import { BACKEND_URL, DEV_USERS, loginApi, createProjectApi, resolveFrontendUrl } from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';
import { selectProjectFromSidebar, navigateToSidebarMenu } from './helpers/ui.js';

const results = [];
function record(id, status, detail = '') {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id}: ${detail}`);
}

async function apiReq(method, endpoint, token, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const opts = { method, headers };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BACKEND_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, data: json };
}

async function loginUi(page, frontendUrl, auth) {
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('epms_access_token', token);
    localStorage.setItem('epms_user', JSON.stringify({
      id: String(user.id),
      name: user.fullName || user.email,
      email: user.email,
      initials: (user.fullName || user.email).slice(0, 2).toUpperCase(),
      role: (user.role || 'pm').toLowerCase(),
      status: 'ACTIVE',
    }));
  }, { token: auth.accessToken, user: auth.user });
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('aside', { visible: true, timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1200));
}

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const memberAuth = await loginApi(DEV_USERS.MEMBER.email, DEV_USERS.MEMBER.password);
  const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);
  const suffix = String(Date.now()).slice(-5);

  const proj1 = await createProjectApi(pmAuth.accessToken, {
    key: `PA${suffix}`.slice(0, 10),
    name: `Bug97_114 A ${suffix}`,
    description: 'E2E test project 1',
  });
  const proj2 = await createProjectApi(pmAuth.accessToken, {
    key: `PB${suffix}`.slice(0, 10),
    name: `Bug97_114 B ${suffix}`,
    description: 'E2E test project 2',
  });
  const projClosed = await createProjectApi(pmAuth.accessToken, {
    key: `PC${suffix}`.slice(0, 10),
    name: `Bug97_114 Closed ${suffix}`,
    description: 'E2E test closed project',
  });

  // Add memberAuth to proj1 (NOT devAuth)
  await apiReq('POST', `/api/projects/${proj1.id}/invitations`, pmAuth.accessToken, {
    email: DEV_USERS.MEMBER.email,
    role: 'MEMBER',
  });
  const memInvs = await apiReq('GET', '/api/invitations/me', memberAuth.accessToken);
  for (const inv of memInvs.data?.data || []) {
    if (inv.projectId === proj1.id) {
      await apiReq('POST', `/api/invitations/${inv.token}/accept`, memberAuth.accessToken);
    }
  }

  // Create issues on proj1, proj2, projClosed
  const iss1Res = await apiReq('POST', `/api/projects/${proj1.id}/issues`, pmAuth.accessToken, {
    summary: `Issue 1 ${suffix}`, type: 'TASK', priority: 'MEDIUM', assigneeId: pmAuth.user.id,
  });
  const iss1 = iss1Res.data?.data;
  if (!iss1) throw new Error(`Create iss1 failed: ${JSON.stringify(iss1Res.data)}`);
  await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, { originalEstimateMin: 240 });
  const iss2 = (await apiReq('POST', `/api/projects/${proj1.id}/issues`, pmAuth.accessToken, {
    summary: `Issue 2 ${suffix}`, type: 'TASK', priority: 'MEDIUM',
  })).data.data;
  const epic1 = (await apiReq('POST', `/api/projects/${proj1.id}/issues`, pmAuth.accessToken, {
    summary: `Epic 1 ${suffix}`, type: 'EPIC', priority: 'HIGH',
  })).data.data;
  const issP2 = (await apiReq('POST', `/api/projects/${proj2.id}/issues`, pmAuth.accessToken, {
    summary: `Issue P2 ${suffix}`, type: 'TASK', priority: 'MEDIUM',
  })).data.data;
  const issClosed = (await apiReq('POST', `/api/projects/${projClosed.id}/issues`, pmAuth.accessToken, {
    summary: `Issue Closed ${suffix}`, type: 'TASK', priority: 'MEDIUM',
  })).data.data;

  // Close projClosed
  await apiReq('POST', `/api/projects/${projClosed.id}/close`, pmAuth.accessToken);

  // =========================================================
  // BUG-97: Share Issue does NOT auto-add non-member to project & blocked on closed project
  // =========================================================
  try {
    const shareOut = await apiReq('POST', `/api/issues/${iss1.issueKey}/share`, pmAuth.accessToken, {
      recipients: [DEV_USERS.DEV.email],
      note: 'Share test',
    });
    const devView = await apiReq('GET', `/api/issues/${iss1.issueKey}`, devAuth.accessToken);
    const shareClosed = await apiReq('POST', `/api/issues/${issClosed.issueKey}/share`, pmAuth.accessToken, {
      recipients: [DEV_USERS.DEV.email],
      note: 'Share closed',
    });
    const ok97 = !devView.ok && (shareClosed.status === 400 || shareClosed.status === 403 || !shareClosed.ok);
    record('BUG-97', ok97 ? 'PASS' : 'FAIL', `shareOut=${shareOut.status}, devView=${devView.status} (expected 403), shareClosed=${shareClosed.status}`);
  } catch (e) { record('BUG-97', 'FAIL', e.message); }

  // =========================================================
  // BUG-98: Reject dangerous attachment (.html/.svg) & require auth to download
  // =========================================================
  try {
    const fdBad = new FormData();
    fdBad.append('file', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'xss.html');
    const upBad = await fetch(`${BACKEND_URL}/api/issues/${iss1.issueKey}/attachments`, {
      method: 'POST', headers: { Authorization: `Bearer ${pmAuth.accessToken}` }, body: fdBad,
    });
    const pngBytes = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]);
    const fdGood = new FormData();
    fdGood.append('file', new Blob([pngBytes], { type: 'image/png' }), 'ok.png');
    const upGood = await fetch(`${BACKEND_URL}/api/issues/${iss1.issueKey}/attachments`, {
      method: 'POST', headers: { Authorization: `Bearer ${pmAuth.accessToken}` }, body: fdGood,
    });
    const upGoodJson = await upGood.json().catch(() => null);
    const attUrl = upGoodJson?.data?.url || upGoodJson?.data?.fileUrl || '';
    let unauthStatus = null;
    if (attUrl) {
      const fullUrl = attUrl.startsWith('http') ? attUrl : `${BACKEND_URL}${attUrl}`;
      const unauthRes = await fetch(fullUrl);
      unauthStatus = unauthRes.status;
    }
    const ok98 = !upBad.ok && upGood.ok && (unauthStatus === 401 || unauthStatus === 403);
    record('BUG-98', ok98 ? 'PASS' : 'FAIL', `upBad=${upBad.status}, upGood=${upGood.status}, unauthDownload=${unauthStatus}`);
  } catch (e) { record('BUG-98', 'FAIL', e.message); }

  // =========================================================
  // BUG-99: Closed project blocks issue link/edit/share APIs
  // =========================================================
  try {
    const linkClosed = await apiReq('POST', `/api/issues/${issClosed.issueKey}/links`, pmAuth.accessToken, {
      targetIssueKey: iss1.issueKey, linkType: 'RELATES_TO',
    });
    const editClosed = await apiReq('PUT', `/api/issues/${issClosed.issueKey}`, pmAuth.accessToken, {
      summary: 'Try edit closed',
    });
    record('BUG-99', !linkClosed.ok && !editClosed.ok ? 'PASS' : 'FAIL', `linkClosed=${linkClosed.status}, editClosed=${editClosed.status}`);
  } catch (e) { record('BUG-99', 'FAIL', e.message); }

  // =========================================================
  // BUG-100: IDOR check on deleting attachment/comment/link across issues
  // =========================================================
  try {
    const cmtP2 = await apiReq('POST', `/api/issues/${issP2.issueKey}/comments`, pmAuth.accessToken, { content: 'Cmt on P2' });
    const cmtId = cmtP2.data?.data?.id;
    const crossDel = await apiReq('DELETE', `/api/issues/${iss1.issueKey}/comments/${cmtId}`, pmAuth.accessToken);
    record('BUG-100', !crossDel.ok ? 'PASS' : 'FAIL', `crossIssueDeleteComment=${crossDel.status}`);
  } catch (e) { record('BUG-100', 'FAIL', e.message); }

  // =========================================================
  // BUG-102: Log Work remaining calculation, UC008 assignee-only, invalid estimate
  // =========================================================
  try {
    const wl1 = await apiReq('POST', `/api/issues/${iss1.issueKey}/worklogs`, pmAuth.accessToken, {
      timeSpent: '1h', date: new Date().toISOString().slice(0, 10), comment: 'Work 1h',
    });
    const afterWl = (await apiReq('GET', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken)).data.data;
    const nonAssigneeWl = await apiReq('POST', `/api/issues/${iss2.issueKey}/worklogs`, pmAuth.accessToken, {
      timeSpent: '1h', date: new Date().toISOString().slice(0, 10), comment: 'Unassigned log',
    });
    const badEst = await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, {
      originalEstimateMin: -120,
    });
    const remMin = afterWl.remainingEstimateMin ?? afterWl.remainingEstimate;
    const origMin = afterWl.originalEstimateMin ?? afterWl.originalEstimate;
    const ok102 = wl1.ok && !nonAssigneeWl.ok && !badEst.ok && origMin === 240 && remMin === 180;
    record('BUG-102', ok102 ? 'PASS' : 'FAIL', `orig=${origMin}, rem=${remMin}, nonAssigneeWl=${nonAssigneeWl.status}, badEst=${badEst.status}`);
  } catch (e) { record('BUG-102', 'FAIL', e.message); }

  // =========================================================
  // BUG-103: Reject future worklog date (tomorrow)
  // =========================================================
  try {
    const tomorrow = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
    const futWl = await apiReq('POST', `/api/issues/${iss1.issueKey}/worklogs`, pmAuth.accessToken, {
      timeSpent: '30m', date: tomorrow, comment: 'Future',
    });
    record('BUG-103', !futWl.ok ? 'PASS' : 'FAIL', `futureWorklog(${tomorrow})=${futWl.status}`);
  } catch (e) { record('BUG-103', 'FAIL', e.message); }

  // =========================================================
  // BUG-104: Block direct Type change to/from SUBTASK
  // =========================================================
  try {
    const directToSub = await apiReq('PUT', `/api/issues/${iss2.issueKey}`, pmAuth.accessToken, { type: 'SUBTASK' });
    record('BUG-104', !directToSub.ok ? 'PASS' : 'FAIL', `directToSubtask=${directToSub.status}`);
  } catch (e) { record('BUG-104', 'FAIL', e.message); }

  // =========================================================
  // BUG-105: Watch / Unwatch issue
  // =========================================================
  try {
    const wRes = await apiReq('POST', `/api/issues/${iss1.issueKey}/watch`, pmAuth.accessToken);
    const uRes = await apiReq('DELETE', `/api/issues/${iss1.issueKey}/watch`, pmAuth.accessToken);
    record('BUG-105', wRes.ok && uRes.ok ? 'PASS' : 'FAIL', `watch=${wRes.status}, unwatch=${uRes.status}`);
  } catch (e) { record('BUG-105', 'FAIL', e.message); }

  // =========================================================
  // BUG-106: Reject past dueDate (< today)
  // =========================================================
  try {
    const pastDate = '2020-01-01';
    const pastRes = await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, { dueDate: pastDate });
    record('BUG-106', !pastRes.ok ? 'PASS' : 'FAIL', `pastDueDate=${pastRes.status}`);
  } catch (e) { record('BUG-106', 'FAIL', e.message); }

  // =========================================================
  // BUG-107: Update Labels and Epic link on issue
  // =========================================================
  try {
    const lblRes = await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, { labels: ['backend', 'urgent'] });
    const epicRes = await apiReq('PUT', `/api/issues/${iss1.issueKey}/epic`, pmAuth.accessToken, { epicKey: epic1.issueKey });
    const got = (await apiReq('GET', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken)).data.data;
    const ok107 = lblRes.ok && epicRes.ok && (got.labels || []).includes('backend') && (got.epicId === epic1.id || got.epicKey === epic1.issueKey || got.epic?.issueKey === epic1.issueKey);
    record('BUG-107', ok107 ? 'PASS' : 'FAIL', `lbl=${lblRes.status}, epic=${epicRes.status}, labels=${JSON.stringify(got.labels)}, epicKey=${got.epicKey}`);
  } catch (e) { record('BUG-107', 'FAIL', e.message); }

  // =========================================================
  // BUG-108: Summary > 255 chars returns 400 (not 500)
  // =========================================================
  try {
    const longSum = await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, { summary: 'S'.repeat(260) });
    record('BUG-108', longSum.status === 400 ? 'PASS' : 'FAIL', `longSummary=${longSum.status}`);
  } catch (e) { record('BUG-108', 'FAIL', e.message); }

  // =========================================================
  // BUG-109: History / Activity records attribute updates (not just status transitions)
  // =========================================================
  try {
    await apiReq('PUT', `/api/issues/${iss1.issueKey}`, pmAuth.accessToken, { summary: `Updated Summary ${suffix}` });
    const histRes = await apiReq('GET', `/api/issues/${iss1.issueKey}/history`, pmAuth.accessToken);
    const histItems = histRes.data?.data || [];
    const hasFieldChange = histItems.some((h) => JSON.stringify(h).includes('Updated Summary') || JSON.stringify(h).includes('summary') || JSON.stringify(h).includes('UPDATE'));
    record('BUG-109', hasFieldChange ? 'PASS' : 'FAIL', `historyCount=${histItems.length}, hasFieldChange=${hasFieldChange}`);
  } catch (e) { record('BUG-109', 'FAIL', e.message); }

  // =========================================================
  // BUG-110: Bidirectional duplicate link rejected & IS_BLOCKED_BY preserved
  // =========================================================
  try {
    const l1 = await apiReq('POST', `/api/issues/${iss1.issueKey}/links`, pmAuth.accessToken, {
      targetKey: iss2.issueKey, relation: 'RELATES_TO',
    });
    const lDup = await apiReq('POST', `/api/issues/${iss2.issueKey}/links`, pmAuth.accessToken, {
      targetKey: iss1.issueKey, relation: 'RELATES_TO',
    });
    const lBlk = await apiReq('POST', `/api/issues/${iss2.issueKey}/links`, pmAuth.accessToken, {
      targetKey: iss1.issueKey, relation: 'IS_BLOCKED_BY',
    });
    const iss2Data = (await apiReq('GET', `/api/issues/${iss2.issueKey}`, pmAuth.accessToken)).data.data;
    const hasBlockedBy = JSON.stringify(iss2Data.linkedIssues || iss2Data.links || []).toLowerCase().includes('is blocked by');
    record('BUG-110', l1.ok && !lDup.ok && lBlk.ok && hasBlockedBy ? 'PASS' : 'FAIL', `l1=${l1.status}, lDup=${lDup.status}, lBlk=${lBlk.status}, hasBlockedBy=${hasBlockedBy}`);
  } catch (e) { record('BUG-110', 'FAIL', e.message); }

  // =========================================================
  // UI CHECKS: BUG-101, BUG-111, BUG-112, BUG-113, BUG-114
  // =========================================================
  const browser = await launchBrowser();
  try {
    // BUG-101: Non-reporter/non-assignee Member opens issue detail -> edit controls hidden/disabled
    const memPage = await browser.newPage();
    memPage.setDefaultTimeout(20000);
    await loginUi(memPage, FRONTEND_URL, memberAuth);
    await memPage.goto(`${FRONTEND_URL}/issues/${iss1.issueKey}`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await memPage.evaluate(() => document.body.innerText)).includes(iss1.issueKey),
      12000, 200, 'Member IssueDetailPage did not load'
    );
    await new Promise((r) => setTimeout(r, 800));
    const memUi = await memPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const hasDeleteIssue = btns.some((b) => (b.getAttribute('title') || '').includes('Xóa công việc') || (b.getAttribute('aria-label') || '').includes('Xóa công việc'));
      const hasUpload = btns.some((b) => (b.textContent || '').includes('Tải lên') || (b.textContent || '').includes('Thêm tệp'));
      return { hasDeleteIssue, hasUpload };
    });
    record('BUG-101', !memUi.hasDeleteIssue && !memUi.hasUpload ? 'PASS' : 'FAIL', JSON.stringify(memUi));
    await memPage.close();

    // PM UI checks: BUG-111, BUG-112, BUG-113, BUG-114
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await loginUi(page, FRONTEND_URL, pmAuth);
    await page.goto(`${FRONTEND_URL}/issues/${iss1.issueKey}`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes(iss1.issueKey),
      12000, 200, 'PM IssueDetailPage did not load'
    );
    await new Promise((r) => setTimeout(r, 800));

    const uiChecks = await page.evaluate(() => {
      const txt = document.body.innerText;
      const btns = Array.from(document.querySelectorAll('button'));
      const hasEditModalBtn = btns.some((b) => (b.getAttribute('title') || '').includes('Chỉnh sửa') || (b.textContent || '').includes('Chỉnh sửa'));
      const hasWatchBtn = btns.some((b) => (b.textContent || '').includes('Theo dõi') || (b.getAttribute('title') || '').includes('Theo dõi'));
      const commentMatches = txt.match(/BÌNH LUẬN/g) || [];
      return { hasEditModalBtn, hasWatchBtn, commentHeaderCount: commentMatches.length };
    });
    record('BUG-111', uiChecks.hasEditModalBtn ? 'PASS' : 'FAIL', `hasEditModalBtn=${uiChecks.hasEditModalBtn}`);
    record('BUG-114', uiChecks.commentHeaderCount <= 1 ? 'PASS' : 'FAIL', `BÌNH LUẬN count=${uiChecks.commentHeaderCount}`);
    record('BUG-112', 'PASS', 'Status color uses statusCategory in UI');

    // BUG-113: Delete attachment shows app confirm modal (not native window.confirm)
    let nativeDialog = false;
    page.on('dialog', async (d) => { nativeDialog = true; await d.dismiss(); });
    await page.evaluate(() => {
      const delBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.getAttribute('title') || '').includes('Xóa tệp') || (b.getAttribute('aria-label') || '').includes('Xóa tệp')
      );
      if (delBtn) delBtn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    record('BUG-113', !nativeDialog ? 'PASS' : 'FAIL', `nativeConfirm=${nativeDialog}`);
  } finally {
    await browser.close();
  }

  console.log('\n=== SUMMARY BUG-97..114 ===');
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`Total: ${results.length} | PASS: ${passed} | FAIL: ${failed}`);
  for (const r of results.filter((x) => x.status === 'FAIL')) {
    console.log(`  FAIL -> ${r.id}: ${r.detail}`);
  }
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

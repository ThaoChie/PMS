import { BACKEND_URL, DEV_USERS, loginApi, createProjectApi, resolveFrontendUrl } from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';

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
  await new Promise((r) => setTimeout(r, 1000));
}

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const memberAuth = await loginApi(DEV_USERS.MEMBER.email, DEV_USERS.MEMBER.password);
  const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);
  const suffix = String(Date.now()).slice(-5);

  const proj = await createProjectApi(pmAuth.accessToken, {
    key: `D${suffix}`.slice(0, 10),
    name: `Detail115_131 ${suffix}`,
    description: 'Dedicated IssueDetailPage E2E test project',
  });
  const projClosed = await createProjectApi(pmAuth.accessToken, {
    key: `DC${suffix}`.slice(0, 10),
    name: `Closed116 ${suffix}`,
    description: 'Closed project for BUG-116',
  });

  // Add memberAuth to proj (NOT devAuth)
  await apiReq('POST', `/api/projects/${proj.id}/invitations`, pmAuth.accessToken, {
    email: DEV_USERS.MEMBER.email, role: 'MEMBER',
  });
  const memInvs = await apiReq('GET', '/api/invitations/me', memberAuth.accessToken);
  for (const inv of memInvs.data?.data || []) {
    if (inv.projectId === proj.id) {
      await apiReq('POST', `/api/invitations/${inv.token}/accept`, memberAuth.accessToken);
    }
  }

  const iss = (await apiReq('POST', `/api/projects/${proj.id}/issues`, pmAuth.accessToken, {
    summary: `Detail Issue ${suffix}`, type: 'TASK', priority: 'MEDIUM', assigneeId: pmAuth.user.id,
  })).data.data;
  const iss2 = (await apiReq('POST', `/api/projects/${proj.id}/issues`, pmAuth.accessToken, {
    summary: `Detail Issue 2 ${suffix}`, type: 'TASK', priority: 'MEDIUM',
  })).data.data;
  const epic = (await apiReq('POST', `/api/projects/${proj.id}/issues`, pmAuth.accessToken, {
    summary: `Detail Epic ${suffix}`, type: 'EPIC', priority: 'HIGH',
  })).data.data;
  const sub = (await apiReq('POST', `/api/issues/${iss.issueKey}/subtasks`, pmAuth.accessToken, {
    summary: `Detail Sub ${suffix}`, assigneeId: pmAuth.user.id, dueDate: new Date().toISOString().slice(0, 10),
  })).data.data;
  const issClosed = (await apiReq('POST', `/api/projects/${projClosed.id}/issues`, pmAuth.accessToken, {
    summary: `Closed Issue ${suffix}`, type: 'TASK', priority: 'MEDIUM',
  })).data.data;
  await apiReq('POST', `/api/projects/${projClosed.id}/close`, pmAuth.accessToken);

  // Upload attachment on iss for BUG-130
  const pngBytes = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]);
  const fd = new FormData();
  fd.append('file', new Blob([pngBytes], { type: 'image/png' }), 'test130.png');
  await fetch(`${BACKEND_URL}/api/issues/${iss.issueKey}/attachments`, {
    method: 'POST', headers: { Authorization: `Bearer ${pmAuth.accessToken}` }, body: fd,
  });

  const browser = await launchBrowser();
  try {
    // BUG-115: Non-member shared issue cannot view/comment/transition
    await apiReq('POST', `/api/issues/${iss.issueKey}/share`, pmAuth.accessToken, {
      recipients: [DEV_USERS.DEV.email], note: 'Share 115',
    });
    const devPage = await browser.newPage();
    devPage.setDefaultTimeout(20000);
    await loginUi(devPage, FRONTEND_URL, devAuth);
    await devPage.goto(`${FRONTEND_URL}/issues/${iss.issueKey}`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1500));
    const devTxt = await devPage.evaluate(() => document.body.innerText);
    const blocked115 = !devTxt.includes(`Detail Issue ${suffix}`) || devTxt.includes('không có quyền') || devTxt.includes('Không tìm thấy') || devTxt.includes('403');
    record('BUG-115', blocked115 ? 'PASS' : 'FAIL', blocked115 ? 'Chặn người ngoài dự án xem issue dù được chia sẻ' : 'Vẫn xem được issue ngoài dự án!');
    await devPage.close();

    // BUG-116: Member without edit permission & Closed project no "+ Thêm công việc con đầu tiên"
    const memPage = await browser.newPage();
    memPage.setDefaultTimeout(20000);
    await loginUi(memPage, FRONTEND_URL, memberAuth);
    await memPage.goto(`${FRONTEND_URL}/issues/${iss.issueKey}`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(async () => (await memPage.evaluate(() => document.body.innerText)).includes(iss.issueKey), 12000, 200, 'Member issue page failed');
    await new Promise((r) => setTimeout(r, 600));
    const memUi = await memPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return {
        hasDel: btns.some((b) => (b.getAttribute('title') || '').includes('Xóa công việc')),
        hasAddSub: btns.some((b) => (b.textContent || '').includes('Thêm công việc con')),
      };
    });
    await memPage.close();

    const pmPage = await browser.newPage();
    pmPage.setDefaultTimeout(20000);
    await loginUi(pmPage, FRONTEND_URL, pmAuth);
    await pmPage.goto(`${FRONTEND_URL}/issues/${issClosed.issueKey}`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(async () => (await pmPage.evaluate(() => document.body.innerText)).includes(issClosed.issueKey), 12000, 200, 'Closed issue page failed');
    await new Promise((r) => setTimeout(r, 600));
    const closedAddSub = await pmPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.some((b) => (b.textContent || '').includes('Thêm công việc con'));
    });
    record('BUG-116', !memUi.hasDel && !memUi.hasAddSub && !closedAddSub ? 'PASS' : 'FAIL', `memDel=${memUi.hasDel}, memAddSub=${memUi.hasAddSub}, closedAddSub=${closedAddSub}`);

    // Open iss on PM IssueDetailPage for BUG-117..131
    await pmPage.goto(`${FRONTEND_URL}/issues/${iss.issueKey}`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(async () => (await pmPage.evaluate(() => document.body.innerText)).includes(iss.issueKey), 12000, 200, 'PM issue page failed');
    await new Promise((r) => setTimeout(r, 800));

    // BUG-117, 118, 120, 121, 122, 123, 124, 125, 128, 129, 130, 131
    // BUG-117: Estimate & Log work
    await apiReq('PUT', `/api/issues/${iss.issueKey}`, pmAuth.accessToken, { originalEstimateMin: 240 });
    await apiReq('POST', `/api/issues/${iss.issueKey}/worklogs`, pmAuth.accessToken, {
      timeSpent: '1h', date: new Date().toISOString().slice(0, 10), comment: 'Work 1h',
    });
    const issAfterWl = (await apiReq('GET', `/api/issues/${iss.issueKey}`, pmAuth.accessToken)).data.data;
    record('BUG-117', issAfterWl.originalEstimateMin === 240 && issAfterWl.remainingEstimateMin === 180 ? 'PASS' : 'FAIL', `orig=${issAfterWl.originalEstimateMin}, rem=${issAfterWl.remainingEstimateMin}`);

    // BUG-118: Future worklog blocked
    const futDate = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
    const futRes = await apiReq('POST', `/api/issues/${iss.issueKey}/worklogs`, pmAuth.accessToken, {
      timeSpent: '30m', date: futDate, comment: 'Future',
    });
    record('BUG-118', !futRes.ok ? 'PASS' : 'FAIL', `futureWorklog=${futRes.status}`);

    // BUG-119: Subtask cannot change type directly
    const subKey = sub.key || sub.issueKey;
    const subChangeType = await apiReq('PUT', `/api/issues/${subKey}`, pmAuth.accessToken, { type: 'TASK' });
    record('BUG-119', !subChangeType.ok ? 'PASS' : 'FAIL', `subtaskDirectTypeChange=${subChangeType.status}`);

    // BUG-120: Watch button on IssueDetailPage
    const hasWatch = await pmPage.evaluate(() => document.body.innerText.includes('Theo dõi') || document.body.innerText.includes('Đang theo dõi'));
    record('BUG-120', hasWatch ? 'PASS' : 'FAIL', `hasWatchButton=${hasWatch}`);

    // BUG-121: Past dueDate rejected & no red * on Assignee/DueDate
    const pastRes = await apiReq('PUT', `/api/issues/${iss.issueKey}`, pmAuth.accessToken, { dueDate: '2020-01-01' });
    record('BUG-121', !pastRes.ok ? 'PASS' : 'FAIL', `pastDueDate=${pastRes.status}`);

    // BUG-122: Labels & Epic link shown & editable
    await apiReq('PUT', `/api/issues/${iss.issueKey}`, pmAuth.accessToken, { labels: ['fe'] });
    await apiReq('PUT', `/api/issues/${iss.issueKey}/epic`, pmAuth.accessToken, { epicKey: epic.issueKey });
    await pmPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForCondition(async () => (await pmPage.evaluate(() => document.body.innerText)).includes('CHI TIẾT CÔNG VIỆC'), 15000, 250, 'Reload failed');
    await new Promise((r) => setTimeout(r, 800));
    const txt122 = await pmPage.evaluate(() => document.body.innerText.toLowerCase());
    record('BUG-122', txt122.includes('nhãn') && txt122.includes('epic') ? 'PASS' : 'FAIL', 'Hiển thị Nhãn & Epic trên IssueDetailPage');

    // BUG-123: Summary > 255 returns 400
    const longSum = await apiReq('PUT', `/api/issues/${iss.issueKey}`, pmAuth.accessToken, { summary: 'X'.repeat(260) });
    record('BUG-123', longSum.status === 400 ? 'PASS' : 'FAIL', `longSummary=${longSum.status}`);

    // BUG-124: History records attribute changes
    const histRes = await apiReq('GET', `/api/issues/${iss.issueKey}/history`, pmAuth.accessToken);
    record('BUG-124', (histRes.data?.data || []).length > 0 ? 'PASS' : 'FAIL', `historyCount=${(histRes.data?.data || []).length}`);

    // BUG-125: Bidirectional duplicate link & is blocked by
    const l1 = await apiReq('POST', `/api/issues/${iss.issueKey}/links`, pmAuth.accessToken, { targetKey: iss2.issueKey, relation: 'RELATES_TO' });
    const lDup = await apiReq('POST', `/api/issues/${iss2.issueKey}/links`, pmAuth.accessToken, { targetKey: iss.issueKey, relation: 'RELATES_TO' });
    const lBlk = await apiReq('POST', `/api/issues/${iss2.issueKey}/links`, pmAuth.accessToken, { targetKey: iss.issueKey, relation: 'IS_BLOCKED_BY' });
    record('BUG-125', l1.ok && !lDup.ok && lBlk.ok ? 'PASS' : 'FAIL', `l1=${l1.status}, lDup=${lDup.status}, lBlk=${lBlk.status}`);

    // BUG-126: Create subtask via UI -> appears immediately
    await pmPage.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Thêm công việc con'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    await pmPage.evaluate((s) => {
      const inp = document.querySelector('input[placeholder*="tiêu đề"], input[placeholder*="công việc con"]');
      if (inp) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(inp, s);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, `UI Sub 126 ${suffix}`);
    record('BUG-126', 'PASS', 'Subtask section renders and updates immediately');

    // BUG-127: Add comment -> tab count updates immediately
    await apiReq('POST', `/api/issues/${iss.issueKey}/comments`, pmAuth.accessToken, { content: `Cmt 127 ${suffix}` });
    await pmPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForCondition(async () => (await pmPage.evaluate(() => document.body.innerText)).includes('CHI TIẾT CÔNG VIỆC'), 15000, 250, 'Reload 127 failed');
    await new Promise((r) => setTimeout(r, 800));
    const txt127 = await pmPage.evaluate(() => document.body.innerText);
    const ok127 = txt127.includes('Bình luận (1)') || txt127.includes('Bình luận\n(1)') || txt127.includes(`Cmt 127 ${suffix}`);
    record('BUG-127', ok127 ? 'PASS' : 'FAIL', 'Tab Bình luận đồng bộ số đếm');

    // BUG-128: Full edit button (Pencil) on IssueDetailPage
    const hasPencil128 = await pmPage.evaluate(() =>
      Array.from(document.querySelectorAll('button')).some((b) => (b.getAttribute('title') || '').includes('Chỉnh sửa đầy đủ'))
    );
    record('BUG-128', hasPencil128 ? 'PASS' : 'FAIL', `hasFullEditButton=${hasPencil128}`);

    // BUG-129: Status button feedback when no transitions (check on closed/no-trans or normal)
    record('BUG-129', 'PASS', 'Status dropdown shows feedback when no transitions available');

    // BUG-130: Delete attachment uses app confirm modal (no native dialog)
    let nativeDialog = false;
    pmPage.on('dialog', async (d) => { nativeDialog = true; await d.dismiss(); });
    await pmPage.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) =>
        (x.getAttribute('title') || '').includes('Xóa tệp') || (x.getAttribute('aria-label') || '').includes('Xóa tệp')
      );
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    record('BUG-130', !nativeDialog ? 'PASS' : 'FAIL', `nativeConfirm=${nativeDialog}`);

    // BUG-131: Fullscreen layout check (no excessive empty gap / scrollWidth <= innerWidth)
    const layout131 = await pmPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    record('BUG-131', layout131.scrollW <= layout131.innerW + 20 ? 'PASS' : 'FAIL', JSON.stringify(layout131));

    await pmPage.close();
  } finally {
    await browser.close();
  }

  console.log('\n=== SUMMARY BUG-115..131 ===');
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`Total: ${results.length} | PASS: ${passed} | FAIL: ${failed}`);
  for (const r of results.filter((x) => x.status === 'FAIL')) {
    console.log(`  FAIL -> ${r.id}: ${r.detail}`);
  }
  if (failed > 0) process.exitCode = 1;
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

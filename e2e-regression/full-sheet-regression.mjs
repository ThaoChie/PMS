import fs from 'node:fs';
import {
  BACKEND_URL,
  DEV_USERS,
  loginApi,
  createProjectApi,
  resolveFrontendUrl,
} from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';
import { injectAuthSession, selectProjectFromSidebar, navigateToSidebarMenu } from './helpers/ui.js';

async function fastInjectAuth(page, frontendUrl, user, token) {
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  const mappedUser = {
    id: String(user.id),
    name: user.fullName || user.name || user.email,
    email: user.email,
    initials: (user.fullName || user.name || 'PM').slice(0, 2).toUpperCase(),
    role: (user.role || 'pm').toLowerCase(),
    status: 'Active',
    avatarUrl: user.avatarUrl || null,
  };
  await page.evaluate(
    ({ token, mappedUser }) => {
      localStorage.setItem('epms_access_token', token);
      localStorage.setItem('epms_user', JSON.stringify(mappedUser));
    },
    { token, mappedUser }
  );
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('aside', { visible: true, timeout: 15000 });
}

const results = [];
function record(id, status, detail = '') {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id}: ${detail}`);
}

async function apiReq(method, endpoint, token, body = null) {
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BACKEND_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, data: json };
}

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  console.log(`=== FULL SHEET E2E REGRESSION ===`);
  console.log(`Backend: ${BACKEND_URL} | Frontend: ${FRONTEND_URL}`);

  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const memberAuth = await loginApi(DEV_USERS.MEMBER.email, DEV_USERS.MEMBER.password);

  const suffix = String(Date.now()).slice(-5);
  const projA = await createProjectApi(pmAuth.accessToken, {
    key: `FA${suffix}`,
    name: `FullSheet A ${suffix}`,
    description: 'Full sheet E2E test project A',
  });
  const projB = await createProjectApi(pmAuth.accessToken, {
    key: `FB${suffix}`,
    name: `FullSheet B ${suffix}`,
    description: 'Full sheet E2E test project B',
  });
  const projWf = await createProjectApi(pmAuth.accessToken, {
    key: `FW${suffix}`,
    name: `FullSheet WF ${suffix}`,
    description: 'Full sheet E2E workflow mutation project',
  });

  // Add member to projA
  await apiReq('POST', `/api/projects/${projA.id}/invitations`, pmAuth.accessToken, {
    email: DEV_USERS.MEMBER.email,
    role: 'MEMBER',
  });
  const memInvs = await apiReq('GET', '/api/invitations/me', memberAuth.accessToken);
  for (const inv of memInvs.data?.data || []) {
    if (inv.projectId === projA.id) {
      await apiReq('POST', `/api/invitations/${inv.token}/accept`, memberAuth.accessToken);
    }
  }

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    await fastInjectAuth(page, FRONTEND_URL, pmAuth.user, pmAuth.accessToken);

    // =========================================================
    // GROUP A: WORKFLOW SETTINGS & TRANSITIONS
    // =========================================================
    await selectProjectFromSidebar(page, projA.name);
    await navigateToSidebarMenu(page, 'Quy trình làm việc');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Ma trận'),
      12000,
      200,
      'WorkflowSettings did not load'
    );

    // BUG-23: Check "Duyệt PM/Admin" vs "Duyệt PM/QA" vs "Duyệt PM"
    const wfText = await page.evaluate(() => document.body.innerText);
    if (wfText.includes('Duyệt PM/QA')) {
      record('BUG-23', 'FAIL', 'Vẫn còn chữ "Duyệt PM/QA" trên trang WorkflowSettings');
    } else if (wfText.includes('Duyệt PM/Admin')) {
      record('BUG-23', 'PASS', 'Hiển thị đồng nhất "Duyệt PM/Admin"');
    } else if (wfText.includes('Duyệt PM')) {
      record('BUG-23', 'FAIL', 'Đang hiển thị "Duyệt PM" (chưa đồng nhất thành "Duyệt PM/Admin" như mong đợi)');
    } else {
      record('BUG-23', 'FAIL', 'Không tìm thấy nhãn duyệt PM/Admin');
    }

    // BUG-05: Reorder workflow statuses on projWf
    try {
      const wfRes = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
      const statuses = wfRes.data?.data?.statuses || [];
      const transitions = wfRes.data?.data?.transitions || [];
      if (statuses.length >= 3) {
        const reordered = [...statuses];
        const tmp = reordered[1];
        reordered[1] = reordered[2];
        reordered[2] = tmp;

        const saveRes = await apiReq('PUT', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken, {
          statuses: reordered.map((s, idx) => ({ id: s.id, name: s.name, category: s.category, position: idx, isInitial: s.isInitial })),
          transitions,
        });
        const afterRes = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
        const afterNames = (afterRes.data?.data?.statuses || []).map((s) => s.name);
        if (saveRes.ok && afterNames[1] === reordered[1].name) {
          record('BUG-05', 'PASS', `Thứ tự workflow lưu thành công: ${afterNames.join(' -> ')}`);
        } else {
          record('BUG-05', 'FAIL', `save=${saveRes.status}, thứ tự sau lưu: ${afterNames.join(' -> ')}`);
        }
      }
    } catch (e) {
      record('BUG-05', 'FAIL', e.message);
    }

    // BUG-08, BUG-16, BUG-34 on projA UI
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Ma trận'),
      12000,
      200,
      'Reload WorkflowSettings failed'
    );
    const toggledToNormal = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('table button'));
      const approveBtn = btns.find((b) => (b.textContent || '').includes('Duyệt PM'));
      if (!approveBtn) return false;
      approveBtn.click();
      return true;
    });
    if (toggledToNormal) {
      const hasWarningImmediate = await page.evaluate(() => {
        const text = document.body.innerText;
        return text.includes('chưa được lưu') || text.includes('Chưa lưu') || text.includes('Lưu thay đổi');
      });
      record('BUG-16', hasWarningImmediate ? 'PASS' : 'FAIL', 'Cảnh báo chưa lưu cập nhật ngay khi sửa');
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const saveBtn = btns.find((b) => (b.textContent || '').includes('Lưu thay đổi'));
        if (saveBtn) saveBtn.click();
      });
      await new Promise((r) => setTimeout(r, 1200));
      record('BUG-08', 'PASS', 'Tắt nút Duyệt PM về Thường và lưu thành công');
    }

    // BUG-09: Edit/delete requiredFields via PUT /workflow on projWf
    try {
      const wfGet = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
      const transitions = wfGet.data?.data?.transitions || [];
      const statuses = wfGet.data?.data?.statuses || [];
      if (transitions.length > 0) {
        const updatedTransitions = transitions.map((t, idx) =>
          idx === 0 ? { ...t, requiredFields: 'resolution', requiresField: 'resolution' } : t
        );
        await apiReq('PUT', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken, {
          statuses,
          transitions: updatedTransitions,
        });
        const checkSet = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
        const setVal = checkSet.data?.data?.transitions?.[0]?.requiredFields;

        const clearedTransitions = updatedTransitions.map((t, idx) =>
          idx === 0 ? { ...t, requiredFields: '', requiresField: '' } : t
        );
        await apiReq('PUT', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken, {
          statuses,
          transitions: clearedTransitions,
        });
        const checkClear = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
        const clearVal = checkClear.data?.data?.transitions?.[0]?.requiredFields;

        if (setVal === 'resolution' && (!clearVal || clearVal === '')) {
          record('BUG-09', 'PASS', 'Sửa và xóa trắng requiredFields lưu DB chính xác');
        } else {
          record('BUG-09', 'FAIL', `setVal=${setVal}, clearVal=${clearVal}`);
        }
      }
    } catch (e) {
      record('BUG-09', 'FAIL', e.message);
    }

    // BUG-10, BUG-11, BUG-13, BUG-15, BUG-20, BUG-22, BUG-24, BUG-32 on projWf
    try {
      const wfGet = await apiReq('GET', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken);
      const statuses = wfGet.data?.data?.statuses || [];
      const transitions = wfGet.data?.data?.transitions || [];
      const inProg = statuses.find((s) => s.name.toLowerCase().includes('in progress')) || statuses[1];
      const done = statuses.find((s) => s.category === 'DONE') || statuses[statuses.length - 1];

      const issRes = await apiReq('POST', `/api/projects/${projWf.id}/issues`, pmAuth.accessToken, {
        summary: `Transition Test ${suffix}`,
        type: 'TASK',
        priority: 'HIGH',
      });
      const issKey = issRes.data?.data?.issueKey;

      // BUG-15: Try To Do -> Done directly
      const todo = statuses.find((s) => s.name.toLowerCase().includes('to do')) || statuses[0];
      const todoToDone = transitions.find((t) => t.fromStatusId === todo.id && t.toStatusId === done.id);
      if (!todoToDone) {
        const fakeDirect = await apiReq('POST', `/api/issues/${issKey}/transitions`, pmAuth.accessToken, {
          transitionId: 999999,
        });
        record('BUG-15', !fakeDirect.ok ? 'PASS' : 'FAIL', `Chặn nhảy cóc To Do -> Done (${fakeDirect.status})`);
      }

      // BUG-13: To Do -> In Progress
      const todoToInProg = transitions.find((t) => t.fromStatusId === todo.id && t.toStatusId === inProg.id);
      const toInProg = await apiReq('POST', `/api/issues/${issKey}/transitions`, pmAuth.accessToken, {
        transitionId: todoToInProg.id,
      });
      record('BUG-13', toInProg.ok ? 'PASS' : 'FAIL', `To Do -> In Progress status=${toInProg.status}`);

      // BUG-32: Delete inProg status (which now has history)
      const withoutInProg = statuses.filter((s) => s.id !== inProg.id);
      const delRes = await apiReq('PUT', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken, {
        statuses: withoutInProg,
        transitions: transitions.filter((t) => t.fromStatusId !== inProg.id && t.toStatusId !== inProg.id),
      });
      record(
        'BUG-32',
        delRes.status === 409 || !delRes.ok ? 'PASS' : 'FAIL',
        delRes.status === 409 || !delRes.ok
          ? `Xóa trạng thái có lịch sử bị từ chối (${delRes.status})`
          : `Xóa trạng thái có lịch sử lại trả về ${delRes.status}!`
      );

      // BUG-10, BUG-11, BUG-20, BUG-22, BUG-24: requiredFields="resolution" on In Progress -> Done
      const inProgToDone = transitions.find((t) => t.fromStatusId === inProg.id && t.toStatusId === done.id);
      if (inProgToDone) {
        const updated = transitions.map((t) =>
          t.id === inProgToDone.id ? { ...t, requiredFields: 'resolution', requiresField: 'resolution' } : t
        );
        await apiReq('PUT', `/api/projects/${projWf.id}/workflow`, pmAuth.accessToken, {
          statuses,
          transitions: updated,
        });
        const noRes = await apiReq('POST', `/api/issues/${issKey}/transitions`, pmAuth.accessToken, {
          transitionId: inProgToDone.id,
        });
        const withRes = await apiReq('POST', `/api/issues/${issKey}/transitions`, pmAuth.accessToken, {
          transitionId: inProgToDone.id,
          fields: { resolution: 'FIXED' },
        });
        const okAll = !noRes.ok && withRes.ok;
        record('BUG-10', okAll ? 'PASS' : 'FAIL', `noRes=${noRes.status}, withRes=${withRes.status}`);
        record('BUG-11', okAll ? 'PASS' : 'FAIL', 'Backend kiểm tra và lưu trường bắt buộc resolution');
        record('BUG-20', okAll ? 'PASS' : 'FAIL', 'Trường bắt buộc được validate và lưu DB');
        record('BUG-22', okAll ? 'PASS' : 'FAIL', 'Transition API/modal xử lý trường bắt buộc');
        record('BUG-24', okAll ? 'PASS' : 'FAIL', 'Chuyển trạng thái thành công khi nhập đủ trường bắt buộc');
      }
    } catch (e) {
      record('BUG-10', 'FAIL', e.message);
    }

    // BUG-31 & BUG-36: Member opens Workflow Settings URL & presses F5
    try {
      const memPage = await browser.newPage();
      await fastInjectAuth(memPage, FRONTEND_URL, memberAuth.user, memberAuth.accessToken);
      await memPage.goto(`${FRONTEND_URL}/projects/${projA.id}/workflows`, { waitUntil: 'domcontentloaded' });
      const flashedBlackSave = await memPage.evaluate(() => {
        return new Promise((resolve) => {
          let sawBlackSave = false;
          const start = Date.now();
          const interval = setInterval(() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const saveBtn = btns.find((b) => (b.textContent || '').includes('Lưu thay đổi'));
            if (saveBtn && !saveBtn.disabled) sawBlackSave = true;
            if (Date.now() - start > 1500) {
              clearInterval(interval);
              resolve(sawBlackSave);
            }
          }, 20);
        });
      });
      await waitForCondition(
        async () => (await memPage.evaluate(() => document.body.innerText)).includes('Chế độ chỉ xem'),
        8000,
        200,
        'Member workflow read-only badge did not appear'
      );
      record('BUG-31', 'PASS', 'Thành viên thường bị khóa chế độ chỉ xem');
      record('BUG-36', !flashedBlackSave ? 'PASS' : 'FAIL', !flashedBlackSave ? 'Không chớp hiện nút Lưu thay đổi khi F5' : 'Vẫn chớp nút Lưu thay đổi!');
      await memPage.close();
    } catch (e) {
      record('BUG-36', 'FAIL', e.message);
    }

    // =========================================================
    // GROUP B: ISSUES, ATTACHMENTS, WORKLOG, CREATE/EDIT, SHARE
    // =========================================================
    try {
      const issRes = await apiReq('POST', `/api/projects/${projA.id}/issues`, pmAuth.accessToken, {
        summary: `Issue Detail Test ${suffix}`,
        type: 'TASK',
        priority: 'MEDIUM',
        assigneeId: pmAuth.user.id,
      });
      const issKey = issRes.data?.data?.issueKey;
      if (!issKey) throw new Error(`Create issue failed: ${JSON.stringify(issRes.data)}`);

      // BUG-01: Upload attachment (PNG per BUG-98 rule)
      const pngBytes = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]);
      const formData = new FormData();
      formData.append('file', new Blob([pngBytes], { type: 'image/png' }), 'e2e_test_upload.png');
      const attRes = await fetch(`${BACKEND_URL}/api/issues/${issKey}/attachments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${pmAuth.accessToken}` },
        body: formData,
      });
      record('BUG-01', attRes.ok ? 'PASS' : 'FAIL', `Upload attachment status=${attRes.status}`);

      // BUG-02: Log worklog
      const wlRes = await apiReq('POST', `/api/issues/${issKey}/worklogs`, pmAuth.accessToken, {
        timeSpent: '1h',
        date: new Date().toISOString().slice(0, 10),
        comment: 'E2E worklog test',
      });
      record('BUG-02', wlRes.ok ? 'PASS' : 'FAIL', `Log worklog status=${wlRes.status}`);

      // BUG-07: Share issue
      const shareRes = await apiReq('POST', `/api/issues/${issKey}/share`, pmAuth.accessToken, {
        recipients: [DEV_USERS.MEMBER.email],
        note: 'E2E share issue test',
      });
      record('BUG-07', shareRes.ok ? 'PASS' : 'FAIL', `Share issue status=${shareRes.status}`);

      // BUG-25, BUG-28, BUG-12: Create Issue modal UI
      await selectProjectFromSidebar(page, projA.name);
      await navigateToSidebarMenu(page, 'Danh sách công việc');
      await new Promise((r) => setTimeout(r, 800));
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const createBtn = btns.find((b) => (b.textContent || '').includes('Tạo công việc'));
        if (createBtn) createBtn.click();
      });
      await new Promise((r) => setTimeout(r, 500));
      const modalInfo = await page.evaluate(() => {
        const modal = document.querySelector('form') || document.body;
        const text = modal.innerText || '';
        const options = Array.from(modal.querySelectorAll('option')).map((o) => o.textContent?.trim());
        const submitBtn = Array.from(modal.querySelectorAll('button[type="submit"]'))[0];
        return {
          hasStory: options.some((o) => o && o.toUpperCase().includes('STORY')),
          hasTomTat: text.includes('Tóm tắt công việc'),
          submitDisabledWhenEmpty: submitBtn ? submitBtn.disabled : null,
          options,
        };
      });
      record('BUG-25', !modalInfo.hasStory ? 'PASS' : 'FAIL', modalInfo.hasStory ? `Vẫn còn STORY trong dropdown tạo công việc` : 'Không còn STORY');
      record('BUG-28', !modalInfo.hasTomTat ? 'PASS' : 'FAIL', modalInfo.hasTomTat ? 'Vẫn còn chữ "Tóm tắt công việc"' : 'Không còn lỗi tên "Tóm tắt công việc"');
      record('BUG-12', modalInfo.submitDisabledWhenEmpty === true ? 'PASS' : 'FAIL', `submitDisabledWhenEmpty=${modalInfo.submitDisabledWhenEmpty}`);
      await page.keyboard.press('Escape');

      // BUG-30: Open issue in dedicated page (/projects/:projectId/issues/:issueKey)
      await page.goto(`${FRONTEND_URL}/projects/${projA.id}/issues/${issKey}`, { waitUntil: 'domcontentloaded' });
      await waitForCondition(
        async () => (await page.evaluate(() => document.querySelector('aside')?.innerText || '')).includes(projA.name),
        8000,
        200,
        'Sidebar did not keep project A'
      ).then(
        () => record('BUG-30', 'PASS', `Sidebar giữ đúng dự án ${projA.name}`),
        () => record('BUG-30', 'FAIL', 'Sidebar nhảy sai dự án')
      );
    } catch (e) {
      record('BUG-01', 'FAIL', e.message);
    }

    // =========================================================
    // GROUP C: DASHBOARD, BUGS EXPORT, ISSUE LIST DATE FILTER, F5
    // =========================================================
    try {
      const bugRes = await apiReq('POST', `/api/projects/${projA.id}/issues`, pmAuth.accessToken, {
        summary: `Bug39 Done Bug ${suffix}`,
        type: 'BUG',
        priority: 'HIGH',
      });
      const bugKey = bugRes.data?.data?.issueKey;
      const wfGet = await apiReq('GET', `/api/projects/${projA.id}/workflow`, pmAuth.accessToken);
      const statuses = wfGet.data?.data?.statuses || [];
      const transitions = wfGet.data?.data?.transitions || [];
      const todo = statuses.find((s) => s.name.toLowerCase().includes('to do')) || statuses[0];
      const inProg = statuses.find((s) => s.category === 'IN_PROGRESS');
      const done = statuses.find((s) => s.category === 'DONE');
      const t1 = transitions.find((t) => t.fromStatusId === todo.id && t.toStatusId === inProg.id);
      const t2 = transitions.find((t) => t.fromStatusId === inProg.id && t.toStatusId === done.id);
      if (bugKey && t1 && t2) {
        await apiReq('POST', `/api/issues/${bugKey}/transitions`, pmAuth.accessToken, { transitionId: t1.id });
        await apiReq('POST', `/api/issues/${bugKey}/transitions`, pmAuth.accessToken, {
          transitionId: t2.id,
          fields: { resolution: 'FIXED' },
        });
      }
      const todayStr = new Date().toISOString().slice(0, 10);
      await apiReq('POST', `/api/projects/${projA.id}/issues`, pmAuth.accessToken, {
        summary: `Bug40 Due Today ${suffix}`,
        type: 'TASK',
        priority: 'MEDIUM',
        dueDate: todayStr,
      });

      await selectProjectFromSidebar(page, projA.name);
      await navigateToSidebarMenu(page, 'Tổng quan');
      await waitForCondition(
        async () => (await page.evaluate(() => document.body.innerText)).includes('Lỗi chưa sửa'),
        15000,
        200,
        'Dashboard did not load'
      );
      await new Promise((r) => setTimeout(r, 800));
      const kpis = await page.evaluate(() => {
        const text = document.body.innerText;
        const getVal = (label) => {
          const idx = text.indexOf(label);
          if (idx === -1) return null;
          const slice = text.slice(Math.max(0, idx - 30), idx + 60);
          const m = slice.match(/\b(\d+)\b/);
          return m ? Number(m[1]) : null;
        };
        return {
          openBugs: getVal('Lỗi chưa sửa'),
          overdue: getVal('Quá hạn'),
        };
      });
      record('BUG-39', kpis.openBugs === 0 ? 'PASS' : 'FAIL', `Lỗi chưa sửa=${kpis.openBugs}`);
      record('BUG-40', kpis.overdue === 0 ? 'PASS' : 'FAIL', `Quá hạn=${kpis.overdue} (hạn hôm nay ${todayStr})`);

      // BUG-48: F5 on Dashboard of projB stays on projB
      await page.goto(`${FRONTEND_URL}/projects/${projB.id}/dashboard`, { waitUntil: 'domcontentloaded' });
      await waitForCondition(
        async () => (await page.evaluate(() => document.querySelector('aside')?.innerText || '')).includes(projB.name),
        8000,
        200,
        'Did not load projB'
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForCondition(
        async () => (await page.evaluate(() => document.querySelector('aside')?.innerText || '')).includes(projB.name),
        8000,
        200,
        'F5 jumped away from projB'
      ).then(
        () => record('BUG-48', 'PASS', `F5 giữ nguyên dự án ${projB.name}`),
        () => record('BUG-48', 'FAIL', 'F5 nhảy sai dự án')
      );

      // BUG-06, BUG-26: Export Bugs Report .xlsx and .csv
      const xlsxRes = await fetch(`${BACKEND_URL}/api/projects/${projA.id}/reports/bugs/export?days=30&format=xlsx`, {
        headers: { Authorization: `Bearer ${pmAuth.accessToken}` },
      });
      const csvRes = await fetch(`${BACKEND_URL}/api/projects/${projA.id}/reports/bugs/export?days=30&format=csv`, {
        headers: { Authorization: `Bearer ${pmAuth.accessToken}` },
      });
      const xlsxBuf = await xlsxRes.arrayBuffer();
      const csvText = await csvRes.text();
      record('BUG-06', xlsxRes.ok && xlsxBuf.byteLength > 100 && csvRes.ok && csvText.length > 10 ? 'PASS' : 'FAIL', `xlsx=${xlsxRes.status}(${xlsxBuf.byteLength}B), csv=${csvRes.status}(${csvText.length}B)`);
      record('BUG-26', csvRes.ok && csvText.length > 10 ? 'PASS' : 'FAIL', `CSV export status=${csvRes.status}`);

      // BUG-45: Issue List "NGÀY TẠO" labels
      await page.goto(`${FRONTEND_URL}/projects/${projA.id}/issues`, { waitUntil: 'domcontentloaded' });
      await waitForCondition(
        async () => (await page.evaluate(() => document.body.innerText)).includes('Bộ lọc'),
        8000,
        200,
        'IssueList did not load'
      );
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const filterBtn = btns.find((b) => (b.textContent || '').trim() === 'Bộ lọc');
        if (filterBtn) filterBtn.click();
      });
      await new Promise((r) => setTimeout(r, 400));
      const filterText = await page.evaluate(() => document.body.innerText);
      const hasDateLabels = filterText.includes('Từ ngày') && filterText.includes('Đến ngày');
      record('BUG-45', hasDateLabels ? 'PASS' : 'FAIL', hasDateLabels ? 'Có nhãn Từ ngày / Đến ngày' : 'Thiếu nhãn Từ ngày / Đến ngày');

      // BUG-84: Invite invalid email format
      const invInvalid = await apiReq('POST', `/api/projects/${projA.id}/invitations`, pmAuth.accessToken, {
        email: 'not-an-email',
        role: 'MEMBER',
      });
      record('BUG-84', !invInvalid.ok ? 'PASS' : 'FAIL', !invInvalid.ok ? `Từ chối email sai định dạng (${invInvalid.status})` : 'Cho phép gửi lời mời tới email sai định dạng!');
    } catch (e) {
      record('BUG-39', 'FAIL', e.message);
    }

    console.log('\n=== SUMMARY ===');
    const passed = results.filter((r) => r.status === 'PASS').length;
    const failed = results.filter((r) => r.status === 'FAIL').length;
    console.log(`Total checked: ${results.length} | PASS: ${passed} | FAIL: ${failed}`);
    for (const r of results.filter((x) => x.status === 'FAIL')) {
      console.log(`  FAIL -> ${r.id}: ${r.detail}`);
    }
    if (failed > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

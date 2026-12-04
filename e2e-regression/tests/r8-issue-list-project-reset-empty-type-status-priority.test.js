// e2e-regression/tests/r8-issue-list-project-reset-empty-type-status-priority.test.js
// Regression test cho [Danh sách công việc]:
// - 8A: Đặt lại toàn bộ bộ lọc khi đổi dự án
// - 8B: Thông báo dự án chưa có công việc khi không bật bộ lọc
// - 8C & Họ tên tiếng Việt: Giữ đúng độ ưu tiên & hiển thị đầy đủ họ tên người thực hiện ở dòng con khi lọc Loại = Task
// - 8D: Cột LOẠI chuẩn ("Task", "Sub-task", "Bug") & cột TRẠNG THÁI tô xanh lá cho Closed/DONE tùy chỉnh

import {
  DEV_USERS,
  loginApi,
  createProjectApi,
  createIssueApi,
  createSubtaskApi,
  getWorkflowApi,
  updateWorkflowApi,
  getTransitionsApi,
  executeTransitionApi,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR8(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);

  const projAName = `R8 Alpha ${ts}`;
  const projBName = `R8 Beta ${ts}`;
  const projCName = `R8 Empty ${ts}`;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const projA = await createProjectApi(pmAuth.accessToken, { key: `R8A${ts}`, name: projAName });
    const projB = await createProjectApi(pmAuth.accessToken, { key: `R8B${ts}`, name: projBName });
    await createProjectApi(pmAuth.accessToken, { key: `R8C${ts}`, name: projCName });

    // Cấu hình Closed (DONE) ở ProjA
    const wf = await getWorkflowApi(pmAuth.accessToken, projA.id);
    const statuses = (wf.statuses || []).map((s) => ({
      name: s.name,
      category: s.category,
      position: s.position,
      isInitial: s.isInitial,
    }));
    statuses.push({ name: 'Closed', category: 'DONE', position: statuses.length, isInitial: false });
    const transitions = (wf.transitions || []).map((t) => ({
      name: t.name,
      from: t.from,
      to: t.to,
      type: t.type || 'NORMAL',
      isApprovalStep: Boolean(t.isApprovalStep),
      requiredFields: t.requiredFields || t.requiresField || '',
    }));
    transitions.push({ name: 'Close Issue', from: 'To Do', to: 'Closed', type: 'NORMAL', isApprovalStep: false, requiredFields: '' });
    await updateWorkflowApi(pmAuth.accessToken, projA.id, { statuses, transitions });

    const parentTask = await createIssueApi(pmAuth.accessToken, projA.id, {
      summary: 'Parent Task Alpha',
      type: 'TASK',
      priority: 'LOW',
      assigneeId: pmAuth.user.id,
    });
    const closedBug = await createIssueApi(pmAuth.accessToken, projA.id, {
      summary: 'Closed Bug Alpha',
      type: 'BUG',
      priority: 'MEDIUM',
      assigneeId: pmAuth.user.id,
    });
    const closeTrans = (await getTransitionsApi(pmAuth.accessToken, closedBug.key || closedBug.issueKey)).find(
      (t) => t.toStatusName === 'Closed'
    );
    await executeTransitionApi(pmAuth.accessToken, closedBug.key || closedBug.issueKey, closeTrans.id);

    const sub = await createSubtaskApi(pmAuth.accessToken, parentTask.key || parentTask.issueKey, {
      summary: 'Urgent Child Subtask',
      assigneeId: pmAuth.user.id,
      dueDate: '2026-12-28',
      priority: 'HIGHEST',
    });

    const projBIssue = await createIssueApi(pmAuth.accessToken, projB.id, {
      summary: 'Beta Visible Task',
      type: 'TASK',
      priority: 'HIGH',
    });
    const projBKey = projBIssue.key || projBIssue.issueKey;

    await injectAuthSession(page, pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(page, projAName);
    await navigateToSidebarMenu(page, 'Danh sách công việc');

    await waitForCondition(
      async () => (await page.evaluate((k) => (document.body.innerText || '').includes(k), parentTask.key)),
      10000,
      200,
      'Không tải được danh sách công việc ProjA'
    );

    // 8A: Bật bộ lọc trạng thái To Do rồi đổi sang ProjB -> phải reset bộ lọc & hiển thị Beta Visible Task
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('main button')).find(
        (b) => (b.textContent || '').trim() === 'Bộ lọc'
      );
      btn?.click();
    });
    await waitForCondition(
      async () =>
        await page.evaluate(() => {
          const panel = document.querySelector('main aside');
          if (!panel) return false;
          const labels = Array.from(panel.querySelectorAll('label'));
          const todoLbl = labels.find((l) => (l.textContent || '').trim() === 'To Do');
          const cb = todoLbl?.querySelector('input[type="checkbox"]');
          if (cb) {
            cb.click();
            return true;
          }
          return false;
        }),
      6000,
      150,
      'Không tích chọn được bộ lọc To Do'
    );

    await selectProjectFromSidebar(page, projBName);
    await waitForCondition(
      async () =>
        await page.evaluate((expectedKey) => {
          const text = document.body.innerText || '';
          const urlHasStatus = window.location.search.includes('statusIds=');
          return !urlHasStatus && text.includes(expectedKey);
        }, projBKey),
      10000,
      200,
      '(8A) Đổi dự án không tự đặt lại bộ lọc hoặc không hiển thị công việc của dự án mới'
    );

    // 8B: Chuyển sang ProjC (0 công việc, không bật bộ lọc) -> phải báo "Dự án chưa có công việc nào"
    await selectProjectFromSidebar(page, projCName);
    await waitForCondition(
      async () =>
        await page.evaluate(() => {
          const text = document.body.innerText || '';
          return (
            text.includes('Dự án chưa có công việc nào') &&
            !text.includes('Không có công việc nào khớp với bộ lọc')
          );
        }),
      10000,
      200,
      '(8B) Dự án trống hiển thị sai thông báo thay vì "Dự án chưa có công việc nào"'
    );

    // 8C + Full name: Quay lại ProjA -> lọc Loại = Task -> mở rộng parentTask -> kiểm tra ưu tiên "Khẩn cấp nhất" & đầy đủ họ tên
    await selectProjectFromSidebar(page, projAName);
    await waitForCondition(
      async () =>
        await page.evaluate((k) => (document.body.innerText || '').includes(k), parentTask.key),
      10000,
      200,
      'Không tải lại được ProjA'
    );

    await page.evaluate(() => {
      const panel = document.querySelector('main aside');
      if (!panel) return;
      const labels = Array.from(panel.querySelectorAll('label'));
      const taskLbl = labels.find((l) => (l.textContent || '').includes('Task (Tác vụ)'));
      taskLbl?.querySelector('input[type="checkbox"]')?.click();
    });

    await waitForCondition(
      async () =>
        await page.evaluate(
          ({ pKey, closedKey }) => {
            const text = document.body.innerText || '';
            return text.includes(pKey) && !text.includes(closedKey);
          },
          { pKey: parentTask.key, closedKey: closedBug.key }
        ),
      10000,
      200,
      'Không lọc được theo Loại = Task'
    );

    // Nhấn nút mở rộng công việc cha
    await page.evaluate((pKey) => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      const row = rows.find((r) => (r.textContent || '').includes(pKey));
      const expandBtn = row?.querySelector('button[aria-label*="sub-task"]');
      expandBtn?.click();
    }, parentTask.key);

    const childVerify = await waitForCondition(
      async () =>
        await page.evaluate(
          ({ childKey, expectedAssignee }) => {
            const rows = Array.from(document.querySelectorAll('table tbody tr'));
            const childRow = rows.find((r) => (r.textContent || '').includes(childKey));
            if (!childRow) return null;
            const txt = childRow.textContent || '';
            return {
              hasHighestVi: txt.includes('Khẩn cấp nhất'),
              hasWrongMedium: txt.includes('Trung bình'),
              hasFullAssignee: txt.includes(expectedAssignee),
            };
          },
          {
            childKey: sub.key,
            expectedAssignee: pmAuth.user.fullName || pmAuth.user.name,
          }
        ),
      8000,
      150,
      '(8C) Không mở được dòng công việc con hoặc không hiển thị đủ thông tin'
    );

    if (!childVerify.hasHighestVi || childVerify.hasWrongMedium) {
      throw new Error(`(8C) Sai độ ưu tiên dòng con khi lọc Task: ${JSON.stringify(childVerify)}`);
    }
    if (!childVerify.hasFullAssignee) {
      throw new Error(`Tên người thực hiện dòng con bị cắt không đầy đủ: ${JSON.stringify(childVerify)}`);
    }

    // 8D: Bỏ lọc -> kiểm tra nhãn cột Loại ('Task', 'Bug', 'Sub-task') & màu xanh Closed
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').trim().includes('Xóa bộ lọc') ||
        (b.textContent || '').trim().includes('Xóa toàn bộ điều kiện')
      );
      btn?.click();
    });

    const labelsVerify = await waitForCondition(
      async () =>
        await page.evaluate((closedKey) => {
          const rows = Array.from(document.querySelectorAll('table tbody tr'));
          const closedRow = rows.find((r) => (r.textContent || '').includes(closedKey));
          if (!closedRow) return null;
          const spans = Array.from(closedRow.querySelectorAll('span'));
          const typeSpan = spans.find((s) => (s.textContent || '').trim() === 'Bug');
          const closedSpan = spans.find((s) => (s.textContent || '').trim() === 'Closed');
          const rawUpper = spans.some((s) => ['BUG', 'TASK', 'SUB_TASK'].includes((s.textContent || '').trim()));
          return {
            hasNiceBug: Boolean(typeSpan),
            closedIsGreen: Boolean(closedSpan?.className?.includes('emerald')),
            rawUpper,
          };
        }, closedBug.key),
      8000,
      150,
      '(8D) Không kiểm tra được cột Loại và Trạng thái Closed sau khi bỏ lọc'
    );

    if (!labelsVerify.hasNiceBug || labelsVerify.rawUpper) {
      throw new Error(`(8D) Nhãn cột Loại chưa chuẩn hóa: ${JSON.stringify(labelsVerify)}`);
    }
    if (!labelsVerify.closedIsGreen) {
      throw new Error(`(8D) Trạng thái Closed chưa tô màu xanh hoàn thành: ${JSON.stringify(labelsVerify)}`);
    }

    const screenshot = await takeScreenshot(page, 'R8_issue_list_8a_to_8d');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R8_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

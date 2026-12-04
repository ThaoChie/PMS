// e2e-regression/tests/r6-kanban-subtask-done-and-priority.test.js
// Regression test:
// - Kanban: Subtask chuyển sang trạng thái hoàn thành khác tên "Done" (vd: "Closed") tăng đúng chỉ số 1/1 (xanh) trên thẻ cha
// - Kanban: Nhãn độ ưu tiên hiển thị tiếng Việt (Khẩn cấp nhất, Cao, Trung bình, Thấp, Rất thấp) kèm màu phân biệt rõ ràng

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

export async function runR6(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R6K${ts}`;
  const name = `Regression Kanban Subtask Priority ${ts}`;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const project = await createProjectApi(pmAuth.accessToken, { key, name });

    // Cấu hình workflow có trạng thái "Closed" thuộc nhóm DONE
    const wf = await getWorkflowApi(pmAuth.accessToken, project.id);
    const statuses = (wf.statuses || []).map((s) => ({
      name: s.name,
      category: s.category,
      position: s.position,
      isInitial: s.isInitial,
    }));
    if (!statuses.some((s) => s.name === 'Closed')) {
      statuses.push({
        name: 'Closed',
        category: 'DONE',
        position: statuses.length,
        isInitial: false,
      });
    }
    const transitions = (wf.transitions || []).map((t) => ({
      name: t.name,
      from: t.from,
      to: t.to,
      type: t.type || 'NORMAL',
      isApprovalStep: Boolean(t.isApprovalStep),
      requiredFields: t.requiredFields || t.requiresField || '',
    }));
    transitions.push({
      name: 'Close Issue',
      from: 'To Do',
      to: 'Closed',
      type: 'NORMAL',
      isApprovalStep: false,
      requiredFields: '',
    });
    await updateWorkflowApi(pmAuth.accessToken, project.id, { statuses, transitions });

    // Tạo 5 công việc đủ 5 mức độ ưu tiên
    await createIssueApi(pmAuth.accessToken, project.id, { summary: 'P-Highest', priority: 'HIGHEST' });
    await createIssueApi(pmAuth.accessToken, project.id, { summary: 'P-High', priority: 'HIGH' });
    await createIssueApi(pmAuth.accessToken, project.id, { summary: 'P-Medium', priority: 'MEDIUM' });
    await createIssueApi(pmAuth.accessToken, project.id, { summary: 'P-Low', priority: 'LOW' });
    await createIssueApi(pmAuth.accessToken, project.id, { summary: 'P-Lowest', priority: 'LOWEST' });

    // Tạo cha & con rồi chuyển con sang Closed (DONE category)
    const parent = await createIssueApi(pmAuth.accessToken, project.id, {
      summary: 'Parent For Closed Subtask',
      type: 'TASK',
      priority: 'HIGH',
    });
    const parentKey = parent.key || parent.issueKey;
    const sub = await createSubtaskApi(pmAuth.accessToken, parentKey, {
      summary: 'Subtask Goes Closed',
      assigneeId: pmAuth.user.id,
      dueDate: '2026-12-30',
    });
    const subKey = sub.key;
    const subTrans = await getTransitionsApi(pmAuth.accessToken, subKey);
    const closeTrans = subTrans.find((t) => t.toStatusName === 'Closed');
    if (!closeTrans) {
      throw new Error(`Không tìm thấy transition tới Closed cho ${subKey}`);
    }
    await executeTransitionApi(pmAuth.accessToken, subKey, closeTrans.id);

    await injectAuthSession(page, pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Bảng công việc');

    const result = await waitForCondition(
      async () => {
        return await page.evaluate((pKey) => {
          const text = document.body.innerText || '';
          if (!text.includes(pKey) || !text.includes('P-Highest')) return null;

          // 1. Kiểm tra thẻ cha có badge 1/1 và nền xanh emerald
          const keySpans = Array.from(document.querySelectorAll('span'));
          const parentKeyEl = keySpans.find((s) => (s.textContent || '').trim() === pKey);
          const parentCard = parentKeyEl?.closest('div.bg-white');
          const subtaskBadge = parentCard?.querySelector('[title*="công việc con hoàn thành"]');
          const subtaskText = (subtaskBadge?.textContent || '').trim();
          const subtaskGreen = subtaskBadge?.className?.includes('emerald') || false;

          // 2. Kiểm tra 5 nhãn độ ưu tiên tiếng Việt + màu phân biệt
          const labels = ['Khẩn cấp nhất', 'Cao', 'Trung bình', 'Thấp', 'Rất thấp'];
          const badgeStyles = {};
          for (const lbl of labels) {
            const el = keySpans.find((s) => (s.textContent || '').trim() === lbl);
            if (!el) return null;
            badgeStyles[lbl] = el.className;
          }

          const hasRawUpper = ['HIGHEST', 'MEDIUM', 'LOWEST'].some((raw) =>
            keySpans.some((s) => (s.textContent || '').trim() === raw)
          );

          return {
            subtaskText,
            subtaskGreen,
            badgeStyles,
            hasRawUpper,
          };
        }, parentKey);
      },
      12000,
      200,
      'Không tải được thẻ cha 1/1 và 5 nhãn ưu tiên trên Kanban'
    );

    if (result.subtaskText !== '1/1' || !result.subtaskGreen) {
      throw new Error(`Tiến độ subtask trên thẻ cha sai: text="${result.subtaskText}", green=${result.subtaskGreen}`);
    }
    if (result.hasRawUpper) {
      throw new Error('Thẻ Kanban vẫn hiển thị nhãn ưu tiên tiếng Anh viết hoa thô');
    }
    const distinctColors = new Set(Object.values(result.badgeStyles));
    if (distinctColors.size < 4) {
      throw new Error(`Màu độ ưu tiên chưa phân biệt rõ ràng: ${JSON.stringify(result.badgeStyles)}`);
    }

    const screenshot = await takeScreenshot(page, 'R6_kanban_subtask_done_and_priority');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R6_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

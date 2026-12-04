// e2e-regression/tests/r5-workflow-project-switch-reset.test.js
// Regression test: Tự động đóng khung Chi tiết bước chuyển khi đổi sang dự án khác trên Sidebar

import { loginApi, createProjectApi, DEV_USERS } from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
  clickTransitionRowInTable,
  getTransitionEditorState,
  toggleApprovalCheckboxInEditor,
} from '../helpers/ui.js';

export async function runR5(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const projAName = `Regression Switch A ${ts}`;
  const projBName = `Regression Switch B ${ts}`;

  try {
    const auth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    await createProjectApi(auth.accessToken, { key: `R5A${ts}`, name: projAName });
    await createProjectApi(auth.accessToken, { key: `R5B${ts}`, name: projBName });

    await injectAuthSession(page, auth.user, auth.accessToken);
    await selectProjectFromSidebar(page, projAName);
    await navigateToSidebarMenu(page, 'Quy trình làm việc');

    // 1. Ở dự án A, bấm chọn bước To Do -> In Progress (cả A và B đều có bước này)
    await clickTransitionRowInTable(page, 'To Do', 'In Progress');
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st && !st.isEmpty && st.from === 'To Do' && st.to === 'In Progress';
      },
      5000,
      100,
      'Không mở được Chi tiết bước chuyển To Do → In Progress ở dự án A'
    );

    // 2. Tick nháp vào ô phê duyệt trên dự án A (chưa Lưu)
    await toggleApprovalCheckboxInEditor(page);
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st?.isApprovalChecked === true;
      },
      3000,
      100,
      'Tick nháp ở dự án A không cập nhật'
    );

    // 3. Chuyển sang dự án B trên Sidebar
    await selectProjectFromSidebar(page, projBName);

    // 4. Khung Chi tiết bước chuyển bên phải phải tự động đóng về trạng thái chờ mặc định
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st?.isEmpty === true;
      },
      8000,
      150,
      'Khung Chi tiết bước chuyển KHÔNG tự đóng khi chuyển từ dự án A sang dự án B'
    );

    const screenshot = await takeScreenshot(page, 'R5_workflow_project_switch_reset');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R5_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

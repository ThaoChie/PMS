// e2e-regression/tests/r3-transition-editor-sticky-checkbox.test.js
// Regression test: Không bị dính nhầm ô tick "Đánh dấu là bước cần phê duyệt" khi chuyển sang bước chuyển khác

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

export async function runR3(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R3T${ts}`;
  const name = `Regression Sticky Checkbox ${ts}`;

  try {
    const auth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    await createProjectApi(auth.accessToken, { key, name });

    await injectAuthSession(page, auth.user, auth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Quy trình làm việc');

    // Chờ bảng danh sách bước chuyển tải xong
    await waitForCondition(
      async () => (await page.$$('table tbody tr')).length >= 3,
      10000,
      200,
      'Không tải được danh sách bước chuyển trong WorkflowSettings'
    );

    // 1. Chọn bước A đang ở trạng thái Thường (To Do -> In Progress)
    await clickTransitionRowInTable(page, 'To Do', 'In Progress');
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st && !st.isEmpty && st.from === 'To Do' && st.to === 'In Progress';
      },
      5000,
      100,
      'Khung Chi tiết bước chuyển không mở To Do → In Progress'
    );

    // 2. Tick nháp vào ô "Đánh dấu là bước cần phê duyệt" nhưng KHÔNG bấm Lưu
    await toggleApprovalCheckboxInEditor(page);
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st?.isApprovalChecked === true && st?.hasWarningBanner === true;
      },
      3000,
      100,
      'Tick nháp ô phê duyệt không cập nhật lên giao diện'
    );

    // 3. Bấm chọn sang bước B cũng đang ở trạng thái Thường (In Progress -> Pending Approval)
    await clickTransitionRowInTable(page, 'In Progress', 'Pending Approval');
    const stateB = await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        if (st && !st.isEmpty && st.from === 'In Progress' && st.to === 'Pending Approval') {
          return st;
        }
        return null;
      },
      5000,
      100,
      'Không chuyển sang bước B (In Progress → Pending Approval)'
    );

    if (stateB.isApprovalChecked || stateB.hasWarningBanner) {
      throw new Error(
        'LỖI: Ô tick "Đánh dấu là bước cần phê duyệt" hoặc cảnh báo hồng bị dính từ bước A sang bước B!'
      );
    }

    // 4. Chiều ngược lại: Chọn bước C đang là Duyệt PM (Pending Approval -> Done), bỏ tick (không Lưu) -> chuyển sang bước D cũng đang là Duyệt PM (Pending Approval -> In Progress)
    await clickTransitionRowInTable(page, 'Pending Approval', 'Done');
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st && !st.isEmpty && st.from === 'Pending Approval' && st.to === 'Done' && st.isApprovalChecked;
      },
      5000,
      100,
      'Không mở được bước duyệt Pending Approval → Done'
    );

    await toggleApprovalCheckboxInEditor(page);
    await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        return st?.isApprovalChecked === false;
      },
      3000,
      100,
      'Bỏ tick nháp trên bước Duyệt PM không cập nhật'
    );

    await clickTransitionRowInTable(page, 'Pending Approval', 'In Progress');
    const stateD = await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        if (st && !st.isEmpty && st.from === 'Pending Approval' && st.to === 'In Progress') {
          return st;
        }
        return null;
      },
      5000,
      100,
      'Không chuyển sang bước D (Pending Approval → In Progress)'
    );

    if (!stateD.isApprovalChecked || !stateD.hasWarningBanner) {
      throw new Error(
        'LỖI: Trạng thái bỏ tick nháp từ bước C bị dính sang bước D (đáng lẽ phải là Duyệt PM)!'
      );
    }

    const screenshot = await takeScreenshot(page, 'R3_transition_editor_no_sticky_checkbox');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R3_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

// e2e-regression/tests/r1-board-closed-readonly.test.js
// Regression test: Dự án Đã đóng (CLOSED) phải khóa bảng Kanban ở chế độ chỉ xem

import {
  loginApi,
  createProjectApi,
  createIssueApi,
  closeProjectApi,
  DEV_USERS,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR1(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R1C${ts}`;
  const name = `Regression Closed Board ${ts}`;

  try {
    const auth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const project = await createProjectApi(auth.accessToken, { key, name });
    const issue = await createIssueApi(auth.accessToken, project.id, {
      summary: 'Task on closed project',
    });
    await closeProjectApi(auth.accessToken, project.id);

    await injectAuthSession(page, auth.user, auth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Bảng công việc');

    // Chờ banner & badge dự án đã đóng xuất hiện
    await waitForCondition(
      async () => {
        const badge = await page.$('#board-closed-badge');
        const alert = await page.$('#board-closed-alert');
        return badge !== null && alert !== null;
      },
      10000,
      200,
      'Không hiển thị #board-closed-badge hoặc #board-closed-alert trên Kanban'
    );

    // Chờ thẻ issue xuất hiện và kiểm tra khóa kéo thả
    const issueKey = issue.key || issue.issueKey;
    const boardCheck = await waitForCondition(
      async () => {
        return await page.evaluate((targetKey) => {
          const bodyText = document.body.innerText || '';
          if (!bodyText.includes(targetKey)) return null;

          const draggableCards = Array.from(document.querySelectorAll('[draggable="true"]'));
          const gripIcons = Array.from(document.querySelectorAll('.lucide-grip-vertical'));
          const grabElements = Array.from(document.querySelectorAll('.cursor-grab'));

          return {
            draggableCount: draggableCards.length,
            gripCount: gripIcons.length,
            grabCount: grabElements.length,
            hasDragHint: bodyText.includes('Kéo thả công việc vào đây'),
            hasEmptyReadOnlyText: bodyText.includes('Không có công việc'),
          };
        }, issueKey);
      },
      10000,
      200,
      'Không tải được thẻ công việc trên bảng Kanban dự án đã đóng'
    );

    if (boardCheck.draggableCount !== 0) {
      throw new Error(`Vẫn còn ${boardCheck.draggableCount} thẻ có draggable="true"`);
    }
    if (boardCheck.gripCount !== 0) {
      throw new Error(`Vẫn hiển thị ${boardCheck.gripCount} icon nắm kéo GripVertical`);
    }
    if (boardCheck.grabCount !== 0) {
      throw new Error(`Vẫn còn ${boardCheck.grabCount} phần tử có class cursor-grab`);
    }
    if (boardCheck.hasDragHint) {
      throw new Error('Cột trống vẫn hiển thị gợi ý "Kéo thả công việc vào đây"');
    }
    if (!boardCheck.hasEmptyReadOnlyText) {
      throw new Error('Cột trống chưa hiển thị thông báo "Không có công việc"');
    }

    // Kiểm tra vẫn click vào thẻ mở xem chi tiết được
    await page.evaluate((targetKey) => {
      const spans = Array.from(document.querySelectorAll('span'));
      const keySpan = spans.find((s) => (s.textContent || '').trim() === targetKey);
      keySpan?.closest('[class*="cursor-pointer"]')?.click();
    }, issueKey);

    await waitForCondition(
      async () => {
        const text = await page.evaluate(() => document.body.innerText || '');
        return text.includes('Task on closed project');
      },
      8000,
      200,
      'Không mở được chi tiết công việc khi click thẻ trên dự án đã đóng'
    );

    const screenshot = await takeScreenshot(page, 'R1_board_closed_readonly');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R1_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

// e2e-regression/tests/r10-issue-list-export-and-permissions.test.js
// Regression test cho [Danh sách công việc]:
// - Xuất CSV khi gặp lỗi hệ thống/vượt giới hạn: báo lỗi đỏ, KHÔNG báo thành công giả và KHÔNG tải file thiếu cột
// - Menu "Xuất dữ liệu" tự động đóng khi bấm chuột ra ngoài hoặc nhấn phím Esc
// - Khóa/ẩn nút "+" và "+ Tạo nhanh" công việc con khi dự án Đã đóng (CLOSED) hoặc thành viên thường không có quyền sửa công việc cha

import {
  FRONTEND_URL,
  DEV_USERS,
  loginApi,
  createProjectApi,
  createIssueApi,
  addMemberApi,
  closeProjectApi,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR10(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const projName = `R10 Export Perm ${ts}`;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);

    const project = await createProjectApi(pmAuth.accessToken, { key: `R10E${ts}`, name: projName });
    await addMemberApi(pmAuth.accessToken, project.id, devAuth, 'DEVELOPER');

    // PM tạo và giao cho PM (Dev KHÔNG phải reporter, assignee hay PM -> không có quyền thêm subtask)
    const pmOnlyIssue = await createIssueApi(pmAuth.accessToken, project.id, {
      summary: 'PM Owned Task',
      type: 'TASK',
      priority: 'HIGH',
      assigneeId: pmAuth.user.id,
    });
    const pmIssueKey = pmOnlyIssue.key || pmOnlyIssue.issueKey;

    // Dev tự tạo 1 task để đối chiếu quyền hợp lệ trên cùng màn hình
    const devOwnedIssue = await createIssueApi(devAuth.accessToken, project.id, {
      summary: 'Dev Owned Task',
      type: 'TASK',
      priority: 'MEDIUM',
    });
    const devIssueKey = devOwnedIssue.key || devOwnedIssue.issueKey;

    // === PHẦN 1: Đăng nhập tài khoản Dev để test Export lỗi, đóng menu và quyền tạo nhanh subtask ===
    await injectAuthSession(page, devAuth.user, devAuth.accessToken);
    await selectProjectFromSidebar(page, projName);
    await navigateToSidebarMenu(page, 'Danh sách công việc');

    await waitForCondition(
      async () =>
        await page.evaluate(
          ({ k1, k2 }) => {
            const text = document.body.innerText || '';
            return text.includes(k1) && text.includes(k2);
          },
          { k1: pmIssueKey, k2: devIssueKey }
        ),
      10000,
      200,
      'Không tải được danh sách công việc với tài khoản Dev'
    );

    // 1A: Kiểm tra menu "Xuất dữ liệu" đóng bằng phím Esc & click ra ngoài
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Xuất dữ liệu')
      );
      btn?.click();
    });
    await waitForCondition(
      async () => await page.evaluate(() => Boolean(document.querySelector('[role="menu"]'))),
      4000,
      100,
      'Không mở được menu Xuất dữ liệu'
    );
    await page.keyboard.press('Escape');
    await waitForCondition(
      async () => await page.evaluate(() => !document.querySelector('[role="menu"]')),
      4000,
      100,
      'Menu Xuất dữ liệu không đóng khi nhấn phím Esc'
    );

    // Mở lại rồi click vùng trống ở thanh công cụ (tránh bấm nhầm vào Sidebar bên trái)
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Xuất dữ liệu')
      );
      btn?.click();
    });
    await waitForCondition(
      async () => await page.evaluate(() => Boolean(document.querySelector('[role="menu"]'))),
      4000,
      100,
      'Không mở lại được menu Xuất dữ liệu'
    );
    await page.mouse.click(500, 120);
    await waitForCondition(
      async () => await page.evaluate(() => !document.querySelector('[role="menu"]')),
      4000,
      100,
      'Menu Xuất dữ liệu không tự đóng khi click chuột ra ngoài'
    );

    // 1B: Kiểm tra Xuất CSV khi backend trả lỗi (vd vượt 10.000 dòng) -> phải hiện toast lỗi, KHÔNG hiện toast thành công
    await page.setRequestInterception(true);
    const onExportRequest = async (req) => {
      if (req.url().includes('/api/issues/export') && req.method() === 'POST') {
        await req.respond({
          status: 422,
          headers: {
            'Access-Control-Allow-Origin': FRONTEND_URL,
            'Access-Control-Allow-Credentials': 'true',
          },
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            errorCode: 'EXPORT_LIMIT_EXCEEDED',
            message: 'Vượt quá giới hạn xuất dữ liệu (10000 dòng). Vui lòng thu hẹp bộ lọc.',
          }),
        });
        return;
      }
      await req.continue();
    };
    page.on('request', onExportRequest);

    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Xuất dữ liệu')
      );
      btn?.click();
    });
    await waitForCondition(
      async () =>
        await page.evaluate(() => {
          const item = Array.from(document.querySelectorAll('[role="menuitem"]')).find((el) =>
            (el.textContent || '').includes('CSV')
          );
          if (item) {
            item.click();
            return true;
          }
          return false;
        }),
      4000,
      100,
      'Không tìm thấy tùy chọn CSV (.csv) trong menu Xuất dữ liệu'
    );

    const exportErrorToast = await waitForCondition(
      async () =>
        await page.evaluate(() => {
          const text = document.body.innerText || '';
          const hasErr = text.includes('Vượt quá giới hạn xuất dữ liệu');
          const hasFakeSuccess = text.includes('Xuất tệp CSV thành công') || text.includes('Xuất dữ liệu CSV thành công');
          if (hasFakeSuccess) throw new Error('FAKE_SUCCESS');
          return hasErr;
        }),
      6000,
      150,
      'Xuất CSV lỗi nhưng không hiển thị thông báo lỗi'
    );
    if (!exportErrorToast) {
      throw new Error('Không bắt được thông báo lỗi khi xuất CSV thất bại');
    }

    page.off('request', onExportRequest);
    await page.setRequestInterception(false);

    // 1C: Kiểm tra Dev KHÔNG thấy nút "+" trên PM Owned Task nhưng THẤY nút "+" trên Dev Owned Task
    const permCheck = await page.evaluate(
      ({ pmKey, devKey }) => {
        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        const pmRow = rows.find((r) => (r.textContent || '').includes(pmKey));
        const devRow = rows.find((r) => (r.textContent || '').includes(devKey));
        const pmPlus = pmRow?.querySelector('button[aria-label="Tạo nhanh subtask / bug"]');
        const devPlus = devRow?.querySelector('button[aria-label="Tạo nhanh subtask / bug"]');
        // Mở rộng pmRow để kiểm tra cũng không có nút "+ Tạo nhanh"
        const pmExpand = pmRow?.querySelector('button[aria-label*="sub-task"]');
        pmExpand?.click();
        return {
          pmHasPlus: Boolean(pmPlus),
          devHasPlus: Boolean(devPlus),
        };
      },
      { pmKey: pmIssueKey, devKey: devIssueKey }
    );

    if (permCheck.pmHasPlus) {
      throw new Error('Thành viên không có quyền vẫn thấy nút + tạo nhanh subtask trên task của người khác');
    }
    if (!permCheck.devHasPlus) {
      throw new Error('Người tạo công việc bị ẩn nhầm nút + tạo nhanh subtask');
    }

    const emptyQuickAddFound = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('table tbody tr button'));
      return btns.some((b) => (b.textContent || '').includes('Tạo nhanh'));
    });
    if (emptyQuickAddFound) {
      throw new Error('Vẫn hiển thị nút "+ Tạo nhanh" bên trong khu vực mở rộng dù thành viên không có quyền');
    }

    // === PHẦN 2: Đóng dự án và kiểm tra PM cũng bị khóa chỉ xem trên Danh sách công việc ===
    await closeProjectApi(pmAuth.accessToken, project.id);
    await injectAuthSession(page, pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(page, projName);
    await navigateToSidebarMenu(page, 'Danh sách công việc');

    const closedCheck = await waitForCondition(
      async () =>
        await page.evaluate((pmKey) => {
          const text = document.body.innerText || '';
          const alert = document.querySelector('#issue-list-closed-alert');
          if (!alert || !text.includes(pmKey)) return null;
          const plusBtns = document.querySelectorAll('button[aria-label="Tạo nhanh subtask / bug"]');
          return {
            hasClosedAlert: Boolean(alert),
            plusCount: plusBtns.length,
          };
        }, pmIssueKey),
      10000,
      200,
      'Dự án đã đóng không hiển thị banner chỉ xem #issue-list-closed-alert'
    );

    if (closedCheck.plusCount !== 0) {
      throw new Error(`Dự án đã đóng vẫn còn ${closedCheck.plusCount} nút + tạo nhanh subtask`);
    }

    const screenshot = await takeScreenshot(page, 'R10_export_and_permissions');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R10_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

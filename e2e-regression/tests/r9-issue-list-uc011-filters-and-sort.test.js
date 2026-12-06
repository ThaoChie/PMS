// e2e-regression/tests/r9-issue-list-uc011-filters-and-sort.test.js
// Regression test cho [Danh sách công việc]:
// - Đầy đủ 7 Bộ lọc nhanh mặc định theo đặc tả UC011
// - Đầy đủ các tiêu chí nâng cao: Dự án (chọn nhiều), Nhãn (Label), Người thực hiện (chọn nhiều), Người báo cáo, Ngày tạo, Ngày cập nhật
// - Sắp xếp theo tiêu đề cột (MÃ, TÓM TẮT NỘI DUNG, ƯU TIÊN, HẠN CHÓT) hoạt động chính xác ngay cả khi đang lọc / tìm kiếm

import {
  DEV_USERS,
  loginApi,
  createProjectApi,
  createIssueApi,
  addMemberApi,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR9(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const p1Name = `R9 Search A ${ts}`;
  const p2Name = `R9 Search B ${ts}`;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);

    const proj1 = await createProjectApi(pmAuth.accessToken, { key: `R9A${ts}`, name: p1Name });
    const proj2 = await createProjectApi(pmAuth.accessToken, { key: `R9B${ts}`, name: p2Name });
    await addMemberApi(pmAuth.accessToken, proj1.id, devAuth, 'DEVELOPER');
    await addMemberApi(pmAuth.accessToken, proj2.id, devAuth, 'DEVELOPER');

    const b1 = await createIssueApi(pmAuth.accessToken, proj1.id, {
      summary: 'Bug Alpha Z',
      type: 'BUG',
      priority: 'LOW',
      assigneeId: pmAuth.user.id,
      dueDate: '2026-12-25',
      labels: ['urgent', 'ui'],
    });
    const b2 = await createIssueApi(pmAuth.accessToken, proj1.id, {
      summary: 'Bug Alpha A',
      type: 'BUG',
      priority: 'HIGHEST',
      assigneeId: devAuth.user.id,
      dueDate: '2026-12-26',
      labels: ['backend'],
    });
    await createIssueApi(pmAuth.accessToken, proj1.id, {
      summary: 'Task Only In A',
      type: 'TASK',
      priority: 'MEDIUM',
    });
    const p2Issue = await createIssueApi(devAuth.accessToken, proj2.id, {
      summary: 'Bug Reported By Dev In B',
      type: 'BUG',
      priority: 'HIGH',
      labels: ['urgent'],
    });

    await injectAuthSession(page, pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(page, p1Name);
    await navigateToSidebarMenu(page, 'Danh sách công việc');

    // 1. Kiểm tra 7 nút Bộ lọc nhanh mặc định
    const expectedQuickLabels = [
      'Việc đang mở của tôi',
      'Tôi đã báo cáo',
      'Đang mở',
      'Đã hoàn thành',
      'Đã xem gần đây',
      'Mới tạo',
      'Mới cập nhật',
    ];
    await waitForCondition(
      async () =>
        await page.evaluate((labels) => {
          const bar = document.querySelector('#issue-list-quick-filters');
          if (!bar) return false;
          const txt = bar.textContent || '';
          return labels.every((l) => txt.includes(l));
        }, expectedQuickLabels),
      10000,
      200,
      'Thiếu các nút Bộ lọc nhanh mặc định theo đặc tả UC011'
    );

    // Thử bấm lọc nhanh "Đang mở"
    await page.evaluate(() => {
      const bar = document.querySelector('#issue-list-quick-filters');
      const btn = Array.from(bar.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Đang mở'
      );
      btn?.click();
    });
    await waitForCondition(
      async () =>
        await page.evaluate(() => window.location.search.includes('quick=OPEN')),
      5000,
      150,
      'Nút lọc nhanh "Đang mở" không kích hoạt được quick=OPEN'
    );
    // Bấm lại để bỏ lọc nhanh
    await page.evaluate(() => {
      const bar = document.querySelector('#issue-list-quick-filters');
      const btn = Array.from(bar.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'Đang mở'
      );
      btn?.click();
    });

    // 2. Mở thanh Bộ lọc nâng cao và kiểm tra đầy đủ tiêu chí mới
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('main button')).find(
        (b) => (b.textContent || '').trim() === 'Bộ lọc'
      );
      btn?.click();
    });

    const panelCheck = await waitForCondition(
      async () =>
        await page.evaluate(() => {
          const panel = document.querySelector('main aside');
          if (!panel) return false;
          const text = (panel.innerText || panel.textContent || '').toUpperCase();
          return (
            text.includes('DỰ ÁN') &&
            text.includes('NHÃN (LABEL)') &&
            text.includes('NGƯỜI THỰC HIỆN') &&
            text.includes('NGƯỜI BÁO CÁO') &&
            text.includes('NGÀY TẠO') &&
            text.includes('NGÀY CẬP NHẬT')
          );
        }),
      8000,
      150,
      'Thanh Bộ lọc tìm kiếm còn thiếu Dự án / Nhãn / Người báo cáo / Ngày cập nhật'
    );
    if (!panelCheck) {
      throw new Error('Thiếu trường trong Bộ lọc tìm kiếm');
    }

    // Kiểm tra lọc đa dự án + nhãn 'urgent' (thấy được Bug ở Proj1 và Bug ở Proj2)
    await page.evaluate(
      ({ name1, name2 }) => {
        const labels = Array.from(document.querySelectorAll('label'));
        const pick = (needle) => {
          const l = labels.find((el) => (el.textContent || '').includes(needle));
          l?.querySelector('input[type="checkbox"]')?.click();
        };
        pick(name1);
        pick(name2);
        pick('urgent');
      },
      { name1: p1Name, name2: p2Name }
    );

    await waitForCondition(
      async () =>
        await page.evaluate(
          ({ k1, k2 }) => {
            const text = document.body.innerText || '';
            return text.includes(k1) && text.includes(k2);
          },
          { k1: b1.key, k2: p2Issue.key }
        ),
      10000,
      200,
      'Lọc kết hợp nhiều dự án + nhãn không trả về công việc từ cả 2 dự án'
    );

    // 3. Bỏ lọc dự án/nhãn, bật lọc Loại = Bug trong Proj1 rồi kiểm tra sắp xếp cột hoạt động
    await page.evaluate(() => {
      const clearBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').trim().includes('Xóa bộ lọc') ||
        (b.textContent || '').trim().includes('Xóa toàn bộ điều kiện')
      );
      clearBtn?.click();
    });
    await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll('label'));
      const bugLbl = labels.find((l) => (l.textContent || '').includes('Bug (Lỗi)'));
      bugLbl?.querySelector('input[type="checkbox"]')?.click();
    });

    await waitForCondition(
      async () =>
        await page.evaluate(
          ({ k1, k2 }) => {
            const rows = Array.from(document.querySelectorAll('table tbody tr'));
            return rows.some((r) => (r.textContent || '').includes(k1)) &&
              rows.some((r) => (r.textContent || '').includes(k2));
          },
          { k1: b1.key, k2: b2.key }
        ),
      8000,
      150,
      'Không lọc được danh sách Bug trong Proj1'
    );

    // Nhấn cột ƯU TIÊN để sắp xếp & đảo chiều tăng/giảm khi đang lọc
    const getFirstRowKey = async () =>
      page.evaluate(() => {
        const firstRow = document.querySelector('table tbody tr');
        return firstRow ? (firstRow.querySelector('td')?.textContent || '').trim() : '';
      });

    await page.evaluate(() => {
      const ths = Array.from(document.querySelectorAll('table thead th'));
      const prioTh = ths.find((th) => (th.textContent || '').toUpperCase().includes('ƯU TIÊN'));
      prioTh?.click();
    });
    await new Promise((r) => setTimeout(r, 250));
    const ascFirstKey = await getFirstRowKey();

    await page.evaluate(() => {
      const ths = Array.from(document.querySelectorAll('table thead th'));
      const prioTh = ths.find((th) => (th.textContent || '').toUpperCase().includes('ƯU TIÊN'));
      prioTh?.click();
    });
    await new Promise((r) => setTimeout(r, 250));
    const descFirstKey = await getFirstRowKey();

    if (!ascFirstKey || !descFirstKey || ascFirstKey === descFirstKey) {
      throw new Error(
        `Sắp xếp cột ƯU TIÊN khi đang lọc không làm đổi thứ tự dòng: asc=${ascFirstKey}, desc=${descFirstKey}`
      );
    }

    const screenshot = await takeScreenshot(page, 'R9_issue_list_uc011_filters_sort');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R9_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

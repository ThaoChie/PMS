// e2e-regression/tests/r7-kanban-transition-modal-lifecycle.test.js
// Regression test:
// - Hộp thoại "Xác nhận chuyển trạng thái" giữ mở + báo lỗi + giữ nguyên nội dung khi API lỗi/mất mạng
// - Hiển thị "Đang xử lý..." khi mạng chậm, chỉ đóng và cập nhật thẻ sang cột mới sau khi API thành công

import {
  DEV_USERS,
  loginApi,
  createProjectApi,
  createIssueApi,
  getWorkflowApi,
  updateWorkflowApi,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR7(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R7M${ts}`;
  const name = `Regression Transition Modal ${ts}`;

  let interceptMode = 'fail'; // 'fail' | 'slow-pass'
  let executeHits = 0;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const project = await createProjectApi(pmAuth.accessToken, { key, name });

    // Cấu hình transition To Do -> Done bắt buộc nhập Resolution
    const wf = await getWorkflowApi(pmAuth.accessToken, project.id);
    const statuses = (wf.statuses || []).map((s) => ({
      name: s.name,
      category: s.category,
      position: s.position,
      isInitial: s.isInitial,
    }));
    const transitions = (wf.transitions || []).map((t) => ({
      name: t.name,
      from: t.from,
      to: t.to,
      type: t.type || 'NORMAL',
      isApprovalStep: Boolean(t.isApprovalStep),
      requiredFields:
        t.from === 'To Do' && t.to === 'Done'
          ? 'resolution'
          : t.requiredFields || t.requiresField || '',
    }));
    if (!transitions.some((t) => t.from === 'To Do' && t.to === 'Done')) {
      transitions.push({
        name: 'Quick Done',
        from: 'To Do',
        to: 'Done',
        type: 'NORMAL',
        isApprovalStep: false,
        requiredFields: 'resolution',
      });
    }
    await updateWorkflowApi(pmAuth.accessToken, project.id, { statuses, transitions });

    const issue = await createIssueApi(pmAuth.accessToken, project.id, {
      summary: 'Modal Slow/Fail Guard Test',
      type: 'TASK',
      priority: 'HIGH',
    });
    const issueKey = issue.key || issue.issueKey;

    await injectAuthSession(page, pmAuth.user, pmAuth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Bảng công việc');

    await waitForCondition(
      async () => (await page.evaluate((k) => (document.body.innerText || '').includes(k), issueKey)),
      10000,
      200,
      `Không tìm thấy thẻ ${issueKey} trên Kanban`
    );

    // Kích hoạt intercept cho POST /api/issues/{key}/transitions
    await page.setRequestInterception(true);
    page.on('request', async (req) => {
      const url = req.url();
      const method = req.method();
      if (method === 'POST' && /\/api\/issues\/[^/]+\/transitions$/.test(url)) {
        executeHits++;
        if (interceptMode === 'fail') {
          await req.abort('failed');
          return;
        }
        if (interceptMode === 'slow-pass') {
          await new Promise((r) => setTimeout(r, 900));
          await req.continue();
          return;
        }
      }
      await req.continue();
    });

    // Mô phỏng kéo thả thẻ từ To Do sang Done (tách nhịp để React cập nhật state draggedIssue trước khi drop)
    const dragStarted = await page.evaluate((k) => {
      const spans = Array.from(document.querySelectorAll('span'));
      const keySpan = spans.find((s) => (s.textContent || '').trim() === k);
      const dragWrapper = keySpan?.closest('[draggable="true"]');
      if (!dragWrapper) return false;
      const dt = new DataTransfer();
      window.__e2eDt = dt;
      window.__e2eDragEl = dragWrapper;
      dragWrapper.dispatchEvent(
        new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })
      );
      return true;
    }, issueKey);

    if (!dragStarted) {
      throw new Error('Không tìm thấy thẻ để bắt đầu kéo');
    }

    await new Promise((r) => setTimeout(r, 150));

    const dropped = await page.evaluate(() => {
      const columns = Array.from(document.querySelectorAll('div.flex.flex-col')).filter((el) => {
        const headerSpan = el.querySelector(':scope > div span.uppercase.tracking-wider');
        return headerSpan && (headerSpan.textContent || '').trim().toUpperCase() === 'DONE';
      });
      const doneCol = columns[0];
      const dt = window.__e2eDt || new DataTransfer();
      const dragWrapper = window.__e2eDragEl;
      if (!doneCol || !dragWrapper) return false;

      doneCol.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      doneCol.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      dragWrapper.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return true;
    });

    if (!dropped) {
      throw new Error('Không thực hiện được thao tác kéo thả giả lập sang cột Done');
    }

    // Chờ hộp thoại "Xác nhận chuyển trạng thái" mở ra
    await waitForCondition(
      async () =>
        await page.evaluate(() => (document.body.innerText || '').includes('Xác nhận chuyển trạng thái')),
      8000,
      150,
      'Hộp thoại Xác nhận chuyển trạng thái không mở ra'
    );

    const longComment = 'Ghi chú dài cần được giữ lại nguyên vẹn khi mất mạng ' + ts;
    await page.type('textarea', longComment);

    // Trường hợp A: Bấm Xác nhận chuyển khi mạng lỗi
    await page.click('button[type="submit"]');

    await waitForCondition(
      async () => {
        return await page.evaluate((expectedComment) => {
          const text = document.body.innerText || '';
          const modalOpen = text.includes('Xác nhận chuyển trạng thái');
          const hasErr =
            text.includes('Mất kết nối mạng') || text.includes('không thành công') || text.includes('Network');
          const ta = document.querySelector('textarea');
          return modalOpen && hasErr && ta?.value === expectedComment;
        }, longComment);
      },
      8000,
      150,
      'Khi lỗi mạng: hộp thoại bị đóng hoặc mất nội dung đã nhập hoặc thiếu thông báo lỗi'
    );

    // Trường hợp B: Chuyển sang slow-pass và bấm Xác nhận chuyển
    interceptMode = 'slow-pass';
    await page.click('button[type="submit"]');

    // Trong khi API đang chậm, kiểm tra nút "Đang xử lý..." và disabled
    const sawSubmittingState = await waitForCondition(
      async () => {
        return await page.evaluate(() => {
          const btn = document.querySelector('button[type="submit"]');
          return Boolean(btn && btn.disabled && (btn.textContent || '').includes('Đang xử lý'));
        });
      },
      3000,
      50,
      'Không hiển thị trạng thái Đang xử lý... / khóa nút khi chờ mạng chậm'
    );
    if (!sawSubmittingState) {
      throw new Error('Không thấy trạng thái Đang xử lý');
    }

    // Chờ API thành công -> modal tự đóng & thẻ nằm ở cột Done
    await waitForCondition(
      async () => {
        return await page.evaluate((k) => {
          const text = document.body.innerText || '';
          if (text.includes('Xác nhận chuyển trạng thái')) return false;
          const columns = Array.from(document.querySelectorAll('div.flex.flex-col')).filter((el) => {
            const hdr = el.querySelector('span.uppercase.tracking-wider');
            return hdr && (hdr.textContent || '').trim().toUpperCase() === 'DONE';
          });
          return columns[0] ? (columns[0].textContent || '').includes(k) : false;
        }, issueKey);
      },
      12000,
      200,
      'Sau khi API thành công, hộp thoại không đóng hoặc thẻ không nằm ổn định ở cột Done'
    );

    if (executeHits < 2) {
      throw new Error(`Số lần gọi transition bất thường: ${executeHits}`);
    }

    const screenshot = await takeScreenshot(page, 'R7_transition_modal_lifecycle');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R7_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

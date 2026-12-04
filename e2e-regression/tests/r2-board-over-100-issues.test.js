// e2e-regression/tests/r2-board-over-100-issues.test.js
// Regression test: Bảng công việc (Kanban) hiển thị và lọc được đầy đủ >100 công việc

import { loginApi, createProjectApi, createIssueApi, DEV_USERS } from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR2(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R2B${ts}`;
  const name = `Regression 105 Issues ${ts}`;
  const TOTAL = 105;

  try {
    const auth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const project = await createProjectApi(auth.accessToken, { key, name });

    // Tạo 105 issues theo batch nhỏ (4 request song song) để tránh quá tải connection pool local
    const batchSize = 4;
    let firstIssueKey = null;
    for (let start = 1; start <= TOTAL; start += batchSize) {
      const promises = [];
      for (let i = start; i < start + batchSize && i <= TOTAL; i++) {
        promises.push(
          createIssueApi(auth.accessToken, project.id, {
            summary: `Bulk Issue #${i}`,
          })
        );
      }
      const created = await Promise.all(promises);
      if (!firstIssueKey && created.length > 0) {
        firstIssueKey = created[0].key || created[0].issueKey;
      }
    }

    await injectAuthSession(page, auth.user, auth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Bảng công việc');

    // Chờ hiển thị đủ 105/105 công việc
    const countText = await waitForCondition(
      async () => {
        return await page.evaluate((expectedTotal) => {
          const el = document.querySelector('#board-issue-count');
          const txt = (el?.textContent || '').trim();
          if (txt.includes(`${expectedTotal}/${expectedTotal}`)) return txt;
          return null;
        }, TOTAL);
      },
      15000,
      250,
      `Thống kê #board-issue-count không đạt ${TOTAL}/${TOTAL}`
    );

    // Gõ mã issue đầu tiên (tạo sớm nhất, có nguy cơ rớt khỏi top 100 nếu giới hạn cũ) vào ô tìm kiếm
    const searchSelector = 'input[placeholder="Lọc mã hoặc tiêu đề..."]';
    await page.waitForSelector(searchSelector, { visible: true, timeout: 8000 });
    await page.type(searchSelector, firstIssueKey);

    await waitForCondition(
      async () => {
        return await page.evaluate(
          (targetKey, expectedTotal) => {
            const countEl = document.querySelector('#board-issue-count');
            const countTxt = (countEl?.textContent || '').trim();
            const bodyTxt = document.body.innerText || '';
            return bodyTxt.includes(targetKey) && countTxt.includes(`/${expectedTotal}`);
          },
          firstIssueKey,
          TOTAL
        );
      },
      8000,
      200,
      `Không tìm thấy công việc ${firstIssueKey} khi lọc trên bảng Kanban >100 issues`
    );

    const screenshot = await takeScreenshot(page, 'R2_board_over_100_issues');
    return { screenshot, detail: countText };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R2_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

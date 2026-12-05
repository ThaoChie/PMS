// e2e-regression/helpers/ui.js
import { FRONTEND_URL } from './api.js';
import { waitForCondition } from './browser.js';

export async function injectAuthSession(page, user, token) {
  await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });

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

  await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('aside', { visible: true, timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1000));
}

export async function selectProjectFromSidebar(page, projectName) {
  await page.waitForSelector('aside', { visible: true, timeout: 10000 });

  // Mở ProjectSwitcher dropdown
  const opened = await page.evaluate(() => {
    const aside = document.querySelector('aside');
    if (!aside) return false;
    const switcherBtn = aside.querySelector('div.relative > button');
    if (!switcherBtn) return false;
    switcherBtn.click();
    return true;
  });
  if (!opened) {
    throw new Error('Không tìm thấy nút ProjectSwitcher trên Sidebar');
  }

  // Chọn đúng dự án trong dropdown
  await waitForCondition(
    async () => {
      return await page.evaluate((targetName) => {
        const aside = document.querySelector('aside');
        if (!aside) return false;
        const buttons = Array.from(aside.querySelectorAll('div.relative div.absolute button'));
        const match = buttons.find((b) => (b.textContent || '').includes(targetName));
        if (match) {
          match.click();
          return true;
        }
        return false;
      }, projectName);
    },
    8000,
    150,
    `Không tìm thấy dự án "${projectName}" trong ProjectSwitcher`
  );
}

export async function navigateToSidebarMenu(page, labelText) {
  const clicked = await page.evaluate((label) => {
    const aside = document.querySelector('aside');
    if (!aside) return false;
    const buttons = Array.from(aside.querySelectorAll('button, a'));
    const target = buttons.find((el) => (el.textContent || '').trim().includes(label));
    if (target) {
      target.click();
      return true;
    }
    return false;
  }, labelText);

  if (!clicked) {
    throw new Error(`Không tìm thấy menu "${labelText}" trên Sidebar`);
  }
}

export async function clickTransitionRowInTable(page, fromStatus, toStatus) {
  const ok = await waitForCondition(
    async () => {
      return await page.evaluate(
        (from, to) => {
          const rows = Array.from(document.querySelectorAll('table tbody tr'));
          const match = rows.find((tr) => {
            const cells = tr.querySelectorAll('td');
            if (cells.length < 2) return false;
            return (
              (cells[0].textContent || '').trim().toLowerCase() === from.toLowerCase() &&
              (cells[1].textContent || '').trim().toLowerCase() === to.toLowerCase()
            );
          });
          if (match) {
            match.click();
            return true;
          }
          return false;
        },
        fromStatus,
        toStatus
      );
    },
    8000,
    150,
    `Không tìm thấy dòng bước chuyển ${fromStatus} → ${toStatus} trong bảng`
  );
  return ok;
}

export async function getTransitionEditorState(page) {
  return await page.evaluate(() => {
    // Tìm panel Chi tiết bước chuyển
    const headings = Array.from(document.querySelectorAll('span'));
    const headerSpan = headings.find((s) => (s.textContent || '').trim() === 'Chi tiết bước chuyển');
    const panel = headerSpan?.closest('div.border');
    if (!panel) return null;

    const text = panel.textContent || '';
    const isEmpty = text.includes('Nhấp vào mũi tên trong sơ đồ quy trình để cấu hình bước chuyển đó');
    if (isEmpty) {
      return { isEmpty: true };
    }

    // Tìm nút checkbox "Đánh dấu là bước cần phê duyệt"
    const allPs = Array.from(panel.querySelectorAll('p'));
    const approvalLabel = allPs.find((p) =>
      (p.textContent || '').includes('Đánh dấu là bước cần phê duyệt')
    );
    const approvalRow = approvalLabel?.closest('div.flex');
    const approvalBtn = approvalRow?.querySelector('button');
    const isApprovalChecked = approvalBtn ? approvalBtn.className.includes('bg-[#E53E3E]') : false;

    const hasWarningBanner = text.includes('Bước chuyển này cần sự phê duyệt của Quản lý dự án (PM)');
    const input = panel.querySelector('input');
    const requiredFieldValue = input ? input.value : '';

    // Lấy cặp from -> to ở header của TransitionEditor
    const badges = Array.from(panel.querySelectorAll('span.font-medium.px-2'));
    const from = badges[0]?.textContent?.trim() || '';
    const to = badges[1]?.textContent?.trim() || '';

    return {
      isEmpty: false,
      from,
      to,
      isApprovalChecked,
      hasWarningBanner,
      requiredFieldValue,
    };
  });
}

export async function toggleApprovalCheckboxInEditor(page) {
  const clicked = await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('span'));
    const headerSpan = headings.find((s) => (s.textContent || '').trim() === 'Chi tiết bước chuyển');
    const panel = headerSpan?.closest('div.border');
    if (!panel) return false;

    const allPs = Array.from(panel.querySelectorAll('p'));
    const approvalLabel = allPs.find((p) =>
      (p.textContent || '').includes('Đánh dấu là bước cần phê duyệt')
    );
    const approvalRow = approvalLabel?.closest('div.flex');
    const approvalBtn = approvalRow?.querySelector('button');
    if (!approvalBtn) return false;
    approvalBtn.click();
    return true;
  });

  if (!clicked) {
    throw new Error('Không tìm thấy nút tick "Đánh dấu là bước cần phê duyệt"');
  }
}

// e2e-regression/tests/r11-invitation-rbac-and-closed-project.test.js
// Regression test:
// 1. Thành viên thường (DEVELOPER/QA/MEMBER) không thể gửi hoặc xem danh sách lời mời qua DevTools/API (403 Forbidden).
// 2. Đóng dự án tự động hủy lời mời đang chờ, ẩn khỏi trang Lời mời dự án & Trung tâm thông báo,
//    và hiển thị thông báo rõ ràng khi truy cập từ liên kết email/thông báo cũ.

import {
  loginApi,
  createProjectApi,
  addMemberApi,
  closeProjectApi,
  DEV_USERS,
  BACKEND_URL,
  FRONTEND_URL,
} from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
} from '../helpers/ui.js';

export async function runR11(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R11I${ts}`;
  const name = `Regression Invite Security ${ts}`;

  try {
    const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);
    const qaAuth = await loginApi(DEV_USERS.QA.email, DEV_USERS.QA.password);

    // 1. PM tạo dự án mới và thêm DEV vào dự án
    const project = await createProjectApi(pmAuth.accessToken, { key, name });
    await addMemberApi(pmAuth.accessToken, project.id, devAuth, 'DEVELOPER');

    // 2. Đăng nhập bằng tài khoản DEV trên trình duyệt và chọn dự án
    await injectAuthSession(page, devAuth.user, devAuth.accessToken);
    await selectProjectFromSidebar(page, name);

    // 3. Mô phỏng DevTools Console: DEV gọi POST và GET /api/projects/{id}/invitations
    const devToolsCheck = await page.evaluate(
      async ({ backendUrl, projectId, targetEmail }) => {
        const token = localStorage.getItem('epms_access_token');
        const postRes = await fetch(`${backendUrl}/api/projects/${projectId}/invitations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: targetEmail, role: 'PM' }),
        });
        const postBody = await postRes.json().catch(() => ({}));

        const getRes = await fetch(`${backendUrl}/api/projects/${projectId}/invitations`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const getBody = await getRes.json().catch(() => ({}));

        return {
          postStatus: postRes.status,
          postBody,
          getStatus: getRes.status,
          getBody,
        };
      },
      { backendUrl: BACKEND_URL, projectId: project.id, targetEmail: qaAuth.user.email }
    );

    if (devToolsCheck.postStatus !== 403) {
      throw new Error(
        `DEV gửi lời mời PM phải bị chặn 403, nhưng nhận status=${devToolsCheck.postStatus}: ${JSON.stringify(devToolsCheck.postBody)}`
      );
    }
    if (devToolsCheck.getStatus !== 403) {
      throw new Error(
        `DEV xem danh sách lời mời phải bị chặn 403, nhưng nhận status=${devToolsCheck.getStatus}: ${JSON.stringify(devToolsCheck.getBody)}`
      );
    }

    // Xác nhận QA không nhận được lời mời nào từ thao tác vượt quyền của DEV
    const qaMineBeforeRes = await fetch(`${BACKEND_URL}/api/invitations/mine`, {
      headers: { Authorization: `Bearer ${qaAuth.accessToken}` },
    });
    const qaMineBeforeData = await qaMineBeforeRes.json();
    const unauthorizedInv = (qaMineBeforeData.data || []).find(
      (i) => String(i.projectId) === String(project.id)
    );
    if (unauthorizedInv) {
      throw new Error('Phát hiện bản ghi lời mời được tạo dù DEV đã bị từ chối!');
    }

    // 4. PM gửi lời mời hợp lệ cho QA, sau đó Đóng dự án
    const pmInviteRes = await fetch(`${BACKEND_URL}/api/projects/${project.id}/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pmAuth.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: qaAuth.user.email, role: 'QA' }),
    });
    const pmInviteData = await pmInviteRes.json();
    if (!pmInviteRes.ok || !pmInviteData.success) {
      throw new Error(`PM gửi lời mời thất bại: ${pmInviteData.message || pmInviteRes.status}`);
    }
    const invitationId = pmInviteData.data.id;

    await closeProjectApi(pmAuth.accessToken, project.id);

    // 5. Đăng nhập bằng QA trên trình duyệt:
    // 5a. Trang Lời mời dự án (/invitations) không hiển thị lời mời của dự án đã đóng
    await injectAuthSession(page, qaAuth.user, qaAuth.accessToken);
    await navigateToSidebarMenu(page, 'Lời mời dự án');

    await waitForCondition(
      async () => {
        return await page.evaluate(() => {
          const text = document.body.innerText || '';
          return text.includes('Lời mời dự án');
        });
      },
      8000,
      200,
      'Không tải được trang Lời mời dự án'
    );

    // Đợi API /invitations/mine tải xong
    await new Promise((r) => setTimeout(r, 800));
    const invitationsPageHasClosedProject = await page.evaluate((projName) => {
      return (document.body.innerText || '').includes(projName);
    }, name);

    if (invitationsPageHasClosedProject) {
      await takeScreenshot(page, 'r11-closed-invite-still-visible');
      throw new Error(`Trang Lời mời dự án vẫn hiển thị lời mời của dự án đã đóng "${name}"`);
    }

    // 5b. Trung tâm thông báo (/notifications) không hiển thị hộp lời mời chờ cho dự án đã đóng
    await page.goto(`${FRONTEND_URL}/notifications`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 800));

    const notifCenterCheck = await page.evaluate((projName) => {
      const bodyText = document.body.innerText || '';
      const acceptButtons = Array.from(document.querySelectorAll('button')).filter(
        (b) => (b.textContent || '').trim() === 'Chấp nhận'
      );
      const hasAcceptNearProject = acceptButtons.some((btn) => {
        const card = btn.closest('div.rounded-xl, div.border');
        return card && (card.textContent || '').includes(projName);
      });
      return { hasAcceptNearProject, bodySample: bodyText.slice(0, 300) };
    }, name);

    if (notifCenterCheck.hasAcceptNearProject) {
      await takeScreenshot(page, 'r11-notif-center-still-has-accept');
      throw new Error(`Trung tâm thông báo vẫn hiển thị nút Chấp nhận cho dự án đã đóng "${name}"`);
    }

    // 5c. Truy cập deep-link từ email/thông báo cũ: ?tab=invite&invitation={id}
    await page.goto(`${FRONTEND_URL}/notifications?tab=invite&invitation=${invitationId}`, {
      waitUntil: 'domcontentloaded',
    });

    const deepLinkBanner = await waitForCondition(
      async () => {
        return await page.evaluate((projName) => {
          const text = document.body.innerText || '';
          if (text.includes('đã đóng') && text.includes('không còn hiệu lực') && text.includes(projName)) {
            return true;
          }
          return false;
        }, name);
      },
      10000,
      200,
      `Không hiển thị thông báo rõ ràng rằng dự án "${name}" đã đóng / lời mời không còn hiệu lực khi mở deep-link`
    );

    if (!deepLinkBanner) {
      await takeScreenshot(page, 'r11-deeplink-missing-closed-banner');
      throw new Error('Deep-link lời mời dự án đã đóng không hiển thị banner cảnh báo');
    }

    // 5d. API accept trên lời mời dự án đã đóng phải bị từ chối rõ ràng
    const acceptClosedRes = await fetch(`${BACKEND_URL}/api/invitations/${invitationId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${qaAuth.accessToken}` },
    });
    const acceptClosedData = await acceptClosedRes.json();
    if (acceptClosedRes.ok) {
      throw new Error('API accept vẫn cho phép chấp nhận lời mời của dự án đã đóng!');
    }
    if (!String(acceptClosedData.message || '').toLowerCase().includes('đã đóng')) {
      throw new Error(`Thông báo lỗi accept không đề cập dự án đã đóng: ${acceptClosedData.message}`);
    }

    await takeScreenshot(page, 'r11-closed-invite-deeplink-banner');
    return `R11 PASSED: Chặn DEV gửi/xem lời mời (403) và tự hủy/ẩn lời mời khi đóng dự án "${name}"`;
  } finally {
    await page.close();
  }
}

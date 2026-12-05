import { BACKEND_URL, DEV_USERS, loginApi, createProjectApi, resolveFrontendUrl } from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';
import { selectProjectFromSidebar, navigateToSidebarMenu } from './helpers/ui.js';

async function apiReq(method, endpoint, token, body = null) {
  const opts = {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BACKEND_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, data: json };
}

async function loginUi(page, frontendUrl, auth) {
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('epms_access_token', token);
    localStorage.setItem('epms_user', JSON.stringify({
      id: String(user.id),
      name: user.fullName || user.email,
      email: user.email,
      initials: (user.fullName || user.email).slice(0, 2).toUpperCase(),
      role: (user.role || 'pm').toLowerCase(),
      status: 'ACTIVE',
    }));
  }, { token: auth.accessToken, user: auth.user });
  await page.goto(`${frontendUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('aside', { visible: true, timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
}

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const memberAuth = await loginApi(DEV_USERS.MEMBER.email, DEV_USERS.MEMBER.password);
  const suffix = String(Date.now()).slice(-5);

  const projOpen = await createProjectApi(pmAuth.accessToken, {
    key: `B93${suffix}`.slice(0, 10),
    name: `Bug93Open ${suffix}`,
    description: 'Open test project',
  });
  const projClosed = await createProjectApi(pmAuth.accessToken, {
    key: `B94${suffix}`.slice(0, 10),
    name: `Bug94Closed ${suffix}`,
    description: 'Closed test project',
  });

  // Add member to projOpen (with allowMemberManageCustomFields = false)
  await apiReq('POST', `/api/projects/${projOpen.id}/invitations`, pmAuth.accessToken, {
    email: DEV_USERS.MEMBER.email,
    role: 'MEMBER',
  });
  const memInvs = await apiReq('GET', '/api/invitations/me', memberAuth.accessToken);
  for (const inv of memInvs.data?.data || []) {
    if (inv.projectId === projOpen.id) {
      await apiReq('POST', `/api/invitations/${inv.token}/accept`, memberAuth.accessToken);
    }
  }

  // Create custom fields on projOpen: Sprint (TEXT), NumMinMax (NUMBER min=1,max=10)
  await apiReq('POST', `/api/projects/${projOpen.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Sprint',
    fieldKey: 'sprint',
    type: 'TEXT',
  });
  await apiReq('POST', `/api/projects/${projOpen.id}/custom-fields`, pmAuth.accessToken, {
    name: 'NumMinMax',
    fieldKey: 'num_mm',
    type: 'NUMBER',
    options: 'min=1,max=10',
  });

  // Close projClosed
  await apiReq('POST', `/api/projects/${projClosed.id}/close`, pmAuth.accessToken);

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await loginUi(page, FRONTEND_URL, pmAuth);

    // =========================================================
    // 1. BUG-93: Custom Fields (4A error leak, 4B confirm dialog & min/max, 4C member read-only)
    // =========================================================
    console.log('=== Testing BUG-93 ===');
    await selectProjectFromSidebar(page, projOpen.name);
    await navigateToSidebarMenu(page, 'Trường tùy chỉnh');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Sprint'),
      10000, 200, 'CustomFieldsSettings did not load'
    );

    // 4A: Open Add modal, trigger duplicate error ("sprint"), then cancel -> error must NOT leak outside
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Thêm trường'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.evaluate(() => {
      const inp = document.querySelector('form input[type="text"], div[role="dialog"] input[type="text"]');
      if (inp) {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(inp, 'Sprint');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await new Promise((r) => setTimeout(r, 200));
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').trim() === 'Tạo trường');
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 800));
    // Close modal via Hủy
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Hủy'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    const afterCancelText = await page.evaluate(() => document.body.innerText);
    const pass93_4a = !afterCancelText.includes('đã tồn tại');
    console.log(`BUG-93 (4A - Error cleared on modal close): ${pass93_4a ? 'PASS' : 'FAIL'}`);

    // 4B: Delete uses app confirm modal (not native window.confirm)
    let nativeDialogFired = false;
    page.on('dialog', async (d) => {
      nativeDialogFired = true;
      await d.dismiss();
    });
    await page.evaluate(() => {
      const delBtn = document.querySelector('button[title*="Xóa"], button[aria-label*="Xóa"]') ||
        Array.from(document.querySelectorAll('button')).find((b) => b.querySelector('svg.lucide-trash-2, svg.lucide-trash'));
      if (delBtn) delBtn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    const hasCustomConfirm = await page.evaluate(() => {
      const txt = document.body.innerText;
      return txt.includes('Xác nhận xóa') || txt.includes('Bạn có chắc') || txt.includes('Hủy');
    });
    console.log(`BUG-93 (4B - App confirm modal instead of native dialog): ${!nativeDialogFired && hasCustomConfirm ? 'PASS' : 'FAIL'} | native=${nativeDialogFired}, custom=${hasCustomConfirm}`);
    // Close confirm modal
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Hủy'));
      if (b) b.click();
    });

    // 4C: Member without permission opens CustomFields URL directly -> read-only banner
    const memPage = await browser.newPage();
    await loginUi(memPage, FRONTEND_URL, memberAuth);
    await memPage.goto(`${FRONTEND_URL}/projects/${projOpen.id}/custom-fields`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await memPage.evaluate(() => document.body.innerText)).includes('Sprint'),
      10000, 200, 'Member CustomFields did not load'
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    const memCfText = await memPage.evaluate(() => document.body.innerText);
    const pass93_4c = memCfText.includes('chỉ xem') || memCfText.includes('không có quyền');
    console.log(`BUG-93 (4C - Member read-only notice on CustomFields): ${pass93_4c ? 'PASS' : 'FAIL'}`);

    // =========================================================
    // 2. BUG-94: Closed Project Settings read-only
    // =========================================================
    console.log('\n=== Testing BUG-94 ===');
    await selectProjectFromSidebar(page, projClosed.name);
    await navigateToSidebarMenu(page, 'Cài đặt dự án');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Thông tin chung'),
      10000, 200, 'Closed Project Settings did not load'
    );
    await new Promise((r) => setTimeout(r, 500));
    const bug94Check = await page.evaluate(() => {
      const txt = document.body.innerText;
      const hasNotice = txt.includes('đã đóng') || txt.includes('chỉ xem') || txt.includes('CLOSED');
      const nameInp = document.querySelector('input[type="text"]');
      const saveBtn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('Lưu thay đổi'));
      return {
        hasNotice,
        inputDisabled: nameInp ? nameInp.disabled : null,
        saveLocked: !saveBtn || saveBtn.disabled,
      };
    });
    const pass94 = bug94Check.hasNotice && bug94Check.inputDisabled === true && bug94Check.saveLocked;
    console.log(`BUG-94 (Closed project settings read-only): ${pass94 ? 'PASS' : 'FAIL'} | ${JSON.stringify(bug94Check)}`);

    // =========================================================
    // 3. BUG-95: Project Settings whitespace name, >100 chars, fake "Đã lưu ✓"
    // =========================================================
    console.log('\n=== Testing BUG-95 ===');
    await selectProjectFromSidebar(page, projOpen.name);
    await navigateToSidebarMenu(page, 'Cài đặt dự án');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Thông tin chung'),
      10000, 200, 'Open Project Settings did not load'
    );
    await new Promise((r) => setTimeout(r, 400));

    // 95A: Backend & UI whitespace-only project name rejected
    const wsApi = await apiReq('PUT', `/api/projects/${projOpen.id}`, pmAuth.accessToken, { name: '   ' });
    await page.evaluate(() => {
      const inp = document.querySelector('input[type="text"]');
      if (inp) {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(inp, '   ');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Lưu thay đổi'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    const wsUiText = await page.evaluate(() => document.body.innerText);
    const pass95a = !wsApi.ok && !wsUiText.includes('Đã lưu ✓') && !wsUiText.includes('thành công');
    console.log(`BUG-95 (95A - Reject whitespace name & no fake saved): ${pass95a ? 'PASS' : 'FAIL'} | wsApi=${wsApi.status}, hasFakeSaved=${wsUiText.includes('Đã lưu')}`);

    // 95B & 95C: >100 chars blocked/no fake "Đã lưu ✓"
    const longApi = await apiReq('PUT', `/api/projects/${projOpen.id}`, pmAuth.accessToken, { name: 'A'.repeat(110) });
    const nameMaxLen = await page.evaluate(() => document.querySelector('input[type="text"]')?.maxLength);
    console.log(`BUG-95 (95B/C - >100 chars rejected & maxLength): ${!longApi.ok ? 'PASS' : 'FAIL'} | longApi=${longApi.status}, maxLength=${nameMaxLen}`);

    // =========================================================
    // 4. BUG-96: Close project modal reset, old alerts cleared on project switch, member read-only
    // =========================================================
    console.log('\n=== Testing BUG-96 ===');
    // 96A: Open "Đóng dự án…", type projOpen.name, click Hủy bỏ, reopen -> input must be empty
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Đóng dự án'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.evaluate((pn) => {
      const modal = document.querySelector('div[role="dialog"]') || document.body;
      const inps = Array.from(modal.querySelectorAll('input[type="text"]'));
      const confirmInp = inps[inps.length - 1];
      if (confirmInp) {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(confirmInp, pn);
        confirmInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, projOpen.name);
    await new Promise((r) => setTimeout(r, 200));
    // Cancel
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Hủy'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    // Reopen
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Đóng dự án'));
      if (b) b.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    const reopenedVal = await page.evaluate(() => {
      const modal = document.querySelector('div[role="dialog"]') || document.body;
      const inps = Array.from(modal.querySelectorAll('input[type="text"]'));
      return inps[inps.length - 1]?.value || '';
    });
    const pass96a = reopenedVal === '';
    console.log(`BUG-96 (96A - Close modal resets input on reopen): ${pass96a ? 'PASS' : 'FAIL'} | reopenedVal=${JSON.stringify(reopenedVal)}`);
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('Hủy'));
      if (b) b.click();
    });

    // 96B: Switch project clears old error/success banner
    await selectProjectFromSidebar(page, projClosed.name);
    await new Promise((r) => setTimeout(r, 600));
    const switchText = await page.evaluate(() => document.body.innerText);
    const pass96b = !switchText.includes('Vui lòng nhập tên dự án') && !switchText.includes('không được để trống');
    console.log(`BUG-96 (96B - Switch project clears old alert): ${pass96b ? 'PASS' : 'FAIL'}`);

    // 96C: Member opens Project Settings directly -> read-only indicator
    await memPage.goto(`${FRONTEND_URL}/projects/${projOpen.id}/settings`, { waitUntil: 'domcontentloaded' });
    await waitForCondition(
      async () => (await memPage.evaluate(() => document.body.innerText)).includes('Thông tin chung'),
      10000, 200, 'Member Project Settings did not load'
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    const memSetText = await memPage.evaluate(() => document.body.innerText);
    const pass96c = memSetText.includes('chỉ xem') || memSetText.includes('không có quyền');
    console.log(`BUG-96 (96C - Member read-only notice on Project Settings): ${pass96c ? 'PASS' : 'FAIL'}`);

    await memPage.close();
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

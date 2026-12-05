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

async function run() {
  const FRONTEND_URL = await resolveFrontendUrl();
  const pmAuth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  const suffix = String(Date.now()).slice(-5);

  // =========================================================
  // 1. BUG-91: Custom Fields Validation (2A, 2B, 2C)
  // =========================================================
  console.log('=== Testing BUG-91 (Custom Fields Validation) ===');
  const proj91 = await createProjectApi(pmAuth.accessToken, {
    key: `B91${suffix}`.slice(0, 10),
    name: `Bug91 ${suffix}`,
    description: 'Custom fields validation test',
  });

  // 2A API checks
  const ddBadDefault = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Sprint Test',
    fieldKey: 'sprint_test',
    type: 'DROPDOWN',
    options: 'Sprint 1, Sprint 2',
    defaultValue: 'Sprint 999',
  });
  const dateBadDefault = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Date Test',
    fieldKey: 'date_test',
    type: 'DATE',
    defaultValue: 'abc',
  });
  const numBadDefault = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Num Bad Default',
    fieldKey: 'num_bad_def',
    type: 'NUMBER',
    options: 'min=1,max=10',
    defaultValue: '99',
  });
  const pass2aApi = !ddBadDefault.ok && !dateBadDefault.ok && !numBadDefault.ok;
  console.log(
    `BUG-91 (2A API - Reject invalid defaults): ${pass2aApi ? 'PASS' : 'FAIL'} | dd=${ddBadDefault.status}, date=${dateBadDefault.status}, num=${numBadDefault.status}`
  );

  // 2B API checks
  const minGtMax = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Num Min Max',
    fieldKey: 'num_minmax',
    type: 'NUMBER',
    options: 'min=100,max=10',
  });
  const emptyOpts = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Empty Opts',
    fieldKey: 'empty_opts',
    type: 'DROPDOWN',
    options: ', , ,',
  });
  const pass2bApi = !minGtMax.ok && !emptyOpts.ok;
  console.log(
    `BUG-91 (2B API - Reject min>max & empty options): ${pass2bApi ? 'PASS' : 'FAIL'} | minGtMax=${minGtMax.status}, emptyOpts=${emptyOpts.status}`
  );

  // 2C API checks: name > 100 chars, description > 255 chars -> 400 (not 409/500)
  const longName = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'A'.repeat(105),
    fieldKey: 'long_name',
    type: 'TEXT',
  });
  const longDesc = await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Valid Name',
    fieldKey: 'long_desc',
    type: 'TEXT',
    description: 'D'.repeat(260),
  });
  const pass2cApi = longName.status === 400 && longDesc.status === 400;
  console.log(
    `BUG-91 (2C API - Reject >100 name & >255 desc with 400): ${pass2cApi ? 'PASS' : 'FAIL'} | longName=${longName.status}, longDesc=${longDesc.status}`
  );

  // Create valid NUMBER field to test UI type switching (2B UI)
  await apiReq('POST', `/api/projects/${proj91.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Valid Number',
    fieldKey: 'valid_number',
    type: 'NUMBER',
    options: 'min=1,max=10',
  });

  // =========================================================
  // 2. BUG-92: Closed project Custom Fields read-only
  // =========================================================
  console.log('\n=== Testing BUG-92 (Closed Project Read-Only Custom Fields) ===');
  const proj92 = await createProjectApi(pmAuth.accessToken, {
    key: `B92${suffix}`.slice(0, 10),
    name: `Bug92 Closed ${suffix}`,
    description: 'Closed project custom fields test',
  });
  await apiReq('POST', `/api/projects/${proj92.id}/custom-fields`, pmAuth.accessToken, {
    name: 'Existing Field 92',
    fieldKey: 'existing_92',
    type: 'TEXT',
  });
  await apiReq('POST', `/api/projects/${proj92.id}/close`, pmAuth.accessToken);

  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(({ token, user }) => {
      localStorage.setItem('epms_access_token', token);
      localStorage.setItem('epms_user', JSON.stringify({
        id: String(user.id),
        name: user.fullName || user.email,
        email: user.email,
        initials: 'PM',
        role: 'pm',
        status: 'ACTIVE',
      }));
    }, { token: pmAuth.accessToken, user: pmAuth.user });
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('aside', { visible: true, timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1500));

    // BUG-91 2B & 2C UI checks on proj91
    await selectProjectFromSidebar(page, proj91.name);
    await navigateToSidebarMenu(page, 'Trường tùy chỉnh');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Valid Number'),
      10000,
      200,
      'CustomFieldsSettings did not load proj91'
    );

    // Click Edit on "Valid Number" and switch type to DROPDOWN -> check options is cleared (no min=1,max=10)
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr, div'));
      const item = rows.find((r) => (r.innerText || '').includes('Valid Number') && r.querySelector('button[title*="Sửa"], button[aria-label*="Sửa"], svg.lucide-pencil'));
      const editBtn = item?.querySelector('button[title*="Sửa"], button[aria-label*="Sửa"]') ||
        Array.from(item?.querySelectorAll('button') || []).find((b) => b.querySelector('svg.lucide-pencil'));
      if (editBtn) editBtn.click();
    });
    await new Promise((r) => setTimeout(r, 400));

    const typeChangedClean = await page.evaluate(() => {
      const sel = Array.from(document.querySelectorAll('select')).find((s) =>
        Array.from(s.options).some((o) => o.value === 'DROPDOWN')
      );
      if (!sel) return null;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, 'DROPDOWN');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    });
    await new Promise((r) => setTimeout(r, 300));
    const optionsValAfterSwitch = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input, textarea'));
      const optInp = inputs.find((i) => (i.placeholder || '').includes('Sprint') || (i.placeholder || '').includes('lựa chọn') || (i.value || '').includes('min='));
      return optInp ? optInp.value : '';
    });
    const pass2bUi = typeChangedClean && !optionsValAfterSwitch.includes('min=');
    console.log(`BUG-91 (2B UI - Clear options/min-max on type switch): ${pass2bUi ? 'PASS' : 'FAIL'} | optionsVal=${JSON.stringify(optionsValAfterSwitch)}`);
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 300));

    // Check BUG-91 2C UI: Open Add modal, type "A" in name -> check generated fieldKey length >= 2 or valid
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('Thêm trường'));
      if (btn) btn.click();
    });
    await new Promise((r) => setTimeout(r, 400));
    await page.evaluate(() => {
      const nameInp = document.querySelector('input[placeholder*="Sprint"], input[placeholder*="tên"], form input[type="text"]');
      if (nameInp) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(nameInp, 'A');
        nameInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await new Promise((r) => setTimeout(r, 300));
    const keyValForA = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('form input[type="text"], div[role="dialog"] input[type="text"]'));
      return inputs[1] ? inputs[1].value : '';
    });
    console.log(`BUG-91 (2C UI - Auto fieldKey for "A"): ${keyValForA.length >= 2 ? 'PASS' : 'FAIL'} | fieldKey=${JSON.stringify(keyValForA)}`);
    await page.keyboard.press('Escape');

    // BUG-92 UI check on proj92 (Closed)
    await selectProjectFromSidebar(page, proj92.name);
    await navigateToSidebarMenu(page, 'Trường tùy chỉnh');
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes('Existing Field 92'),
      10000,
      200,
      'CustomFieldsSettings did not load proj92'
    );
    await new Promise((r) => setTimeout(r, 500));

    const bug92Check = await page.evaluate(() => {
      const text = document.body.innerText;
      const hasReadOnlyBanner = text.includes('Đã đóng') || text.includes('chỉ xem') || text.includes('không thể');
      const btns = Array.from(document.querySelectorAll('button'));
      const addBtn = btns.find((b) => (b.textContent || '').includes('Thêm trường') || (b.textContent || '').includes('Tạo trường'));
      const editBtn = btns.find((b) => b.querySelector('svg.lucide-pencil') || (b.getAttribute('title') || '').includes('Sửa'));
      const delBtn = btns.find((b) => b.querySelector('svg.lucide-trash-2') || b.querySelector('svg.lucide-trash') || (b.getAttribute('title') || '').includes('Xóa'));
      return {
        hasReadOnlyBanner,
        addLocked: !addBtn || addBtn.disabled,
        editLocked: !editBtn || editBtn.disabled,
        delLocked: !delBtn || delBtn.disabled,
      };
    });
    const pass92 = bug92Check.hasReadOnlyBanner && bug92Check.addLocked && bug92Check.editLocked && bug92Check.delLocked;
    console.log(`BUG-92 (Closed project read-only): ${pass92 ? 'PASS' : 'FAIL'} | ${JSON.stringify(bug92Check)}`);
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

import { BACKEND_URL, DEV_USERS, loginApi, createProjectApi, resolveFrontendUrl } from './helpers/api.js';
import { launchBrowser, waitForCondition } from './helpers/browser.js';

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
  const devAuth = await loginApi(DEV_USERS.DEV.email, DEV_USERS.DEV.password);

  const suffix = String(Date.now()).slice(-5);
  const proj = await createProjectApi(pmAuth.accessToken, {
    key: `B87${suffix}`.slice(0, 10),
    name: `Bug8788 ${suffix}`,
    description: 'Test BUG-87 and BUG-88',
  });

  // Invite DEV as DEVELOPER
  await apiReq('POST', `/api/projects/${proj.id}/invitations`, pmAuth.accessToken, {
    email: DEV_USERS.DEV.email,
    role: 'DEVELOPER',
  });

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
        initials: 'DV',
        role: 'developer',
        status: 'ACTIVE',
      }));
    }, { token: devAuth.accessToken, user: devAuth.user });
    await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('aside', { visible: true, timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1500));

    // Check BUG-87C: Sidebar "Lời mời dự án" badge
    const sidebarInviteText = await page.evaluate(() => {
      const aside = document.querySelector('aside');
      const btns = Array.from(aside?.querySelectorAll('button, a') || []);
      const inv = btns.find((b) => (b.textContent || '').includes('Lời mời dự án'));
      return inv ? inv.innerText : '';
    });
    const hasBadge = /\d+/.test(sidebarInviteText);
    console.log('BUG-87C (Sidebar badge on Lời mời dự án):', hasBadge ? 'PASS' : 'FAIL', `text=${JSON.stringify(sidebarInviteText)}`);

    // Check BUG-88: Bell notification & Notification Center role text
    // Click Bell button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('header button, button'));
      const bell = btns.find((b) => b.querySelector('svg.lucide-bell') || (b.getAttribute('aria-label') || '').includes('Thông báo'));
      if (bell) bell.click();
    });
    await new Promise((r) => setTimeout(r, 600));
    const bellText = await page.evaluate(() => document.body.innerText);
    const bellHasRawRole = bellText.includes('vai trò DEVELOPER') || bellText.includes('Vai trò: DEVELOPER');
    console.log('BUG-88 (Bell notification role localized):', !bellHasRawRole ? 'PASS' : 'FAIL', `hasRawDEVELOPER=${bellHasRawRole}`);

    // Open Notification Center ("Xem tất cả")
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button, a'));
      const all = btns.find((b) => (b.textContent || '').includes('Xem tất cả'));
      if (all) all.click();
    });
    await new Promise((r) => setTimeout(r, 1000));
    const ncText = await page.evaluate(() => document.body.innerText);
    const ncHasRawRole = ncText.includes('vai trò DEVELOPER') || ncText.includes('Vai trò: DEVELOPER');
    console.log('BUG-88 (Notification Center role localized):', !ncHasRawRole ? 'PASS' : 'FAIL', `hasRawDEVELOPER=${ncHasRawRole}`);

    // Check BUG-87A/B: Accept invitation on Invitations page, check if notification becomes read / bell dot clears
    await page.evaluate(() => {
      const aside = document.querySelector('aside');
      const btns = Array.from(aside?.querySelectorAll('button, a') || []);
      const inv = btns.find((b) => (b.textContent || '').includes('Lời mời dự án'));
      if (inv) inv.click();
    });
    await waitForCondition(
      async () => (await page.evaluate(() => document.body.innerText)).includes(proj.name),
      10000,
      200,
      'Invitation card not shown'
    );

    // Accept the invitation
    await page.evaluate((pName) => {
      const cards = Array.from(document.querySelectorAll('div'));
      const card = cards.find((c) => (c.innerText || '').includes(pName) && (c.innerText || '').includes('Chấp nhận'));
      const btn = Array.from(card?.querySelectorAll('button') || []).find((b) => (b.textContent || '').includes('Chấp nhận'));
      if (btn) btn.click();
    }, proj.name);
    await new Promise((r) => setTimeout(r, 1500));

    // Check unread notifications via API for this project invite
    const notifsRes = await apiReq('GET', '/api/notifications?page=0&size=20', devAuth.accessToken);
    const items = notifsRes.data?.data?.content || notifsRes.data?.data || [];
    const projNotif = items.find((n) => (n.message || '').includes(proj.name) || (n.title || '').includes(proj.name));
    console.log('BUG-87A (Notification marked read after accept):', projNotif && projNotif.isRead ? 'PASS' : 'FAIL', `isRead=${projNotif?.isRead}`);
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});

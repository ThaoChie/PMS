// e2e-regression/tests/r4-workflow-svg-layered-arrows.test.js
// Regression test: Mũi tên trên Sơ đồ SVG phân tầng độ cong, giãn điểm chạm và click chọn trực tiếp từng đường

import { loginApi, createProjectApi, updateWorkflowApi, DEV_USERS } from '../helpers/api.js';
import { takeScreenshot, waitForCondition } from '../helpers/browser.js';
import {
  injectAuthSession,
  selectProjectFromSidebar,
  navigateToSidebarMenu,
  getTransitionEditorState,
} from '../helpers/ui.js';

export async function runR4(browser) {
  const page = await browser.newPage();
  const ts = String(Date.now()).slice(-4);
  const key = `R4S${ts}`;
  const name = `Regression SVG Arrows ${ts}`;

  try {
    const auth = await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
    const project = await createProjectApi(auth.accessToken, { key, name });

    // Cấu hình workflow 5 trạng thái với nhiều bước chuyển (span 1, 2, 3, 4)
    await updateWorkflowApi(auth.accessToken, project.id, {
      statuses: [
        { name: 'To Do', category: 'TODO', position: 0, isInitial: true },
        { name: 'In Progress', category: 'IN_PROGRESS', position: 1, isInitial: false },
        { name: 'Code Review', category: 'IN_PROGRESS', position: 2, isInitial: false },
        { name: 'Pending Approval', category: 'IN_PROGRESS', position: 3, isInitial: false },
        { name: 'Done', category: 'DONE', position: 4, isInitial: false },
      ],
      transitions: [
        { from: 'To Do', to: 'In Progress', name: 'Start', type: 'NORMAL', isApprovalStep: false },
        { from: 'To Do', to: 'Code Review', name: 'Fast Review', type: 'NORMAL', isApprovalStep: false },
        { from: 'To Do', to: 'Done', name: 'Direct Close', type: 'APPROVE', isApprovalStep: true },
        { from: 'In Progress', to: 'Code Review', name: 'To Review', type: 'NORMAL', isApprovalStep: false },
        { from: 'Code Review', to: 'Pending Approval', name: 'Submit', type: 'NORMAL', isApprovalStep: false },
        { from: 'Pending Approval', to: 'Done', name: 'Approve', type: 'APPROVE', isApprovalStep: true },
        { from: 'Pending Approval', to: 'In Progress', name: 'Reject', type: 'REJECT', isApprovalStep: true },
        { from: 'Done', to: 'To Do', name: 'Reopen', type: 'NORMAL', isApprovalStep: false },
      ],
    });

    await injectAuthSession(page, auth.user, auth.accessToken);
    await selectProjectFromSidebar(page, name);
    await navigateToSidebarMenu(page, 'Quy trình làm việc');

    // Chờ SVG render đủ 8 nhóm mũi tên (có <title> chứa '→')
    const svgStats = await waitForCondition(
      async () => {
        return await page.evaluate(() => {
          const svg = document.querySelector('svg.min-w-\\[600px\\]') || document.querySelector('svg');
          if (!svg) return null;

          const arrowGroups = Array.from(svg.querySelectorAll('g')).filter((g) => {
            const title = g.querySelector('title')?.textContent || '';
            return title.includes('→');
          });
          if (arrowGroups.length < 8) return null;

          // Thu thập tọa độ path d để kiểm tra phân tầng curveOffset & startX
          const paths = arrowGroups.map((g) => {
            const title = g.querySelector('title')?.textContent || '';
            const visiblePath = Array.from(g.querySelectorAll('path')).find(
              (p) => p.getAttribute('stroke') !== 'transparent'
            );
            const d = visiblePath?.getAttribute('d') || '';
            // Parse M sx sy C sx midY, ex midY, ex ey
            const match = d.match(
              /M\s+([\d.-]+)\s+([\d.-]+)\s+C\s+[\d.-]+\s+([\d.-]+),\s+([\d.-]+)\s+[\d.-]+,\s+([\d.-]+)\s+([\d.-]+)/
            );
            return {
              title,
              sx: match ? Number(match[1]) : null,
              sy: match ? Number(match[2]) : null,
              midY: match ? Number(match[3]) : null,
              ex: match ? Number(match[5]) : null,
            };
          });

          return {
            svgH: Number(svg.getAttribute('height') || 0),
            arrowCount: arrowGroups.length,
            paths,
          };
        });
      },
      10000,
      200,
      'Không render đủ các mũi tên trên sơ đồ SVG'
    );

    // Kiểm tra các đường xuất phát từ "To Do" (To Do -> In Progress, To Do -> Code Review, To Do -> Done)
    const todoForward = svgStats.paths.filter((p) => p.title.startsWith('To Do →'));
    const uniqueMidY = new Set(todoForward.map((p) => p.midY));
    const uniqueStartX = new Set(todoForward.map((p) => p.sx));

    if (uniqueMidY.size < 3) {
      throw new Error(
        `Các mũi tên xuất phát từ To Do chưa được phân tầng độ cong: midY=${JSON.stringify(todoForward.map((p) => p.midY))}`
      );
    }
    if (uniqueStartX.size < 3) {
      throw new Error(
        `Điểm chạm xuất phát tại To Do bị chụm trùng nhau: sx=${JSON.stringify(todoForward.map((p) => p.sx))}`
      );
    }

    // Kiểm tra click trực tiếp vào mũi tên "To Do → Done" trên SVG bằng tọa độ thật trên đường path
    const clickPoint = await page.evaluate(() => {
      const svg =
        Array.from(document.querySelectorAll('svg')).find((s) =>
          (s.getAttribute('class') || '').includes('min-w-[600px]')
        ) || document.querySelector('svg');
      const targetGroup = Array.from(svg?.querySelectorAll('g') || []).find((g) =>
        (g.querySelector('title')?.textContent || '').startsWith('To Do → Done')
      );
      const visiblePath = Array.from(targetGroup?.querySelectorAll('path') || []).find(
        (p) => p.getAttribute('stroke') !== 'transparent'
      );
      if (!visiblePath || typeof visiblePath.getPointAtLength !== 'function') return null;
      visiblePath.scrollIntoView({ block: 'center', inline: 'center' });
      const midPt = visiblePath.getPointAtLength(visiblePath.getTotalLength() / 2);
      const ctm = visiblePath.getScreenCTM();
      if (!ctm) return null;
      return {
        x: midPt.x * ctm.a + midPt.y * ctm.c + ctm.e,
        y: midPt.x * ctm.b + midPt.y * ctm.d + ctm.f,
      };
    });
    if (!clickPoint) {
      throw new Error('Không tính được tọa độ click trên mũi tên "To Do → Done"');
    }
    await page.mouse.click(clickPoint.x, clickPoint.y);

    const selectedState = await waitForCondition(
      async () => {
        const st = await getTransitionEditorState(page);
        if (st && !st.isEmpty && st.from === 'To Do' && st.to === 'Done') return st;
        return null;
      },
      5000,
      100,
      'Click trực tiếp mũi tên "To Do → Done" trên SVG không mở đúng Chi tiết bước chuyển'
    );

    if (!selectedState.isApprovalChecked) {
      throw new Error('Bước "To Do → Done" phải có trạng thái Duyệt PM sau khi click từ SVG');
    }

    const screenshot = await takeScreenshot(page, 'R4_workflow_svg_layered_arrows');
    return { screenshot };
  } catch (err) {
    const screenshot = await takeScreenshot(page, 'R4_FAIL');
    throw { error: err.message, screenshot };
  } finally {
    await page.close();
  }
}

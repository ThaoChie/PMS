// e2e-regression/run.js
// Bộ kiểm thử hồi quy E2E Puppeteer cho Kanban Board & Workflow Settings

import { launchBrowser } from './helpers/browser.js';
import {
  loginApi,
  DEV_USERS,
  BACKEND_URL,
  FRONTEND_URL,
  resolveFrontendUrl,
} from './helpers/api.js';

import { runR1 } from './tests/r1-board-closed-readonly.test.js';
import { runR2 } from './tests/r2-board-over-100-issues.test.js';
import { runR3 } from './tests/r3-transition-editor-sticky-checkbox.test.js';
import { runR4 } from './tests/r4-workflow-svg-layered-arrows.test.js';
import { runR5 } from './tests/r5-workflow-project-switch-reset.test.js';
import { runR6 } from './tests/r6-kanban-subtask-done-and-priority.test.js';
import { runR7 } from './tests/r7-kanban-transition-modal-lifecycle.test.js';
import { runR8 } from './tests/r8-issue-list-project-reset-empty-type-status-priority.test.js';
import { runR9 } from './tests/r9-issue-list-uc011-filters-and-sort.test.js';
import { runR10 } from './tests/r10-issue-list-export-and-permissions.test.js';
import { runR11 } from './tests/r11-invitation-rbac-and-closed-project.test.js';

const ALL_SCENARIOS = [
  {
    id: 'R1',
    name: 'Kanban: Dự án Đã đóng (CLOSED) khóa chế độ chỉ xem, không cho kéo thả',
    fn: runR1,
  },
  {
    id: 'R2',
    name: 'Kanban: Dự án >100 công việc hiển thị & tìm kiếm đủ 105/105 công việc',
    fn: runR2,
  },
  {
    id: 'R3',
    name: 'Workflow: Không dính nhầm ô tick phê duyệt khi chuyển giữa các bước chuyển',
    fn: runR3,
  },
  {
    id: 'R4',
    name: 'Workflow: Mũi tên SVG phân tầng độ cong, giãn điểm chạm và click chọn chính xác',
    fn: runR4,
  },
  {
    id: 'R5',
    name: 'Workflow: Tự động đóng khung Chi tiết bước chuyển khi đổi sang dự án khác',
    fn: runR5,
  },
  {
    id: 'R6',
    name: 'Kanban: Tiến độ subtask trên trạng thái DONE tùy chỉnh (Closed) & 5 nhãn/màu độ ưu tiên',
    fn: runR6,
  },
  {
    id: 'R7',
    name: 'Kanban: Hộp thoại Xác nhận chuyển trạng thái giữ mở khi lỗi mạng & xử lý mạng chậm',
    fn: runR7,
  },
  {
    id: 'R8',
    name: 'IssueList (8A-8D + Tên): Đổi dự án reset lọc, dự án trống, ưu tiên subtask, nhãn Loại/màu Closed, họ tên đầy đủ',
    fn: runR8,
  },
  {
    id: 'R9',
    name: 'IssueList (UC011): 7 Bộ lọc nhanh mặc định, tiêu chí nâng cao (Dự án/Nhãn/Người báo cáo/Ngày cập nhật) & Sắp xếp khi lọc',
    fn: runR9,
  },
  {
    id: 'R10',
    name: 'IssueList: Xuất CSV báo lỗi đúng (không fallback sai), đóng menu Export khi Esc/click ngoài & khóa nút + dự án đóng/thiếu quyền',
    fn: runR10,
  },
  {
    id: 'R11',
    name: 'Lời mời dự án: Chặn thành viên thường gửi/xem lời mời (403) & tự hủy/ẩn lời mời khi đóng dự án',
    fn: runR11,
  },
];

async function main() {
  const activeFrontendUrl = await resolveFrontendUrl();

  console.log('======================================================================');
  console.log('BỘ KIỂM THỬ HỒI QUY E2E PUPPETEER — KANBAN & WORKFLOW (EPMS)');
  console.log('======================================================================');
  console.log(`Backend URL:  ${BACKEND_URL}`);
  console.log(`Frontend URL: ${activeFrontendUrl}`);
  console.log(`Chế độ xem:   ${process.env.HEADED === '1' ? 'HEADED' : 'HEADLESS'}`);
  console.log('');

  // Kiểm tra kết nối Backend trước khi chạy
  try {
    await loginApi(DEV_USERS.PM.email, DEV_USERS.PM.password);
  } catch (err) {
    console.error(`Không thể kết nối Backend hoặc đăng nhập ${DEV_USERS.PM.email}: ${err.message}`);
    console.error('Hãy đảm bảo Backend (port 8080) và Frontend (port 5173/5174) đang chạy.');
    process.exit(1);
  }

  // Kiểm tra kết nối Frontend
  try {
    const feRes = await fetch(activeFrontendUrl);
    if (!feRes.ok) {
      throw new Error(`HTTP ${feRes.status}`);
    }
  } catch (err) {
    console.error(`Không thể kết nối Frontend tại ${activeFrontendUrl}: ${err.message}`);
    console.error('Hãy khởi động Frontend (cd frontend && npm run dev) hoặc truyền FRONTEND_URL=...');
    process.exit(1);
  }

  // Lọc kịch bản nếu người dùng truyền qua CLI args hoặc biến môi trường TEST
  const rawFilter =
    process.argv.slice(2).length > 0
      ? process.argv.slice(2)
      : process.env.TEST
      ? process.env.TEST.split(',').map((s) => s.trim())
      : [];
  const filterSet = new Set(rawFilter.map((s) => s.toUpperCase()));
  const scenarios =
    filterSet.size > 0
      ? ALL_SCENARIOS.filter((s) => filterSet.has(s.id))
      : ALL_SCENARIOS;

  if (scenarios.length === 0) {
    console.error(`Không tìm thấy kịch bản nào khớp với: ${Array.from(filterSet).join(', ')}`);
    process.exit(1);
  }

  const browser = await launchBrowser();
  const results = [];

  try {
    for (const sc of scenarios) {
      process.stdout.write(`Đang chạy ${sc.id}: ${sc.name}... `);
      try {
        const res = await sc.fn(browser);
        console.log(`[PASS] (${res.screenshot})`);
        results.push({ id: sc.id, name: sc.name, status: 'PASS', evidence: res.screenshot });
      } catch (err) {
        console.log(`[FAIL] (${err.screenshot || 'no-screenshot'}): ${err.error || err.message}`);
        results.push({
          id: sc.id,
          name: sc.name,
          status: 'FAIL',
          evidence: err.screenshot || 'N/A',
          error: err.error || err.message,
        });
      }
    }
  } finally {
    await browser.close();
  }

  console.log('');
  console.log('======================================================================');
  console.log('TỔNG KẾT REGRESSION TEST E2E');
  console.log('======================================================================');
  let failCount = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.id} — ${r.name}`);
    if (r.status === 'FAIL') {
      failCount++;
      console.log(`       Lỗi: ${r.error}`);
    }
    console.log(`       Ảnh chụp: e2e-regression/artifacts/${r.evidence}`);
  }
  console.log('----------------------------------------------------------------------');
  console.log(`Tổng: ${results.length} | PASS: ${results.length - failCount} | FAIL: ${failCount}`);
  console.log('======================================================================');

  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Lỗi nghiêm trọng trong runner E2E:', err);
  process.exit(1);
});

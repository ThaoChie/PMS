# E2E Regression Test Suite — Kanban Board & Workflow Settings

Bộ kiểm thử End-to-End (Puppeteer) kiểm tra hồi quy cho các luồng đã sửa gần đây trên **Bảng công việc (Kanban)** và **Cấu hình quy trình làm việc (WorkflowSettings)**.

## Các kịch bản kiểm thử

- **R1 (`r1-board-closed-readonly.test.js`)**: Dự án ở trạng thái Đã đóng (`CLOSED`) khóa hoàn toàn bảng Kanban ở chế độ chỉ xem (hiển thị `#board-closed-badge` và `#board-closed-alert`, ẩn icon kéo, tắt `draggable`, cột trống hiện `"Không có công việc"`, vẫn click xem chi tiết issue được).
- **R2 (`r2-board-over-100-issues.test.js`)**: Dự án có `105` công việc hiển thị đủ `105/105 công việc` trên bảng Kanban và tìm kiếm được công việc đầu tiên (`KEY-1`) qua bộ lọc nhanh.
- **R3 (`r3-transition-editor-sticky-checkbox.test.js`)**: Không dính nhầm ô tick `"Đánh dấu là bước cần phê duyệt"` và cảnh báo hồng khi chuyển giữa hai bước chuyển có cùng trạng thái (`Thường → Thường` và `Duyệt PM → Duyệt PM`) mà chưa bấm Lưu.
- **R4 (`r4-workflow-svg-layered-arrows.test.js`)**: Sơ đồ quy trình SVG phân tầng độ cong theo khoảng cách trạng thái, giãn các điểm neo trên cùng cạnh hộp, và click trực tiếp được vào từng mũi tên (ví dụ `To Do → Done`).
- **R5 (`r5-workflow-project-switch-reset.test.js`)**: Tự động đóng khung `Chi tiết bước chuyển` về trạng thái chờ mặc định khi đổi sang dự án khác trên Sidebar.
- **R6 (`r6-kanban-subtask-done-and-priority.test.js`)**: Kiểm tra tiến độ subtask trên thẻ cha (`1/1` xanh) khi subtask chuyển sang trạng thái hoàn thành khác tên `Done` (`Closed`) và kiểm tra 5 nhãn độ ưu tiên tiếng Việt kèm màu phân biệt trên Kanban.
- **R7 (`r7-kanban-transition-modal-lifecycle.test.js`)**: Kiểm tra hộp thoại `Xác nhận chuyển trạng thái` giữ mở + giữ nguyên nội dung khi mất mạng/lỗi, hiển thị `Đang xử lý...` khi mạng chậm và chỉ đóng sau khi chuyển thành công.
- **R8 (`r8-issue-list-project-reset-empty-type-status-priority.test.js`)**: Kiểm tra reset bộ lọc khi đổi dự án (8A), thông báo dự án chưa có công việc (8B), ưu tiên & họ tên tiếng Việt đầy đủ của công việc con khi đang lọc `Task` (8C), và nhãn Loại chuẩn + màu xanh trạng thái `Closed` (8D).
- **R9 (`r9-issue-list-uc011-filters-and-sort.test.js`)**: Kiểm tra đủ 7 Bộ lọc nhanh mặc định, bộ lọc nâng cao (nhiều Dự án, Nhãn, nhiều Người thực hiện, Người báo cáo, Ngày tạo & Ngày cập nhật) và sắp xếp cột khi đang lọc.
- **R10 (`r10-issue-list-export-and-permissions.test.js`)**: Kiểm tra menu Xuất dữ liệu tự đóng khi bấm ngoài/`Esc`, xuất CSV lỗi báo toast lỗi đúng (không fallback sai/thiếu cột), và ẩn nút `+`/`+ Tạo nhanh` công việc con khi dự án Đã đóng hoặc thành viên không có quyền.

## Cách chạy

1. Khởi động Backend (`http://localhost:8080`) và Frontend (`http://localhost:5174` hoặc `5173`).
2. Cài đặt dependencies (chỉ cần chạy lần đầu):
   ```bash
   cd e2e-regression
   npm install
   ```
3. Chạy toàn bộ regression tests:
   ```bash
   npm test
   # Hoặc xem trực tiếp trình duyệt:
   npm run test:headed
   # Hoặc chỉ chạy các test cụ thể / tùy chỉnh URL:
   FRONTEND_URL=http://localhost:5173 node run.js R3 R4 R5
   ```
4. Ảnh chụp màn hình minh chứng được lưu tự động trong `e2e-regression/artifacts/`.

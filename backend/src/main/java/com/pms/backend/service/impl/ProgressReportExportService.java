package com.pms.backend.service.impl;

import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dto.ProgressPointDto;
import com.pms.backend.dto.ProgressReportResponse;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.hibernateDao.ProgressReportHibernateDao;
import com.pms.backend.model.Project;
import com.pms.backend.util.ExcelStyleHelper;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * Xuất "Báo cáo Tiến độ (Burn-down)" ra Excel (.xlsx) hoặc CSV, khớp đúng với số liệu tổng quan
 * và chuỗi Burn-down theo từng ngày đang hiển thị trên tab Tiến độ.
 */
@Service
public class ProgressReportExportService {

    public static final String XLSX_MIME = BugReportExportService.XLSX_MIME;
    public static final String CSV_MIME = BugReportExportService.CSV_MIME;

    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATE_TIME = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    static final String[] SERIES_HEADERS = {
            "Ngày",
            "Còn lại thực tế",
            "Đã hoàn thành",
            "Đường lý tưởng (Ideal)"
    };

    private final ProgressReportHibernateDao progressReportDao;
    private final ProjectRepository projectRepository;

    public ProgressReportExportService(
            ProgressReportHibernateDao progressReportDao,
            ProjectRepository projectRepository) {
        this.progressReportDao = progressReportDao;
        this.projectRepository = projectRepository;
    }

    @Transactional(readOnly = true)
    public byte[] export(Long projectId, LocalDate from, LocalDate to, String metric, String format) {
        String f = BugReportExportService.normalizeFormat(format);
        String normalizedMetric = (metric == null || metric.isBlank()) ? "issues" : metric.trim().toLowerCase();
        if (!"issues".equals(normalizedMetric) && !"hours".equals(normalizedMetric)) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Đơn vị báo cáo không hợp lệ, chỉ chấp nhận issues hoặc hours"
            );
        }

        ProgressReportResponse report = progressReportDao.generateProgressReport(projectId, from, to, normalizedMetric);
        Project project = projectRepository.findById(projectId).orElse(null);
        String projectLabel = project == null
                ? ("#" + projectId)
                : project.getName() + (project.getProjectKey() != null ? " (" + project.getProjectKey() + ")" : "");

        return "csv".equals(f)
                ? buildCsv(projectLabel, report)
                : buildXlsx(projectLabel, report);
    }

    private static boolean isHoursMetric(ProgressReportResponse r) {
        return r != null && "hours".equalsIgnoreCase(r.getMetric());
    }

    private static String[][] infoRows(String projectLabel, ProgressReportResponse r) {
        String unitText = isHoursMetric(r) ? "Giờ ước tính (hours)" : "Số công việc (issues)";
        return new String[][]{
                {"Dự án", projectLabel},
                {"Khoảng thời gian", r != null ? fmtDate(r.getFrom()) + " – " + fmtDate(r.getTo()) : ""},
                {"Đơn vị", unitText},
                {"Ngày xuất", LocalDateTime.now(VN).format(DATE_TIME)},
        };
    }

    private static String[][] summaryRows(ProgressReportResponse r) {
        String unitSuffix = isHoursMetric(r) ? " (giờ)" : " (công việc)";
        double totalScope = r != null ? r.getTotalScope() : 0;
        double completed = r != null ? r.getCurrentCompleted() : 0;
        double remaining = r != null ? r.getCurrentRemaining() : 0;
        long completionPct = totalScope > 0 ? Math.round((completed / totalScope) * 100.0) : 0;

        return new String[][]{
                {"Tổng phạm vi" + unitSuffix, trimNumber(totalScope)},
                {"Đã hoàn thành" + unitSuffix, trimNumber(completed)},
                {"Còn lại" + unitSuffix, trimNumber(remaining)},
                {"Tỷ lệ hoàn thành (%)", completionPct + "%"},
                {"Đánh giá tiến độ", r != null && r.isAtRisk() ? "Có nguy cơ trễ tiến độ" : "Đúng tiến độ dự kiến"},
        };
    }

    private static String fmtDate(LocalDate d) {
        return d == null ? "" : d.format(DATE);
    }

    private static String trimNumber(double v) {
        return v == Math.rint(v) ? String.valueOf((long) v) : String.valueOf(v);
    }

    // ------------------------------------------------------------------ CSV

    byte[] buildCsv(String projectLabel, ProgressReportResponse report) {
        StringBuilder sb = new StringBuilder("\uFEFF");
        line(sb, "BÁO CÁO TIẾN ĐỘ DỰ ÁN (BURN-DOWN)");
        for (String[] r : infoRows(projectLabel, report)) line(sb, r);
        sb.append("\n");
        line(sb, "CHỈ SỐ TỔNG HỢP", "GIÁ TRỊ");
        for (String[] r : summaryRows(report)) line(sb, r);
        sb.append("\n");
        line(sb, "CHUỖI SỐ LIỆU BURN-DOWN THEO NGÀY");
        line(sb, SERIES_HEADERS);
        List<ProgressPointDto> series = report.getSeries() != null ? report.getSeries() : List.of();
        for (ProgressPointDto p : series) {
            String dateCol = (p.getDate() != null && !p.getDate().isBlank()) ? p.getDate() : (p.getDay() != null ? p.getDay() : "");
            line(
                    sb,
                    dateCol,
                    String.valueOf(p.getRemaining()),
                    String.valueOf(p.getCompleted()),
                    String.valueOf(p.getIdeal())
            );
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void line(StringBuilder sb, String... cells) {
        List<String> out = new ArrayList<>();
        for (String c : cells) {
            String v = ExportServiceImpl.sanitizeForSpreadsheet(c == null ? "" : c);
            out.add("\"" + v.replace("\"", "\"\"") + "\"");
        }
        sb.append(String.join(",", out)).append("\n");
    }

    // ------------------------------------------------------------------ Excel

    byte[] buildXlsx(String projectLabel, ProgressReportResponse report) {
        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ExcelStyleHelper st = new ExcelStyleHelper(wb);
            Sheet sh = wb.createSheet("Báo cáo tiến độ");
            ExcelStyleHelper.prepareSheet(sh);
            int lastCol = SERIES_HEADERS.length - 1;
            int r = 0;

            Row title = sh.createRow(r++);
            title.setHeightInPoints(ExcelStyleHelper.TITLE_ROW_HEIGHT);
            cell(title, 0, "BÁO CÁO TIẾN ĐỘ DỰ ÁN (BURN-DOWN)", st.getTitleStyle());
            sh.addMergedRegion(new CellRangeAddress(0, 0, 0, lastCol));

            for (String[] info : infoRows(projectLabel, report)) {
                Row row = sh.createRow(r++);
                row.setHeightInPoints(ExcelStyleHelper.INFO_ROW_HEIGHT);
                cell(row, 0, info[0], st.getInfoLabelStyle());
                cell(row, 1, info[1], st.getInfoValueStyle());
                sh.addMergedRegion(new CellRangeAddress(row.getRowNum(), row.getRowNum(), 1, lastCol));
            }
            r++;

            r = section(sh, st, r, "CHỈ SỐ TỔNG HỢP");
            Row h1 = sh.createRow(r++);
            h1.setHeightInPoints(ExcelStyleHelper.HEADER_ROW_HEIGHT);
            cell(h1, 0, "Chỉ số", st.getHeaderLeftStyle());
            cell(h1, 1, "Giá trị", st.getHeaderRightStyle());
            String[][] sum = summaryRows(report);
            for (int i = 0; i < sum.length; i++) {
                Row row = sh.createRow(r++);
                row.setHeightInPoints(ExcelStyleHelper.DATA_ROW_HEIGHT);
                cell(row, 0, sum[i][0], st.getDataLeftStyle(i % 2 == 1));
                cell(row, 1, sum[i][1], st.getDataRightStyle(i % 2 == 1));
            }
            r++;

            List<ProgressPointDto> series = report.getSeries() != null ? report.getSeries() : List.of();
            r = section(sh, st, r, "CHUỖI SỐ LIỆU BURN-DOWN THEO NGÀY (" + series.size() + " ngày)");
            Row h2 = sh.createRow(r++);
            h2.setHeightInPoints(ExcelStyleHelper.HEADER_ROW_HEIGHT);
            for (int i = 0; i < SERIES_HEADERS.length; i++) {
                cell(h2, i, SERIES_HEADERS[i], i == 0 ? st.getHeaderCenterStyle() : st.getHeaderRightStyle());
            }

            for (int i = 0; i < series.size(); i++) {
                ProgressPointDto p = series.get(i);
                boolean z = i % 2 == 1;
                Row row = sh.createRow(r++);
                row.setHeightInPoints(ExcelStyleHelper.DATA_ROW_HEIGHT);
                String dateCol = (p.getDate() != null && !p.getDate().isBlank()) ? p.getDate() : (p.getDay() != null ? p.getDay() : "");
                cell(row, 0, dateCol, st.getDataCenterStyle(z));
                num(row, 1, p.getRemaining(), st.getDataIntegerStyle(z));
                num(row, 2, p.getCompleted(), st.getDataIntegerStyle(z));
                num(row, 3, p.getIdeal(), st.getDataIntegerStyle(z));
            }

            ExcelStyleHelper.formatColumns(sh, new int[]{28, 22, 20, 26}, 50);
            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new RuntimeException("Không thể tạo file Excel báo cáo tiến độ: " + e.getMessage(), e);
        }
    }

    private static int section(Sheet sh, ExcelStyleHelper st, int r, String text) {
        Row row = sh.createRow(r);
        row.setHeightInPoints(ExcelStyleHelper.SECTION_ROW_HEIGHT);
        cell(row, 0, text, st.getSectionHeaderStyle());
        return r + 1;
    }

    private static void cell(Row row, int col, String value, CellStyle style) {
        Cell c = row.createCell(col);
        c.setCellValue(ExportServiceImpl.sanitizeForSpreadsheet(value == null ? "" : value));
        c.setCellStyle(style);
    }

    private static void num(Row row, int col, double value, CellStyle style) {
        Cell c = row.createCell(col);
        c.setCellValue(value);
        c.setCellStyle(style);
    }
}

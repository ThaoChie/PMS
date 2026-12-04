package com.pms.backend.service;

import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dto.ProgressPointDto;
import com.pms.backend.dto.ProgressReportResponse;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.hibernateDao.ProgressReportHibernateDao;
import com.pms.backend.model.Project;
import com.pms.backend.service.impl.ProgressReportExportService;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class ProgressReportExportServiceTest {

    @Mock
    private ProgressReportHibernateDao progressReportDao;

    @Mock
    private ProjectRepository projectRepository;

    @InjectMocks
    private ProgressReportExportService exportService;

    @Test
    public void testExportCsv_IssuesMetric_ContainsSummaryAndDailySeries() {
        LocalDate from = LocalDate.of(2026, 11, 27);
        LocalDate to = LocalDate.of(2026, 12, 4);

        Project project = new Project();
        project.setId(1L);
        project.setName("DeBug");
        project.setProjectKey("BUG");

        ProgressPointDto p1 = new ProgressPointDto("27/11", 7, 0, 7);
        p1.setDate("2026-11-27");
        ProgressPointDto p2 = new ProgressPointDto("04/12", 3, 4, 0);
        p2.setDate("2026-12-04");

        ProgressReportResponse report = new ProgressReportResponse(
                1L, from, to, "issues", true, 7, 3, 4, true, List.of(p1, p2)
        );

        when(progressReportDao.generateProgressReport(1L, from, to, "issues")).thenReturn(report);
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        byte[] bytes = exportService.export(1L, from, to, "issues", "csv");
        String csv = new String(bytes, StandardCharsets.UTF_8);

        assertTrue(csv.startsWith("\uFEFF"));
        assertTrue(csv.contains("BÁO CÁO TIẾN ĐỘ DỰ ÁN (BURN-DOWN)"));
        assertTrue(csv.contains("DeBug (BUG)"));
        assertTrue(csv.contains("Số công việc (issues)"));
        assertTrue(csv.contains("Tổng phạm vi (công việc)"));
        assertTrue(csv.contains("57%"));
        assertTrue(csv.contains("2026-11-27"));
        assertTrue(csv.contains("2026-12-04"));
    }

    @Test
    public void testExportXlsx_HoursMetric_BuildsValidWorkbook() throws Exception {
        LocalDate from = LocalDate.of(2026, 11, 27);
        LocalDate to = LocalDate.of(2026, 12, 4);

        ProgressPointDto p1 = new ProgressPointDto("04/12", 10, 6, 0);
        p1.setDate("2026-12-04");

        ProgressReportResponse report = new ProgressReportResponse(
                1L, from, to, "hours", true, 16, 10, 6, true, List.of(p1)
        );

        when(progressReportDao.generateProgressReport(1L, from, to, "hours")).thenReturn(report);
        when(projectRepository.findById(1L)).thenReturn(Optional.empty());

        byte[] bytes = exportService.export(1L, from, to, "hours", "xlsx");
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheet("Báo cáo tiến độ");
            assertNotNull(sheet);
            assertEquals("BÁO CÁO TIẾN ĐỘ DỰ ÁN (BURN-DOWN)", sheet.getRow(0).getCell(0).getStringCellValue());
        }
    }

    @Test
    public void testExport_InvalidFormatOrMetric_ThrowsValidationError() {
        BusinessException badFormat = assertThrows(BusinessException.class, () ->
                exportService.export(1L, null, null, "issues", "pdf"));
        assertEquals(ErrorCode.VALIDATION_ERROR, badFormat.getErrorCode());

        BusinessException badMetric = assertThrows(BusinessException.class, () ->
                exportService.export(1L, null, null, "points", "xlsx"));
        assertEquals(ErrorCode.VALIDATION_ERROR, badMetric.getErrorCode());
    }
}

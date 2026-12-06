package com.pms.backend.controller;

import com.pms.backend.dto.*;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.BugReportExportService;
import com.pms.backend.service.impl.ProgressReportExportService;
import com.pms.backend.service.interfaces.IReportService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReportControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allReportAndExportEndpointsWork() {
        IReportService reportService = mock(IReportService.class);
        IUserService userService = mock(IUserService.class);
        BugReportExportService bugExport = mock(BugReportExportService.class);
        ProgressReportExportService progressExport = mock(ProgressReportExportService.class);

        ReportController controller = new ReportController(reportService, userService, bugExport, progressExport);

        ReportResponse rr = new ReportResponse();
        when(reportService.generateProjectReport(1L)).thenReturn(rr);
        assertSame(rr, controller.getProjectReport(1L).getData());

        LocalDate from = LocalDate.of(2026, 1, 1);
        LocalDate to = LocalDate.of(2026, 1, 31);
        ProgressReportResponse pr = new ProgressReportResponse();
        when(reportService.getProgressReport(1L, from, to, "issues")).thenReturn(pr);
        assertSame(pr, controller.getProgressReport(1L, from, to, "issues").getData());

        when(progressExport.export(1L, from, to, "issues", "xlsx")).thenReturn(new byte[]{1, 2});
        assertEquals(HttpStatus.OK, controller.exportProgressReport(1L, from, to, "issues", "xlsx").getStatusCode());
        when(progressExport.export(1L, from, to, "issues", "csv")).thenReturn(new byte[]{3});
        assertEquals(HttpStatus.OK, controller.exportProgressReport(1L, from, to, "issues", "csv").getStatusCode());

        ProductivityFilterRequest filter = new ProductivityFilterRequest();
        ProductivityReportResponse prodResp = new ProductivityReportResponse();
        when(reportService.getProductivityReport(1L, filter)).thenReturn(prodResp);
        assertSame(prodResp, controller.getProductivityReport(1L, filter).getData());

        MemberDetailProductivityResponse memberResp = new MemberDetailProductivityResponse();
        when(reportService.getMemberProductivityDetail(1L, 2L, filter)).thenReturn(memberResp);
        assertSame(memberResp, controller.getMemberProductivityDetail(1L, 2L, filter).getData());

        User user = new User();
        user.setId(9L);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("pm@test.com", "N/A"));
        when(userService.getUserByEmail("pm@test.com")).thenReturn(user);
        when(reportService.exportProductivityReport(1L, filter, user, "csv")).thenReturn(new byte[]{4});
        assertEquals(HttpStatus.OK, controller.exportProductivityReport(1L, filter, "csv").getStatusCode());
        when(reportService.exportProductivityReport(1L, filter, user, "xlsx")).thenReturn(new byte[]{5});
        assertEquals(HttpStatus.OK, controller.exportProductivityReport(1L, filter, "xlsx").getStatusCode());

        BugReportResponse bugResp = new BugReportResponse();
        when(reportService.getBugReport(1L, from, to)).thenReturn(bugResp);
        assertSame(bugResp, controller.getBugReport(1L, from, to).getData());

        when(bugExport.export(1L, from, to, "xlsx")).thenReturn(new byte[]{6});
        assertEquals(HttpStatus.OK, controller.exportBugReport(1L, from, to, "xlsx").getStatusCode());
        when(bugExport.export(1L, from, to, "csv")).thenReturn(new byte[]{7});
        assertEquals(HttpStatus.OK, controller.exportBugReport(1L, from, to, "csv").getStatusCode());

        // Null export services throw BusinessException
        ReportController minimalController = new ReportController(reportService);
        BusinessException ex1 = assertThrows(BusinessException.class,
                () -> minimalController.exportProgressReport(1L, from, to, "issues", "xlsx"));
        assertEquals(ErrorCode.INTERNAL_SERVER_ERROR, ex1.getErrorCode());

        BusinessException ex2 = assertThrows(BusinessException.class,
                () -> minimalController.exportBugReport(1L, from, to, "xlsx"));
        assertEquals(ErrorCode.INTERNAL_SERVER_ERROR, ex2.getErrorCode());
    }
}

package com.pms.backend.controller;

import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.RecentViewRepository;
import com.pms.backend.dto.IssueSearchRequest;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.hibernateDao.IssueSearchDao;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.IExportService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class SearchControllerTest {

    @AfterEach
    void cleanupContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void exportIssues_ThrowsForbiddenWhenUserLacksAccessToRequestedProject() {
        IssueSearchDao dao = mock(IssueSearchDao.class);
        IExportService exportService = mock(IExportService.class);
        ProjectMemberRepository memberRepo = mock(ProjectMemberRepository.class);
        RecentViewRepository recentRepo = mock(RecentViewRepository.class);
        IUserService userService = mock(IUserService.class);

        User user = new User();
        user.setId(10L);
        user.setEmail("member@example.com");

        Project allowedProject = new Project();
        allowedProject.setId(1L);
        ProjectMember pm = new ProjectMember();
        pm.setProject(allowedProject);

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("member@example.com", "N/A"));
        when(userService.getUserByEmail("member@example.com")).thenReturn(user);
        when(memberRepo.findByUserId(10L)).thenReturn(List.of(pm));

        SearchController controller = new SearchController(dao, exportService, memberRepo, recentRepo, userService);

        IssueSearchRequest req = new IssueSearchRequest();
        req.setProjectIds(List.of(99L));

        BusinessException csvEx = assertThrows(BusinessException.class, () -> controller.exportIssues(req, "csv"));
        assertEquals(ErrorCode.FORBIDDEN, csvEx.getErrorCode());

        BusinessException xlsxEx = assertThrows(BusinessException.class, () -> controller.exportIssues(req, "xlsx"));
        assertEquals(ErrorCode.FORBIDDEN, xlsxEx.getErrorCode());

        verifyNoInteractions(exportService);
    }

    @Test
    void searchIssues_ThrowsValidationErrorWhenUpdatedFromDateAfterUpdatedToDate() {
        IssueSearchDao dao = mock(IssueSearchDao.class);
        IExportService exportService = mock(IExportService.class);
        ProjectMemberRepository memberRepo = mock(ProjectMemberRepository.class);
        RecentViewRepository recentRepo = mock(RecentViewRepository.class);
        IUserService userService = mock(IUserService.class);

        SearchController controller = new SearchController(dao, exportService, memberRepo, recentRepo, userService);

        IssueSearchRequest req = new IssueSearchRequest();
        req.setUpdatedFromDate(java.time.LocalDate.of(2026, 12, 10));
        req.setUpdatedToDate(java.time.LocalDate.of(2026, 12, 5));

        BusinessException ex = assertThrows(BusinessException.class, () -> controller.searchIssues(req, 0, 20));
        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
        verifyNoInteractions(dao);
    }

    @Test
    void getAvailableLabels_DelegatesScopedProjectsToDao() {
        IssueSearchDao dao = mock(IssueSearchDao.class);
        IExportService exportService = mock(IExportService.class);
        ProjectMemberRepository memberRepo = mock(ProjectMemberRepository.class);
        RecentViewRepository recentRepo = mock(RecentViewRepository.class);
        IUserService userService = mock(IUserService.class);

        User user = new User();
        user.setId(10L);
        user.setEmail("member@example.com");

        Project p1 = new Project();
        p1.setId(1L);
        ProjectMember pm = new ProjectMember();
        pm.setProject(p1);

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("member@example.com", "N/A"));
        when(userService.getUserByEmail("member@example.com")).thenReturn(user);
        when(memberRepo.findByUserId(10L)).thenReturn(List.of(pm));
        when(dao.findAvailableLabels(List.of(1L), List.of(1L))).thenReturn(List.of("backend", "urgent"));

        SearchController controller = new SearchController(dao, exportService, memberRepo, recentRepo, userService);
        var res = controller.getAvailableLabels(List.of(1L));

        assertEquals(List.of("backend", "urgent"), res.getData());
        verify(dao).findAvailableLabels(List.of(1L), List.of(1L));
    }
}

package com.pms.backend.service;

import com.pms.backend.dao.AuditLogRepository;
import com.pms.backend.dao.IssueRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.DashboardResponse;
import com.pms.backend.model.AuditLog;
import com.pms.backend.model.Issue;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.DashboardServiceImpl;
import com.pms.backend.service.interfaces.ISavedFilterService;
import com.pms.backend.service.interfaces.IWatcherService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DashboardServiceImplTest {

    @Mock
    private IssueRepository issueRepository;
    @Mock
    private ProjectMemberRepository projectMemberRepository;
    @Mock
    private AuditLogRepository auditLogRepository;
    @Mock
    private IWatcherService watcherService;
    @Mock
    private ISavedFilterService savedFilterService;
    @Mock
    private UserRepository userRepository;

    @Test
    void getDashboard_formatsUserFriendlyVietnameseIssueActivitiesWithRealIssueKeyAndActorName() {
        DashboardServiceImpl service = new DashboardServiceImpl(
                issueRepository,
                projectMemberRepository,
                auditLogRepository,
                watcherService,
                savedFilterService,
                userRepository
        );

        User currentUser = new User();
        currentUser.setId(10L);
        currentUser.setEmail("member@example.com");
        currentUser.setFullName("Trần Minh");

        User actor = new User();
        actor.setId(20L);
        actor.setEmail("thao@example.com");
        actor.setFullName("Nguyễn Phương Thảo");

        Project project = new Project();
        project.setId(5L);
        project.setProjectKey("DEMO");
        project.setName("Demo Project");

        ProjectMember pm = new ProjectMember();
        pm.setProject(project);
        pm.setUser(currentUser);

        Issue demo1 = new Issue();
        demo1.setId(101L);
        demo1.setIssueKey("DEMO-1");
        demo1.setSummary("Sửa lỗi đăng nhập");
        demo1.setProject(project);

        AuditLog statusLog = new AuditLog();
        statusLog.setId(1L);
        statusLog.setAction("CHANGE_STATUS");
        statusLog.setEntityType("ISSUE");
        statusLog.setEntityId(101L);
        statusLog.setProjectId(5L);
        statusLog.setUserEmail("thao@example.com");
        statusLog.setBeforeState("To Do");
        statusLog.setAfterState("In Progress");
        statusLog.setCreatedAt(LocalDateTime.of(2026, 12, 1, 10, 0));

        AuditLog commentLog = new AuditLog();
        commentLog.setId(2L);
        commentLog.setAction("ADD_COMMENT");
        commentLog.setEntityType("ISSUE");
        commentLog.setEntityId(101L);
        commentLog.setProjectId(5L);
        commentLog.setUserEmail("thao@example.com");
        commentLog.setBeforeState("DEMO-1");
        commentLog.setAfterState("Thêm bình luận trên DEMO-1");
        commentLog.setCreatedAt(LocalDateTime.of(2026, 12, 1, 9, 55));

        when(projectMemberRepository.findByUserId(10L)).thenReturn(List.of(pm));
        when(issueRepository.findTopAssignedIssues(eq(10L), eq(List.of(5L)), any(), any()))
                .thenReturn(Collections.emptyList());
        when(watcherService.getWatchedIssues(currentUser)).thenReturn(Collections.emptyList());
        when(savedFilterService.getAccessibleFilters(currentUser)).thenReturn(Collections.emptyList());
        when(auditLogRepository.findRecentIssueActivitiesForUser(List.of(5L), 10L, PageRequest.of(0, 20)))
                .thenReturn(List.of(statusLog, commentLog));
        when(issueRepository.findAllById(Set.of(101L))).thenReturn(List.of(demo1));
        when(userRepository.findByLowerEmailIn(Set.of("thao@example.com"))).thenReturn(List.of(actor));

        DashboardResponse response = service.getDashboard(currentUser);

        verify(auditLogRepository).findRecentIssueActivitiesForUser(List.of(5L), 10L, PageRequest.of(0, 20));
        verify(auditLogRepository, never()).findRecentActivitiesForProjects(any(), any());

        assertEquals(2, response.getRecentActivities().size());

        DashboardResponse.DashboardActivityDto first = response.getRecentActivities().get(0);
        assertEquals("Nguyễn Phương Thảo", first.getActor());
        assertEquals("DEMO-1", first.getIssueKey());
        assertEquals("Sửa lỗi đăng nhập", first.getIssueSummary());
        assertEquals("đã chuyển DEMO-1 từ To Do sang In Progress", first.getAction());

        DashboardResponse.DashboardActivityDto second = response.getRecentActivities().get(1);
        assertEquals("Nguyễn Phương Thảo", second.getActor());
        assertEquals("DEMO-1", second.getIssueKey());
        assertEquals("đã bình luận trên DEMO-1", second.getAction());
    }

    @Test
    void getDashboard_withSelectedProjectId_scopesAssignedWatchingAndActivitiesToThatProjectOnly() {
        DashboardServiceImpl service = new DashboardServiceImpl(
                issueRepository,
                projectMemberRepository,
                auditLogRepository,
                watcherService,
                savedFilterService,
                userRepository
        );

        User currentUser = new User();
        currentUser.setId(10L);
        currentUser.setEmail("member@example.com");
        currentUser.setFullName("Trần Minh");

        Project projectA = new Project();
        projectA.setId(1L);
        projectA.setProjectKey("DEMO4");
        projectA.setName("DEMO4");

        Project projectB = new Project();
        projectB.setId(2L);
        projectB.setProjectKey("HELLO");
        projectB.setName("hello");

        ProjectMember pmA = new ProjectMember();
        pmA.setProject(projectA);
        pmA.setUser(currentUser);

        ProjectMember pmB = new ProjectMember();
        pmB.setProject(projectB);
        pmB.setUser(currentUser);

        Issue watchedInA = new Issue();
        watchedInA.setId(100L);
        watchedInA.setIssueKey("DEMO4-4");
        watchedInA.setSummary("Task in A");
        watchedInA.setProject(projectA);
        watchedInA.setReporter(currentUser);

        when(projectMemberRepository.findByUserId(10L)).thenReturn(List.of(pmA, pmB));
        when(issueRepository.findTopAssignedIssues(eq(10L), eq(List.of(2L)), any(), any()))
                .thenReturn(Collections.emptyList());
        when(watcherService.getWatchedIssues(currentUser)).thenReturn(List.of(watchedInA));
        when(auditLogRepository.findRecentIssueActivitiesForUser(List.of(2L), 10L, PageRequest.of(0, 20)))
                .thenReturn(Collections.emptyList());
        when(savedFilterService.getAccessibleFilters(currentUser)).thenReturn(Collections.emptyList());

        DashboardResponse response = service.getDashboard(currentUser, 2L);

        verify(issueRepository).findTopAssignedIssues(eq(10L), eq(List.of(2L)), any(), any());
        verify(auditLogRepository).findRecentIssueActivitiesForUser(List.of(2L), 10L, PageRequest.of(0, 20));
        assertTrue(response.getAssignedIssues().isEmpty());
        assertTrue(response.getWatchingIssues().isEmpty());
        assertTrue(response.getRecentActivities().isEmpty());
    }
}

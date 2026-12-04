package com.pms.backend.service;

import com.pms.backend.service.impl.*;
import com.pms.backend.service.interfaces.*;

import com.pms.backend.dao.InvitationRepository;
import com.pms.backend.dao.IssueRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.CreateProjectRequest;
import com.pms.backend.dto.ProjectResponse;
import com.pms.backend.enu.InvitationStatus;
import com.pms.backend.enu.ProjectStatus;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ForbiddenException;
import com.pms.backend.hibernateDao.ProjectListHibernateDao;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.Project;
import com.pms.backend.model.User;
import com.pms.backend.security.ProjectSecurity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ProjectServiceTest {

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private ProjectMemberRepository projectMemberRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private IssueRepository issueRepository;

    @Mock
    private InvitationRepository invitationRepository;

    @Mock
    private ProjectListHibernateDao projectListHibernateDao;

    @Mock
    private IDefaultWorkflowSeeder defaultWorkflowSeeder;

    @Mock
    private IInvitationService invitationService;

    @Mock
    private IAuditService auditService;

    @Mock
    private ProjectSecurity projectSecurity;

    @InjectMocks
    private ProjectServiceImpl projectService;

    private User pmUser;
    private User memberUser;

    @BeforeEach
    public void setup() {
        pmUser = new User();
        pmUser.setId(1L);
        pmUser.setEmail("pm@epms.com");

        memberUser = new User();
        memberUser.setId(2L);
        memberUser.setEmail("member@epms.com");
    }

    @Test
    public void testCreateProject_Success() {
        CreateProjectRequest request = new CreateProjectRequest();
        request.setName("New Project");
        request.setProjectKey("NPJ");
        request.setDescription("Test description");

        when(projectRepository.existsByProjectKeyIgnoreCase("NPJ")).thenReturn(false);
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> {
            Project p = invocation.getArgument(0);
            p.setId(10L);
            return p;
        });

        ProjectResponse response = projectService.createProject(request, pmUser);

        assertNotNull(response);
        assertEquals("NPJ", response.getProjectKey());
        assertEquals("New Project", response.getName());
        verify(defaultWorkflowSeeder, times(1)).seedDefaultWorkflow(any(Project.class));
        verify(projectMemberRepository, times(1)).save(any());
        verify(auditService, times(1)).log(eq("CREATE_PROJECT"), eq("PROJECT"), anyLong(), anyLong(), any(), any());
    }

    @Test
    public void testCreateProject_DuplicateKey_ThrowsConflict() {
        CreateProjectRequest request = new CreateProjectRequest();
        request.setName("Duplicate Project");
        request.setProjectKey("DUP");

        when(projectRepository.existsByProjectKeyIgnoreCase("DUP")).thenReturn(true);

        assertThrows(BusinessException.class, () -> {
            projectService.createProject(request, pmUser);
        });

        verify(projectRepository, never()).save(any());
    }

    @Test
    public void testCreateProject_AnyUserCanCreate_Success() {
        CreateProjectRequest request = new CreateProjectRequest();
        request.setName("Member Project");
        request.setProjectKey("MPR");

        when(projectRepository.existsByProjectKeyIgnoreCase("MPR")).thenReturn(false);
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> {
            Project p = invocation.getArgument(0);
            p.setId(20L);
            return p;
        });

        ProjectResponse response = projectService.createProject(request, memberUser);
        assertNotNull(response);
        assertEquals("PM", response.getMyRole());
        verify(projectRepository, times(1)).save(any());
    }

    @Test
    public void testCreateProject_WithInitialEmails_InvitesNonExistingUsersAndRejectsSelf() {
        CreateProjectRequest request = new CreateProjectRequest();
        request.setName("Project With Invites");
        request.setProjectKey("PWI");
        request.setInitialEmails(List.of("pm@epms.com", "external@epms.com"));

        when(projectRepository.existsByProjectKeyIgnoreCase("PWI")).thenReturn(false);
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> {
            Project p = invocation.getArgument(0);
            p.setId(30L);
            return p;
        });
        when(userRepository.findByEmailIgnoreCase("external@epms.com")).thenReturn(java.util.Optional.empty());

        ProjectResponse response = projectService.createProject(request, pmUser);

        assertNotNull(response);
        assertNotNull(response.getInviteResults());
        assertEquals("MEMBER_ALREADY_EXISTS", response.getInviteResults().get("pm@epms.com"));
        assertEquals("SUCCESS", response.getInviteResults().get("external@epms.com"));
        // InvitationService.createInvitation should be called for external unregistered email
        verify(invitationService, times(1)).createInvitation(eq(30L), any(), eq(pmUser));
    }

    @Test
    public void testSuggestProjectKey_Unique() {
        when(projectRepository.existsByProjectKeyIgnoreCase("TEST")).thenReturn(false);
        String suggested = projectService.suggestProjectKey("Test");
        assertEquals("TEST", suggested);
    }

    @Test
    public void testSuggestProjectKey_Duplicate_AppendsNumber() {
        when(projectRepository.existsByProjectKeyIgnoreCase("TEST")).thenReturn(true);
        when(projectRepository.existsByProjectKeyIgnoreCase("TEST1")).thenReturn(false);

        String suggested = projectService.suggestProjectKey("Test");
        assertEquals("TEST1", suggested);
    }

    @Test
    public void testSuggestProjectKey_VietnameseName_Acronym() {
        when(projectRepository.existsByProjectKeyIgnoreCase("QLDA")).thenReturn(false);
        String suggested = projectService.suggestProjectKey("Quản lý dự án");
        assertEquals("QLDA", suggested);
    }

    @Test
    public void testCloseProject_CancelsPendingInvitations() {
        Project project = new Project();
        project.setId(50L);
        project.setName("Test Đóng Dự Án");
        project.setProjectKey("TDA");
        project.setStatus(ProjectStatus.ACTIVE);

        Invitation pending1 = new Invitation();
        pending1.setId(1L);
        pending1.setProject(project);
        pending1.setStatus(InvitationStatus.PENDING);

        Invitation pending2 = new Invitation();
        pending2.setId(2L);
        pending2.setProject(project);
        pending2.setStatus(InvitationStatus.PENDING);

        when(projectRepository.findById(50L)).thenReturn(java.util.Optional.of(project));
        when(projectRepository.save(any(Project.class))).thenAnswer(inv -> inv.getArgument(0));
        when(invitationRepository.findByProjectIdAndStatus(50L, InvitationStatus.PENDING))
                .thenReturn(List.of(pending1, pending2));

        ProjectResponse res = projectService.closeProject(50L);

        assertEquals(ProjectStatus.CLOSED, project.getStatus());
        assertEquals("CLOSED", res.getStatus());
        assertEquals(InvitationStatus.CANCELLED, pending1.getStatus());
        assertEquals(InvitationStatus.CANCELLED, pending2.getStatus());
        verify(invitationRepository, times(1)).saveAll(List.of(pending1, pending2));
    }
}

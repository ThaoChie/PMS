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

    @Test
    void testGetProjectsGetByIdUpdateAndPermissions() {
        User creator = new User();
        creator.setId(10L);
        creator.setEmail("pm@test.com");

        Project p = new Project();
        p.setId(50L);
        p.setName("Alpha");
        p.setProjectKey("ALP");
        p.setCreatedBy(creator);
        p.setStatus(ProjectStatus.ACTIVE);

        com.pms.backend.model.ProjectMember pmMembership = new com.pms.backend.model.ProjectMember();
        pmMembership.setProject(p);
        pmMembership.setUser(creator);
        pmMembership.setRole(com.pms.backend.enu.ProjectRole.PM);

        ProjectResponse pr = ProjectResponse.from(p);
        com.pms.backend.wrapper.PageWrapper<ProjectResponse> page = com.pms.backend.wrapper.PageWrapper.of(List.of(pr), 0, 10, 1);
        when(projectListHibernateDao.findProjects(10L, "alp", "name,asc", 0, 10)).thenReturn(page);
        when(projectMemberRepository.findByUserId(10L)).thenReturn(List.of(pmMembership));
        when(projectRepository.findAllById(List.of(50L))).thenReturn(List.of(p));
        when(projectMemberRepository.countMembersByProjectIds(List.of(50L))).thenReturn(List.<Object[]>of(new Object[]{50L, 1L}));
        when(projectMemberRepository.findMembersByProjectIds(List.of(50L))).thenReturn(List.of());
        when(issueRepository.countOpenIssuesByProjectIds(List.of(50L))).thenReturn(List.<Object[]>of(new Object[]{50L, 3L}));

        var listRes = projectService.getProjects(10L, "alp", "name,asc", 0, 10);
        assertEquals(1, listRes.getContent().size());
        assertEquals("PM", listRes.getContent().get(0).getMyRole());
        assertEquals(3, listRes.getContent().get(0).getOpenIssuesCount());

        com.pms.backend.security.AuthUserPrincipal principal = new com.pms.backend.security.AuthUserPrincipal(
                10L, "pm@test.com", "pw", true, List.of());
        when(projectSecurity.getCurrentUser()).thenReturn(principal);
        when(projectRepository.findById(50L)).thenReturn(java.util.Optional.of(p));
        when(projectMemberRepository.findByProjectIdAndUserId(50L, 10L)).thenReturn(java.util.Optional.of(pmMembership));
        when(projectMemberRepository.countByProjectId(50L)).thenReturn(1L);
        when(projectMemberRepository.findByProjectId(50L)).thenReturn(List.of());
        when(issueRepository.countByProjectIdAndDeletedAtIsNull(50L)).thenReturn(2L);

        ProjectResponse byId = projectService.getProjectById(50L);
        assertEquals("PM", byId.getMyRole());
        assertEquals(2, byId.getOpenIssuesCount());

        com.pms.backend.dto.UpdateProjectRequest updateReq = new com.pms.backend.dto.UpdateProjectRequest();
        updateReq.setName("  Alpha Updated ");
        updateReq.setDescription(" Desc ");
        updateReq.setColor(" #fff ");
        updateReq.setIcon(" star ");
        when(projectRepository.save(any(Project.class))).thenAnswer(inv -> inv.getArgument(0));
        ProjectResponse updated = projectService.updateProject(50L, updateReq);
        assertEquals("Alpha Updated", updated.getName());

        updateReq.setName("   ");
        assertThrows(com.pms.backend.exception.ValidationException.class,
                () -> projectService.updateProject(50L, updateReq));

        com.pms.backend.dto.ProjectPermissionsRequest permReq = new com.pms.backend.dto.ProjectPermissionsRequest();
        permReq.setAllowMemberDeleteIssue(true);
        permReq.setAllowMemberDeleteSubtask(true);
        permReq.setAllowMemberConvertSubtask(true);
        permReq.setAllowMemberManageCustomFields(true);
        ProjectResponse permRes = projectService.updateProjectPermissions(50L, permReq);
        assertEquals(Boolean.TRUE, permRes.getAllowMemberDeleteIssue());

        // suggestProjectKey & isProjectKeyAvailable
        assertEquals("PRJ", projectService.suggestProjectKey("   "));
        when(projectRepository.existsByProjectKeyIgnoreCase("AB")).thenReturn(true);
        when(projectRepository.existsByProjectKeyIgnoreCase("AB1")).thenReturn(false);
        assertEquals("AB1", projectService.suggestProjectKey("Alpha Beta"));
        assertFalse(projectService.isProjectKeyAvailable("  "));
        when(projectRepository.existsByProjectKeyIgnoreCase("NEWKEY")).thenReturn(false);
        assertTrue(projectService.isProjectKeyAvailable(" NEWKEY "));

        // backward-compat createProject(Project, String)
        Project legacyProj = new Project();
        legacyProj.setName("Legacy Project");
        legacyProj.setProjectKey("LEG");
        User pmUser = new User();
        pmUser.setId(10L);
        pmUser.setEmail("pm@test.com");
        when(userRepository.findByEmail("pm@test.com")).thenReturn(java.util.Optional.of(pmUser));
        when(projectRepository.existsByProjectKeyIgnoreCase("LEG")).thenReturn(false);
        when(projectRepository.findByProjectKeyIgnoreCase("LEG")).thenReturn(java.util.Optional.of(legacyProj));
        assertEquals("LEG", projectService.createProject(legacyProj, "pm@test.com").getProjectKey());
    }
}

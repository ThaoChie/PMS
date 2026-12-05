package com.pms.backend.service;

import com.pms.backend.service.impl.*;
import com.pms.backend.service.interfaces.*;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.*;
import com.pms.backend.dto.CreateIssueRequest;
import com.pms.backend.dto.ShareIssueRequest;
import com.pms.backend.dto.ShareIssueResponse;
import com.pms.backend.dto.UpdateIssueRequest;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.enu.ProjectStatus;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.exception.ValidationException;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueAttachment;
import com.pms.backend.model.IssueLink;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import org.springframework.mock.web.MockMultipartFile;
import com.pms.backend.model.User;
import com.pms.backend.model.WorkflowStatus;
import com.pms.backend.security.ProjectSecurity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class IssueServiceTest {

    @Mock private IssueRepository issueRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private UserRepository userRepository;
    @Mock private ProjectMemberRepository memberRepository;
    @Mock private WorkflowStatusRepository statusRepository;
    @Mock private LabelRepository labelRepository;
    @Mock private IssueLinkRepository linkRepository;
    @Mock private IssueAttachmentRepository attachmentRepository;
    @Mock private IssueStatusHistoryRepository historyRepository;
    @Mock private IIssueKeyGenerator keyGenerator;
    @Mock private IWorkflowService workflowService;
    @Mock private ProjectSecurity projectSecurity;
    @Mock private INotificationService notificationService;
    @Mock private IAuditService auditService;
    @Mock private IFileStorageService fileStorageService;
    @Mock private InvitationRepository invitationRepository;
    @Mock private NotificationRepository notificationRepository;
    @Mock private IMailService mailService;
    @Mock private AppProperties appProperties;

    @InjectMocks
    private IssueServiceImpl issueService;

    private Project project;
    private User user;
    private WorkflowStatus todoStatus;

    @BeforeEach
    public void setup() {
        project = new Project();
        project.setId(1L);
        project.setProjectKey("TEST");
        project.setName("Test Project");
        project.setStatus(ProjectStatus.ACTIVE);

        user = new User();
        user.setId(10L);
        user.setEmail("user@example.com");
        user.setFullName("Test User");

        todoStatus = new WorkflowStatus();
        todoStatus.setId(100L);
        todoStatus.setName("To Do");
        todoStatus.setInitial(true);
    }

    @Test
    public void testCreateIssue_RemainingExceedsOriginal_ThrowsEstimateInvalid() {
        CreateIssueRequest req = new CreateIssueRequest();
        req.setSummary("Invalid estimates issue");
        req.setType(IssueType.TASK);
        req.setOriginalEstimateMin(60);
        req.setRemainingEstimateMin(120);

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        BusinessException ex = assertThrows(BusinessException.class, () -> {
            issueService.createIssue(1L, req, user);
        });

        assertEquals(ErrorCode.ESTIMATE_INVALID, ex.getErrorCode());
        verify(issueRepository, never()).save(any(Issue.class));
    }

    @Test
    public void testCreateIssue_SubtaskNesting_ThrowsException() {
        CreateIssueRequest req = new CreateIssueRequest();
        req.setSummary("Subtask of subtask");
        req.setType(IssueType.SUB_TASK);
        req.setParentId(2L);

        Issue parentSubtask = new Issue();
        parentSubtask.setId(2L);
        parentSubtask.setType(IssueType.SUB_TASK);

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(issueRepository.findById(2L)).thenReturn(Optional.of(parentSubtask));

        BusinessException ex = assertThrows(BusinessException.class, () -> {
            issueService.createIssue(1L, req, user);
        });

        assertEquals(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, ex.getErrorCode());
    }

    @Test
    public void testCreateIssue_DueDateInPast_ThrowsException() {
        CreateIssueRequest req = new CreateIssueRequest();
        req.setSummary("Past due date");
        req.setType(IssueType.BUG);
        req.setDueDate(LocalDate.now().minusDays(1));

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        assertThrows(BusinessException.class, () -> {
            issueService.createIssue(1L, req, user);
        });
    }

    @Test
    public void testUpdateIssue_VersionMismatch_ThrowsConcurrentModification() {
        Issue existingIssue = new Issue();
        existingIssue.setId(5L);
        existingIssue.setIssueKey("TEST-5");
        existingIssue.setVersion(2);
        existingIssue.setProject(project);

        UpdateIssueRequest req = new UpdateIssueRequest();
        req.setSummary("Concurrent update");
        req.setVersion(1); // Stale version

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-5")).thenReturn(Optional.of(existingIssue));

        BusinessException ex = assertThrows(BusinessException.class, () -> {
            issueService.updateIssue("TEST-5", req, user);
        });

        assertEquals(ErrorCode.CONCURRENT_MODIFICATION, ex.getErrorCode());
    }

    @Test
    public void testSetEpic_SelfEpic_ThrowsEpicCycle() {
        Issue issue = new Issue();
        issue.setId(10L);
        issue.setIssueKey("TEST-10");
        issue.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-10")).thenReturn(Optional.of(issue));

        BusinessException ex = assertThrows(BusinessException.class, () -> {
            issueService.setEpic("TEST-10", "TEST-10", user);
        });

        assertEquals(ErrorCode.EPIC_LINK_CYCLE, ex.getErrorCode());
    }

    @Test
    public void testCreateSubtask_ParentIsSubtask_ThrowsException() {
        Issue parent = new Issue();
        parent.setId(20L);
        parent.setIssueKey("TEST-20");
        parent.setType(IssueType.SUB_TASK);
        parent.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-20")).thenReturn(Optional.of(parent));

        BusinessException ex = assertThrows(BusinessException.class, () ->
                issueService.createSubtask("TEST-20", "Child subtask", null, user));

        assertEquals(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, ex.getErrorCode());
    }

    @Test
    public void testConvertToSubtask_EpicWithChildren_ThrowsException() {
        Issue epic = new Issue();
        epic.setId(30L);
        epic.setIssueKey("TEST-30");
        epic.setType(IssueType.EPIC);
        epic.setProject(project);

        Issue parent = new Issue();
        parent.setId(31L);
        parent.setIssueKey("TEST-31");
        parent.setType(IssueType.TASK);
        parent.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-30")).thenReturn(Optional.of(epic));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-31")).thenReturn(Optional.of(parent));
        when(issueRepository.findByEpicIdAndDeletedAtIsNull(30L)).thenReturn(List.of(new Issue()));

        BusinessException ex = assertThrows(BusinessException.class, () ->
                issueService.convertToSubtask("TEST-30", "TEST-31", user));

        assertEquals(ErrorCode.UNPROCESSABLE_ENTITY, ex.getErrorCode());
    }

    @Test
    public void testConvertToSubtask_Success_UnlinksEpicAndLinks() {
        Issue epic = new Issue();
        epic.setId(40L);
        epic.setIssueKey("TEST-40");

        Issue story = new Issue();
        story.setId(41L);
        story.setIssueKey("TEST-41");
        story.setType(IssueType.TASK);
        story.setProject(project);
        story.setEpic(epic);

        Issue parent = new Issue();
        parent.setId(42L);
        parent.setIssueKey("TEST-42");
        parent.setType(IssueType.TASK);
        parent.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-41")).thenReturn(Optional.of(story));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-42")).thenReturn(Optional.of(parent));

        issueService.convertToSubtask("TEST-41", "TEST-42", user);

        assertEquals(IssueType.SUB_TASK, story.getType());
        assertEquals(parent, story.getParent());
        assertNull(story.getEpic());

        verify(linkRepository, times(1)).deleteBySourceIssueIdOrTargetIssueId(41L, 42L);
        verify(linkRepository, times(1)).deleteBySourceIssueIdOrTargetIssueId(42L, 41L);
        verify(issueRepository, times(1)).save(story);
    }

    @Test
    public void testCreateIssue_UsesFirstInitialStatusAndSavesCustomFields_Success() {
        ICustomFieldService mockCustomFieldService = mock(ICustomFieldService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "customFieldService", mockCustomFieldService);

        CreateIssueRequest req = new CreateIssueRequest();
        req.setSummary("Bug with custom fields");
        req.setType(IssueType.BUG);
        req.setPriority(Priority.MEDIUM);
        req.setDueDate(LocalDate.now().plusDays(1));
        req.setCustomFields(java.util.Map.of("env", "Prod"));

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(statusRepository.findFirstByProjectIdAndIsInitialTrueOrderByPositionAscIdAsc(1L))
                .thenReturn(Optional.of(todoStatus));
        when(keyGenerator.generateNextKey(1L, "TEST")).thenReturn("TEST-101");
        when(issueRepository.save(any(Issue.class))).thenAnswer(inv -> {
            Issue i = inv.getArgument(0);
            i.setId(99L);
            return i;
        });

        var res = issueService.createIssue(1L, req, user);

        assertNotNull(res);
        assertEquals("TEST-101", res.getIssueKey());
        assertEquals("To Do", res.getStatus());
        verify(statusRepository).findFirstByProjectIdAndIsInitialTrueOrderByPositionAscIdAsc(1L);
        verify(statusRepository, never()).findByProjectIdAndIsInitialTrue(anyLong());
        verify(mockCustomFieldService).validateAndSaveIssueCustomFields(any(Issue.class), eq(req.getCustomFields()), eq(true));
        verify(mockCustomFieldService).getIssueCustomFields(99L, 1L);
    }

    @Test
    public void testCreateSubtask_MissingAssigneeOrDueDate_ThrowsValidationException() {
        Issue parent = new Issue();
        parent.setId(21L);
        parent.setIssueKey("TEST-21");
        parent.setType(IssueType.TASK);
        parent.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-21")).thenReturn(Optional.of(parent));

        assertThrows(ValidationException.class, () ->
                issueService.createSubtask("TEST-21", "Child subtask", null, LocalDate.now().plusDays(1), user));

        assertThrows(ValidationException.class, () ->
                issueService.createSubtask("TEST-21", "Child subtask", 10L, null, user));

        verify(issueRepository, never()).save(any(Issue.class));
    }

    @Test
    public void testCreateSubtask_WithRequiredFields_PersistsAssigneeAndDueDate() {
        Issue parent = new Issue();
        parent.setId(22L);
        parent.setIssueKey("TEST-22");
        parent.setType(IssueType.TASK);
        parent.setProject(project);

        LocalDate dueDate = LocalDate.now().plusDays(3);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-22")).thenReturn(Optional.of(parent));
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userRepository.findById(10L)).thenReturn(Optional.of(user));
        when(memberRepository.existsByProjectIdAndUserId(1L, 10L)).thenReturn(true);
        when(statusRepository.findFirstByProjectIdAndIsInitialTrueOrderByPositionAscIdAsc(1L))
                .thenReturn(Optional.of(todoStatus));
        when(issueRepository.findById(22L)).thenReturn(Optional.of(parent));
        when(keyGenerator.generateNextKey(1L, "TEST")).thenReturn("TEST-23");
        when(issueRepository.save(any(Issue.class))).thenAnswer(inv -> {
            Issue i = inv.getArgument(0);
            i.setId(23L);
            return i;
        });

        var res = issueService.createSubtask("TEST-22", "Child subtask", 10L, dueDate, user);

        assertNotNull(res);
        assertEquals("TEST-23", res.getKey());
        assertEquals(dueDate, res.getDueDate());
        assertNotNull(res.getAssignee());
        assertEquals(10L, res.getAssignee().getId());
    }

    @Test
    public void testConvertToIssue_SubtaskToValidStandaloneTypes_Success() {
        Issue subtask = new Issue();
        subtask.setId(50L);
        subtask.setIssueKey("TEST-50");
        subtask.setType(IssueType.SUB_TASK);
        subtask.setProject(project);
        subtask.setParent(new Issue());

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-50")).thenReturn(Optional.of(subtask));

        issueService.convertToIssue("TEST-50", IssueType.STORY, user);

        assertEquals(IssueType.STORY, subtask.getType());
        assertNull(subtask.getParent());
        verify(issueRepository, times(1)).save(subtask);
    }

    @Test
    public void testShareIssue_DoesNotAutoAddMemberOrCreateInvitation_ReturnsWarnings() {
        Issue issue = new Issue();
        issue.setId(60L);
        issue.setIssueKey("TEST-60");
        issue.setSummary("Share security test");
        issue.setProject(project);

        User outsider = new User();
        outsider.setId(99L);
        outsider.setEmail("outsider@example.com");
        outsider.setFullName("Outsider User");

        ShareIssueRequest req = new ShareIssueRequest();
        req.setRecipients(List.of("outsider@example.com", "external@gmail.com"));
        req.setNote("Please check");

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-60")).thenReturn(Optional.of(issue));
        when(userRepository.findByEmailIgnoreCase("outsider@example.com")).thenReturn(Optional.of(outsider));
        when(userRepository.findByEmailIgnoreCase("external@gmail.com")).thenReturn(Optional.empty());
        when(memberRepository.existsByProjectIdAndUserId(1L, 99L)).thenReturn(false);

        ShareIssueResponse res = issueService.shareIssue("TEST-60", req, user);

        verify(projectSecurity).assertProjectWritable(project);
        verify(memberRepository, never()).save(any(ProjectMember.class));
        verify(invitationRepository, never()).save(any(Invitation.class));
        assertNotNull(res.getWarnings());
        assertEquals(2, res.getWarnings().size());
        assertTrue(res.getWarnings().get(0).contains("chưa thuộc dự án"));
        assertTrue(res.getWarnings().get(1).contains("chưa có tài khoản trong hệ thống"));
    }

    @Test
    public void testShareIssue_ClosedProject_ThrowsBusinessException() {
        Issue issue = new Issue();
        issue.setId(61L);
        issue.setIssueKey("TEST-61");
        issue.setSummary("Closed project share");
        issue.setProject(project);

        ShareIssueRequest req = new ShareIssueRequest();
        req.setRecipients(List.of("someone@example.com"));

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-61")).thenReturn(Optional.of(issue));
        doThrow(new BusinessException(ErrorCode.FORBIDDEN, "Dự án đã đóng"))
                .when(projectSecurity).assertProjectWritable(project);

        assertThrows(BusinessException.class, () -> issueService.shareIssue("TEST-61", req, user));
        verify(memberRepository, never()).save(any(ProjectMember.class));
        verify(invitationRepository, never()).save(any(Invitation.class));
    }

    @Test
    public void testUploadAttachment_RejectsDisallowedAndSpoofedFiles() {
        Issue issue = new Issue();
        issue.setId(70L);
        issue.setIssueKey("TEST-70");
        issue.setProject(project);

        AppProperties.Upload uploadConfig = new AppProperties.Upload();
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-70")).thenReturn(Optional.of(issue));
        when(appProperties.getUpload()).thenReturn(uploadConfig);

        MockMultipartFile htmlFile = new MockMultipartFile("file", "xss.html", "text/html", "<script>alert(1)</script>".getBytes());
        MockMultipartFile svgFile = new MockMultipartFile("file", "icon.svg", "image/svg+xml", "<svg onload='alert(1)'/>".getBytes());
        MockMultipartFile spoofedPng = new MockMultipartFile("file", "fake.png", "image/png", "plain text disguised as png".getBytes());

        BusinessException ex1 = assertThrows(BusinessException.class, () -> issueService.uploadAttachment("TEST-70", htmlFile, user));
        assertEquals(ErrorCode.FILE_TYPE_NOT_ALLOWED, ex1.getErrorCode());

        BusinessException ex2 = assertThrows(BusinessException.class, () -> issueService.uploadAttachment("TEST-70", svgFile, user));
        assertEquals(ErrorCode.FILE_TYPE_NOT_ALLOWED, ex2.getErrorCode());

        BusinessException ex3 = assertThrows(BusinessException.class, () -> issueService.uploadAttachment("TEST-70", spoofedPng, user));
        assertEquals(ErrorCode.FILE_TYPE_NOT_ALLOWED, ex3.getErrorCode());

        verify(fileStorageService, never()).uploadFile(any());
        verify(attachmentRepository, never()).save(any());
    }

    @Test
    public void testUploadAttachment_ValidPngMagicBytes_Succeeds() {
        Issue issue = new Issue();
        issue.setId(71L);
        issue.setIssueKey("TEST-71");
        issue.setProject(project);

        AppProperties.Upload uploadConfig = new AppProperties.Upload();
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-71")).thenReturn(Optional.of(issue));
        when(appProperties.getUpload()).thenReturn(uploadConfig);
        when(attachmentRepository.calculateTotalAttachmentSizeForIssue(71L)).thenReturn(0L);
        when(fileStorageService.uploadFile(any())).thenReturn("uuid-real.png");
        when(fileStorageService.getFileUrl("uuid-real.png")).thenReturn("/api/attachments/files/uuid-real.png");
        when(attachmentRepository.save(any(IssueAttachment.class))).thenAnswer(inv -> {
            IssueAttachment a = inv.getArgument(0);
            a.setId(100L);
            return a;
        });

        byte[] pngBytes = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00};
        MockMultipartFile realPng = new MockMultipartFile("file", "real.png", "application/octet-stream", pngBytes);

        var res = issueService.uploadAttachment("TEST-71", realPng, user);
        assertNotNull(res);
        assertEquals("image/png", res.getContentType());
        verify(fileStorageService, times(1)).uploadFile(realPng);
    }

    @Test
    public void testLinkAndRemoveLink_ClosedProject_ThrowsBusinessException() {
        Issue source = new Issue();
        source.setId(80L);
        source.setIssueKey("TEST-80");
        source.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-80")).thenReturn(Optional.of(source));
        doThrow(new BusinessException(ErrorCode.FORBIDDEN, "Dự án đã đóng"))
                .when(projectSecurity).assertProjectWritable(project);

        assertThrows(BusinessException.class, () -> issueService.linkIssue("TEST-80", "TEST-81", "relates to", user));
        assertThrows(BusinessException.class, () -> issueService.removeLink("TEST-80", 10L, user));

        verify(linkRepository, never()).save(any());
        verify(linkRepository, never()).delete(any());
    }

    @Test
    public void testRemoveLinkAndDeleteAttachment_MismatchedParentIssue_ThrowsNotFound() {
        Issue otherIssue = new Issue();
        otherIssue.setId(90L);
        otherIssue.setIssueKey("OTHER-1");
        otherIssue.setProject(project);

        Issue foreignIssue = new Issue();
        foreignIssue.setId(91L);
        foreignIssue.setIssueKey("PROJ1-1");
        foreignIssue.setProject(project);

        IssueLink foreignLink = new IssueLink(foreignIssue, new Issue(), com.pms.backend.enu.LinkType.RELATES_TO);
        foreignLink.setId(10L);

        IssueAttachment foreignAttachment = new IssueAttachment();
        foreignAttachment.setId(20L);
        foreignAttachment.setIssue(foreignIssue);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("OTHER-1")).thenReturn(Optional.of(otherIssue));
        when(linkRepository.findById(10L)).thenReturn(Optional.of(foreignLink));
        when(attachmentRepository.findById(20L)).thenReturn(Optional.of(foreignAttachment));

        assertThrows(ResourceNotFoundException.class, () -> issueService.removeLink("OTHER-1", 10L, user));
        assertThrows(ResourceNotFoundException.class, () -> issueService.deleteAttachment("OTHER-1", 20L, user));

        verify(linkRepository, never()).delete(any());
        verify(attachmentRepository, never()).delete(any());
        verify(fileStorageService, never()).deleteFile(any());
    }
}

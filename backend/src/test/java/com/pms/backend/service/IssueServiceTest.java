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
        req.setAssigneeId(1L);
        req.setDueDate(LocalDate.now().plusDays(1));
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
        req.setAssigneeId(1L);
        req.setDueDate(LocalDate.now().plusDays(1));
        req.setParentId(2L);

        Issue parentSubtask = new Issue();
        parentSubtask.setId(2L);
        parentSubtask.setType(IssueType.SUB_TASK);
        parentSubtask.setProject(project);

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(memberRepository.existsByProjectIdAndUserId(1L, user.getId())).thenReturn(true);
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
        req.setAssigneeId(1L);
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

        Issue otherIssue = new Issue();
        otherIssue.setId(99L);
        otherIssue.setIssueKey("TEST-99");
        otherIssue.setProject(project);

        com.pms.backend.model.IssueLink directLink = new com.pms.backend.model.IssueLink(story, parent, com.pms.backend.enu.LinkType.RELATES_TO);
        com.pms.backend.model.IssueLink unrelatedLink = new com.pms.backend.model.IssueLink(story, otherIssue, com.pms.backend.enu.LinkType.BLOCKS);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-41")).thenReturn(Optional.of(story));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-42")).thenReturn(Optional.of(parent));
        when(linkRepository.findAllLinksForIssue(41L)).thenReturn(List.of(directLink, unrelatedLink));

        issueService.convertToSubtask("TEST-41", "TEST-42", user);

        assertEquals(IssueType.SUB_TASK, story.getType());
        assertEquals(parent, story.getParent());
        assertNull(story.getEpic());

        verify(linkRepository, times(1)).delete(directLink);
        verify(linkRepository, never()).delete(unrelatedLink);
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
        req.setAssigneeId(1L);
        req.setDueDate(LocalDate.now().plusDays(1));
        req.setCustomFields(java.util.Map.of("env", "Prod"));

        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(memberRepository.existsByProjectIdAndUserId(1L, user.getId())).thenReturn(true);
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

    @Test
    public void testGetIssueDetail_Update_Delete_Assign_Link_And_History() {
        WorkflowStatus todo = new WorkflowStatus();
        todo.setId(1L);
        todo.setName("To Do");
        todo.setCategory(com.pms.backend.enu.StatusCategory.TODO);

        Issue issue = new Issue();
        issue.setId(500L);
        issue.setIssueKey("PROJ1-500");
        issue.setSummary("Initial");
        issue.setType(IssueType.TASK);
        issue.setPriority(Priority.MEDIUM);
        issue.setProject(project);
        issue.setStatus(todo);
        issue.setReporter(user);
        issue.setVersion(1);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("PROJ1-500")).thenReturn(Optional.of(issue));
        when(linkRepository.findAllLinksForIssue(500L)).thenReturn(java.util.Collections.emptyList());
        when(workflowService.getTransitionsForIssue("PROJ1-500", user)).thenReturn(java.util.Collections.emptyList());
        when(issueRepository.save(any(Issue.class))).thenAnswer(inv -> inv.getArgument(0));

        // 1. getIssueDetail
        var detail = issueService.getIssueDetail("PROJ1-500", user);
        assertEquals("PROJ1-500", detail.getIssueKey());

        // 2. updateIssue - version mismatch
        UpdateIssueRequest badVer = new UpdateIssueRequest();
        badVer.setVersion(99);
        assertThrows(com.pms.backend.exception.BusinessException.class,
                () -> issueService.updateIssue("PROJ1-500", badVer, user));

        // 2b. updateIssue - valid fields, estimates, assignee, dueDate, labels
        User dev = new User();
        dev.setId(200L);
        dev.setFullName("Dev");
        dev.setEmail("dev@test.com");
        when(userRepository.findById(200L)).thenReturn(Optional.of(dev));
        when(memberRepository.existsByProjectIdAndUserId(1L, 200L)).thenReturn(true);
        when(projectSecurity.isPmOrAdmin(1L)).thenReturn(true);

        UpdateIssueRequest upReq = new UpdateIssueRequest();
        upReq.setVersion(1);
        upReq.setSummary("Updated Summary");
        upReq.setDescription("<p>Updated desc</p>");
        upReq.setType(IssueType.BUG);
        upReq.setPriority(Priority.HIGH);
        upReq.setEstimates("2h 30m");
        upReq.setDueDate(java.time.LocalDate.now().plusDays(3));
        upReq.setEnvironment("Staging");
        upReq.setResolution("Fixed");
        upReq.setAssigneeId(200L);

        var updated = issueService.updateIssue("PROJ1-500", upReq, user);
        assertEquals("Updated Summary", updated.getSummary());
        assertEquals(150, issue.getOriginalEstimateMin());

        // 3. assignIssue (null assignee must be rejected)
        issueService.assignIssue("PROJ1-500", 200L, user);
        assertThrows(ValidationException.class, () -> issueService.assignIssue("PROJ1-500", null, user));
        assertNotNull(issue.getAssignee());

        // 4. linkIssue
        assertThrows(ValidationException.class,
                () -> issueService.linkIssue("PROJ1-500", "PROJ1-500", "RELATES_TO", user));

        Issue target = new Issue();
        target.setId(501L);
        target.setIssueKey("PROJ1-501");
        target.setProject(project);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("PROJ1-501")).thenReturn(Optional.of(target));
        when(projectSecurity.isMember(1L)).thenReturn(true);

        issueService.linkIssue("PROJ1-500", "PROJ1-501", "blocks", user);
        issueService.linkIssue("PROJ1-500", "PROJ1-501", "is blocked by", user);
        verify(linkRepository, times(2)).save(any(IssueLink.class));

        // 5. getIssueHistory
        when(historyRepository.findByIssueIdOrderByChangedAtAsc(500L)).thenReturn(java.util.Collections.emptyList());
        assertTrue(issueService.getIssueHistory("PROJ1-500").isEmpty());

        // 6. deleteIssue cascades to subtasks
        Issue sub = new Issue();
        sub.setId(502L);
        sub.setIssueKey("PROJ1-502");
        when(issueRepository.findByParentIdAndDeletedAtIsNull(500L)).thenReturn(java.util.List.of(sub));
        issueService.deleteIssue("PROJ1-500", user);
        assertNotNull(issue.getDeletedAt());
        assertNotNull(sub.getDeletedAt());
    }

    @Test
    public void testHistoryWithAuditLogs_UpdateLabelsAndClearFields_AndShare() {
        WorkflowStatus todo = new WorkflowStatus();
        todo.setId(1L);
        todo.setName("To Do");
        todo.setCategory(com.pms.backend.enu.StatusCategory.TODO);

        Issue issue = new Issue();
        issue.setId(600L);
        issue.setIssueKey("PROJ1-600");
        issue.setSummary("Old");
        issue.setType(IssueType.TASK);
        issue.setPriority(Priority.LOW);
        issue.setProject(project);
        issue.setStatus(todo);
        issue.setReporter(user);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("PROJ1-600")).thenReturn(Optional.of(issue));
        when(issueRepository.save(any(Issue.class))).thenAnswer(inv -> inv.getArgument(0));

        // updateIssue with labels, clearDueDate, clearAssignee, originalEstimateMin/remainingEstimateMin
        com.pms.backend.model.Label existingLabel = new com.pms.backend.model.Label(project, "backend");
        when(labelRepository.findByProjectIdAndName(1L, "backend")).thenReturn(Optional.of(existingLabel));
        when(labelRepository.findByProjectIdAndName(1L, "urgent")).thenReturn(Optional.empty());
        when(labelRepository.save(any(com.pms.backend.model.Label.class))).thenAnswer(inv -> inv.getArgument(0));

        UpdateIssueRequest clearDueReq = new UpdateIssueRequest();
        clearDueReq.setClearDueDate(true);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("PROJ1-600", clearDueReq, user));

        UpdateIssueRequest clearAssigneeReq = new UpdateIssueRequest();
        clearAssigneeReq.setClearAssignee(true);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("PROJ1-600", clearAssigneeReq, user));

        UpdateIssueRequest req = new UpdateIssueRequest();
        req.setOriginalEstimateMin(120);
        req.setRemainingEstimateMin(60);
        req.setLabels(java.util.List.of("backend", "urgent"));
        issueService.updateIssue("PROJ1-600", req, user);
        assertEquals(2, issue.getLabels().size());

        // Invalid estimate checks
        UpdateIssueRequest badEst = new UpdateIssueRequest();
        badEst.setOriginalEstimateMin(-1);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("PROJ1-600", badEst, user));

        // setEpic(null) clears epic
        issueService.setEpic("PROJ1-600", null, user);
        assertNull(issue.getEpic());

        // getIssueHistory with AuditLogRepository
        com.pms.backend.dao.AuditLogRepository auditRepo = mock(com.pms.backend.dao.AuditLogRepository.class);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "auditLogRepository", auditRepo);
        when(historyRepository.findByIssueIdOrderByChangedAtAsc(600L)).thenReturn(java.util.Collections.emptyList());

        java.util.List<com.pms.backend.model.AuditLog> logs = new java.util.ArrayList<>();
        for (String act : java.util.List.of("CREATE_ISSUE", "UPDATE_ISSUE", "ASSIGN_ISSUE",
                "UPLOAD_ATTACHMENT", "DELETE_ATTACHMENT", "LINK_ISSUE", "UNLINK_ISSUE",
                "SET_EPIC", "LOG_WORK", "ADD_COMMENT", "UPDATE_COMMENT", "DELETE_COMMENT",
                "CONVERT_TO_SUBTASK", "CONVERT_TO_ISSUE", "SHARE_ISSUE", "CHANGE_STATUS", "OTHER")) {
            com.pms.backend.model.AuditLog al = new com.pms.backend.model.AuditLog();
            al.setId((long) (logs.size() + 1));
            al.setAction(act);
            al.setAfterState("detail");
            al.setUserEmail("actor@test.com");
            al.setCreatedAt(java.time.LocalDateTime.now());
            logs.add(al);
        }
        when(auditRepo.findByEntityTypeAndEntityIdOrderByCreatedAtAsc("ISSUE", 600L)).thenReturn(logs);
        when(userRepository.findByEmailIgnoreCase("actor@test.com")).thenReturn(Optional.of(user));
        var hist = issueService.getIssueHistory("PROJ1-600");
        assertEquals(16, hist.size()); // CHANGE_STATUS skipped

        // shareIssue with recipients
        User colleague = new User();
        colleague.setId(77L);
        colleague.setEmail("col@test.com");
        colleague.setFullName("Colleague");
        when(userRepository.findByEmailIgnoreCase("col@test.com")).thenReturn(Optional.of(colleague));
        when(memberRepository.existsByProjectIdAndUserId(1L, 77L)).thenReturn(true);

        ShareIssueRequest shareReq = new ShareIssueRequest();
        shareReq.setRecipients(java.util.List.of("col@test.com", "outsider@test.com"));
        shareReq.setNote("Please check");
        var shareRes = issueService.shareIssue("PROJ1-600", shareReq, user);
        assertEquals(1, shareRes.getWarnings().size());

        // removeLink & deleteAttachment happy paths
        Issue other = new Issue();
        other.setId(601L);
        other.setIssueKey("PROJ1-601");
        other.setProject(project);
        IssueLink link = new IssueLink(issue, other, com.pms.backend.enu.LinkType.RELATES_TO);
        link.setId(88L);
        when(linkRepository.findById(88L)).thenReturn(Optional.of(link));
        issueService.removeLink("PROJ1-600", 88L, user);
        verify(linkRepository).delete(link);

        IssueAttachment att = new IssueAttachment();
        att.setId(99L);
        att.setIssue(issue);
        att.setFileName("doc.pdf");
        att.setFileUrl("/api/attachments/files/uuid-doc.pdf");
        when(attachmentRepository.findById(99L)).thenReturn(Optional.of(att));
        issueService.deleteAttachment("PROJ1-600", 99L, user);
        verify(fileStorageService).deleteFile("/api/attachments/files/uuid-doc.pdf");
        verify(attachmentRepository).delete(att);

        // duplicate link throws ValidationException
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("PROJ1-601")).thenReturn(Optional.of(other));
        when(projectSecurity.isMember(1L)).thenReturn(true);
        when(linkRepository.findAllLinksForIssue(600L)).thenReturn(java.util.List.of(link));
        assertThrows(ValidationException.class,
                () -> issueService.linkIssue("PROJ1-600", "PROJ1-601", "RELATES_TO", user));

        // createIssue with estimates, dueDate, labels, assigneeId
        CreateIssueRequest createReq = new CreateIssueRequest();
        createReq.setSummary("Full issue");
        createReq.setType(IssueType.STORY);
        createReq.setPriority(Priority.HIGH);
        createReq.setEstimates("1d 2h");
        createReq.setDueDate(java.time.LocalDate.now().plusDays(5));
        createReq.setLabels(java.util.List.of("backend"));
        createReq.setAssigneeId(77L);
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(statusRepository.findFirstByProjectIdAndIsInitialTrueOrderByPositionAscIdAsc(1L)).thenReturn(Optional.of(todo));
        when(keyGenerator.generateNextKey(1L, "TEST")).thenReturn("TEST-602");
        when(userRepository.findById(77L)).thenReturn(Optional.of(colleague));
        var created = issueService.createIssue(1L, createReq, user);
        assertEquals("TEST-602", created.getIssueKey());

        // convertToIssue from SUB_TASK
        Issue parentIssue = new Issue();
        parentIssue.setId(603L);
        parentIssue.setIssueKey("TEST-603");
        parentIssue.setProject(project);

        Issue subIssue = new Issue();
        subIssue.setId(604L);
        subIssue.setIssueKey("TEST-604");
        subIssue.setType(IssueType.SUB_TASK);
        subIssue.setParent(parentIssue);
        subIssue.setProject(project);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-604")).thenReturn(Optional.of(subIssue));
        issueService.convertToIssue("TEST-604", IssueType.TASK, user);
        assertEquals(IssueType.TASK, subIssue.getType());
        assertNull(subIssue.getParent());

        // uploadAttachment with PNG and PDF magic bytes
        com.pms.backend.config.AppProperties.Upload uploadCfg = new com.pms.backend.config.AppProperties.Upload();
        uploadCfg.setMaxFileSize(10_000_000L);
        when(appProperties.getUpload()).thenReturn(uploadCfg);

        org.springframework.mock.web.MockMultipartFile pngFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "pic.png", "image/png", new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
        when(fileStorageService.uploadFile(any())).thenReturn("stored.png");
        when(fileStorageService.getFileUrl("stored.png")).thenReturn("/api/attachments/files/stored.png");
        when(attachmentRepository.save(any(IssueAttachment.class))).thenAnswer(inv -> {
            IssueAttachment a = inv.getArgument(0);
            a.setId(123L);
            return a;
        });
        assertNotNull(issueService.uploadAttachment("PROJ1-600", pngFile, user));

        org.springframework.mock.web.MockMultipartFile pdfFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "doc.pdf", "application/pdf", "%PDF-1.4 content".getBytes());
        assertNotNull(issueService.uploadAttachment("PROJ1-600", pdfFile, user));

        org.springframework.mock.web.MockMultipartFile jpgFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "photo.jpg", "image/jpeg", new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00});
        assertNotNull(issueService.uploadAttachment("PROJ1-600", jpgFile, user));

        org.springframework.mock.web.MockMultipartFile txtFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "note.txt", "text/plain", "hello".getBytes());
        assertThrows(com.pms.backend.exception.BusinessException.class,
                () -> issueService.uploadAttachment("PROJ1-600", txtFile, user));
    }

    @Test
    void testShareIssueAndProjectQueries() {
        Issue issue = new Issue();
        issue.setId(700L);
        issue.setIssueKey("TEST-700");
        issue.setSummary("Shareable Task");
        issue.setProject(project);
        issue.setStatus(todoStatus);
        issue.setReporter(user);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-700")).thenReturn(Optional.of(issue));
        when(appProperties.getFrontendUrl()).thenReturn("https://pms.example.com/");

        // Empty recipients returns empty warnings
        ShareIssueRequest emptyReq = new ShareIssueRequest();
        emptyReq.setRecipients(List.of());
        ShareIssueResponse emptyResp = issueService.shareIssue("TEST-700", emptyReq, user);
        assertTrue(emptyResp.getWarnings().isEmpty());

        // Recipients: internal non-member by ID + external email
        User nonMember = new User();
        nonMember.setId(88L);
        nonMember.setEmail("nonmember@example.com");
        nonMember.setFullName("Non Member");

        when(userRepository.findById(88L)).thenReturn(Optional.of(nonMember));
        when(memberRepository.existsByProjectIdAndUserId(1L, 88L)).thenReturn(false);
        when(userRepository.findByEmailIgnoreCase("outsider@example.com")).thenReturn(Optional.empty());

        ShareIssueRequest req = new ShareIssueRequest();
        req.setRecipients(List.of("88", "outsider@example.com", "  "));
        req.setNote("Please check this");
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "notificationRepository", notificationRepository);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "mailService", mailService);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "appProperties", appProperties);

        ShareIssueResponse resp = issueService.shareIssue("TEST-700", req, user);
        assertEquals(2, resp.getWarnings().size());
        verify(notificationRepository, times(1)).save(any());
        verify(mailService, times(2)).sendMailAsync(anyString(), anyString(), eq("notification"), anyMap());

        // getProjectIssues delegates to repository
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(0, 10);
        when(issueRepository.findFilteredIssues(eq(1L), isNull(), isNull(), isNull(), isNull(), eq(pageable)))
                .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(issue)));
        var page = issueService.getProjectIssues(1L, null, null, null, null, pageable);
        assertEquals(1, page.getTotalElements());
    }

    @Test
    void testIssueServiceValidationsAndExtraBranches() {
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));

        // createIssue validations
        CreateIssueRequest r1 = new CreateIssueRequest();
        r1.setSummary("  ");
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setSummary("Valid");
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setType(IssueType.TASK);
        r1.setOriginalEstimateMin(-5);
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setOriginalEstimateMin(null);
        r1.setEstimates("bad-fmt");
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setEstimates(null);
        r1.setDueDate(null);
        r1.setAssigneeId(1L);
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user)); // missing dueDate

        r1.setDueDate(LocalDate.now().plusDays(1));
        r1.setAssigneeId(null);
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user)); // missing assigneeId

        r1.setAssigneeId(99L);
        User nonMember = new User();
        nonMember.setId(99L);
        when(userRepository.findById(99L)).thenReturn(Optional.of(nonMember));
        when(memberRepository.existsByProjectIdAndUserId(1L, 99L)).thenReturn(false);
        assertThrows(BusinessException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setAssigneeId(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(memberRepository.existsByProjectIdAndUserId(1L, user.getId())).thenReturn(true);
        r1.setType(IssueType.SUB_TASK);
        assertThrows(ValidationException.class, () -> issueService.createIssue(1L, r1, user));

        r1.setType(IssueType.TASK);
        r1.setEpicId(500L);
        Issue notEpic = new Issue();
        notEpic.setId(500L);
        notEpic.setType(IssueType.TASK);
        when(issueRepository.findById(500L)).thenReturn(Optional.of(notEpic));
        assertThrows(BusinessException.class, () -> issueService.createIssue(1L, r1, user));

        // updateIssue validations & watcher/event notifications
        Issue existing = new Issue();
        existing.setId(800L);
        existing.setIssueKey("TEST-800");
        existing.setSummary("Old");
        existing.setType(IssueType.TASK);
        existing.setProject(project);
        existing.setStatus(todoStatus);
        existing.setOriginalEstimateMin(60);
        existing.setRemainingEstimateMin(60);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-800")).thenReturn(Optional.of(existing));
        when(issueRepository.save(any(Issue.class))).thenAnswer(inv -> inv.getArgument(0));

        UpdateIssueRequest badUp = new UpdateIssueRequest();
        badUp.setOriginalEstimateMin(-1);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", badUp, user));

        UpdateIssueRequest badRem = new UpdateIssueRequest();
        badRem.setRemainingEstimateMin(-1);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", badRem, user));

        UpdateIssueRequest badEst = new UpdateIssueRequest();
        badEst.setEstimates("bad");
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", badEst, user));

        UpdateIssueRequest overRem = new UpdateIssueRequest();
        overRem.setOriginalEstimateMin(30);
        overRem.setRemainingEstimateMin(60);
        assertThrows(BusinessException.class, () -> issueService.updateIssue("TEST-800", overRem, user));
        existing.setOriginalEstimateMin(60);
        existing.setRemainingEstimateMin(60);

        UpdateIssueRequest blankSum = new UpdateIssueRequest();
        blankSum.setSummary("   ");
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", blankSum, user));

        UpdateIssueRequest toSub = new UpdateIssueRequest();
        toSub.setType(IssueType.SUB_TASK);
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", toSub, user));

        UpdateIssueRequest pastDue = new UpdateIssueRequest();
        pastDue.setDueDate(LocalDate.now().minusDays(2));
        assertThrows(ValidationException.class, () -> issueService.updateIssue("TEST-800", pastDue, user));

        IWatcherService watcherService = mock(IWatcherService.class);
        ProjectEventService eventService = mock(ProjectEventService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "watcherService", watcherService);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "projectEventService", eventService);
        User watcher = new User();
        watcher.setId(77L);
        watcher.setFullName("Watcher");
        when(watcherService.getWatchers(800L)).thenReturn(List.of(watcher));

        UpdateIssueRequest clearEst = new UpdateIssueRequest();
        clearEst.setEstimates("");
        clearEst.setSummary("Updated Summary");
        issueService.updateIssue("TEST-800", clearEst, user);
        assertEquals(0, existing.getOriginalEstimateMin());
        verify(eventService).publishIssueEvent(1L, "update", "TEST-800", 800L);

        // linkIssue: duplicates & blocked by
        Issue target = new Issue();
        target.setId(801L);
        target.setIssueKey("TEST-801");
        target.setProject(project);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-801")).thenReturn(Optional.of(target));
        when(projectSecurity.isMember(1L)).thenReturn(true);
        when(linkRepository.findAllLinksForIssue(800L)).thenReturn(List.of());
        when(linkRepository.findAllLinksForIssue(801L)).thenReturn(List.of());
        issueService.linkIssue("TEST-800", "TEST-801", "duplicates", user);
        issueService.linkIssue("TEST-800", "TEST-801", "is blocked by", user);

        // uploadAttachment: GIF & WEBP
        AppProperties.Upload uploadCfg = new AppProperties.Upload();
        uploadCfg.setMaxFileSize(10_000_000L);
        when(appProperties.getUpload()).thenReturn(uploadCfg);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "appProperties", appProperties);
        when(fileStorageService.uploadFile(any())).thenReturn("stored.bin");
        when(fileStorageService.getFileUrl("stored.bin")).thenReturn("/api/attachments/files/stored.bin");
        when(attachmentRepository.save(any(IssueAttachment.class))).thenAnswer(inv -> {
            IssueAttachment a = inv.getArgument(0);
            a.setId(555L);
            return a;
        });

        MockMultipartFile gifFile = new MockMultipartFile("file", "a.gif", "image/gif", "GIF89a12345".getBytes());
        assertNotNull(issueService.uploadAttachment("TEST-800", gifFile, user));

        MockMultipartFile webpFile = new MockMultipartFile("file", "a.webp", "image/webp", "RIFF1234WEBP".getBytes());
        assertNotNull(issueService.uploadAttachment("TEST-800", webpFile, user));

        // convertToIssue validation
        assertThrows(ValidationException.class, () -> issueService.convertToIssue("TEST-800", IssueType.TASK, user));

        // setEpic branches
        Issue epicIssue = new Issue();
        epicIssue.setId(802L);
        epicIssue.setIssueKey("TEST-802");
        epicIssue.setType(IssueType.EPIC);
        epicIssue.setProject(project);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-802")).thenReturn(Optional.of(epicIssue));

        assertThrows(BusinessException.class, () -> issueService.setEpic("TEST-800", "TEST-800", user));
        assertThrows(BusinessException.class, () -> issueService.setEpic("TEST-800", "TEST-801", user));
        issueService.setEpic("TEST-800", "TEST-802", user);
        assertEquals(epicIssue, existing.getEpic());
        issueService.setEpic("TEST-800", null, user);
        assertNull(existing.getEpic());

        // convertToSubtask branches
        Issue subParent = new Issue();
        subParent.setId(803L);
        subParent.setIssueKey("TEST-803");
        subParent.setType(IssueType.SUB_TASK);
        subParent.setProject(project);
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-803")).thenReturn(Optional.of(subParent));
        assertThrows(BusinessException.class, () -> issueService.convertToSubtask("TEST-800", "TEST-803", user));

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-801")).thenReturn(Optional.of(target));
        issueService.convertToSubtask("TEST-800", "TEST-801", user);
        assertEquals(IssueType.SUB_TASK, existing.getType());

        // findIssue blank
        assertThrows(ResourceNotFoundException.class, () -> issueService.getIssueDetail("  ", user));

        // deleteIssue with parent and child subtask
        existing.setParent(target);
        Issue childSub = new Issue();
        childSub.setId(804L);
        childSub.setIssueKey("TEST-804");
        when(issueRepository.findByParentIdAndDeletedAtIsNull(800L)).thenReturn(List.of(childSub));
        issueService.deleteIssue("TEST-800", user);
        assertNotNull(childSub.getDeletedAt());
        verify(eventService).publishIssueEvent(1L, "delete", "TEST-800", 800L);
        verify(eventService, atLeastOnce()).publishIssueEvent(1L, "update", "TEST-801", 801L);

        // removeLink not found
        when(linkRepository.findById(9999L)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> issueService.removeLink("TEST-800", 9999L, user));

        // getIssueDetail with numeric key and links
        when(issueRepository.findById(801L)).thenReturn(Optional.of(target));
        when(linkRepository.findAllLinksForIssue(801L)).thenReturn(List.of());
        assertNotNull(issueService.getIssueDetail("801", user));

        // updateIssue with customFields diff tracking
        ICustomFieldService cfService = mock(ICustomFieldService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(issueService, "customFieldService", cfService);
        com.pms.backend.dto.CustomFieldValueDto oldCf = new com.pms.backend.dto.CustomFieldValueDto();
        oldCf.setFieldKey("env");
        oldCf.setFieldName("Env");
        oldCf.setValue("DEV");
        com.pms.backend.dto.CustomFieldValueDto newCf = new com.pms.backend.dto.CustomFieldValueDto();
        newCf.setFieldKey("env");
        newCf.setFieldName("Env");
        newCf.setValue("PROD");
        when(cfService.getIssueCustomFields(801L, 1L))
                .thenReturn(List.of(oldCf))
                .thenReturn(List.of(newCf))
                .thenReturn(List.of(newCf));

        UpdateIssueRequest cfReq = new UpdateIssueRequest();
        cfReq.setCustomFields(java.util.Map.of("env", "PROD"));
        var cfRes = issueService.updateIssue("801", cfReq, user);
        assertEquals(1, cfRes.getCustomFields().size());
    }

    @Test
    void testEpicAndSubtaskHierarchyGuards() {
        Project otherProject = new Project();
        otherProject.setId(99L);
        otherProject.setProjectKey("OTHER");

        Issue taskInProj1 = new Issue();
        taskInProj1.setId(901L);
        taskInProj1.setIssueKey("TEST-901");
        taskInProj1.setType(IssueType.TASK);
        taskInProj1.setProject(project);

        Issue epicInProj2 = new Issue();
        epicInProj2.setId(902L);
        epicInProj2.setIssueKey("OTHER-902");
        epicInProj2.setType(IssueType.EPIC);
        epicInProj2.setProject(otherProject);

        Issue epicInProj1 = new Issue();
        epicInProj1.setId(903L);
        epicInProj1.setIssueKey("TEST-903");
        epicInProj1.setType(IssueType.EPIC);
        epicInProj1.setProject(project);

        Issue subtaskInProj1 = new Issue();
        subtaskInProj1.setId(904L);
        subtaskInProj1.setIssueKey("TEST-904");
        subtaskInProj1.setType(IssueType.SUB_TASK);
        subtaskInProj1.setProject(project);

        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-901")).thenReturn(Optional.of(taskInProj1));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("OTHER-902")).thenReturn(Optional.of(epicInProj2));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-903")).thenReturn(Optional.of(epicInProj1));
        when(issueRepository.findByIssueKeyAndDeletedAtIsNull("TEST-904")).thenReturn(Optional.of(subtaskInProj1));

        // Cross-project epic
        assertThrows(BusinessException.class, () -> issueService.setEpic("TEST-901", "OTHER-902", user));
        // Epic cannot have epic
        assertThrows(BusinessException.class, () -> issueService.setEpic("TEST-903", "TEST-903", user));
        // Subtask cannot have epic
        assertThrows(ValidationException.class, () -> issueService.setEpic("TEST-904", "TEST-903", user));

        // convertToSubtask cross-project and nested subtasks
        assertThrows(BusinessException.class, () -> issueService.convertToSubtask("TEST-901", "OTHER-902", user));
        when(issueRepository.findByParentIdAndDeletedAtIsNull(901L)).thenReturn(List.of(subtaskInProj1));
        assertThrows(BusinessException.class, () -> issueService.convertToSubtask("TEST-901", "TEST-903", user));

        // Cross-project parent/epic on createIssue
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(memberRepository.existsByProjectIdAndUserId(1L, user.getId())).thenReturn(true);
        when(issueRepository.findById(902L)).thenReturn(Optional.of(epicInProj2));
        CreateIssueRequest crossParentReq = new CreateIssueRequest();
        crossParentReq.setSummary("Cross parent");
        crossParentReq.setType(IssueType.SUB_TASK);
        crossParentReq.setAssigneeId(1L);
        crossParentReq.setDueDate(LocalDate.now().plusDays(1));
        crossParentReq.setParentId(902L);
        assertThrows(BusinessException.class, () -> issueService.createIssue(1L, crossParentReq, user));

        CreateIssueRequest crossEpicReq = new CreateIssueRequest();
        crossEpicReq.setSummary("Cross epic");
        crossEpicReq.setType(IssueType.TASK);
        crossEpicReq.setAssigneeId(1L);
        crossEpicReq.setDueDate(LocalDate.now().plusDays(1));
        crossEpicReq.setEpicId(902L);
        assertThrows(BusinessException.class, () -> issueService.createIssue(1L, crossEpicReq, user));
    }
}

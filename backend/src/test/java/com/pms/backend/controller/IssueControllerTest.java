package com.pms.backend.controller;

import com.pms.backend.dto.*;
import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.model.Issue;
import com.pms.backend.model.Project;
import com.pms.backend.model.User;
import com.pms.backend.model.WorkflowStatus;
import com.pms.backend.service.interfaces.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class IssueControllerTest {

    private IIssueService issueService;
    private IWorkflowService workflowService;
    private IUserService userService;
    private ICommentService commentService;
    private IWorklogService worklogService;
    private IWatcherService watcherService;
    private IssueController controller;
    private User currentUser;

    @BeforeEach
    void setup() {
        issueService = mock(IIssueService.class);
        workflowService = mock(IWorkflowService.class);
        userService = mock(IUserService.class);
        commentService = mock(ICommentService.class);
        worklogService = mock(IWorklogService.class);
        watcherService = mock(IWatcherService.class);
        controller = new IssueController(issueService, workflowService, userService, commentService, worklogService, watcherService);

        currentUser = new User();
        currentUser.setId(1L);
        currentUser.setEmail("dev@test.com");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("dev@test.com", "N/A"));
        when(userService.getUserByEmail("dev@test.com")).thenReturn(currentUser);
    }

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    private Issue sampleIssue() {
        Project p = new Project();
        p.setId(1L);
        p.setProjectKey("PMS");
        WorkflowStatus s = new WorkflowStatus();
        s.setId(1L);
        s.setName("To Do");
        Issue i = new Issue();
        i.setId(10L);
        i.setIssueKey("PMS-1");
        i.setSummary("Summary");
        i.setProject(p);
        i.setStatus(s);
        i.setReporter(currentUser);
        return i;
    }

    @Test
    void issueCrudAndWorkflowEndpoints() {
        IssueResponse resp = new IssueResponse();
        CreateIssueRequest createReq = new CreateIssueRequest();
        when(issueService.createIssue(1L, createReq, currentUser)).thenReturn(resp);
        assertSame(resp, controller.createIssue(1L, createReq).getData());

        when(issueService.getProjectIssues(eq(1L), any(), any(), any(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(resp)));
        assertEquals(1, controller.getProjectIssues(1L, IssueType.TASK, Priority.HIGH, 1L, 2L, 0, 20, "key,asc").getData().getContent().size());
        assertEquals(1, controller.getProjectIssues(1L, null, null, null, null, 0, 20, "status,desc").getData().getContent().size());
        assertEquals(1, controller.getProjectIssues(1L, null, null, null, null, 0, 20, "assignee,asc").getData().getContent().size());
        assertEquals(1, controller.getProjectIssues(1L, null, null, null, null, 0, 20, "reporter,desc").getData().getContent().size());
        assertEquals(1, controller.getProjectIssues(1L, null, null, null, null, 0, 20, "invalidField,desc").getData().getContent().size());

        when(issueService.getIssueDetail("PMS-1", currentUser)).thenReturn(resp);
        assertSame(resp, controller.getIssueDetail("PMS-1").getData());

        UpdateIssueRequest updateReq = new UpdateIssueRequest();
        when(issueService.updateIssue("PMS-1", updateReq, currentUser)).thenReturn(resp);
        assertSame(resp, controller.updateIssue("PMS-1", updateReq).getData());

        assertTrue(controller.deleteIssue("PMS-1").isSuccess());
        verify(issueService).deleteIssue("PMS-1", currentUser);

        AssignIssueRequest assignReq = new AssignIssueRequest();
        assignReq.setAssigneeId(2L);
        assertTrue(controller.assignIssue("PMS-1", assignReq).isSuccess());
        verify(issueService).assignIssue("PMS-1", 2L, currentUser);

        LinkIssueRequest linkReq = new LinkIssueRequest();
        linkReq.setTargetKey("PMS-2");
        linkReq.setRelation("RELATES_TO");
        assertTrue(controller.linkIssue("PMS-1", linkReq).isSuccess());
        assertTrue(controller.removeLink("PMS-1", 99L).isSuccess());

        SetEpicRequest epicReq = new SetEpicRequest();
        epicReq.setEpicKey("PMS-0");
        assertTrue(controller.setEpic("PMS-1", epicReq).isSuccess());

        SubtaskResponse subResp = new SubtaskResponse();
        when(issueService.createSubtask(eq("PMS-1"), any(), any(), any(), any(), eq(currentUser))).thenReturn(subResp);
        assertSame(subResp, controller.createSubtask("PMS-1", createReq).getData());

        MockMultipartFile file = new MockMultipartFile("file", "f.txt", "text/plain", new byte[]{1});
        AttachmentResponse attResp = new AttachmentResponse();
        when(issueService.uploadAttachment("PMS-1", file, currentUser)).thenReturn(attResp);
        assertSame(attResp, controller.uploadAttachment("PMS-1", file).getData());
        assertTrue(controller.deleteAttachment("PMS-1", 5L).isSuccess());

        when(issueService.getIssueHistory("PMS-1")).thenReturn(List.of());
        assertTrue(controller.getIssueHistory("PMS-1").getData().isEmpty());

        when(workflowService.getTransitionsForIssue("PMS-1", currentUser)).thenReturn(List.of());
        assertTrue(controller.getAvailableTransitions("PMS-1").getData().isEmpty());

        Issue updated = sampleIssue();
        TransitionRequest transReq = new TransitionRequest();
        transReq.setTransitionId(2L);
        when(workflowService.executeTransition(eq("PMS-1"), eq(2L), any(), any(), any(), eq(currentUser)))
                .thenReturn(updated);
        assertEquals("PMS-1", controller.executeTransition("PMS-1", transReq).getData().getIssueKey());

        when(workflowService.approveIssue("PMS-1", null, null, null, currentUser)).thenReturn(updated);
        assertEquals("PMS-1", controller.approveIssue("PMS-1", null).getData().getIssueKey());

        RejectIssueRequest rejectReq = new RejectIssueRequest();
        rejectReq.setReason("No");
        when(workflowService.rejectIssue("PMS-1", "No", null, currentUser)).thenReturn(updated);
        assertEquals("PMS-1", controller.rejectIssue("PMS-1", rejectReq).getData().getIssueKey());

        ConvertToSubtaskRequest convReq = new ConvertToSubtaskRequest();
        convReq.setParentKey("PMS-0");
        assertTrue(controller.convertToSubtask("PMS-1", convReq).isSuccess());
        assertTrue(controller.convertToIssue("PMS-1", IssueType.TASK).isSuccess());

        ShareIssueRequest shareReq = new ShareIssueRequest();
        ShareIssueResponse shareResp = new ShareIssueResponse();
        when(issueService.shareIssue("PMS-1", shareReq, currentUser)).thenReturn(shareResp);
        assertSame(shareResp, controller.shareIssue("PMS-1", shareReq).getData());

        assertTrue(controller.watchIssue("PMS-1").isSuccess());
        assertTrue(controller.unwatchIssue("PMS-1").isSuccess());

        when(commentService.getComments("PMS-1")).thenReturn(List.of());
        assertTrue(controller.getComments("PMS-1").getData().isEmpty());
        CreateCommentRequest cReq = new CreateCommentRequest();
        CommentResponse cResp = new CommentResponse();
        when(commentService.createComment("PMS-1", cReq, currentUser)).thenReturn(cResp);
        assertSame(cResp, controller.createComment("PMS-1", cReq).getData());
        UpdateCommentRequest ucReq = new UpdateCommentRequest();
        when(commentService.updateComment("PMS-1", 1L, ucReq, currentUser)).thenReturn(cResp);
        assertSame(cResp, controller.updateComment("PMS-1", 1L, ucReq).getData());
        assertTrue(controller.deleteComment("PMS-1", 1L).isSuccess());

        when(worklogService.getWorklogs("PMS-1")).thenReturn(List.of());
        assertTrue(controller.getWorklogs("PMS-1").getData().isEmpty());
        CreateWorklogRequest wReq = new CreateWorklogRequest();
        WorklogResponse wResp = new WorklogResponse();
        when(worklogService.logWork("PMS-1", wReq, currentUser)).thenReturn(wResp);
        assertSame(wResp, controller.logWork("PMS-1", wReq).getData());
    }
}

package com.pms.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.dao.ApprovalRequestRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.enu.*;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.ApprovalRequest;
import com.pms.backend.model.ApprovalStep;
import com.pms.backend.model.Project;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.ApprovalApplyServiceImpl;
import com.pms.backend.service.interfaces.INotificationService;
import com.pms.backend.service.interfaces.IProjectService;
import com.pms.backend.service.interfaces.IWorkflowService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class ApprovalApplyServiceImplTest {

    private ApprovalRequestRepository requestRepo;
    private UserRepository userRepo;
    private IProjectService projectService;
    private IWorkflowService workflowService;
    private INotificationService notificationService;
    private ApprovalApplyServiceImpl service;

    @BeforeEach
    void setup() {
        requestRepo = mock(ApprovalRequestRepository.class);
        userRepo = mock(UserRepository.class);
        projectService = mock(IProjectService.class);
        workflowService = mock(IWorkflowService.class);
        notificationService = mock(INotificationService.class);
        service = new ApprovalApplyServiceImpl(
                requestRepo, userRepo, projectService, workflowService, notificationService, new ObjectMapper());
    }

    @Test
    void apply_CoversNotFoundIdempotentProjectCloseWorkflowAndFailure() {
        when(requestRepo.findByIdWithDetails(999L)).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.apply(999L));

        ApprovalRequest alreadyApplied = new ApprovalRequest();
        alreadyApplied.setApplyStatus(ApprovalApplyStatus.APPLIED);
        when(requestRepo.findByIdWithDetails(1L)).thenReturn(Optional.of(alreadyApplied));
        service.apply(1L);
        verifyNoInteractions(projectService, workflowService);

        Project project = new Project();
        project.setId(10L);
        project.setProjectKey("PMS");
        User admin = new User();
        admin.setId(2L);
        admin.setEmail("admin@test.com");
        User requester = new User();
        requester.setId(3L);

        ApprovalStep step = new ApprovalStep();
        step.setStatus(ApprovalStepStatus.APPROVED);
        step.setApproverRole(ApprovalApproverRole.ADMIN);
        step.setDecidedBy(admin);

        ApprovalRequest closeReq = new ApprovalRequest();
        closeReq.setId(2L);
        closeReq.setProject(project);
        closeReq.setRequester(requester);
        closeReq.setType(ApprovalRequestType.PROJECT_CLOSE);
        closeReq.setSteps(List.of(step));
        when(requestRepo.findByIdWithDetails(2L)).thenReturn(Optional.of(closeReq));

        service.apply(2L);
        assertEquals(ApprovalApplyStatus.APPLIED, closeReq.getApplyStatus());
        verify(projectService).closeProject(10L);

        ApprovalRequest wfReq = new ApprovalRequest();
        wfReq.setId(3L);
        wfReq.setProject(project);
        wfReq.setRequester(requester);
        wfReq.setType(ApprovalRequestType.WORKFLOW_CONFIG_CHANGE);
        wfReq.setPayloadJson("{\"statuses\":[],\"transitions\":[]}");
        wfReq.setSteps(List.of());
        when(requestRepo.findByIdWithDetails(3L)).thenReturn(Optional.of(wfReq));

        service.apply(3L);
        assertEquals(ApprovalApplyStatus.APPLIED, wfReq.getApplyStatus());
        verify(workflowService).updateWorkflow(eq(10L), any());

        // Failure case
        ApprovalRequest badReq = new ApprovalRequest();
        badReq.setId(4L);
        badReq.setProject(project);
        badReq.setRequester(requester);
        badReq.setType(ApprovalRequestType.WORKFLOW_CONFIG_CHANGE);
        badReq.setPayloadJson("{invalid-json");
        badReq.setSteps(List.of());
        when(requestRepo.findByIdWithDetails(4L)).thenReturn(Optional.of(badReq));

        service.apply(4L);
        assertEquals(ApprovalApplyStatus.FAILED, badReq.getApplyStatus());
        assertNotNull(badReq.getApplyError());
    }
}

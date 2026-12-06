package com.pms.backend.controller;

import com.pms.backend.dto.SaveWorkflowRequest;
import com.pms.backend.dto.WorkflowResponse;
import com.pms.backend.service.interfaces.IWorkflowService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.*;

class WorkflowControllerTest {

    @Test
    void getAndUpdateWorkflowDelegateToService() {
        IWorkflowService service = mock(IWorkflowService.class);
        WorkflowController controller = new WorkflowController(service);

        WorkflowResponse resp = new WorkflowResponse();
        when(service.getWorkflow(7L)).thenReturn(resp);
        assertSame(resp, controller.getWorkflow(7L).getData());

        SaveWorkflowRequest req = new SaveWorkflowRequest();
        when(service.updateWorkflow(7L, req)).thenReturn(resp);
        assertSame(resp, controller.updateWorkflow(7L, req).getData());
    }
}

package com.pms.backend.controller;

import com.pms.backend.dto.ApprovalDecisionRequest;
import com.pms.backend.dto.ApprovalRequestResponse;
import com.pms.backend.dto.CreateApprovalRequestRequest;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.service.interfaces.IApprovalRequestService;
import com.pms.backend.wrapper.PageWrapper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class ApprovalRequestControllerTest {

    @Test
    void allEndpointsDelegateToService() {
        IApprovalRequestService service = mock(IApprovalRequestService.class);
        ApprovalRequestController controller = new ApprovalRequestController(service);

        CreateApprovalRequestRequest createReq = new CreateApprovalRequestRequest();
        createReq.setProjectId(10L);
        ApprovalRequestResponse resp = new ApprovalRequestResponse();
        when(service.create(eq(10L), any(CreateApprovalRequestRequest.class))).thenReturn(resp);

        assertSame(resp, controller.create(10L, createReq).getData());
        assertSame(resp, controller.createDirect(null, createReq).getData());
        assertSame(resp, controller.createDirect(10L, new CreateApprovalRequestRequest()).getData());

        BusinessException missingProject = assertThrows(BusinessException.class,
                () -> controller.createDirect(null, new CreateApprovalRequestRequest()));
        assertEquals(ErrorCode.VALIDATION_ERROR, missingProject.getErrorCode());

        PageWrapper<ApprovalRequestResponse> page = new PageWrapper<>();
        when(service.findByProject(10L, "PENDING", "PROJECT_CLOSE", 0, 20)).thenReturn(page);
        assertSame(page, controller.listByProject(10L, "PENDING", "PROJECT_CLOSE", 0, 20).getData());

        when(service.findPendingForMe()).thenReturn(List.of(resp));
        assertEquals(1, controller.pendingForMe().getData().size());

        when(service.getById(5L)).thenReturn(resp);
        assertSame(resp, controller.getById(5L).getData());

        when(service.approve(eq(5L), any(ApprovalDecisionRequest.class))).thenReturn(resp);
        assertSame(resp, controller.approve(5L, null).getData());
        assertSame(resp, controller.approve(5L, new ApprovalDecisionRequest()).getData());

        ApprovalDecisionRequest rejectReq = new ApprovalDecisionRequest();
        when(service.reject(5L, rejectReq)).thenReturn(resp);
        assertSame(resp, controller.reject(5L, rejectReq).getData());

        when(service.cancel(5L)).thenReturn(resp);
        assertSame(resp, controller.cancel(5L).getData());

        when(service.triggerDueReminder()).thenReturn("ok");
        assertEquals("ok", controller.triggerDueReminder().getData());
    }
}

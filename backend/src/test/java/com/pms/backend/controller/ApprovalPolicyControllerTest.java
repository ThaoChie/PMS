package com.pms.backend.controller;

import com.pms.backend.config.ApprovalProperties;
import com.pms.backend.config.CamundaProperties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ApprovalPolicyControllerTest {

    @Test
    void getPolicy_WhenCamundaDisabled_AllFlagsFalse() {
        CamundaProperties camunda = new CamundaProperties();
        camunda.setEnabled(false);
        ApprovalProperties approval = new ApprovalProperties();
        approval.setProjectCloseEnabled(true);
        approval.setWorkflowChangeEnabled(true);

        ApprovalPolicyController controller = new ApprovalPolicyController(camunda, approval);
        var res = controller.getPolicy();

        assertTrue(res.isSuccess());
        assertFalse(res.getData().isEnabled());
        assertFalse(res.getData().isCloseRequiresApproval());
        assertFalse(res.getData().isWorkflowChangeRequiresApproval());
    }

    @Test
    void getPolicy_WhenCamundaEnabled_ReflectsApprovalFlags() {
        CamundaProperties camunda = new CamundaProperties();
        camunda.setEnabled(true);
        ApprovalProperties approval = new ApprovalProperties();
        approval.setProjectCloseEnabled(true);
        approval.setWorkflowChangeEnabled(false);

        ApprovalPolicyController controller = new ApprovalPolicyController(camunda, approval);
        var res = controller.getPolicy();

        assertTrue(res.isSuccess());
        assertTrue(res.getData().isEnabled());
        assertTrue(res.getData().isCloseRequiresApproval());
        assertFalse(res.getData().isWorkflowChangeRequiresApproval());
    }
}

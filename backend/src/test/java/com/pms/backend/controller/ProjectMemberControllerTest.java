package com.pms.backend.controller;

import com.pms.backend.dto.ChangeMemberRoleRequest;
import com.pms.backend.dto.MemberResponse;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.service.interfaces.IMembershipService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProjectMemberControllerTest {

    @Test
    void allEndpointsDelegateToMembershipService() {
        IMembershipService service = mock(IMembershipService.class);
        ProjectMemberController controller = new ProjectMemberController(service);

        MemberResponse m = new MemberResponse();
        when(service.getMembers(1L)).thenReturn(List.of(m));
        assertEquals(1, controller.getMembers(1L).getData().size());

        ChangeMemberRoleRequest req = new ChangeMemberRoleRequest();
        req.setRole(ProjectRole.DEVELOPER);
        var roleRes = controller.changeMemberRole(1L, 2L, req);
        assertTrue(roleRes.isSuccess());
        verify(service).changeMemberRole(1L, 2L, ProjectRole.DEVELOPER);

        var delRes = controller.removeMember(1L, 2L);
        assertTrue(delRes.isSuccess());
        verify(service).removeMember(1L, 2L);
    }
}

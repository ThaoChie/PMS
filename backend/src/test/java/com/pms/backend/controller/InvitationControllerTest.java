package com.pms.backend.controller;

import com.pms.backend.dto.InviteMemberRequest;
import com.pms.backend.enu.InvitationStatus;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.Project;
import com.pms.backend.model.User;
import com.pms.backend.security.AuthUserPrincipal;
import com.pms.backend.service.interfaces.IInvitationService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class InvitationControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allEndpointsDelegateToInvitationService() {
        IInvitationService service = mock(IInvitationService.class);
        IUserService userService = mock(IUserService.class);
        InvitationController controller = new InvitationController(service, userService);

        assertThrows(IllegalStateException.class, () -> controller.getMyInvitations(false));

        AuthUserPrincipal principal = new AuthUserPrincipal(1L, "u@test.com", "pw", true, java.util.List.of());
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, "N/A"));

        User user = new User();
        user.setId(1L);
        user.setEmail("u@test.com");
        user.setFullName("User");
        when(userService.getUserById(1L)).thenReturn(user);

        Project project = new Project();
        project.setId(10L);
        project.setName("P");
        project.setProjectKey("P");

        Invitation inv = new Invitation();
        inv.setId(20L);
        inv.setEmail("u@test.com");
        inv.setProject(project);
        inv.setRole(ProjectRole.DEVELOPER);
        inv.setStatus(InvitationStatus.PENDING);
        inv.setInvitedBy(user);

        InviteMemberRequest req = new InviteMemberRequest();
        when(service.createInvitation(10L, req, user)).thenReturn(inv);
        assertEquals(20L, controller.createInvitation(10L, req).getData().getId());

        when(service.getProjectInvitations(10L)).thenReturn(List.of(inv));
        assertEquals(1, controller.getProjectInvitations(10L).getData().size());

        when(service.getMyInvitations("u@test.com")).thenReturn(List.of(inv));
        assertEquals(1, controller.getMyInvitations(false).getData().size());

        when(service.getAllMyInvitations("u@test.com")).thenReturn(List.of(inv));
        assertEquals(1, controller.getMyInvitations(true).getData().size());

        when(service.getInvitationForRecipient(20L, user)).thenReturn(inv);
        assertEquals(20L, controller.getInvitationById(20L).getData().getId());

        assertTrue(controller.acceptInvitation(20L).isSuccess());
        verify(service).acceptInvitation(20L, user);

        assertTrue(controller.declineInvitation(20L).isSuccess());
        verify(service).declineInvitation(20L, user);

        assertTrue(controller.cancelInvitation(10L, 20L).isSuccess());
        verify(service).cancelInvitation(10L, 20L, user);
    }
}

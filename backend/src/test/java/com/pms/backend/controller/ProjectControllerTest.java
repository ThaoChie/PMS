package com.pms.backend.controller;

import com.pms.backend.dto.CreateProjectRequest;
import com.pms.backend.dto.ProjectPermissionsRequest;
import com.pms.backend.dto.ProjectResponse;
import com.pms.backend.dto.UpdateProjectRequest;
import com.pms.backend.model.User;
import com.pms.backend.security.AuthUserPrincipal;
import com.pms.backend.service.interfaces.IProjectService;
import com.pms.backend.service.interfaces.IUserService;
import com.pms.backend.wrapper.PageWrapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProjectControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    private void authenticate(Long userId) {
        AuthUserPrincipal principal = new AuthUserPrincipal(userId, "u@test.com", "pw", true, java.util.List.of());
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, "N/A"));
    }

    @Test
    void allEndpointsDelegateToProjectService() {
        IProjectService projectService = mock(IProjectService.class);
        IUserService userService = mock(IUserService.class);
        ProjectController controller = new ProjectController(projectService, userService);

        assertThrows(IllegalStateException.class, () -> controller.getProjects(null, null, 0, 20));

        authenticate(7L);
        User creator = new User();
        creator.setId(7L);
        when(userService.getUserById(7L)).thenReturn(creator);

        CreateProjectRequest createReq = new CreateProjectRequest();
        ProjectResponse resp = new ProjectResponse();
        when(projectService.createProject(createReq, creator)).thenReturn(resp);
        assertSame(resp, controller.createProject(createReq).getData());

        PageWrapper<ProjectResponse> page = new PageWrapper<>();
        when(projectService.getProjects(7L, "abc", "name", 0, 20)).thenReturn(page);
        assertSame(page, controller.getProjects("abc", "name", 0, 20).getData());

        when(projectService.getProjectById(10L)).thenReturn(resp);
        assertSame(resp, controller.getProjectById(10L).getData());

        UpdateProjectRequest updateReq = new UpdateProjectRequest();
        when(projectService.updateProject(10L, updateReq)).thenReturn(resp);
        assertSame(resp, controller.updateProject(10L, updateReq).getData());

        ProjectPermissionsRequest permReq = new ProjectPermissionsRequest();
        when(projectService.updateProjectPermissions(10L, permReq)).thenReturn(resp);
        assertSame(resp, controller.updateProjectPermissions(10L, permReq).getData());

        when(projectService.closeProject(10L)).thenReturn(resp);
        assertSame(resp, controller.closeProject(10L).getData());

        when(projectService.suggestProjectKey("My App")).thenReturn("MA");
        assertEquals("MA", controller.suggestProjectKey("My App").getData().get("suggestedKey"));

        when(projectService.isProjectKeyAvailable("MA")).thenReturn(true);
        var avail = controller.checkProjectKey("MA").getData();
        assertEquals(true, avail.get("available"));
        assertEquals("MA", avail.get("suggestedKey"));

        when(projectService.isProjectKeyAvailable("USED")).thenReturn(false);
        when(projectService.suggestProjectKey("USED")).thenReturn("USED2");
        var taken = controller.checkProjectKey("USED").getData();
        assertEquals(false, taken.get("available"));
        assertEquals("USED2", taken.get("suggestedKey"));
    }
}

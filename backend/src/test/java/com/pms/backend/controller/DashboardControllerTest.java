package com.pms.backend.controller;

import com.pms.backend.dto.DashboardResponse;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.IDashboardService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.*;

class DashboardControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void getDashboard_ResolvesCurrentUserAndDelegates() {
        IDashboardService dashboardService = mock(IDashboardService.class);
        IUserService userService = mock(IUserService.class);
        DashboardController controller = new DashboardController(dashboardService, userService);

        User user = new User();
        user.setId(1L);
        user.setEmail("u@test.com");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("u@test.com", "N/A"));

        DashboardResponse expected = new DashboardResponse();
        when(userService.getUserByEmail("u@test.com")).thenReturn(user);
        when(dashboardService.getDashboard(user, 99L)).thenReturn(expected);

        var res = controller.getDashboard(99L);
        assertSame(expected, res.getData());
        verify(dashboardService).getDashboard(user, 99L);
    }
}

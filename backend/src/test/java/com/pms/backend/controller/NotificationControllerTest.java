package com.pms.backend.controller;

import com.pms.backend.enu.NotificationType;
import com.pms.backend.model.Notification;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.INotificationService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class NotificationControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allEndpointsDelegateToNotificationService() {
        INotificationService service = mock(INotificationService.class);
        IUserService userService = mock(IUserService.class);
        NotificationController controller = new NotificationController(service, userService);

        User user = new User();
        user.setId(5L);
        user.setEmail("n@test.com");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("n@test.com", "N/A"));
        when(userService.getUserByEmail("n@test.com")).thenReturn(user);

        Notification n = new Notification();
        n.setId(1L);
        n.setType(NotificationType.ASSIGNED);
        n.setTitle("Assigned");
        n.setUser(user);
        when(service.getNotifications(eq(5L), eq("issues"), eq(true), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(n)));

        var pageRes = controller.getNotifications("issues", true, 0, 20);
        assertEquals(1, pageRes.getData().getContent().size());

        when(service.countUnread(5L)).thenReturn(3L);
        assertEquals(3L, controller.getUnreadCount().getData().get("count"));

        assertTrue(controller.markAsReadPost(10L).isSuccess());
        assertTrue(controller.markAsReadPut(11L).isSuccess());
        verify(service).markAsRead(10L, 5L);
        verify(service).markAsRead(11L, 5L);

        assertTrue(controller.markAllAsRead().isSuccess());
        assertTrue(controller.markAllAsReadPut().isSuccess());
        verify(service, times(2)).markAllAsRead(5L);
    }
}

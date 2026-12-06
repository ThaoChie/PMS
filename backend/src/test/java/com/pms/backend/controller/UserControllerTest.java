package com.pms.backend.controller;

import com.pms.backend.dto.ChangePasswordRequest;
import com.pms.backend.dto.UpdateProfileRequest;
import com.pms.backend.model.User;
import com.pms.backend.security.AuthUserPrincipal;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class UserControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allEndpointsDelegateToUserService() {
        IUserService service = mock(IUserService.class);
        UserController controller = new UserController(service);

        assertThrows(IllegalStateException.class, controller::getCurrentUser);

        AuthUserPrincipal principal = new AuthUserPrincipal(4L, "u@test.com", "pw", true, java.util.List.of());
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, "N/A"));

        User user = new User();
        user.setId(4L);
        user.setEmail("u@test.com");
        user.setFullName("User");
        when(service.getUserById(4L)).thenReturn(user);

        assertEquals("u@test.com", controller.getCurrentUser().getData().getEmail());

        UpdateProfileRequest profileReq = new UpdateProfileRequest();
        when(service.updateProfile(4L, profileReq)).thenReturn(user);
        assertEquals(4L, controller.updateProfile(profileReq).getData().getId());

        MockMultipartFile file = new MockMultipartFile("avatar", "a.png", "image/png", new byte[]{1, 2});
        when(service.updateAvatar(4L, file)).thenReturn("/avatars/a.png");
        assertEquals("/avatars/a.png", controller.updateAvatar(file).getData().get("avatarUrl"));

        ChangePasswordRequest pwReq = new ChangePasswordRequest();
        assertTrue(controller.changePasswordPut(pwReq).isSuccess());
        assertTrue(controller.changePasswordPost(pwReq).isSuccess());
        verify(service, times(2)).changePassword(4L, pwReq);

        when(service.searchUsers("u", 10L)).thenReturn(List.of(user));
        assertEquals(1, controller.searchUsers("u", 10L).getData().size());
    }
}

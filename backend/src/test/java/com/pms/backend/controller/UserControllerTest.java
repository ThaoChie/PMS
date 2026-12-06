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

    @Test
    void searchUsersWithProjectIdDeniesNonMember() {
        IUserService service = mock(IUserService.class);
        com.pms.backend.security.ProjectSecurity projectSecurity = mock(com.pms.backend.security.ProjectSecurity.class);
        when(projectSecurity.isMember(2L)).thenReturn(false);
        when(projectSecurity.isMember(10L)).thenReturn(true);

        UserController controller = new UserController(service);
        org.springframework.test.util.ReflectionTestUtils.setField(controller, "projectSecurity", projectSecurity);

        assertThrows(org.springframework.security.access.AccessDeniedException.class,
                () -> controller.searchUsers("@", 2L));
        verify(service, never()).searchUsers(any(), eq(2L));

        User member = new User();
        member.setId(5L);
        member.setEmail("m@test.com");
        member.setFullName("Member");
        when(service.searchUsers("@", 10L)).thenReturn(List.of(member));
        assertEquals(1, controller.searchUsers("@", 10L).getData().size());
    }

    @Test
    void getAvatarHandlesValidationAndStorageCases() {
        IUserService service = mock(IUserService.class);
        UserController controller = new UserController(service);

        assertEquals(400, controller.getAvatar("../secret.png").getStatusCode().value());
        assertEquals(400, controller.getAvatar("dir/a.png").getStatusCode().value());
        assertEquals(404, controller.getAvatar("a.png").getStatusCode().value());

        com.pms.backend.service.interfaces.IFileStorageService storage =
                mock(com.pms.backend.service.interfaces.IFileStorageService.class);
        com.pms.backend.dao.IssueAttachmentRepository attachmentRepo =
                mock(com.pms.backend.dao.IssueAttachmentRepository.class);
        org.springframework.test.util.ReflectionTestUtils.setField(controller, "fileStorageService", storage);
        org.springframework.test.util.ReflectionTestUtils.setField(controller, "attachmentRepository", attachmentRepo);

        when(attachmentRepo.findFirstByFileUrlEndingWith("/attach.png"))
                .thenReturn(java.util.Optional.of(new com.pms.backend.model.IssueAttachment()));
        assertEquals(403, controller.getAvatar("attach.png").getStatusCode().value());

        when(attachmentRepo.findFirstByFileUrlEndingWith("/missing.png")).thenReturn(java.util.Optional.empty());
        when(storage.loadFileData("missing.png")).thenReturn(null);
        assertEquals(404, controller.getAvatar("missing.png").getStatusCode().value());

        when(attachmentRepo.findFirstByFileUrlEndingWith("/doc.pdf")).thenReturn(java.util.Optional.empty());
        when(storage.loadFileData("doc.pdf")).thenReturn(new byte[]{1, 2, 3});
        when(storage.getContentType("doc.pdf")).thenReturn("application/pdf");
        assertEquals(403, controller.getAvatar("doc.pdf").getStatusCode().value());

        when(attachmentRepo.findFirstByFileUrlEndingWith("/avatar.png")).thenReturn(java.util.Optional.empty());
        when(storage.loadFileData("avatar.png")).thenReturn(new byte[]{1, 2, 3});
        when(storage.getContentType("avatar.png")).thenReturn("image/png; charset=utf-8");
        var okResp = controller.getAvatar("avatar.png");
        assertEquals(200, okResp.getStatusCode().value());
        assertEquals("public, max-age=86400", okResp.getHeaders().getCacheControl());
    }
}

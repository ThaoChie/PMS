package com.pms.backend.service;

import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.ChangePasswordRequest;
import com.pms.backend.dto.UpdateProfileRequest;
import com.pms.backend.enu.AuthProvider;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.UserServiceImpl;
import com.pms.backend.service.interfaces.IFileStorageService;
import com.pms.backend.util.FileValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class UserServiceImplTest {

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private IFileStorageService fileStorageService;
    private FileValidator fileValidator;
    private UserServiceImpl service;

    @BeforeEach
    void setup() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        fileStorageService = mock(IFileStorageService.class);
        fileValidator = mock(FileValidator.class);
        service = new UserServiceImpl(userRepository, passwordEncoder, fileStorageService, fileValidator);
    }

    @Test
    void getUserByIdAndEmail_FoundAndNotFound() {
        User u = new User();
        u.setId(1L);
        u.setEmail("a@b.com");
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));
        when(userRepository.findByEmailIgnoreCase("a@b.com")).thenReturn(Optional.of(u));

        assertSame(u, service.getUserById(1L));
        assertSame(u, service.getUserByEmail("a@b.com"));
        assertThrows(ResourceNotFoundException.class, () -> service.getUserById(99L));
        assertThrows(ResourceNotFoundException.class, () -> service.getUserByEmail("x@y.com"));
    }

    @Test
    void updateProfileAndAvatar() {
        User u = new User();
        u.setId(1L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UpdateProfileRequest req = new UpdateProfileRequest();
        req.setFullName("  New Name ");
        req.setPhoneNumber(" 0123 ");
        req.setAvatarUrl(" https://img ");

        User updated = service.updateProfile(1L, req);
        assertEquals("New Name", updated.getFullName());
        assertEquals("0123", updated.getPhoneNumber());
        assertEquals("https://img", updated.getAvatarUrl());

        MockMultipartFile file = new MockMultipartFile("avatar", "a.png", "image/png", new byte[]{1});
        when(fileStorageService.uploadFile(file)).thenReturn("uuid-a.png");
        assertEquals("/api/users/avatars/uuid-a.png", service.updateAvatar(1L, file));
        verify(fileValidator).validateImage(file);

        UpdateProfileRequest blankReq = new UpdateProfileRequest();
        blankReq.setFullName("   ");
        assertThrows(com.pms.backend.exception.ValidationException.class, () -> service.updateProfile(1L, blankReq));
    }

    @Test
    void changePassword_AndSearchUsers() {
        User googleUser = new User();
        googleUser.setId(1L);
        googleUser.setProvider(AuthProvider.GOOGLE);
        when(userRepository.findById(1L)).thenReturn(Optional.of(googleUser));

        ChangePasswordRequest req = new ChangePasswordRequest();
        assertThrows(BusinessException.class, () -> service.changePassword(1L, req));

        User localUser = new User();
        localUser.setId(2L);
        localUser.setProvider(AuthProvider.LOCAL);
        localUser.setPassword("encodedOld");
        when(userRepository.findById(2L)).thenReturn(Optional.of(localUser));

        req.setOldPassword("wrong");
        when(passwordEncoder.matches("wrong", "encodedOld")).thenReturn(false);
        assertThrows(BusinessException.class, () -> service.changePassword(2L, req));

        req.setOldPassword("old");
        req.setNewPassword("123");
        when(passwordEncoder.matches("old", "encodedOld")).thenReturn(true);
        assertThrows(BusinessException.class, () -> service.changePassword(2L, req));

        req.setNewPassword("newPass123");
        when(passwordEncoder.encode("newPass123")).thenReturn("encodedNew");
        service.changePassword(2L, req);
        assertEquals("encodedNew", localUser.getPassword());

        when(userRepository.searchProjectMembers(10L, "abc")).thenReturn(List.of(localUser));
        when(userRepository.searchUsers("abc")).thenReturn(List.of(localUser));
        assertEquals(1, service.searchUsers(" abc ", 10L).size());
        assertEquals(1, service.searchUsers(" abc ", null).size());
    }
}

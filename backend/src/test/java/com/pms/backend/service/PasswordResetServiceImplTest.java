package com.pms.backend.service;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.PasswordResetTokenRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.PasswordResetToken;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.PasswordResetServiceImpl;
import com.pms.backend.service.interfaces.IMailService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PasswordResetServiceImplTest {

    private PasswordResetTokenRepository tokenRepo;
    private UserRepository userRepo;
    private IMailService mailService;
    private PasswordEncoder encoder;
    private PasswordResetServiceImpl service;

    @BeforeEach
    void setup() {
        tokenRepo = mock(PasswordResetTokenRepository.class);
        userRepo = mock(UserRepository.class);
        mailService = mock(IMailService.class);
        encoder = mock(PasswordEncoder.class);
        AppProperties props = new AppProperties();
        props.setFrontendUrl("https://app.test/");
        service = new PasswordResetServiceImpl(tokenRepo, userRepo, mailService, encoder, props);
    }

    @Test
    void requestPasswordReset_ExistingAndNonExistingEmail() {
        when(userRepo.findByEmailIgnoreCase("missing@test.com")).thenReturn(Optional.empty());
        service.requestPasswordReset("missing@test.com");
        verifyNoInteractions(tokenRepo, mailService);

        User u = new User();
        u.setId(1L);
        u.setEmail("u@test.com");
        u.setFullName("User");
        when(userRepo.findByEmailIgnoreCase("u@test.com")).thenReturn(Optional.of(u));

        service.requestPasswordReset("u@test.com");
        verify(tokenRepo).save(any(PasswordResetToken.class));
        verify(mailService).sendMailAsync(eq("u@test.com"), anyString(), eq("reset-password"), anyMap());
    }

    @Test
    void resetPassword_ValidUsedExpiredAndMissing() {
        when(tokenRepo.findByTokenHash(anyString())).thenReturn(Optional.empty());
        assertThrows(BusinessException.class, () -> service.resetPassword("bad", "newPw"));

        PasswordResetToken used = new PasswordResetToken();
        used.setUsed(true);
        when(tokenRepo.findByTokenHash(anyString())).thenReturn(Optional.of(used));
        assertThrows(BusinessException.class, () -> service.resetPassword("used", "newPw"));

        PasswordResetToken expired = new PasswordResetToken();
        expired.setUsed(false);
        expired.setExpiresAt(LocalDateTime.now().minusMinutes(1));
        when(tokenRepo.findByTokenHash(anyString())).thenReturn(Optional.of(expired));
        assertThrows(BusinessException.class, () -> service.resetPassword("exp", "newPw"));

        User u = new User();
        u.setId(1L);
        PasswordResetToken valid = new PasswordResetToken();
        valid.setUsed(false);
        valid.setExpiresAt(LocalDateTime.now().plusMinutes(30));
        valid.setUser(u);
        when(tokenRepo.findByTokenHash(anyString())).thenReturn(Optional.of(valid));
        when(encoder.encode("newPw1")).thenReturn("hashed");

        service.resetPassword("ok", "newPw1");
        assertEquals("hashed", u.getPassword());
        assertTrue(valid.isUsed());
        verify(userRepo).save(u);
        verify(tokenRepo).save(valid);
    }
}

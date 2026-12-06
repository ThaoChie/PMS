package com.pms.backend.service;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.LoginRequest;
import com.pms.backend.dto.TokenResponse;
import com.pms.backend.enu.UserStatus;
import com.pms.backend.exception.UnauthorizedException;
import com.pms.backend.model.User;
import com.pms.backend.security.JwtTokenProvider;
import com.pms.backend.security.LoginRateLimiter;
import com.pms.backend.service.impl.AuthServiceImpl;
import com.pms.backend.service.interfaces.IRefreshTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuthServiceLoginTest {

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private JwtTokenProvider tokenProvider;
    private IRefreshTokenService refreshTokenService;
    private LoginRateLimiter rateLimiter;
    private AuthServiceImpl service;

    @BeforeEach
    void setup() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        tokenProvider = mock(JwtTokenProvider.class);
        refreshTokenService = mock(IRefreshTokenService.class);
        rateLimiter = mock(LoginRateLimiter.class);
        AppProperties props = new AppProperties();
        props.getJwt().setAccessTokenExpirationMs(1800000L);
        service = new AuthServiceImpl(userRepository, passwordEncoder, tokenProvider, refreshTokenService, props, rateLimiter);
    }

    @Test
    void login_SuccessWrongPasswordAndLocked() {
        User u = new User();
        u.setId(1L);
        u.setEmail("u@test.com");
        u.setPassword("hashed");
        u.setStatus(UserStatus.ACTIVE);

        LoginRequest req = new LoginRequest();
        req.setEmail(" U@Test.com ");
        req.setPassword("secret");

        when(userRepository.findByEmailIgnoreCase("u@test.com")).thenReturn(Optional.of(u));
        when(passwordEncoder.matches("secret", "hashed")).thenReturn(true);
        when(tokenProvider.generateToken(1L, "u@test.com")).thenReturn("jwt");
        when(refreshTokenService.createRefreshToken(u)).thenReturn("rt");

        TokenResponse res = service.login(req);
        assertEquals("jwt", res.getAccessToken());
        verify(rateLimiter).recordSuccess("u@test.com");

        // Wrong password
        when(passwordEncoder.matches("secret", "hashed")).thenReturn(false);
        assertThrows(UnauthorizedException.class, () -> service.login(req));
        verify(rateLimiter).recordFailedAttempt("u@test.com");

        // Locked user
        when(passwordEncoder.matches("secret", "hashed")).thenReturn(true);
        u.setStatus(UserStatus.LOCKED);
        assertThrows(UnauthorizedException.class, () -> service.login(req));
    }
}

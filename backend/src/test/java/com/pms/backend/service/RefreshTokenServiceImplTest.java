package com.pms.backend.service;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.RefreshTokenRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.TokenResponse;
import com.pms.backend.exception.UnauthorizedException;
import com.pms.backend.model.RefreshToken;
import com.pms.backend.model.User;
import com.pms.backend.security.JwtTokenProvider;
import com.pms.backend.service.impl.RefreshTokenServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class RefreshTokenServiceImplTest {

    private RefreshTokenRepository refreshTokenRepository;
    private UserRepository userRepository;
    private JwtTokenProvider tokenProvider;
    private AppProperties appProperties;
    private RefreshTokenServiceImpl service;

    @BeforeEach
    void setup() {
        refreshTokenRepository = mock(RefreshTokenRepository.class);
        userRepository = mock(UserRepository.class);
        tokenProvider = mock(JwtTokenProvider.class);
        appProperties = new AppProperties();
        appProperties.getJwt().setAccessTokenExpirationMs(1800000L);
        appProperties.getJwt().setRefreshTokenExpirationMs(86400000L);
        service = new RefreshTokenServiceImpl(refreshTokenRepository, userRepository, tokenProvider, appProperties);
    }

    @Test
    void createRotateAndRevokeRefreshToken() {
        User u = new User();
        u.setId(1L);
        u.setEmail("u@test.com");

        String raw = service.createRefreshToken(u);
        assertNotNull(raw);
        verify(refreshTokenRepository).save(any(RefreshToken.class));

        assertThrows(UnauthorizedException.class, () -> service.rotateRefreshToken(null));
        assertThrows(UnauthorizedException.class, () -> service.rotateRefreshToken("  "));

        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.empty());
        assertThrows(UnauthorizedException.class, () -> service.rotateRefreshToken("missing"));

        RefreshToken revoked = new RefreshToken();
        revoked.setRevoked(true);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(revoked));
        assertThrows(UnauthorizedException.class, () -> service.rotateRefreshToken("revoked"));

        RefreshToken expired = new RefreshToken();
        expired.setRevoked(false);
        expired.setExpiresAt(LocalDateTime.now().minusMinutes(5));
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(expired));
        assertThrows(UnauthorizedException.class, () -> service.rotateRefreshToken("expired"));
        verify(refreshTokenRepository).delete(expired);

        RefreshToken valid = new RefreshToken();
        valid.setRevoked(false);
        valid.setExpiresAt(LocalDateTime.now().plusHours(1));
        valid.setUser(u);
        when(refreshTokenRepository.findByTokenHash(anyString())).thenReturn(Optional.of(valid));
        when(tokenProvider.generateToken(1L, "u@test.com")).thenReturn("new-jwt");

        TokenResponse rotated = service.rotateRefreshToken("valid");
        assertEquals("new-jwt", rotated.getAccessToken());
        assertNotNull(rotated.getRefreshToken());
        assertTrue(valid.isRevoked());

        valid.setRevoked(false);
        service.revokeToken("valid");
        assertTrue(valid.isRevoked());
    }
}

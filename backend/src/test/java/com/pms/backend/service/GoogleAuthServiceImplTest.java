package com.pms.backend.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.GoogleLoginRequest;
import com.pms.backend.dto.TokenResponse;
import com.pms.backend.enu.UserStatus;
import com.pms.backend.exception.UnauthorizedException;
import com.pms.backend.model.User;
import com.pms.backend.security.JwtTokenProvider;
import com.pms.backend.service.impl.GoogleAuthServiceImpl;
import com.pms.backend.service.interfaces.IRefreshTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class GoogleAuthServiceImplTest {

    private UserRepository userRepository;
    private JwtTokenProvider tokenProvider;
    private IRefreshTokenService refreshTokenService;
    private AtomicReference<GoogleIdToken> stubbedToken;
    private GoogleAuthServiceImpl service;

    @BeforeEach
    void setup() {
        userRepository = mock(UserRepository.class);
        tokenProvider = mock(JwtTokenProvider.class);
        refreshTokenService = mock(IRefreshTokenService.class);
        AppProperties appProperties = new AppProperties();
        appProperties.getJwt().setAccessTokenExpirationMs(1800000L);
        stubbedToken = new AtomicReference<>();

        service = new GoogleAuthServiceImpl(userRepository, tokenProvider, refreshTokenService, appProperties) {
            @Override
            protected GoogleIdToken verifyGoogleIdToken(String rawIdToken) {
                return stubbedToken.get();
            }
        };
        ReflectionTestUtils.setField(service, "googleClientId", "client-id");
    }

    @Test
    void loginWithGoogle_BlankTokenThrows() {
        GoogleLoginRequest req = new GoogleLoginRequest();
        req.setIdToken("  ");
        assertThrows(UnauthorizedException.class, () -> service.loginWithGoogle(req));
    }

    @Test
    void loginWithGoogle_CoversNewUserExistingUserUnverifiedAndLocked() {
        GoogleLoginRequest req = new GoogleLoginRequest();
        req.setIdToken("tok");

        // 1. Null idToken
        stubbedToken.set(null);
        assertThrows(UnauthorizedException.class, () -> service.loginWithGoogle(req));

        // 2. Unverified email
        GoogleIdToken idToken = mock(GoogleIdToken.class);
        GoogleIdToken.Payload payload = new GoogleIdToken.Payload();
        payload.setEmail("g@test.com");
        payload.setEmailVerified(false);
        when(idToken.getPayload()).thenReturn(payload);
        stubbedToken.set(idToken);
        assertThrows(UnauthorizedException.class, () -> service.loginWithGoogle(req));

        // 3. New user created
        payload.setEmailVerified(true);
        payload.setSubject("sub-123");
        payload.set("name", "Google User");
        payload.set("picture", "https://pic");
        when(userRepository.findByEmailIgnoreCase("g@test.com")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            if (u.getId() == null) u.setId(10L);
            return u;
        });
        when(tokenProvider.generateToken(10L, "g@test.com")).thenReturn("jwt");
        when(refreshTokenService.createRefreshToken(any())).thenReturn("rt");

        TokenResponse newRes = service.loginWithGoogle(req);
        assertEquals("jwt", newRes.getAccessToken());
        assertEquals("rt", newRes.getRefreshToken());

        // 4. Existing user links googleSub
        User existing = new User();
        existing.setId(20L);
        existing.setEmail("g@test.com");
        existing.setStatus(UserStatus.ACTIVE);
        when(userRepository.findByEmailIgnoreCase("g@test.com")).thenReturn(Optional.of(existing));
        when(tokenProvider.generateToken(20L, "g@test.com")).thenReturn("jwt2");

        TokenResponse existingRes = service.loginWithGoogle(req);
        assertEquals("jwt2", existingRes.getAccessToken());
        assertEquals("sub-123", existing.getGoogleSub());

        // 5. Locked user throws
        existing.setStatus(UserStatus.LOCKED);
        assertThrows(UnauthorizedException.class, () -> service.loginWithGoogle(req));

        // 6. Blank idToken throws
        GoogleLoginRequest blankReq = new GoogleLoginRequest();
        blankReq.setIdToken("   ");
        assertThrows(UnauthorizedException.class, () -> service.loginWithGoogle(blankReq));
    }

    @Test
    void verifyGoogleIdToken_invalidTokenReturnsNullOrThrows() throws Exception {
        GoogleAuthServiceImpl realVerifyService = new GoogleAuthServiceImpl(
                userRepository, tokenProvider, refreshTokenService, new AppProperties());
        GoogleLoginRequest req = new GoogleLoginRequest();
        req.setIdToken("not.a.valid.jwt");
        assertThrows(UnauthorizedException.class, () -> realVerifyService.loginWithGoogle(req));
    }
}

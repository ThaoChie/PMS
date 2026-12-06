package com.pms.backend.controller;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dto.*;
import com.pms.backend.security.RefreshCookieUtil;
import com.pms.backend.service.interfaces.IAuthService;
import com.pms.backend.service.interfaces.IGoogleAuthService;
import com.pms.backend.service.interfaces.IPasswordResetService;
import com.pms.backend.service.interfaces.IRefreshTokenService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class AuthControllerTest {

    private IAuthService authService;
    private IGoogleAuthService googleAuthService;
    private IRefreshTokenService refreshTokenService;
    private IPasswordResetService passwordResetService;
    private RefreshCookieUtil refreshCookieUtil;
    private AppProperties appProperties;
    private AuthController controller;

    @BeforeEach
    void setup() {
        authService = mock(IAuthService.class);
        googleAuthService = mock(IGoogleAuthService.class);
        refreshTokenService = mock(IRefreshTokenService.class);
        passwordResetService = mock(IPasswordResetService.class);
        refreshCookieUtil = mock(RefreshCookieUtil.class);
        appProperties = new AppProperties();
        appProperties.getJwt().setRefreshTokenExpirationMs(86400000L);

        when(refreshCookieUtil.createRefreshCookie(eq("rt-1"), anyLong()))
                .thenReturn(ResponseCookie.from(RefreshCookieUtil.REFRESH_COOKIE_NAME, "rt-1").build());
        when(refreshCookieUtil.deleteRefreshCookie())
                .thenReturn(ResponseCookie.from(RefreshCookieUtil.REFRESH_COOKIE_NAME, "").maxAge(0).build());

        controller = new AuthController(
                authService, googleAuthService, refreshTokenService,
                passwordResetService, refreshCookieUtil, appProperties);
    }

    @Test
    void loginGoogleRegisterRefreshLogoutPasswordReset() {
        TokenResponse tokens = new TokenResponse("at-1", "rt-1", 1800, null);

        LoginRequest loginReq = new LoginRequest();
        when(authService.login(loginReq)).thenReturn(tokens);
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        assertSame(tokens, controller.login(loginReq, res1).getData());
        assertNotNull(res1.getHeader(HttpHeaders.SET_COOKIE));

        GoogleLoginRequest gReq = new GoogleLoginRequest();
        when(googleAuthService.loginWithGoogle(gReq)).thenReturn(tokens);
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        assertSame(tokens, controller.googleLogin(gReq, res2).getData());
        assertNotNull(res2.getHeader(HttpHeaders.SET_COOKIE));

        RegisterRequest regReq = new RegisterRequest();
        UserResponse userResp = new UserResponse();
        when(authService.register(regReq)).thenReturn(userResp);
        assertSame(userResp, controller.register(regReq).getData());

        // Refresh from cookie
        MockHttpServletRequest reqWithCookie = new MockHttpServletRequest();
        reqWithCookie.setCookies(new Cookie(RefreshCookieUtil.REFRESH_COOKIE_NAME, "cookie-rt"));
        when(refreshTokenService.rotateRefreshToken("cookie-rt")).thenReturn(tokens);
        MockHttpServletResponse res3 = new MockHttpServletResponse();
        assertSame(tokens, controller.refresh(reqWithCookie, res3, null).getData());

        // Refresh from body when no cookie
        MockHttpServletRequest reqNoCookie = new MockHttpServletRequest();
        TokenResponse body = new TokenResponse("at", "body-rt", 1800, null);
        when(refreshTokenService.rotateRefreshToken("body-rt")).thenReturn(tokens);
        MockHttpServletResponse res4 = new MockHttpServletResponse();
        assertSame(tokens, controller.refresh(reqNoCookie, res4, body).getData());

        // Logout
        MockHttpServletResponse res5 = new MockHttpServletResponse();
        assertTrue(controller.logout(reqWithCookie, res5).isSuccess());
        verify(refreshTokenService).revokeToken("cookie-rt");
        assertNotNull(res5.getHeader(HttpHeaders.SET_COOKIE));

        // Forgot & Reset password
        ForgotPasswordRequest fpReq = new ForgotPasswordRequest();
        fpReq.setEmail("a@b.com");
        assertTrue(controller.forgotPassword(fpReq).isSuccess());
        verify(passwordResetService).requestPasswordReset("a@b.com");

        ResetPasswordRequest rpReq = new ResetPasswordRequest();
        rpReq.setToken("tok");
        rpReq.setNewPassword("NewPass1!");
        assertTrue(controller.resetPassword(rpReq).isSuccess());
        verify(passwordResetService).resetPassword("tok", "NewPass1!");
    }
}

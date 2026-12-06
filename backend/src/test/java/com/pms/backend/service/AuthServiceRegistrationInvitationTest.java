package com.pms.backend.service;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.InvitationRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.RegisterRequest;
import com.pms.backend.dto.UserResponse;
import com.pms.backend.enu.InvitationStatus;
import com.pms.backend.enu.NotificationType;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.enu.ProjectStatus;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.Project;
import com.pms.backend.model.User;
import com.pms.backend.security.JwtTokenProvider;
import com.pms.backend.security.LoginRateLimiter;
import com.pms.backend.service.impl.AuthServiceImpl;
import com.pms.backend.service.interfaces.INotificationService;
import com.pms.backend.service.interfaces.IRefreshTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class AuthServiceRegistrationInvitationTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtTokenProvider tokenProvider;
    @Mock private IRefreshTokenService refreshTokenService;
    @Mock private AppProperties appProperties;
    @Mock private LoginRateLimiter loginRateLimiter;
    @Mock private InvitationRepository invitationRepository;
    @Mock private INotificationService notificationService;

    private AuthServiceImpl authService;

    @BeforeEach
    void setUp() {
        authService = new AuthServiceImpl(
                userRepository,
                passwordEncoder,
                tokenProvider,
                refreshTokenService,
                appProperties,
                loginRateLimiter
        );
        ReflectionTestUtils.setField(authService, "invitationRepository", invitationRepository);
        ReflectionTestUtils.setField(authService, "notificationService", notificationService);
    }

    @Test
    @DisplayName("register: giữ lời mời hợp lệ ở trạng thái PENDING, tạo thông báo INVITE_RECEIVED và hủy/hết hạn lời mời không hợp lệ")
    void register_keepsValidPendingAndInvalidatesClosedOrExpired() {
        String email = "newtester01@gmail.com";
        RegisterRequest req = new RegisterRequest();
        req.setEmail(email);
        req.setFullName("New Tester");
        req.setPassword("Password123@");

        when(userRepository.findByEmailIgnoreCase(email)).thenReturn(Optional.empty());
        when(passwordEncoder.encode("Password123@")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(500L);
            return u;
        });

        User pm = new User();
        pm.setId(1L);
        pm.setFullName("PM User");

        Project activeProject = new Project();
        activeProject.setId(10L);
        activeProject.setName("Active Project");
        activeProject.setStatus(ProjectStatus.ACTIVE);

        Project closedProject = new Project();
        closedProject.setId(11L);
        closedProject.setName("Closed Project");
        closedProject.setStatus(ProjectStatus.CLOSED);

        Invitation validInv = new Invitation();
        validInv.setId(101L);
        validInv.setProject(activeProject);
        validInv.setEmail(email);
        validInv.setRole(ProjectRole.MEMBER);
        validInv.setStatus(InvitationStatus.PENDING);
        validInv.setExpiresAt(LocalDateTime.now().plusDays(5));
        validInv.setInvitedBy(pm);

        Invitation closedInv = new Invitation();
        closedInv.setId(102L);
        closedInv.setProject(closedProject);
        closedInv.setEmail(email);
        closedInv.setRole(ProjectRole.MEMBER);
        closedInv.setStatus(InvitationStatus.PENDING);
        closedInv.setExpiresAt(LocalDateTime.now().plusDays(5));
        closedInv.setInvitedBy(pm);

        Invitation expiredInv = new Invitation();
        expiredInv.setId(103L);
        expiredInv.setProject(activeProject);
        expiredInv.setEmail(email);
        expiredInv.setRole(ProjectRole.MEMBER);
        expiredInv.setStatus(InvitationStatus.PENDING);
        expiredInv.setExpiresAt(LocalDateTime.now().minusHours(2));
        expiredInv.setInvitedBy(pm);

        when(invitationRepository.findByEmailIgnoreCaseAndStatus(email, InvitationStatus.PENDING))
                .thenReturn(List.of(validInv, closedInv, expiredInv));

        UserResponse res = authService.register(req);

        assertNotNull(res);
        assertEquals(email, res.getEmail());

        // Lời mời hợp lệ tự động ACCEPTED và thông báo INVITE_RESPONDED cho người mời (BUG-144)
        assertEquals(InvitationStatus.ACCEPTED, validInv.getStatus());
        // Lời mời dự án đóng -> CANCELLED, lời mời quá hạn -> EXPIRED
        assertEquals(InvitationStatus.CANCELLED, closedInv.getStatus());
        assertEquals(InvitationStatus.EXPIRED, expiredInv.getStatus());

        verify(invitationRepository, times(1)).save(closedInv);
        verify(invitationRepository, times(1)).save(expiredInv);
        verify(invitationRepository, times(1)).save(validInv);

        // Gửi thông báo INVITE_RESPONDED cho người mời của lời mời hợp lệ
        verify(notificationService, times(1)).notify(
                eq(NotificationType.INVITE_RESPONDED),
                anyList(),
                contains("Active Project"),
                contains("Thành viên"),
                eq("/projects/10/members"),
                eq("101"),
                any()
        );
    }

    @Test
    @DisplayName("register validate email/password/duplicate và fallback fullName")
    public void testRegisterValidationAndNameFallback() {
        RegisterRequest badEmail = new RegisterRequest();
        badEmail.setEmail("invalid-email");
        badEmail.setPassword("secret123");
        assertThrows(com.pms.backend.exception.ValidationException.class, () -> authService.register(badEmail));

        RegisterRequest shortPw = new RegisterRequest();
        shortPw.setEmail("ok@test.com");
        shortPw.setPassword("123");
        assertThrows(com.pms.backend.exception.ValidationException.class, () -> authService.register(shortPw));

        RegisterRequest dup = new RegisterRequest();
        dup.setEmail("dup@test.com");
        dup.setPassword("secret123");
        when(userRepository.findByEmailIgnoreCase("dup@test.com")).thenReturn(Optional.of(new User()));
        assertThrows(com.pms.backend.exception.BusinessException.class, () -> authService.register(dup));

        RegisterRequest noName = new RegisterRequest();
        noName.setEmail("alice@test.com");
        noName.setPassword("secret123");
        when(userRepository.findByEmailIgnoreCase("alice@test.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("secret123")).thenReturn("hash");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(77L);
            return u;
        });
        UserResponse res = authService.register(noName);
        assertEquals("alice", res.getFullName());
    }
}

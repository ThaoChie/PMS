package com.pms.backend.service.impl;

import com.pms.backend.service.interfaces.*;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dao.InvitationRepository;
import com.pms.backend.dto.LoginRequest;
import com.pms.backend.dto.RegisterRequest;
import com.pms.backend.dto.TokenResponse;
import com.pms.backend.dto.UserResponse;
import com.pms.backend.enu.AuthProvider;
import com.pms.backend.enu.UserStatus;
import com.pms.backend.enu.InvitationStatus;
import com.pms.backend.enu.NotificationType;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.enu.ProjectStatus;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.UnauthorizedException;
import com.pms.backend.model.User;
import com.pms.backend.model.Invitation;
import com.pms.backend.security.JwtTokenProvider;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class AuthServiceImpl implements IAuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider tokenProvider;
    private final IRefreshTokenService refreshTokenService;
    private final AppProperties appProperties;
    private final com.pms.backend.security.LoginRateLimiter loginRateLimiter;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private InvitationRepository invitationRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private INotificationService notificationService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private IInvitationService invitationService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pms.backend.dao.ProjectMemberRepository memberRepository;

    public AuthServiceImpl(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       JwtTokenProvider tokenProvider,
                       IRefreshTokenService refreshTokenService,
                       AppProperties appProperties,
                       com.pms.backend.security.LoginRateLimiter loginRateLimiter) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tokenProvider = tokenProvider;
        this.refreshTokenService = refreshTokenService;
        this.appProperties = appProperties;
        this.loginRateLimiter = loginRateLimiter;
    }

    @Transactional
    public TokenResponse login(LoginRequest request) {
        String email = request.getEmail() != null ? request.getEmail().trim().toLowerCase() : "";
        loginRateLimiter.checkBlocked(email);

        User user = userRepository.findByEmailIgnoreCase(email)
                .orElse(null);

        if (user == null || user.getPassword() == null || !passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            loginRateLimiter.recordFailedAttempt(email);
            throw new UnauthorizedException("Email và/hoặc mật khẩu chưa đúng");
        }

        if (user.getStatus() == UserStatus.LOCKED) {
            throw new UnauthorizedException("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.");
        }

        loginRateLimiter.recordSuccess(email);

        String accessToken = tokenProvider.generateToken(user.getId(), user.getEmail());
        String refreshToken = refreshTokenService.createRefreshToken(user);

        return new TokenResponse(
                accessToken,
                refreshToken,
                appProperties.getJwt().getAccessTokenExpirationMs() / 1000,
                UserResponse.from(user)
        );
    }

    @Transactional
    public UserResponse register(RegisterRequest request) {
        String email = request.getEmail() != null ? request.getEmail().trim().toLowerCase() : "";
        if (email.isEmpty() || !email.matches("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")) {
            throw new com.pms.backend.exception.ValidationException("Email không đúng định dạng");
        }
        String rawPassword = request.getPassword();
        if (rawPassword == null || rawPassword.isBlank() || rawPassword.length() < 6) {
            throw new com.pms.backend.exception.ValidationException("Mật khẩu phải có ít nhất 6 ký tự");
        }
        if (userRepository.findByEmailIgnoreCase(email).isPresent()) {
            throw new BusinessException("Email này đã được đăng ký trong hệ thống");
        }

        User user = new User();
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        String rawName = request.getFullName();
        if (rawName == null || rawName.isBlank()) {
            rawName = request.getName();
        }
        if (rawName == null || rawName.isBlank()) {
            rawName = email.contains("@") ? email.substring(0, email.indexOf("@")) : "Thành viên";
        }
        user.setFullName(rawName.trim());
        user.setProvider(AuthProvider.LOCAL);
        user.setStatus(UserStatus.ACTIVE);

        user = userRepository.save(user);

        // Sync pending invitations for the newly registered email (BUG-144):
        // - Cancel invitations for closed projects, expire overdue ones
        // - Auto-accept valid pending invitations, add user to ProjectMember, and notify inviter
        if (invitationService != null) {
            try {
                invitationService.processPendingInvitationsForNewUser(user);
            } catch (Exception ignored) {}
        } else if (invitationRepository != null) {
            try {
                LocalDateTime now = LocalDateTime.now();
                List<Invitation> pendingInvs = invitationRepository.findByEmailIgnoreCaseAndStatus(email, InvitationStatus.PENDING);
                for (Invitation inv : pendingInvs) {
                    if (inv.getProject() != null && inv.getProject().getStatus() == ProjectStatus.CLOSED) {
                        inv.setStatus(InvitationStatus.CANCELLED);
                        invitationRepository.save(inv);
                        continue;
                    }
                    if (inv.getExpiresAt() != null && inv.getExpiresAt().isBefore(now)) {
                        inv.setStatus(InvitationStatus.EXPIRED);
                        invitationRepository.save(inv);
                        continue;
                    }
                    ProjectRole invitedRole = inv.getRole() != null ? inv.getRole() : ProjectRole.MEMBER;
                    if (memberRepository != null && inv.getProject() != null
                            && !memberRepository.existsByProjectIdAndUserId(inv.getProject().getId(), user.getId())) {
                        com.pms.backend.model.ProjectMember member = new com.pms.backend.model.ProjectMember();
                        member.setProject(inv.getProject());
                        member.setUser(user);
                        member.setRole(invitedRole);
                        memberRepository.save(member);
                    }
                    inv.setStatus(InvitationStatus.ACCEPTED);
                    invitationRepository.save(inv);
                    if (notificationService != null && inv.getProject() != null && inv.getInvitedBy() != null) {
                        notificationService.notify(
                                NotificationType.INVITE_RESPONDED,
                                List.of(inv.getInvitedBy()),
                                "Thành viên mới đã tham gia dự án " + inv.getProject().getName(),
                                user.getFullName() + " (" + user.getEmail() + ") đã đăng ký và tham gia dự án "
                                        + inv.getProject().getName() + " với vai trò " + invitedRole.getVietnameseLabel(),
                                "/projects/" + inv.getProject().getId() + "/members",
                                String.valueOf(inv.getId()),
                                user
                        );
                    }
                }
            } catch (Exception ignored) {}
        }

        return UserResponse.from(user);
    }
}

package com.pms.backend.service.impl;

import com.pms.backend.service.interfaces.*;

import com.pms.backend.dao.PasswordResetTokenRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.PasswordResetToken;
import com.pms.backend.model.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.pms.backend.config.AppProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class PasswordResetServiceImpl implements IPasswordResetService {

    private static final Logger log = LoggerFactory.getLogger(PasswordResetServiceImpl.class);

    private final PasswordResetTokenRepository tokenRepository;
    private final UserRepository userRepository;
    private final IMailService mailService;
    private final PasswordEncoder passwordEncoder;
    private final AppProperties appProperties;

    public PasswordResetServiceImpl(PasswordResetTokenRepository tokenRepository,
                                UserRepository userRepository,
                                IMailService mailService,
                                PasswordEncoder passwordEncoder,
                                AppProperties appProperties) {
        this.tokenRepository = tokenRepository;
        this.userRepository = userRepository;
        this.mailService = mailService;
        this.passwordEncoder = passwordEncoder;
        this.appProperties = appProperties;
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 algorithm not found", e);
        }
    }

    @Transactional
    public void requestPasswordReset(String email) {
        Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);
        if (userOpt.isEmpty()) {
            // Always return silently to prevent email enumeration (T1.13)
            log.info("Password reset requested for non-existent email: {}", email);
            return;
        }

        User user = userOpt.get();
        if (user.getProvider() == com.pms.backend.enu.AuthProvider.GOOGLE) {
            throw new BusinessException("Tài khoản này sử dụng đăng nhập Google và không đặt lại mật khẩu tại đây");
        }
        String rawToken = UUID.randomUUID().toString();
        String tokenHash = hashToken(rawToken);

        PasswordResetToken resetToken = new PasswordResetToken();
        resetToken.setUser(user);
        resetToken.setTokenHash(tokenHash);
        resetToken.setExpiresAt(LocalDateTime.now().plusMinutes(60)); // 60 min validity
        resetToken.setUsed(false);

        tokenRepository.save(resetToken);

        // Send email with reset URL
        String frontendBase = appProperties.getFrontendUrl() != null ? org.springframework.util.StringUtils.trimTrailingCharacter(appProperties.getFrontendUrl(), '/') : "https://pms-chi-self.vercel.app";
        String resetUrl = frontendBase + "/reset-password?token=" + rawToken;
        mailService.sendMailAsync(
                user.getEmail(),
                "[EPMS] Yêu cầu đặt lại mật khẩu",
                "reset-password",
                Map.of(
                        "recipientName", user.getFullName(),
                        "resetUrl", resetUrl
                )
        );
    }

    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        String tokenHash = hashToken(rawToken);
        PasswordResetToken resetToken = tokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new BusinessException("Mã đặt lại mật khẩu không hợp lệ hoặc không tồn tại"));

        if (resetToken.isUsed()) {
            throw new BusinessException("Mã đặt lại mật khẩu này đã được sử dụng");
        }

        if (resetToken.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BusinessException("Mã đặt lại mật khẩu đã hết hạn (chỉ có hiệu lực trong 60 phút)");
        }

        User user = resetToken.getUser();
        if (user.getProvider() == com.pms.backend.enu.AuthProvider.GOOGLE) {
            throw new BusinessException("Tài khoản đăng nhập bằng Google không thể đặt mật khẩu nội bộ tại đây");
        }
        if (newPassword == null || newPassword.length() < 6) {
            throw new com.pms.backend.exception.ValidationException("Mật khẩu mới phải có ít nhất 6 ký tự");
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        resetToken.setUsed(true);
        tokenRepository.save(resetToken);
    }
}

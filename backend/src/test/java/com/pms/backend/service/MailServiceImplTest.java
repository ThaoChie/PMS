package com.pms.backend.service;

import com.pms.backend.config.AppProperties;
import com.pms.backend.service.impl.MailServiceImpl;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.mail.MailProperties;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.thymeleaf.context.Context;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class MailServiceImplTest {

    private JavaMailSenderImpl mailSender;
    private AppProperties appProperties;
    private MailProperties mailProperties;
    private Map<String, String> envMap;
    private HttpURLConnection mockConn;
    private MailServiceImpl service;

    @BeforeEach
    void setup() {
        mailSender = mock(JavaMailSenderImpl.class);
        appProperties = new AppProperties();
        appProperties.getMail().setFrom("no-reply@epms.com");
        mailProperties = new MailProperties();
        mailProperties.setHost("localhost");
        mailProperties.setPort(587);
        mailProperties.setUsername("user@gmail.com");
        mailProperties.setPassword("pass");
        envMap = new HashMap<>();
        mockConn = mock(HttpURLConnection.class);

        when(mailSender.getUsername()).thenReturn("user@gmail.com");
        when(mailSender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));

        service = new MailServiceImpl(mailSender, null, appProperties, mailProperties) {
            @Override
            protected String getEnv(String name) {
                return envMap.get(name);
            }

            @Override
            protected HttpURLConnection openConnection(String url) {
                return mockConn;
            }

            @Override
            protected String renderTemplate(String templateName, Context context) {
                return "<p>Hi</p>";
            }
        };
    }

    @Test
    void sendMailSyncAndAsync_ViaSmtpAndFallback() throws Exception {
        service.sendMailSync("to@test.com", "Sub", "test", Map.of("k", "v"));
        verify(mailSender).send(any(MimeMessage.class));

        // Primary fails -> fallback also fails (localhost) -> sendMailAsync swallows exception
        doThrow(new RuntimeException("SMTP down")).when(mailSender).send(any(MimeMessage.class));
        service.sendMailAsync("to@test.com", "Sub", "test", null);
        assertThrows(Exception.class, () -> service.sendMailSync("to@test.com", "Sub", "test", null));
    }

    @Test
    void sendMailSync_ViaBrevoAndResendSuccessAndError() throws Exception {
        // Brevo 200 OK
        envMap.put("BREVO_API_KEY", "brevo-key");
        when(mockConn.getOutputStream()).thenReturn(new ByteArrayOutputStream());
        when(mockConn.getResponseCode()).thenReturn(201);
        service.sendMailSync("to@test.com", "Sub", "test", Map.of());

        // Brevo 400 -> falls back to Resend 200 OK
        envMap.put("RESEND_API_KEY", "resend-key");
        when(mockConn.getResponseCode()).thenReturn(400, 200);
        when(mockConn.getErrorStream()).thenReturn(new ByteArrayInputStream("bad".getBytes(StandardCharsets.UTF_8)));
        service.sendMailSync("to@test.com", "Sub", "test", Map.of());

        // Resend 500 -> falls back to SMTP
        appProperties.getMail().setFrom("custom@domain.com");
        when(mockConn.getResponseCode()).thenReturn(400, 500);
        when(mockConn.getErrorStream()).thenReturn(
                new ByteArrayInputStream("b".getBytes(StandardCharsets.UTF_8)),
                new ByteArrayInputStream("r".getBytes(StandardCharsets.UTF_8)));
        service.sendMailSync("to@test.com", "Sub", "test", Map.of());
        verify(mailSender).send(any(MimeMessage.class));
    }
}

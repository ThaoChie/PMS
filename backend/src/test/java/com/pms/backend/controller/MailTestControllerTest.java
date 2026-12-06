package com.pms.backend.controller;

import com.pms.backend.config.AppProperties;
import com.pms.backend.service.interfaces.IMailService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.mail.MailProperties;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class MailTestControllerTest {

    @Test
    void testMail_SuccessAndErrorHints() throws Exception {
        IMailService mailService = mock(IMailService.class);
        MailProperties mailProps = new MailProperties();
        mailProps.setHost("smtp.gmail.com");
        mailProps.setPort(587);
        mailProps.setUsername("sender@gmail.com");
        mailProps.setPassword("secretpassword1234");
        AppProperties appProps = new AppProperties();

        MailTestController controller = new MailTestController(mailService, mailProps, appProps);

        var okRes = controller.testMail("target@test.com");
        assertEquals(HttpStatus.OK, okRes.getStatusCode());
        assertEquals(Boolean.TRUE, okRes.getBody().get("success"));
        assertEquals("target@test.com", okRes.getBody().get("testedRecipient"));

        // Auth failure 535 hint
        doThrow(new RuntimeException("535 AuthenticationFailed"))
                .when(mailService).sendMailSync(eq("sender@gmail.com"), anyString(), eq("invitation"), anyMap());
        var authErr = controller.testMail(null);
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, authErr.getStatusCode());
        assertEquals(Boolean.FALSE, authErr.getBody().get("success"));
        assertTrue(authErr.getBody().get("diagnosticHint").toString().contains("535"));

        // Timeout hint
        mailProps.setUsername(null);
        doThrow(new RuntimeException("ConnectException: timed out", new RuntimeException("timeout")))
                .when(mailService).sendMailSync(eq("phuongthao.me69@gmail.com"), anyString(), eq("invitation"), anyMap());
        var timeoutErr = controller.testMail("  ");
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, timeoutErr.getStatusCode());
        assertTrue(timeoutErr.getBody().get("diagnosticHint").toString().contains("SMTP"));

        // Generic error hint
        doThrow(new RuntimeException("Unexpected"))
                .when(mailService).sendMailSync(eq("other@test.com"), anyString(), eq("invitation"), anyMap());
        var genericErr = controller.testMail("other@test.com");
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, genericErr.getStatusCode());
        assertNotNull(genericErr.getBody().get("diagnosticHint"));
    }
}

package com.pms.backend.service;

import com.pms.backend.dao.AuditLogRepository;
import com.pms.backend.model.AuditLog;
import com.pms.backend.service.impl.AuditServiceImpl;
import com.pms.backend.service.impl.ProjectEventService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuditServiceImplTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void log_SavesAuditAndPublishesEventAndSwallowsErrors() {
        AuditLogRepository repo = mock(AuditLogRepository.class);
        ProjectEventService eventService = mock(ProjectEventService.class);
        AuditServiceImpl service = new AuditServiceImpl(repo);
        ReflectionTestUtils.setField(service, "projectEventService", eventService);

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("admin@test.com", "N/A"));

        service.log("CREATE", "ISSUE", 10L, 1L, null, "{\"k\":\"v\"}");
        verify(repo).save(any(AuditLog.class));
        verify(eventService).publishProjectEvent(1L, "ISSUE", "CREATE", null, 10L);

        doThrow(new RuntimeException("db down")).when(repo).save(any());
        service.log("UPDATE", "ISSUE", 10L, null, "a", "b");
    }
}

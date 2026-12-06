package com.pms.backend.service;

import com.pms.backend.service.impl.ProjectEventService;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.assertNotNull;

class ProjectEventServiceTest {

    @Test
    void subscribePublishHeartbeatAndTransactionSync() {
        ProjectEventService service = new ProjectEventService();

        SseEmitter emitter = service.subscribe(10L);
        assertNotNull(emitter);

        // Complete emitter so next send/heartbeat triggers removeEmitter
        emitter.complete();

        service.publishIssueEvent(null, "create", "PMS-1", 1L);
        service.publishIssueEvent(10L, "create", "PMS-1", 1L);

        SseEmitter emitter2 = service.subscribe(11L);
        emitter2.complete();
        service.sendHeartbeat();

        // Active transaction path
        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            service.publishProjectEvent(10L, "PROJECT", "update", null, 10L);
            for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
                sync.afterCommit();
            }
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
            TransactionSynchronizationManager.clearSynchronization();
        }
    }
}

package com.pms.backend.service.impl;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Broadcasts real-time Server-Sent Events (SSE) per project so connected members'
 * Dashboard, Kanban Board, and Issue List auto-refresh when another member creates,
 * updates, transitions, assigns, or deletes an issue.
 */
@Service
public class ProjectEventService {

    private static final Logger log = LoggerFactory.getLogger(ProjectEventService.class);
    private static final long EMITTER_TIMEOUT_MS = 300_000L; // 5 minutes (client auto-reconnects)

    private final ConcurrentHashMap<Long, CopyOnWriteArrayList<SseEmitter>> emittersByProject = new ConcurrentHashMap<>();

    public SseEmitter subscribe(Long projectId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        CopyOnWriteArrayList<SseEmitter> list = emittersByProject.computeIfAbsent(projectId, k -> new CopyOnWriteArrayList<>());
        list.add(emitter);

        Runnable cleanup = () -> removeEmitter(projectId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ex -> cleanup.run());

        try {
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data(Map.of("projectId", String.valueOf(projectId))));
        } catch (IOException ex) {
            cleanup.run();
        }
        return emitter;
    }

    public void publishIssueEvent(Long projectId, String action, String issueKey, Long issueId) {
        publishEvent(projectId, "issue-changed", "ISSUE", action, issueKey, issueId);
    }

    public void publishProjectEvent(Long projectId, String entity, String action, String issueKey, Long issueId) {
        publishEvent(projectId, "project-changed", entity, action, issueKey, issueId);
    }

    private void publishEvent(Long projectId, String eventName, String entity, String action, String issueKey, Long issueId) {
        if (projectId == null) return;

        Runnable broadcast = () -> doBroadcast(projectId, eventName, entity, action, issueKey, issueId);

        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    broadcast.run();
                }
            });
        } else {
            broadcast.run();
        }
    }

    private void doBroadcast(Long projectId, String eventName, String entity, String action, String issueKey, Long issueId) {
        List<SseEmitter> list = emittersByProject.get(projectId);
        if (list == null || list.isEmpty()) return;

        Map<String, Object> payload = Map.of(
                "projectId", String.valueOf(projectId),
                "entity", entity != null ? entity : "PROJECT",
                "action", action != null ? action : "update",
                "issueKey", issueKey != null ? issueKey : "",
                "issueId", issueId != null ? String.valueOf(issueId) : ""
        );

        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event()
                        .name(eventName)
                        .data(payload));
            } catch (Exception ex) {
                removeEmitter(projectId, emitter);
            }
        }
    }

    @Scheduled(fixedDelay = 25_000L)
    public void sendHeartbeat() {
        for (Map.Entry<Long, CopyOnWriteArrayList<SseEmitter>> entry : emittersByProject.entrySet()) {
            Long projectId = entry.getKey();
            for (SseEmitter emitter : entry.getValue()) {
                try {
                    emitter.send(SseEmitter.event().name("ping").data("ok"));
                } catch (Exception ex) {
                    removeEmitter(projectId, emitter);
                }
            }
        }
    }

    private void removeEmitter(Long projectId, SseEmitter emitter) {
        CopyOnWriteArrayList<SseEmitter> list = emittersByProject.get(projectId);
        if (list != null) {
            list.remove(emitter);
            if (list.isEmpty()) {
                emittersByProject.remove(projectId, list);
            }
        }
        try {
            emitter.complete();
        } catch (Exception ignored) {
            log.trace("Ignoring emitter.complete() error during cleanup");
        }
    }
}

package com.pms.backend.controller;

import com.pms.backend.service.impl.ProjectEventService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
public class ProjectEventController {

    private final ProjectEventService projectEventService;

    public ProjectEventController(ProjectEventService projectEventService) {
        this.projectEventService = projectEventService;
    }

    @GetMapping(value = {"/api/projects/{projectId}/events", "/projects/{projectId}/events"}, produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @PreAuthorize("@projectSecurity.isMember(#projectId)")
    public SseEmitter streamProjectEvents(@PathVariable Long projectId, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        return projectEventService.subscribe(projectId);
    }
}

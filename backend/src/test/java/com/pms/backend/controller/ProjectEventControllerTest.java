package com.pms.backend.controller;

import com.pms.backend.service.impl.ProjectEventService;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.*;

class ProjectEventControllerTest {

    @Test
    void streamProjectEvents_SetsHeadersAndSubscribes() {
        ProjectEventService service = mock(ProjectEventService.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        SseEmitter emitter = new SseEmitter();
        when(service.subscribe(42L)).thenReturn(emitter);

        ProjectEventController controller = new ProjectEventController(service);
        SseEmitter result = controller.streamProjectEvents(42L, response);

        assertSame(emitter, result);
        verify(response).setHeader("Cache-Control", "no-cache, no-transform");
        verify(response).setHeader("X-Accel-Buffering", "no");
        verify(service).subscribe(42L);
    }
}

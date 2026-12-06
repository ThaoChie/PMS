package com.pms.backend.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;

class HealthControllerTest {

    @Test
    void healthCheck_ReturnsUpAndTimestamp() {
        HealthController controller = new HealthController();
        var res = controller.healthCheck();

        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertNotNull(res.getBody());
        assertEquals("UP", res.getBody().get("status"));
        assertNotNull(res.getBody().get("timestamp"));
    }
}

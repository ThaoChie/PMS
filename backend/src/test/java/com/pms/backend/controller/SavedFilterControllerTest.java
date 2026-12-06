package com.pms.backend.controller;

import com.pms.backend.dto.CreateFilterRequest;
import com.pms.backend.dto.SavedFilterResponse;
import com.pms.backend.dto.ShareFilterRequest;
import com.pms.backend.dto.SubscriptionRequest;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.ISavedFilterService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SavedFilterControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allEndpointsDelegateToSavedFilterService() {
        ISavedFilterService service = mock(ISavedFilterService.class);
        IUserService userService = mock(IUserService.class);
        SavedFilterController controller = new SavedFilterController(service, userService);

        User user = new User();
        user.setId(3L);
        user.setEmail("f@test.com");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("f@test.com", "N/A"));
        when(userService.getUserByEmail("f@test.com")).thenReturn(user);

        SavedFilterResponse resp = new SavedFilterResponse();
        when(service.getAccessibleFilters(user)).thenReturn(List.of(resp));
        assertEquals(1, controller.getAccessibleFilters().getData().size());

        when(service.getFilterById(10L, user)).thenReturn(resp);
        assertSame(resp, controller.getFilterById(10L).getData());

        CreateFilterRequest req = new CreateFilterRequest();
        when(service.createFilter(req, user)).thenReturn(resp);
        assertSame(resp, controller.createFilter(req).getData());

        when(service.updateFilter(10L, req, user)).thenReturn(resp);
        assertSame(resp, controller.updateFilter(10L, req).getData());

        assertTrue(controller.deleteFilter(10L).isSuccess());
        verify(service).deleteFilter(10L, user);

        ShareFilterRequest shareReq = new ShareFilterRequest();
        shareReq.setUserIds(List.of(1L, 2L));
        assertTrue(controller.shareFilter(10L, shareReq).isSuccess());
        verify(service).shareFilter(10L, List.of(1L, 2L), user);

        SubscriptionRequest subReq = new SubscriptionRequest();
        subReq.setFrequency("DAILY");
        subReq.setSendHour(9);
        assertTrue(controller.updateSubscription(10L, subReq).isSuccess());
        verify(service).updateSubscription(10L, "DAILY", 9, user);

        assertTrue(controller.cancelSubscription(10L).isSuccess());
        verify(service).cancelSubscription(10L, user);
    }
}

package com.pms.backend.controller;

import com.pms.backend.dto.CreateCustomFieldRequest;
import com.pms.backend.dto.CustomFieldDto;
import com.pms.backend.dto.UpdateCustomFieldRequest;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.ICustomFieldService;
import com.pms.backend.service.interfaces.IUserService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CustomFieldControllerTest {

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allEndpointsDelegateToCustomFieldService() {
        ICustomFieldService service = mock(ICustomFieldService.class);
        IUserService userService = mock(IUserService.class);
        CustomFieldController controller = new CustomFieldController(service, userService);

        User user = new User();
        user.setId(1L);
        user.setEmail("u@test.com");
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("u@test.com", "N/A"));
        when(userService.getUserByEmail("u@test.com")).thenReturn(user);

        CustomFieldDto dto = new CustomFieldDto();
        when(service.getCustomFields(10L)).thenReturn(List.of(dto));
        assertEquals(1, controller.getProjectCustomFields(10L).getData().size());

        CreateCustomFieldRequest createReq = new CreateCustomFieldRequest();
        when(service.createCustomField(10L, createReq, user)).thenReturn(dto);
        assertSame(dto, controller.createCustomField(10L, createReq).getData());

        UpdateCustomFieldRequest updateReq = new UpdateCustomFieldRequest();
        when(service.updateCustomField(10L, 5L, updateReq, user)).thenReturn(dto);
        assertSame(dto, controller.updateCustomField(10L, 5L, updateReq).getData());

        var delRes = controller.deleteCustomField(10L, 5L);
        assertTrue(delRes.isSuccess());
        verify(service).deleteCustomField(10L, 5L, user);
    }
}

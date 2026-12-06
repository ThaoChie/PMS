package com.pms.backend.service;

import com.pms.backend.dto.DashboardResponse;
import com.pms.backend.dto.SubtaskResponse;
import com.pms.backend.enu.NotificationType;
import com.pms.backend.model.Issue;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.*;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;

import java.time.LocalDate;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ServiceInterfacesDefaultMethodsTest {

    @Test
    void allServiceInterfaceDefaultMethodsDelegateProperly() {
        User u = new User();
        Issue i = new Issue();

        IWorkflowService wf = mock(IWorkflowService.class, Answers.CALLS_REAL_METHODS);
        when(wf.executeTransition("K-1", 1L, Map.of(), "c", false, u)).thenReturn(i);
        when(wf.approveIssue("K-1", null, "c", false, u)).thenReturn(i);
        when(wf.rejectIssue("K-1", "r", false, u)).thenReturn(i);
        assertSame(i, wf.executeTransition("K-1", 1L, Map.of(), "c", u));
        assertSame(i, wf.approveIssue("K-1", "c", u));
        assertSame(i, wf.approveIssue("K-1", "c", false, u));
        assertSame(i, wf.rejectIssue("K-1", "r", u));

        IIssueService issueSvc = mock(IIssueService.class, Answers.CALLS_REAL_METHODS);
        SubtaskResponse sub = new SubtaskResponse();
        when(issueSvc.createSubtask("K-1", "s", 1L, LocalDate.now(), u)).thenReturn(sub);
        assertSame(sub, issueSvc.createSubtask("K-1", "s", 1L, LocalDate.now(), Map.of(), u));

        ICustomFieldService cf = mock(ICustomFieldService.class, Answers.CALLS_REAL_METHODS);
        cf.validateAndSaveIssueCustomFields(i, Map.of(), true);
        verify(cf).validateAndSaveIssueCustomFields(i, Map.of());

        INotificationService notif = mock(INotificationService.class, Answers.CALLS_REAL_METHODS);
        notif.markAsReadByTypeAndData(1L, NotificationType.ASSIGNED, "K-1");

        ISavedFilterService sf = mock(ISavedFilterService.class, Answers.CALLS_REAL_METHODS);
        sf.updateSubscription(1L, "DAILY", 8, u);
        verify(sf).updateSubscription(1L, "DAILY", u);

        IDashboardService dash = mock(IDashboardService.class, Answers.CALLS_REAL_METHODS);
        DashboardResponse dr = new DashboardResponse();
        when(dash.getDashboard(u)).thenReturn(dr);
        assertSame(dr, dash.getDashboard(u, 1L));
    }
}

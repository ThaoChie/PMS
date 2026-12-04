package com.pms.backend.job;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.dao.FilterSubscriptionRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.hibernateDao.IssueSearchDao;
import com.pms.backend.model.*;
import com.pms.backend.service.interfaces.IMailService;
import com.pms.backend.util.DigestScheduleHelper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class FilterDigestJobTest {

    @Mock private FilterSubscriptionRepository subscriptionRepository;
    @Mock private IssueSearchDao issueSearchDao;
    @Mock private ProjectMemberRepository projectMemberRepository;
    @Mock private IMailService mailService;
    @Spy private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private FilterDigestJob filterDigestJob;

    private User subscriber;
    private SavedFilter filter;
    private FilterSubscription subscription;

    @BeforeEach
    void setup() {
        subscriber = new User();
        subscriber.setId(1L);
        subscriber.setEmail("sub@example.com");
        subscriber.setFullName("Subscriber");

        filter = new SavedFilter("My Open Bugs", "{\"keyword\":\"Bug\"}", subscriber);
        filter.setId(10L);

        subscription = new FilterSubscription(filter, subscriber, "DAILY", LocalDateTime.now().minusHours(1));
        subscription.setId(100L);
    }

    @Test
    void testProcessSubscription_SendsEmailAndUpdatesNextRunAt() throws Exception {
        LocalDateTime now = LocalDateTime.now();

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));

        Issue matchedIssue = new Issue();
        matchedIssue.setIssueKey("PRJ-1");
        matchedIssue.setSummary("Bug in login");

        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of(matchedIssue));

        subscription.setRetryCount(2);
        filterDigestJob.processSubscription(subscription, now);

        // Verify digest email is sent synchronously
        verify(mailService, times(1)).sendMailSync(
                eq("sub@example.com"),
                contains("My Open Bugs"),
                eq("notification"),
                anyMap()
        );

        // Verify retryCount reset and nextRunAt advanced by 1 day
        assertEquals(0, subscription.getRetryCount());
        assertTrue(subscription.getNextRunAt().isAfter(now));
        verify(subscriptionRepository, times(1)).save(subscription);
    }

    @Test
    void testProcessSubscription_WhenMailFails_PreservesCycleAndRetriesOnNextScan() throws Exception {
        LocalDateTime scheduledTime = LocalDateTime.of(2026, 12, 1, 8, 0);
        subscription.setSendHour(8);
        subscription.setNextRunAt(scheduledTime);

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));

        Issue matchedIssue = new Issue();
        matchedIssue.setIssueKey("PRJ-1");
        matchedIssue.setSummary("Bug in login");
        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of(matchedIssue));

        // Simulate temporary mail server failure at 08:00, then recovery at 09:00
        doThrow(new RuntimeException("SMTP connection refused"))
                .doNothing()
                .when(mailService)
                .sendMailSync(eq("sub@example.com"), anyString(), eq("notification"), anyMap());

        // 08:00 scan fails
        filterDigestJob.processSubscription(subscription, scheduledTime);
        assertEquals(1, subscription.getRetryCount());
        assertEquals(scheduledTime, subscription.getNextRunAt());
        assertFalse(subscription.getNextRunAt().isAfter(scheduledTime));

        // 09:00 scan retries and succeeds -> next day returns to fixed configured sendHour (not 09:00)
        LocalDateTime nextScanTime = scheduledTime.plusHours(1);
        filterDigestJob.processSubscription(subscription, nextScanTime);
        assertEquals(0, subscription.getRetryCount());
        LocalDateTime expectedNext = DigestScheduleHelper.calculateNextCycleRun(
                "DAILY", 8, scheduledTime, nextScanTime, ZoneId.systemDefault());
        assertEquals(expectedNext, subscription.getNextRunAt());
        verify(subscriptionRepository, times(2)).save(subscription);
    }

    @Test
    void testProcessSubscription_AnchorsCycleAcrossDelayedRunsWithoutDrift() throws Exception {
        LocalDateTime anchor = LocalDateTime.of(2026, 12, 2, 8, 0, 45, 500_000_000);
        subscription.setSendHour(8);
        subscription.setNextRunAt(anchor);

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));
        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of());

        // Day 2 delayed until 15:00 -> nextRunAt must snap back to Day 3 08:00 (fixed VN hour, no drift to 15:00)
        LocalDateTime delayedRunDay2 = LocalDateTime.of(2026, 12, 2, 15, 0, 0, 123_000_000);
        filterDigestJob.processSubscription(subscription, delayedRunDay2);
        LocalDateTime expectedDay3 = DigestScheduleHelper.calculateNextCycleRun(
                "DAILY", 8, anchor, delayedRunDay2, ZoneId.systemDefault());
        assertEquals(expectedDay3, subscription.getNextRunAt());

        // Day 3 runs at 08:00 -> nextRunAt advances strictly by 24h at fixed hour
        filterDigestJob.processSubscription(subscription, expectedDay3);
        assertEquals(expectedDay3.plusDays(1), subscription.getNextRunAt());
    }

    @Test
    void testProcessSubscription_WhenMaxRetriesExhausted_AdvancesToNextWeeklyCycle() throws Exception {
        LocalDateTime now = LocalDateTime.of(2026, 12, 1, 8, 0); // Tuesday
        subscription.setFrequency("WEEKLY");
        subscription.setSendHour(8);
        subscription.setNextRunAt(now);
        subscription.setRetryCount(FilterDigestJob.MAX_RETRIES - 1);

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));
        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of());

        doThrow(new RuntimeException("Permanent failure"))
                .when(mailService)
                .sendMailSync(eq("sub@example.com"), anyString(), eq("notification"), anyMap());

        filterDigestJob.processSubscription(subscription, now);

        assertEquals(0, subscription.getRetryCount());
        LocalDateTime nowInVn = now
                .atZone(ZoneId.systemDefault())
                .withZoneSameInstant(DigestScheduleHelper.VIETNAM_ZONE)
                .toLocalDateTime();
        LocalDateTime nextInVn = subscription.getNextRunAt()
                .atZone(ZoneId.systemDefault())
                .withZoneSameInstant(DigestScheduleHelper.VIETNAM_ZONE)
                .toLocalDateTime();
        assertEquals(nowInVn.getDayOfWeek(), nextInVn.getDayOfWeek());
        assertEquals(8, nextInVn.getHour());
        verify(subscriptionRepository, times(1)).save(subscription);
    }

    @Test
    void testProcessSubscription_WhenUserNoLongerShared_DeletesSubscriptionAndDoesNotSendEmail() {
        User otherOwner = new User();
        otherOwner.setId(99L);
        otherOwner.setEmail("owner@example.com");

        SavedFilter unsharedFilter = new SavedFilter("Lỗi cần xử lý gấp", "{}", otherOwner);
        unsharedFilter.setId(20L);
        unsharedFilter.setIsShared(false);

        FilterSubscription revokedSub = new FilterSubscription(
                unsharedFilter,
                subscriber,
                "DAILY",
                LocalDateTime.of(2026, 12, 1, 11, 0)
        );
        revokedSub.setId(300L);

        filterDigestJob.processSubscription(revokedSub, LocalDateTime.of(2026, 12, 1, 11, 0));

        verifyNoInteractions(mailService);
        verify(subscriptionRepository, times(1)).delete(revokedSub);
    }

    @Test
    void testProcessSubscription_WhenUserStillShared_SendsEmailNormally() throws Exception {
        User otherOwner = new User();
        otherOwner.setId(99L);
        otherOwner.setEmail("owner@example.com");

        SavedFilter sharedFilter = new SavedFilter("Lỗi cần xử lý gấp", "{}", otherOwner);
        sharedFilter.setId(21L);
        sharedFilter.setIsShared(true);
        sharedFilter.getSharedUsers().add(subscriber);

        FilterSubscription activeSub = new FilterSubscription(
                sharedFilter,
                subscriber,
                "DAILY",
                LocalDateTime.of(2026, 12, 1, 11, 0)
        );
        activeSub.setId(301L);

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));
        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of());

        filterDigestJob.processSubscription(activeSub, LocalDateTime.of(2026, 12, 1, 11, 0));

        verify(mailService, times(1)).sendMailSync(eq("sub@example.com"), anyString(), eq("notification"), anyMap());
        verify(subscriptionRepository, never()).delete(activeSub);
    }

    @Test
    @SuppressWarnings("unchecked")
    void testProcessSubscription_IncludesFullProjectAndFilterLink() throws Exception {
        com.pms.backend.config.AppProperties props = new com.pms.backend.config.AppProperties();
        props.setFrontendUrl("https://pms-chi-self.vercel.app/");
        FilterDigestJob jobWithProps = new FilterDigestJob(
                subscriptionRepository, issueSearchDao, projectMemberRepository, mailService, objectMapper, props
        );

        filter.setCriteria("{\"projectIds\":[5],\"keyword\":\"Bug\"}");

        Project project = new Project();
        project.setId(5L);
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of(new ProjectMember(project, subscriber, null)));
        when(issueSearchDao.searchIssues(any(), eq(List.of(5L)), eq(1L), any())).thenReturn(List.of());

        jobWithProps.processSubscription(subscription, LocalDateTime.of(2026, 12, 4, 12, 0));

        org.mockito.ArgumentCaptor<java.util.Map<String, Object>> modelCaptor =
                org.mockito.ArgumentCaptor.forClass(java.util.Map.class);
        verify(mailService).sendMailSync(
                eq("sub@example.com"),
                anyString(),
                eq("notification"),
                modelCaptor.capture()
        );
        assertEquals("https://pms-chi-self.vercel.app/projects/5/issues?filterId=10", modelCaptor.getValue().get("link"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void testProcessSubscription_WithoutProjectId_UsesIssuesPathWithFilterId() throws Exception {
        com.pms.backend.config.AppProperties props = new com.pms.backend.config.AppProperties();
        props.setFrontendUrl("https://pms-chi-self.vercel.app");
        FilterDigestJob jobWithProps = new FilterDigestJob(
                subscriptionRepository, issueSearchDao, projectMemberRepository, mailService, objectMapper, props
        );

        filter.setCriteria("{\"keyword\":\"Bug\"}");
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of());
        when(issueSearchDao.searchIssues(any(), eq(List.of()), eq(1L), any())).thenReturn(List.of());

        jobWithProps.processSubscription(subscription, LocalDateTime.of(2026, 12, 4, 12, 0));

        org.mockito.ArgumentCaptor<java.util.Map<String, Object>> modelCaptor =
                org.mockito.ArgumentCaptor.forClass(java.util.Map.class);
        verify(mailService).sendMailSync(
                eq("sub@example.com"),
                anyString(),
                eq("notification"),
                modelCaptor.capture()
        );
        assertEquals("https://pms-chi-self.vercel.app/issues?filterId=10", modelCaptor.getValue().get("link"));
    }

    @Test
    void testProcessSubscription_WhenUserRemovedFromFilterProject_RevokesSubscription() {
        filter.setCriteria("{\"projectIds\":[5]}");
        // User is no longer a member of project 5
        when(projectMemberRepository.findByUserId(1L)).thenReturn(List.of());

        filterDigestJob.processSubscription(subscription, LocalDateTime.of(2026, 12, 4, 12, 0));

        verifyNoInteractions(mailService);
        verify(subscriptionRepository, times(1)).delete(subscription);
    }
}

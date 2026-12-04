package com.pms.backend.hibernateDao;

import com.pms.backend.dto.ProgressPointDto;
import com.pms.backend.dto.ProgressReportResponse;
import com.pms.backend.enu.StatusCategory;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueStatusHistory;
import com.pms.backend.model.WorkflowStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
public class ProgressReportHibernateDaoTest {

    @Mock
    private EntityManager entityManager;

    private ProgressReportHibernateDao dao;

    @BeforeEach
    public void setup() {
        dao = new ProgressReportHibernateDao();
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private void stubQueries(List<Issue> issues, List<IssueStatusHistory> history) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<Issue> issueQuery = mock(CriteriaQuery.class);
        Root<Issue> issueRoot = mock(Root.class);
        TypedQuery<Issue> typedIssueQuery = mock(TypedQuery.class);

        CriteriaQuery<IssueStatusHistory> histQuery = mock(CriteriaQuery.class);
        Root<IssueStatusHistory> histRoot = mock(Root.class);
        TypedQuery<IssueStatusHistory> typedHistQuery = mock(TypedQuery.class);

        Path<Object> anyPath = mock(Path.class);
        when(anyPath.get(any(String.class))).thenReturn(anyPath);
        Predicate anyPred = mock(Predicate.class);

        when(entityManager.getCriteriaBuilder()).thenReturn(cb);

        when(cb.createQuery(Issue.class)).thenReturn(issueQuery);
        when(issueQuery.from(Issue.class)).thenReturn(issueRoot);
        when(issueRoot.get(any(String.class))).thenReturn(anyPath);
        when(issueQuery.select(issueRoot)).thenReturn(issueQuery);
        when(issueQuery.where(any(Predicate[].class))).thenReturn(issueQuery);
        when(entityManager.createQuery(issueQuery)).thenReturn(typedIssueQuery);
        when(typedIssueQuery.getResultList()).thenReturn(issues);

        when(cb.createQuery(IssueStatusHistory.class)).thenReturn(histQuery);
        when(histQuery.from(IssueStatusHistory.class)).thenReturn(histRoot);
        when(histRoot.get(any(String.class))).thenReturn(anyPath);
        when(histQuery.select(histRoot)).thenReturn(histQuery);
        when(histQuery.where(any(Predicate[].class))).thenReturn(histQuery);
        when(histQuery.orderBy(any(jakarta.persistence.criteria.Order.class))).thenReturn(histQuery);
        when(entityManager.createQuery(histQuery)).thenReturn(typedHistQuery);
        when(typedHistQuery.getResultList()).thenReturn(history);

        when(cb.equal(any(), any())).thenReturn(anyPred);
        when(cb.lessThanOrEqualTo(any(), any(LocalDateTime.class))).thenReturn(anyPred);
        when(cb.isNull(any())).thenReturn(anyPred);
        when(cb.greaterThan(any(), any(LocalDateTime.class))).thenReturn(anyPred);
        when(cb.or(any(), any())).thenReturn(anyPred);
        when(cb.asc(any())).thenReturn(mock(jakarta.persistence.criteria.Order.class));
    }

    @Test
    public void testGenerateProgressReport_ExcludesIssueDeletedToday() {
        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);

        WorkflowStatus todoStatus = new WorkflowStatus();
        todoStatus.setCategory(StatusCategory.TODO);

        Issue activeIssue = new Issue();
        activeIssue.setId(1L);
        activeIssue.setStatus(todoStatus);
        activeIssue.setCreatedAt(yesterday.atTime(9, 0));

        Issue deletedTodayIssue = new Issue();
        deletedTodayIssue.setId(2L);
        deletedTodayIssue.setStatus(todoStatus);
        deletedTodayIssue.setCreatedAt(yesterday.atTime(9, 0));
        deletedTodayIssue.setDeletedAt(today.atTime(17, 30));

        stubQueries(List.of(activeIssue, deletedTodayIssue), Collections.emptyList());

        ProgressReportResponse response = dao.generateProgressReport(1L, yesterday, today, "issues");

        assertEquals(1.0, response.getTotalScope());
        assertEquals(1.0, response.getCurrentRemaining());
        assertEquals(0.0, response.getCurrentCompleted());
        assertEquals(2, response.getSeries().size());

        ProgressPointDto yesterdayPoint = response.getSeries().get(0);
        ProgressPointDto todayPoint = response.getSeries().get(1);
        assertEquals(1, yesterdayPoint.getRemaining());
        assertEquals(1, todayPoint.getRemaining());
        assertEquals(1, yesterdayPoint.getIdeal());
    }

    @Test
    public void testGenerateProgressReport_FallbackInitialScopeExcludesDeletedToday() {
        LocalDate today = LocalDate.now();
        LocalDate from = today.minusDays(5);

        WorkflowStatus todoStatus = new WorkflowStatus();
        todoStatus.setCategory(StatusCategory.TODO);

        Issue activeIssue = new Issue();
        activeIssue.setId(1L);
        activeIssue.setStatus(todoStatus);
        activeIssue.setCreatedAt(today.atTime(9, 0));

        Issue deletedTodayIssue = new Issue();
        deletedTodayIssue.setId(2L);
        deletedTodayIssue.setStatus(todoStatus);
        deletedTodayIssue.setCreatedAt(today.atTime(9, 0));
        deletedTodayIssue.setDeletedAt(today.atTime(17, 30));

        stubQueries(List.of(activeIssue, deletedTodayIssue), Collections.emptyList());

        ProgressReportResponse response = dao.generateProgressReport(1L, from, today, "issues");

        assertEquals(1.0, response.getTotalScope());
        assertEquals(1.0, response.getCurrentRemaining());
        ProgressPointDto firstPoint = response.getSeries().get(0);
        assertEquals(1, firstPoint.getIdeal());
    }

    @Test
    public void testGenerateProgressReport_HoursMetric_UnestimatedIssuesCountAsZeroHours() {
        LocalDate today = LocalDate.now();
        LocalDate from = today.minusDays(2);

        WorkflowStatus todoStatus = new WorkflowStatus();
        todoStatus.setCategory(StatusCategory.TODO);

        WorkflowStatus doneStatus = new WorkflowStatus();
        doneStatus.setCategory(StatusCategory.DONE);

        Issue unestimatedTodo = new Issue();
        unestimatedTodo.setId(1L);
        unestimatedTodo.setStatus(todoStatus);
        unestimatedTodo.setCreatedAt(today.atTime(9, 0));
        unestimatedTodo.setOriginalEstimateMin(null);

        Issue zeroEstDone = new Issue();
        zeroEstDone.setId(2L);
        zeroEstDone.setStatus(doneStatus);
        zeroEstDone.setCreatedAt(today.atTime(9, 0));
        zeroEstDone.setOriginalEstimateMin(0);

        stubQueries(List.of(unestimatedTodo, zeroEstDone), Collections.emptyList());

        ProgressReportResponse response = dao.generateProgressReport(1L, from, today, "hours");

        assertEquals(0.0, response.getTotalScope());
        assertEquals(0.0, response.getCurrentRemaining());
        assertEquals(0.0, response.getCurrentCompleted());
        assertFalse(response.isHasEnoughData());
    }
}

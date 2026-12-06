package com.pms.backend.hibernateDao;

import com.pms.backend.dto.BugReportResponse;
import com.pms.backend.dto.BugReportRowDto;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueStatusHistory;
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
import java.time.LocalTime;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
public class BugReportHibernateDaoTest {

    @Mock
    private EntityManager entityManager;

    private BugReportHibernateDao dao;

    @BeforeEach
    public void setup() {
        dao = new BugReportHibernateDao();
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private CriteriaBuilder stubBugQuery(List<Issue> bugs) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<Issue> bugQuery = mock(CriteriaQuery.class);
        Root<Issue> bugRoot = mock(Root.class);
        TypedQuery<Issue> typedBugQuery = mock(TypedQuery.class);

        Path<Object> anyPath = mock(Path.class);
        when(anyPath.get(any(String.class))).thenReturn(anyPath);
        Predicate anyPred = mock(Predicate.class);

        when(entityManager.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Issue.class)).thenReturn(bugQuery);
        when(bugQuery.from(Issue.class)).thenReturn(bugRoot);
        when(bugRoot.get(any(String.class))).thenReturn(anyPath);
        when(bugQuery.select(bugRoot)).thenReturn(bugQuery);
        when(bugQuery.where(any(Predicate[].class))).thenReturn(bugQuery);
        when(entityManager.createQuery(bugQuery)).thenReturn(typedBugQuery);
        when(typedBugQuery.getResultList()).thenReturn(bugs);

        when(cb.equal(any(), any())).thenReturn(anyPred);
        when(cb.isNull(any())).thenReturn(anyPred);
        when(cb.greaterThanOrEqualTo(any(), any(LocalDateTime.class))).thenReturn(anyPred);
        when(cb.lessThanOrEqualTo(any(), any(LocalDateTime.class))).thenReturn(anyPred);

        return cb;
    }

    @Test
    public void testGenerateBugReport_FiltersByFromAndToDates() {
        CriteriaBuilder cb = stubBugQuery(Collections.emptyList());

        LocalDate from = LocalDate.of(2026, 11, 27);
        LocalDate to = LocalDate.of(2026, 12, 4);

        BugReportResponse resp = dao.generateBugReport(1L, from, to);

        assertEquals(0, resp.getTotalBugs());
        assertEquals(from, resp.getFrom());
        assertEquals(to, resp.getTo());

        verify(cb).greaterThanOrEqualTo(any(), eq(from.atStartOfDay()));
        verify(cb).lessThanOrEqualTo(any(), eq(to.atTime(LocalTime.MAX)));
    }

    @Test
    public void testListBugRows_FiltersByFromAndToDates() {
        CriteriaBuilder cb = stubBugQuery(Collections.emptyList());

        LocalDate from = LocalDate.of(2026, 11, 27);
        LocalDate to = LocalDate.of(2026, 12, 4);

        List<BugReportRowDto> rows = dao.listBugRows(1L, from, to);

        assertTrue(rows.isEmpty());
        verify(cb).greaterThanOrEqualTo(any(), eq(from.atStartOfDay()));
        verify(cb).lessThanOrEqualTo(any(), eq(to.atTime(LocalTime.MAX)));
    }

    @Test
    public void testListBugRows_SwapsInvertedFromAndTo() {
        CriteriaBuilder cb = stubBugQuery(Collections.emptyList());

        LocalDate later = LocalDate.of(2026, 12, 4);
        LocalDate earlier = LocalDate.of(2026, 11, 27);

        dao.listBugRows(1L, later, earlier);

        verify(cb).greaterThanOrEqualTo(any(), eq(earlier.atStartOfDay()));
        verify(cb).lessThanOrEqualTo(any(), eq(later.atTime(LocalTime.MAX)));
    }

    @SuppressWarnings("unchecked")
    @Test
    public void testGenerateBugReportAndListBugRows_WithBugsAndHistory() {
        CriteriaBuilder cb = stubBugQuery(List.of());
        CriteriaQuery<IssueStatusHistory> histQuery = mock(CriteriaQuery.class, withSettings().defaultAnswer(RETURNS_SELF));
        Root<IssueStatusHistory> histRoot = mock(Root.class);
        TypedQuery<IssueStatusHistory> typedHistQuery = mock(TypedQuery.class);
        Path<Object> anyPath = mock(Path.class);
        when(anyPath.get(any(String.class))).thenReturn(anyPath);
        when(cb.createQuery(IssueStatusHistory.class)).thenReturn(histQuery);
        when(histQuery.from(IssueStatusHistory.class)).thenReturn(histRoot);
        when(histRoot.get(any(String.class))).thenReturn(anyPath);
        when(histQuery.select(histRoot)).thenReturn(histQuery);
        when(histQuery.where(any(jakarta.persistence.criteria.Expression.class))).thenReturn(histQuery);
        when(histQuery.orderBy(any(jakarta.persistence.criteria.Order.class))).thenReturn(histQuery);
        when(cb.asc(any())).thenReturn(mock(jakarta.persistence.criteria.Order.class));
        when(entityManager.createQuery(histQuery)).thenReturn(typedHistQuery);

        com.pms.backend.model.WorkflowStatus doneStatus = new com.pms.backend.model.WorkflowStatus();
        doneStatus.setName("Done");
        doneStatus.setCategory(com.pms.backend.enu.StatusCategory.DONE);

        com.pms.backend.model.WorkflowStatus todoStatus = new com.pms.backend.model.WorkflowStatus();
        todoStatus.setName("To Do");
        todoStatus.setCategory(com.pms.backend.enu.StatusCategory.TODO);

        com.pms.backend.model.User assignee = new com.pms.backend.model.User();
        assignee.setFullName("Dev A");
        com.pms.backend.model.User reporter = new com.pms.backend.model.User();
        reporter.setEmail("qa@test.com");

        LocalDateTime created = LocalDateTime.of(2026, 12, 1, 10, 0);
        Issue bug1 = new Issue();
        bug1.setId(1L);
        bug1.setIssueKey("PMS-1");
        bug1.setSummary("Bug 1");
        bug1.setPriority(com.pms.backend.enu.Priority.HIGH);
        bug1.setStatus(doneStatus);
        bug1.setAssignee(assignee);
        bug1.setReporter(reporter);
        bug1.setCreatedAt(created);

        Issue bug2 = new Issue();
        bug2.setId(2L);
        bug2.setIssueKey("PMS-2");
        bug2.setSummary("Bug 2");
        bug2.setPriority(null);
        bug2.setStatus(todoStatus);
        bug2.setCreatedAt(created.plusHours(1));

        IssueStatusHistory h1 = new IssueStatusHistory();
        h1.setIssue(bug1);
        h1.setToStatus(doneStatus);
        h1.setChangedAt(created.plusHours(3));

        TypedQuery<Issue> bugTyped = (TypedQuery<Issue>) entityManager.createQuery(cb.createQuery(Issue.class));
        // Re-stub with actual bugs
        CriteriaBuilder cb2 = stubBugQuery(List.of(bug1, bug2));
        when(cb2.createQuery(IssueStatusHistory.class)).thenReturn(histQuery);
        when(cb2.asc(any())).thenReturn(mock(jakarta.persistence.criteria.Order.class));
        when(cb2.equal(any(), any())).thenReturn(mock(Predicate.class));
        when(typedHistQuery.getResultList()).thenReturn(List.of(h1));

        BugReportResponse resp = dao.generateBugReport(1L, null, null);
        assertEquals(2, resp.getTotalBugs());
        assertEquals(1, resp.getResolvedBugs());
        assertEquals(1, resp.getUnresolvedBugs());
        assertEquals(50.0, resp.getResolutionRate());
        assertEquals(3.0, resp.getAvgClosingTimeHours());

        List<BugReportRowDto> rows = dao.listBugRows(1L, null, null);
        assertEquals(2, rows.size());
        assertFalse(rows.get(0).isResolved());
        assertTrue(rows.get(1).isResolved());
    }
}

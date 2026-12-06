package com.pms.backend.hibernateDao;

import com.pms.backend.dto.IssueSearchRequest;
import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.Issue;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class IssueSearchDaoTest {

    private EntityManager entityManager;
    private IssueSearchDao dao;

    @BeforeEach
    void setup() {
        entityManager = mock(EntityManager.class);
        dao = new IssueSearchDao();
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private void stubQueries(long count, List<Issue> issues, List<String> labels) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<Issue> query = mock(CriteriaQuery.class);
        Root<Issue> root = mock(Root.class);
        TypedQuery<Issue> typedQuery = mock(TypedQuery.class);

        CriteriaQuery<Long> countQuery = mock(CriteriaQuery.class);
        Root<Issue> countRoot = mock(Root.class);
        TypedQuery<Long> typedCountQuery = mock(TypedQuery.class);

        CriteriaQuery<String> labelQuery = mock(CriteriaQuery.class);
        Root<com.pms.backend.model.Label> labelRoot = mock(Root.class);
        TypedQuery<String> typedLabelQuery = mock(TypedQuery.class);

        Subquery<Long> sub = mock(Subquery.class);
        Root<com.pms.backend.model.IssueWatcher> watchRoot = mock(Root.class);

        Path<Object> path = mock(Path.class);
        Join<Object, Object> join = mock(Join.class);
        Predicate pred = mock(Predicate.class);

        when(path.get(anyString())).thenReturn(path);
        when(path.in(any(java.util.Collection.class))).thenReturn(pred);
        when(path.in(any(Expression.class))).thenReturn(pred);
        when(join.get(anyString())).thenReturn(path);

        when(entityManager.getCriteriaBuilder()).thenReturn(cb);

        when(cb.createQuery(Issue.class)).thenReturn(query);
        when(query.from(Issue.class)).thenReturn(root);
        when(root.get(anyString())).thenReturn(path);
        when(root.join(anyString(), any(JoinType.class))).thenReturn(join);
        when(query.subquery(Long.class)).thenReturn(sub);

        when(cb.createQuery(Long.class)).thenReturn(countQuery);
        when(countQuery.from(Issue.class)).thenReturn(countRoot);
        when(countRoot.get(anyString())).thenReturn(path);
        when(countRoot.join(anyString(), any(JoinType.class))).thenReturn(join);
        when(countQuery.subquery(Long.class)).thenReturn(sub);

        when(cb.createQuery(String.class)).thenReturn(labelQuery);
        when(labelQuery.from(com.pms.backend.model.Label.class)).thenReturn(labelRoot);
        when(labelRoot.get(anyString())).thenReturn(path);
        when(labelQuery.select(any())).thenReturn(labelQuery);

        when(sub.from(com.pms.backend.model.IssueWatcher.class)).thenReturn(watchRoot);
        when(watchRoot.get(anyString())).thenReturn(path);
        when(sub.select(any())).thenReturn(sub);

        when(cb.isNull(any())).thenReturn(pred);
        when(cb.equal(any(), any())).thenReturn(pred);
        when(cb.notEqual(any(), any())).thenReturn(pred);
        when(cb.coalesce(any(), anyString())).thenReturn(mock(Expression.class));
        when(cb.lower(any())).thenReturn(mock(Expression.class));
        when(cb.like(any(Expression.class), anyString(), anyChar())).thenReturn(pred);
        when(cb.or(any(), any(), any())).thenReturn(pred);
        when(cb.and(any(Predicate[].class))).thenReturn(pred);
        when(cb.greaterThanOrEqualTo(any(), any(LocalDateTime.class))).thenReturn(pred);
        when(cb.lessThanOrEqualTo(any(), any(LocalDateTime.class))).thenReturn(pred);
        when(cb.disjunction()).thenReturn(pred);
        when(cb.asc(any())).thenReturn(mock(Order.class));
        when(cb.desc(any())).thenReturn(mock(Order.class));

        when(entityManager.createQuery(countQuery)).thenReturn(typedCountQuery);
        when(typedCountQuery.getSingleResult()).thenReturn(count);

        when(entityManager.createQuery(query)).thenReturn(typedQuery);
        when(typedQuery.setFirstResult(anyInt())).thenReturn(typedQuery);
        when(typedQuery.setMaxResults(anyInt())).thenReturn(typedQuery);
        when(typedQuery.getResultList()).thenReturn(issues);

        when(entityManager.createQuery(labelQuery)).thenReturn(typedLabelQuery);
        when(typedLabelQuery.getResultList()).thenReturn(labels);
    }

    @Test
    void searchIssuesAndPageAndCount_AllFiltersAndAccessChecks() {
        stubQueries(1L, List.of(new Issue()), List.of("bug", "Alpha"));

        // Access restricted cases
        assertTrue(dao.searchIssues(new IssueSearchRequest(), List.of(), 1L, null).isEmpty());
        IssueSearchRequest reqNoIntersect = new IssueSearchRequest();
        reqNoIntersect.setProjectIds(List.of(99L));
        assertTrue(dao.searchIssues(reqNoIntersect, List.of(1L), 1L, null).isEmpty());
        assertEquals(0, dao.searchIssuesPage(reqNoIntersect, List.of(1L), 1L, null, PageRequest.of(0, 10)).getTotalElements());
        assertEquals(0L, dao.countIssues(reqNoIntersect, List.of(1L), 1L, null));

        // Full filter request
        IssueSearchRequest full = new IssueSearchRequest();
        full.setProjectIds(List.of(1L, 2L));
        full.setKeyword("test_%\\");
        full.setTypes(List.of(IssueType.BUG));
        full.setPriorities(List.of(Priority.HIGH));
        full.setStatusIds(List.of(1L));
        full.setStatuses(List.of("To Do"));
        full.setAssigneeIds(List.of(5L));
        full.setReporterIds(List.of(6L));
        full.setLabels(List.of("bug"));
        full.setFromDate(LocalDate.of(2026, 1, 1));
        full.setToDate(LocalDate.of(2026, 12, 31));
        full.setUpdatedFromDate(LocalDate.of(2026, 1, 1));
        full.setUpdatedToDate(LocalDate.of(2026, 12, 31));

        assertEquals(1, dao.searchIssues(full).size());
        assertEquals(1, dao.searchIssues(full, List.of(1L), 5L, List.of(10L)).size());
        assertEquals(1, dao.searchIssuesPage(full, null, 5L, List.of(10L), PageRequest.of(0, 10)).getTotalElements());
        assertEquals(1L, dao.countIssues(full, List.of(1L), 5L, List.of(10L)));

        // Total == 0 page
        stubQueries(0L, List.of(), List.of());
        assertEquals(0, dao.searchIssuesPage(new IssueSearchRequest(), null, 5L, null, PageRequest.of(0, 10)).getTotalElements());
    }

    @Test
    void quickFiltersAndAvailableLabels() {
        stubQueries(1L, List.of(new Issue()), List.of("z-label", "A-label"));

        for (String quick : List.of("MY_OPEN", "REPORTED_BY_ME", "WATCHING", "OPEN", "DONE",
                "CRITICAL", "RECENTLY_VIEWED", "RECENTLY_CREATED", "RECENTLY_UPDATED")) {
            IssueSearchRequest r = new IssueSearchRequest();
            r.setQuick(quick);
            assertEquals(1, dao.searchIssues(r, List.of(1L), 5L, List.of(10L)).size());
        }

        // WATCHING without user, RECENTLY_VIEWED without ids
        IssueSearchRequest watchNoUser = new IssueSearchRequest();
        watchNoUser.setQuick("WATCHING");
        assertEquals(1, dao.searchIssues(watchNoUser, null, null, null).size());

        IssueSearchRequest rvEmpty = new IssueSearchRequest();
        rvEmpty.setQuick("RECENTLY_VIEWED");
        assertEquals(1, dao.searchIssues(rvEmpty, null, 5L, List.of()).size());

        // Invalid quick filter
        IssueSearchRequest badQuick = new IssueSearchRequest();
        badQuick.setQuick("UNKNOWN_FILTER");
        assertThrows(BusinessException.class, () -> dao.searchIssues(badQuick));

        // Labels
        assertTrue(dao.findAvailableLabels(null, List.of()).isEmpty());
        assertTrue(dao.findAvailableLabels(List.of(99L), List.of(1L)).isEmpty());
        List<String> labels = dao.findAvailableLabels(List.of(1L), List.of(1L));
        assertEquals(List.of("A-label", "z-label"), labels);
        assertEquals(List.of("A-label", "z-label"), dao.findAvailableLabels(null, null));
    }
}

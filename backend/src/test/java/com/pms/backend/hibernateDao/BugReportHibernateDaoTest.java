package com.pms.backend.hibernateDao;

import com.pms.backend.dto.BugReportResponse;
import com.pms.backend.dto.BugReportRowDto;
import com.pms.backend.model.Issue;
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
}

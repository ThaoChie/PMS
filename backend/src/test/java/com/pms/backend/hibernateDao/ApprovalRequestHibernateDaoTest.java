package com.pms.backend.hibernateDao;

import com.pms.backend.model.ApprovalRequest;
import com.pms.backend.model.ApprovalStep;
import com.pms.backend.wrapper.PageWrapper;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ApprovalRequestHibernateDaoTest {

    private EntityManager entityManager;
    private ApprovalRequestHibernateDao dao;

    @BeforeEach
    void setup() {
        entityManager = mock(EntityManager.class);
        dao = new ApprovalRequestHibernateDao();
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private void stubCriteria(long count, List<ApprovalRequest> results) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<ApprovalRequest> query = mock(CriteriaQuery.class);
        Root<ApprovalRequest> root = mock(Root.class);
        TypedQuery<ApprovalRequest> typedQuery = mock(TypedQuery.class);

        CriteriaQuery<Long> countQuery = mock(CriteriaQuery.class);
        Root<ApprovalRequest> countRoot = mock(Root.class);
        TypedQuery<Long> typedCountQuery = mock(TypedQuery.class);

        Path<Object> path = mock(Path.class);
        Predicate pred = mock(Predicate.class);
        Join<Object, Object> join = mock(Join.class);

        when(path.get(anyString())).thenReturn(path);
        when(path.in(any(java.util.Collection.class))).thenReturn(pred);
        when(join.get(anyString())).thenReturn(path);

        when(entityManager.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(ApprovalRequest.class)).thenReturn(query);
        when(query.from(ApprovalRequest.class)).thenReturn(root);
        when(root.get(anyString())).thenReturn(path);
        when(root.join(anyString(), any(JoinType.class))).thenReturn(join);
        when(query.where(any(Predicate[].class))).thenReturn(query);

        when(cb.createQuery(Long.class)).thenReturn(countQuery);
        when(countQuery.from(ApprovalRequest.class)).thenReturn(countRoot);
        when(countRoot.get(anyString())).thenReturn(path);
        when(countQuery.select(any())).thenReturn(countQuery);
        when(countQuery.where(any(Predicate[].class))).thenReturn(countQuery);

        when(cb.equal(any(), any())).thenReturn(pred);
        when(cb.notEqual(any(), any())).thenReturn(pred);
        when(cb.and(any(), any())).thenReturn(pred);
        when(cb.or(any(), any())).thenReturn(pred);
        when(cb.desc(any())).thenReturn(mock(Order.class));

        when(entityManager.createQuery(countQuery)).thenReturn(typedCountQuery);
        when(typedCountQuery.getSingleResult()).thenReturn(count);

        when(entityManager.createQuery(query)).thenReturn(typedQuery);
        when(typedQuery.setFirstResult(anyInt())).thenReturn(typedQuery);
        when(typedQuery.setMaxResults(anyInt())).thenReturn(typedQuery);
        when(typedQuery.getResultList()).thenReturn(results);
    }

    @Test
    void findByProjectId_CoversEmptyAndNonEmptyAndInvalidEnums() {
        stubCriteria(0L, List.of());
        PageWrapper<ApprovalRequest> empty = dao.findByProjectId(1L, "PENDING", "PROJECT_CLOSE", 0, 10);
        assertEquals(0, empty.getTotalElements());

        stubCriteria(1L, List.of(new ApprovalRequest()));
        PageWrapper<ApprovalRequest> nonEmpty = dao.findByProjectId(1L, "INVALID_STATUS", "INVALID_TYPE", 0, 10);
        assertEquals(1, nonEmpty.getContent().size());
    }

    @Test
    void findPendingForUser_CoversAllRoleBranches() {
        stubCriteria(1L, List.of(new ApprovalRequest()));

        assertEquals(1, dao.findPendingForUser(1L, true, List.of()).size());
        assertEquals(1, dao.findPendingForUser(1L, false, List.of(10L)).size());
        assertEquals(1, dao.findPendingForUser(1L, true, List.of(10L)).size());
        assertTrue(dao.findPendingForUser(1L, false, List.of()).isEmpty());
    }
}

package com.pms.backend.hibernateDao;

import com.pms.backend.dao.IssueRepository;
import com.pms.backend.model.Issue;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class IssueBoardDaoTest {

    private IssueRepository issueRepository;
    private EntityManager entityManager;
    private IssueBoardDao dao;

    @BeforeEach
    void setup() {
        issueRepository = mock(IssueRepository.class);
        entityManager = mock(EntityManager.class);
        dao = new IssueBoardDao(issueRepository);
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @Test
    void repositoryDelegationMethods() {
        Issue issue = new Issue();
        when(issueRepository.save(issue)).thenReturn(issue);
        assertSame(issue, dao.saveIssue(issue));

        when(issueRepository.findById(1L)).thenReturn(Optional.of(issue));
        assertTrue(dao.findIssueById(1L).isPresent());

        dao.deleteIssueById(1L);
        verify(issueRepository).deleteById(1L);

        when(issueRepository.findByProjectIdAndDeletedAtIsNull(10L)).thenReturn(List.of(issue));
        assertEquals(1, dao.findIssuesByProjectId(10L).size());
    }

    @SuppressWarnings("unchecked")
    @Test
    void findIssuesForUserBoard_WithAndWithoutProjectId() {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<Issue> query = mock(CriteriaQuery.class);
        Root<Issue> issueRoot = mock(Root.class);
        Subquery<Long> subquery = mock(Subquery.class);
        Root<com.pms.backend.model.ProjectMember> memberRoot = mock(Root.class);
        TypedQuery<Issue> typedQuery = mock(TypedQuery.class);
        Path<Object> path = mock(Path.class);
        Predicate pred = mock(Predicate.class);

        when(path.get(anyString())).thenReturn(path);
        when(path.in(any(Expression.class))).thenReturn(pred);
        when(entityManager.getCriteriaBuilder()).thenReturn(cb);
        when(cb.createQuery(Issue.class)).thenReturn(query);
        when(query.from(Issue.class)).thenReturn(issueRoot);
        when(issueRoot.get(anyString())).thenReturn(path);
        when(query.subquery(Long.class)).thenReturn(subquery);
        when(subquery.from(com.pms.backend.model.ProjectMember.class)).thenReturn(memberRoot);
        when(memberRoot.get(anyString())).thenReturn(path);
        when(subquery.select(any())).thenReturn(subquery);
        when(cb.equal(any(), any())).thenReturn(pred);
        when(cb.isNull(any())).thenReturn(pred);
        when(cb.and(any(Predicate[].class))).thenReturn(pred);
        when(cb.and(any(), any())).thenReturn(pred);
        when(cb.and(any(), any(), any())).thenReturn(pred);
        when(cb.desc(any())).thenReturn(mock(Order.class));
        when(entityManager.createQuery(query)).thenReturn(typedQuery);
        when(typedQuery.getResultList()).thenReturn(List.of(new Issue()));

        assertEquals(1, dao.findIssuesForUserBoard(1L, 10L).size());
        assertEquals(1, dao.findIssuesForUserBoard(1L, null).size());
    }
}

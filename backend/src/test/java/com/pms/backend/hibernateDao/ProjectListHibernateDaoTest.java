package com.pms.backend.hibernateDao;

import com.pms.backend.dto.ProjectResponse;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ProjectListHibernateDaoTest {

    private EntityManager entityManager;
    private ProjectListHibernateDao dao;

    @BeforeEach
    void setup() {
        entityManager = mock(EntityManager.class);
        dao = new ProjectListHibernateDao();
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private void stubQueries(long total, List<Project> projects) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        CriteriaQuery<Project> query = mock(CriteriaQuery.class);
        Root<Project> root = mock(Root.class);
        TypedQuery<Project> typedQuery = mock(TypedQuery.class);

        CriteriaQuery<Long> countQuery = mock(CriteriaQuery.class);
        Root<Project> countRoot = mock(Root.class);
        TypedQuery<Long> typedCountQuery = mock(TypedQuery.class);

        Subquery<Long> subquery = mock(Subquery.class);
        Root<ProjectMember> pmRoot = mock(Root.class);
        Path<Object> path = mock(Path.class);
        Predicate pred = mock(Predicate.class);

        when(path.get(anyString())).thenReturn(path);
        when(path.in(any(Expression.class))).thenReturn(pred);
        when(entityManager.getCriteriaBuilder()).thenReturn(cb);

        when(cb.createQuery(Project.class)).thenReturn(query);
        when(query.from(Project.class)).thenReturn(root);
        when(root.get(anyString())).thenReturn(path);
        when(query.subquery(Long.class)).thenReturn(subquery);

        when(cb.createQuery(Long.class)).thenReturn(countQuery);
        when(countQuery.from(Project.class)).thenReturn(countRoot);
        when(countRoot.get(anyString())).thenReturn(path);
        when(countQuery.subquery(Long.class)).thenReturn(subquery);
        when(countQuery.select(any())).thenReturn(countQuery);

        when(subquery.from(ProjectMember.class)).thenReturn(pmRoot);
        when(pmRoot.get(anyString())).thenReturn(path);
        when(subquery.select(any())).thenReturn(subquery);

        when(cb.equal(any(), any())).thenReturn(pred);
        when(cb.lower(any())).thenReturn(mock(Expression.class));
        when(cb.like(any(Expression.class), anyString())).thenReturn(pred);
        when(cb.or(any(), any())).thenReturn(pred);
        when(cb.and(any(Predicate[].class))).thenReturn(pred);
        when(cb.asc(any())).thenReturn(mock(Order.class));
        when(cb.desc(any())).thenReturn(mock(Order.class));

        when(entityManager.createQuery(countQuery)).thenReturn(typedCountQuery);
        when(typedCountQuery.getSingleResult()).thenReturn(total);

        when(entityManager.createQuery(query)).thenReturn(typedQuery);
        when(typedQuery.setFirstResult(anyInt())).thenReturn(typedQuery);
        when(typedQuery.setMaxResults(anyInt())).thenReturn(typedQuery);
        when(typedQuery.getResultList()).thenReturn(projects);
    }

    @Test
    void findProjects_CoversEmptyAndSortedResults() {
        stubQueries(0L, List.of());
        PageWrapper<ProjectResponse> empty = dao.findProjects(1L, "abc", "name,asc", 0, 10);
        assertEquals(0, empty.getTotalElements());

        Project p = new Project();
        p.setId(1L);
        p.setName("Alpha");
        p.setProjectKey("ALP");
        stubQueries(1L, List.of(p));
        PageWrapper<ProjectResponse> desc = dao.findProjects(1L, "alp", "name,desc", 0, 10);
        assertEquals(1, desc.getContent().size());

        PageWrapper<ProjectResponse> def = dao.findProjects(null, null, null, 0, 10);
        assertEquals(1, def.getContent().size());
    }
}

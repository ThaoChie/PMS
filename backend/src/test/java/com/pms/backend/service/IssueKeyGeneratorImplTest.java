package com.pms.backend.service;

import com.pms.backend.service.impl.IssueKeyGeneratorImpl;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class IssueKeyGeneratorImplTest {

    @Test
    void generateNextKey_FormatsUpperCaseKeyAndSequence() {
        EntityManager em = mock(EntityManager.class);
        Query query = mock(Query.class);
        when(em.createNativeQuery(anyString())).thenReturn(query);
        when(query.setParameter("projectId", 5L)).thenReturn(query);
        when(query.getSingleResult()).thenReturn(42L);

        IssueKeyGeneratorImpl generator = new IssueKeyGeneratorImpl();
        ReflectionTestUtils.setField(generator, "entityManager", em);

        assertEquals("PMS-42", generator.generateNextKey(5L, "pms"));
    }
}

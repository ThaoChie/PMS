package com.pms.backend.service;

import com.pms.backend.dao.RecentViewRepository;
import com.pms.backend.model.Issue;
import com.pms.backend.model.RecentView;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.RecentViewServiceImpl;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RecentViewServiceImplTest {

    @Test
    void recordViewAndGetRecentViews() {
        RecentViewRepository repo = mock(RecentViewRepository.class);
        RecentViewServiceImpl service = new RecentViewServiceImpl(repo);

        User u = new User();
        u.setId(1L);
        Issue i = new Issue();
        i.setId(10L);

        service.recordView(null, u);
        service.recordView(i, null);
        verifyNoInteractions(repo);

        when(repo.findByUserIdAndIssueId(1L, 10L)).thenReturn(Optional.empty());
        service.recordView(i, u);
        verify(repo).save(any(RecentView.class));

        RecentView existing = new RecentView(u, i);
        when(repo.findByUserIdAndIssueId(1L, 10L)).thenReturn(Optional.of(existing));
        service.recordView(i, u);
        verify(repo).save(existing);

        when(repo.findTop20ByUserIdOrderByViewedAtDesc(1L)).thenReturn(List.of(existing));
        assertEquals(1, service.getRecentViews(u).size());
    }
}

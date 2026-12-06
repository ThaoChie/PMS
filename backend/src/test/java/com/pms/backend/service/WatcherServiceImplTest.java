package com.pms.backend.service;

import com.pms.backend.dao.IssueRepository;
import com.pms.backend.dao.IssueWatcherRepository;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueWatcher;
import com.pms.backend.model.User;
import com.pms.backend.service.impl.WatcherServiceImpl;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class WatcherServiceImplTest {

    @Test
    void allWatcherOperationsWork() {
        IssueWatcherRepository watcherRepo = mock(IssueWatcherRepository.class);
        IssueRepository issueRepo = mock(IssueRepository.class);
        WatcherServiceImpl service = new WatcherServiceImpl(watcherRepo, issueRepo);

        User u = new User();
        u.setId(1L);
        Issue active = new Issue();
        active.setId(10L);
        active.setIssueKey("PMS-1");

        service.watchIssue((Issue) null, u);
        service.watchIssue(active, null);
        verifyNoInteractions(watcherRepo);

        when(watcherRepo.existsByIssueIdAndUserId(10L, 1L)).thenReturn(false);
        service.watchIssue(active, u);
        verify(watcherRepo).save(any(IssueWatcher.class));

        when(issueRepo.findByIssueKeyAndDeletedAtIsNull("PMS-1")).thenReturn(Optional.of(active));
        when(watcherRepo.existsByIssueIdAndUserId(10L, 1L)).thenReturn(true);
        service.watchIssue("PMS-1", u);
        assertTrue(service.isWatching(10L, 1L));

        service.unwatchIssue("PMS-1", u);
        verify(watcherRepo).deleteByIssueIdAndUserId(10L, 1L);

        when(issueRepo.findByIssueKeyAndDeletedAtIsNull("MISSING")).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.watchIssue("MISSING", u));
        assertThrows(ResourceNotFoundException.class, () -> service.unwatchIssue("MISSING", u));

        IssueWatcher w1 = new IssueWatcher(active, u);
        Issue deleted = new Issue();
        deleted.setId(11L);
        deleted.setDeletedAt(LocalDateTime.now());
        IssueWatcher w2 = new IssueWatcher(deleted, u);

        when(watcherRepo.findByIssueId(10L)).thenReturn(List.of(w1));
        assertEquals(1, service.getWatchers(10L).size());

        when(watcherRepo.findByUserId(1L)).thenReturn(List.of(w1, w2));
        assertEquals(1, service.getWatchedIssues(u).size());
    }
}

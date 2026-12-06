package com.pms.backend.hibernateDao;

import com.pms.backend.dao.InvitationRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProjectQueryDaoTest {

    @Test
    void allMethodsDelegateToRepositories() {
        ProjectRepository projectRepo = mock(ProjectRepository.class);
        ProjectMemberRepository memberRepo = mock(ProjectMemberRepository.class);
        InvitationRepository invRepo = mock(InvitationRepository.class);
        ProjectQueryDao dao = new ProjectQueryDao(projectRepo, memberRepo, invRepo);

        Project p = new Project();
        p.setId(1L);
        when(projectRepo.save(p)).thenReturn(p);
        assertSame(p, dao.saveProject(p));

        ProjectMember pm = new ProjectMember();
        pm.setProject(p);
        dao.saveProjectMember(pm);
        verify(memberRepo).save(pm);

        when(projectRepo.findById(1L)).thenReturn(Optional.of(p));
        assertTrue(dao.findProjectById(1L).isPresent());

        when(memberRepo.findByUserId(2L)).thenReturn(List.of(pm));
        assertEquals(1, dao.findProjectsByUserId(2L).size());

        Invitation inv = new Invitation();
        inv.setToken("tok-1");
        dao.saveInvitation(inv);
        verify(invRepo).save(inv);

        when(memberRepo.findByProjectId(1L)).thenReturn(List.of(pm));
        assertEquals(1, dao.findProjectMembers(1L).size());

        dao.deleteProjectMember(5L);
        verify(memberRepo).deleteById(5L);

        when(invRepo.findAll()).thenReturn(List.of(inv));
        assertTrue(dao.findInvitationByToken("tok-1").isPresent());
        assertTrue(dao.findInvitationByToken("missing").isEmpty());

        dao.deleteInvitation(9L);
        verify(invRepo).deleteById(9L);
    }
}

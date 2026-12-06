package com.pms.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.service.impl.*;
import com.pms.backend.service.interfaces.*;

import com.pms.backend.dao.FilterSubscriptionRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.ProjectRepository;
import com.pms.backend.dao.SavedFilterRepository;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.SavedFilter;
import com.pms.backend.model.User;
import com.pms.backend.security.ProjectSecurity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class MembershipServiceTest {

    @Mock
    private ProjectMemberRepository memberRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private IAuditService auditService;

    @Mock
    private ProjectSecurity projectSecurity;

    @InjectMocks
    private MembershipServiceImpl membershipService;

    private Project project;
    private User pmUser;
    private ProjectMember pmMember;

    @BeforeEach
    public void setup() {
        project = new Project();
        project.setId(1L);
        project.setProjectKey("PRJ");

        pmUser = new User();
        pmUser.setId(10L);

        pmMember = new ProjectMember();
        pmMember.setId(100L);
        pmMember.setProject(project);
        pmMember.setUser(pmUser);
        pmMember.setRole(ProjectRole.PM);
    }

    @Test
    public void testRemoveMember_LastPM_ThrowsException() {
        when(memberRepository.findByProjectIdAndUserId(1L, 10L)).thenReturn(Optional.of(pmMember));
        when(memberRepository.countByProjectIdAndRole(1L, ProjectRole.PM)).thenReturn(1L);

        assertThrows(BusinessException.class, () -> {
            membershipService.removeMember(1L, 10L);
        });

        verify(memberRepository, never()).delete(any());
    }

    @Test
    public void testRemoveMember_NotLastPM_Success() {
        when(memberRepository.findByProjectIdAndUserId(1L, 10L)).thenReturn(Optional.of(pmMember));
        when(memberRepository.countByProjectIdAndRole(1L, ProjectRole.PM)).thenReturn(2L);

        membershipService.removeMember(1L, 10L);

        verify(memberRepository, times(1)).delete(pmMember);
        verify(auditService, times(1)).log(eq("REMOVE_MEMBER"), eq("PROJECT_MEMBER"), anyLong(), anyLong(), any(), any());
    }

    @Test
    public void testChangeMemberRole_LastPM_ThrowsException() {
        when(memberRepository.findByProjectIdAndUserId(1L, 10L)).thenReturn(Optional.of(pmMember));
        when(memberRepository.countByProjectIdAndRole(1L, ProjectRole.PM)).thenReturn(1L);

        assertThrows(BusinessException.class, () -> {
            membershipService.changeMemberRole(1L, 10L, ProjectRole.DEVELOPER);
        });

        verify(memberRepository, never()).save(any());
    }

    @Test
    public void testRemoveMember_RevokesSharedFiltersAndSubscriptionsForProject() {
        SavedFilterRepository savedFilterRepository = mock(SavedFilterRepository.class);
        FilterSubscriptionRepository subscriptionRepository = mock(FilterSubscriptionRepository.class);
        MembershipServiceImpl svc = new MembershipServiceImpl(
                memberRepository,
                projectRepository,
                auditService,
                projectSecurity,
                savedFilterRepository,
                subscriptionRepository,
                new ObjectMapper()
        );

        User devUser = new User();
        devUser.setId(20L);
        ProjectMember devMember = new ProjectMember();
        devMember.setId(200L);
        devMember.setProject(project);
        devMember.setUser(devUser);
        devMember.setRole(ProjectRole.DEVELOPER);

        SavedFilter projectFilter = new SavedFilter("task & todo", "{\"projectIds\":[1]}", pmUser);
        projectFilter.setId(50L);
        projectFilter.setIsShared(true);
        projectFilter.getSharedUsers().add(devUser);

        SavedFilter otherProjectFilter = new SavedFilter("other", "{\"projectIds\":[2]}", pmUser);
        otherProjectFilter.setId(51L);
        otherProjectFilter.setIsShared(true);
        otherProjectFilter.getSharedUsers().add(devUser);

        when(memberRepository.findByProjectIdAndUserId(1L, 20L)).thenReturn(Optional.of(devMember));
        when(savedFilterRepository.findAccessibleFilters(20L))
                .thenReturn(java.util.List.of(projectFilter, otherProjectFilter));

        svc.removeMember(1L, 20L);

        verify(memberRepository).delete(devMember);
        verify(savedFilterRepository).save(projectFilter);
        verify(savedFilterRepository, never()).save(otherProjectFilter);
        org.junit.jupiter.api.Assertions.assertFalse(projectFilter.getSharedUsers().contains(devUser));
        org.junit.jupiter.api.Assertions.assertFalse(projectFilter.getIsShared());
        verify(subscriptionRepository).deleteByFilterIdAndUserId(50L, 20L);
        verify(subscriptionRepository, never()).deleteByFilterIdAndUserId(51L, 20L);
    }

    @Test
    public void testGetMembers_FoundAndNotFound() {
        when(projectRepository.existsById(99L)).thenReturn(false);
        org.junit.jupiter.api.Assertions.assertThrows(
                com.pms.backend.exception.ResourceNotFoundException.class,
                () -> membershipService.getMembers(99L));

        when(projectRepository.existsById(1L)).thenReturn(true);
        ProjectMember pm = new ProjectMember();
        pm.setId(1L);
        pm.setProject(project);
        pm.setUser(pmUser);
        pm.setRole(ProjectRole.PM);
        when(memberRepository.findByProjectId(1L)).thenReturn(java.util.List.of(pm));

        var res = membershipService.getMembers(1L);
        org.junit.jupiter.api.Assertions.assertEquals(1, res.size());
    }

    @Test
    public void testChangeMemberRole_SuccessAndLastPmBlocked() {
        ProjectMember pm = new ProjectMember();
        pm.setId(10L);
        pm.setProject(project);
        pm.setUser(pmUser);
        pm.setRole(ProjectRole.PM);

        when(memberRepository.findByProjectIdAndUserId(1L, 10L)).thenReturn(Optional.of(pm));
        when(memberRepository.countByProjectIdAndRole(1L, ProjectRole.PM)).thenReturn(1L);

        org.junit.jupiter.api.Assertions.assertThrows(
                com.pms.backend.exception.BusinessException.class,
                () -> membershipService.changeMemberRole(1L, 10L, ProjectRole.DEVELOPER));

        when(memberRepository.countByProjectIdAndRole(1L, ProjectRole.PM)).thenReturn(2L);
        membershipService.changeMemberRole(1L, 10L, ProjectRole.DEVELOPER);
        org.junit.jupiter.api.Assertions.assertEquals(ProjectRole.DEVELOPER, pm.getRole());
        verify(memberRepository).save(pm);
    }
}

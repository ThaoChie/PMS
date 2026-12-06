package com.pms.backend.service;

import com.pms.backend.service.impl.*;
import com.pms.backend.service.interfaces.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.dao.FilterSubscriptionRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.SavedFilterRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.CreateFilterRequest;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.model.FilterSubscription;
import com.pms.backend.model.Project;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.SavedFilter;
import com.pms.backend.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import com.pms.backend.util.DigestScheduleHelper;
import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class SavedFilterServiceTest {

    @Mock private SavedFilterRepository filterRepository;
    @Mock private FilterSubscriptionRepository subscriptionRepository;
    @Mock private ProjectMemberRepository projectMemberRepository;
    @Mock private UserRepository userRepository;
    @Spy private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private SavedFilterServiceImpl savedFilterService;

    private User owner;
    private User authorizedUser;
    private User unauthorizedUser;
    private Project project1;
    private SavedFilter savedFilter;

    @BeforeEach
    void setup() {
        owner = new User();
        owner.setId(1L);
        owner.setFullName("Owner");

        authorizedUser = new User();
        authorizedUser.setId(2L);
        authorizedUser.setFullName("Authorized User");

        unauthorizedUser = new User();
        unauthorizedUser.setId(3L);
        unauthorizedUser.setFullName("Unauthorized User");

        project1 = new Project();
        project1.setId(10L);

        savedFilter = new SavedFilter("Filter 1", "{\"projectIds\":[10]}", owner);
        savedFilter.setId(100L);
    }

    @Test
    void testShareFilter_UserLacksProjectAccess_ThrowsException() {
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(userRepository.findById(3L)).thenReturn(Optional.of(unauthorizedUser));
        // unauthorizedUser is member of project 99, not project 10
        Project otherProject = new Project();
        otherProject.setId(99L);
        when(projectMemberRepository.findByUserId(3L)).thenReturn(List.of(new ProjectMember(otherProject, unauthorizedUser, null)));

        BusinessException ex = assertThrows(BusinessException.class, () ->
                savedFilterService.shareFilter(100L, List.of(3L), owner));

        assertEquals(ErrorCode.FILTER_SHARE_FORBIDDEN, ex.getErrorCode());
        assertTrue(ex.getMessage().contains("Unauthorized User"));
    }

    @Test
    void testShareFilter_UserHasProjectAccess_Success() {
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(userRepository.findById(2L)).thenReturn(Optional.of(authorizedUser));
        when(projectMemberRepository.findByUserId(2L)).thenReturn(List.of(new ProjectMember(project1, authorizedUser, null)));
        when(userRepository.findAllById(List.of(2L))).thenReturn(List.of(authorizedUser));

        savedFilterService.shareFilter(100L, List.of(2L), owner);

        assertTrue(savedFilter.getIsShared());
        assertTrue(savedFilter.getSharedUsers().contains(authorizedUser));
        verify(filterRepository, times(1)).save(savedFilter);
    }

    @Test
    void testSubscribeFilter_InvalidFrequency_ThrowsException() {
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));

        BusinessException ex = assertThrows(BusinessException.class, () ->
                savedFilterService.updateSubscription(100L, "HOURLY", owner));

        assertEquals(ErrorCode.INVALID_SUBSCRIPTION_FREQUENCY, ex.getErrorCode());
    }

    @Test
    void testSubscribeFilter_ValidFrequency_Success() {
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(subscriptionRepository.findByFilterIdAndUserId(100L, 1L)).thenReturn(Optional.empty());

        savedFilterService.updateSubscription(100L, "WEEKLY", 9, owner);

        verify(subscriptionRepository, times(1)).save(argThat(sub -> {
            if (!"WEEKLY".equals(sub.getFrequency()) || sub.getSendHour() != 9 || sub.getNextRunAt() == null) {
                return false;
            }
            LocalDateTime vnTime = sub.getNextRunAt()
                    .atZone(ZoneId.systemDefault())
                    .withZoneSameInstant(DigestScheduleHelper.VIETNAM_ZONE)
                    .toLocalDateTime();
            return vnTime.getHour() == 9 && vnTime.getMinute() == 0;
        }));
    }

    @Test
    void testShareFilter_WhenMemberRemovedOrMadePrivate_RevokesTheirSubscriptions() {
        savedFilter.setIsShared(true);
        savedFilter.getSharedUsers().add(authorizedUser);

        FilterSubscription ownerSub = new FilterSubscription(savedFilter, owner, "DAILY", LocalDateTime.now().plusDays(1));
        ownerSub.setId(201L);
        FilterSubscription memberSub = new FilterSubscription(savedFilter, authorizedUser, "DAILY", LocalDateTime.now().plusDays(1));
        memberSub.setId(202L);

        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(subscriptionRepository.findByFilterId(100L)).thenReturn(List.of(ownerSub, memberSub));

        // Owner clears shared users (turns filter private)
        savedFilterService.shareFilter(100L, List.of(), owner);

        assertFalse(savedFilter.getIsShared());
        assertTrue(savedFilter.getSharedUsers().isEmpty());
        verify(subscriptionRepository, times(1)).deleteAll(argThat((Iterable<FilterSubscription> list) -> {
            List<FilterSubscription> items = new java.util.ArrayList<>();
            list.forEach(items::add);
            return items.size() == 1 && items.get(0).getId().equals(202L);
        }));
    }

    @Test
    void testGetAccessibleFilters_ExcludesSharedFilterWhenRemovedFromProject() {
        savedFilter.setCriteria("{\"projectIds\":[1]}");
        savedFilter.setIsShared(true);
        savedFilter.getSharedUsers().add(authorizedUser);

        when(filterRepository.findAccessibleFilters(authorizedUser.getId())).thenReturn(List.of(savedFilter));
        // authorizedUser is no longer a member of project 1
        when(projectMemberRepository.findByUserId(authorizedUser.getId())).thenReturn(List.of());

        List<com.pms.backend.dto.SavedFilterResponse> result = savedFilterService.getAccessibleFilters(authorizedUser);

        assertTrue(result.isEmpty());
    }

    @Test
    void testGetCreateUpdateDeleteFilter_FullCrudAndValidation() {
        savedFilter.setCriteria("{\"projectIds\":[1]}");
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(subscriptionRepository.findByFilterIdAndUserId(100L, owner.getId())).thenReturn(Optional.empty());

        // getFilterById: owner succeeds, non-shared user fails
        assertEquals("Filter 1", savedFilterService.getFilterById(100L, owner).getName());
        assertThrows(com.pms.backend.exception.ForbiddenException.class, () -> savedFilterService.getFilterById(100L, unauthorizedUser));

        // getFilterById: shared user without project access fails
        savedFilter.getSharedUsers().add(authorizedUser);
        when(projectMemberRepository.findByUserId(authorizedUser.getId())).thenReturn(List.of());
        assertThrows(com.pms.backend.exception.ForbiddenException.class, () -> savedFilterService.getFilterById(100L, authorizedUser));

        // createFilter with filters map, sharedWithUserIds, and emailSubscription
        com.pms.backend.dto.CreateFilterRequest createReq = new com.pms.backend.dto.CreateFilterRequest();
        createReq.setName("New Filter");
        createReq.setFilters(java.util.Map.of("projectIds", List.of(1L)));
        createReq.setSharedWithUserIds(List.of(authorizedUser.getId()));
        createReq.setEmailSubscription(true);
        createReq.setFrequency("DAILY");
        createReq.setSendHour(8);

        com.pms.backend.model.ProjectMember pm = new com.pms.backend.model.ProjectMember();
        pm.setUser(authorizedUser);
        com.pms.backend.model.Project p1 = new com.pms.backend.model.Project();
        p1.setId(1L);
        pm.setProject(p1);
        when(projectMemberRepository.findByUserId(authorizedUser.getId())).thenReturn(List.of(pm));
        when(userRepository.findById(authorizedUser.getId())).thenReturn(Optional.of(authorizedUser));
        when(userRepository.findAllById(List.of(authorizedUser.getId()))).thenReturn(List.of(authorizedUser));
        when(filterRepository.save(any(SavedFilter.class))).thenAnswer(inv -> {
            SavedFilter sf = inv.getArgument(0);
            if (sf.getId() == null) sf.setId(101L);
            return sf;
        });

        var created = savedFilterService.createFilter(createReq, owner);
        assertEquals("New Filter", created.getName());
        assertTrue(created.isEmailSubscription());

        // Invalid criteria JSON throws
        com.pms.backend.dto.CreateFilterRequest badJson = new com.pms.backend.dto.CreateFilterRequest();
        badJson.setName("Bad");
        badJson.setCriteria("{not-json");
        assertThrows(com.pms.backend.exception.BusinessException.class,
                () -> savedFilterService.createFilter(badJson, owner));

        // updateFilter: non-owner fails, owner succeeds
        assertThrows(com.pms.backend.exception.ForbiddenException.class, () -> savedFilterService.updateFilter(100L, createReq, authorizedUser));
        when(subscriptionRepository.findByFilterIdAndUserId(100L, owner.getId())).thenReturn(Optional.empty());
        when(subscriptionRepository.findByFilterId(100L)).thenReturn(List.of());
        var updated = savedFilterService.updateFilter(100L, createReq, owner);
        assertEquals("New Filter", updated.getName());

        // deleteFilter: non-owner fails, owner succeeds
        assertThrows(com.pms.backend.exception.ForbiddenException.class, () -> savedFilterService.deleteFilter(100L, authorizedUser));
        savedFilterService.deleteFilter(100L, owner);
        verify(filterRepository).delete(savedFilter);

        // getAccessibleFilters, updateSubscription, cancelSubscription
        when(filterRepository.findAccessibleFilters(owner.getId())).thenReturn(List.of(savedFilter));
        when(subscriptionRepository.findByFilterIdAndUserId(100L, owner.getId())).thenReturn(Optional.empty());
        assertEquals(1, savedFilterService.getAccessibleFilters(owner).size());

        savedFilterService.updateSubscription(100L, "WEEKLY", 9, owner);
        verify(subscriptionRepository, atLeastOnce()).save(any());
        savedFilterService.cancelSubscription(100L, owner);
        verify(subscriptionRepository, atLeastOnce()).deleteByFilterIdAndUserId(100L, owner.getId());
    }

    @Test
    void testUpdateFilter_CriteriaChanged_PrunesIneligibleSharedUsersAndHandlesEmptyProjectId() {
        savedFilter.setSharedUsers(new java.util.HashSet<>(List.of(authorizedUser, unauthorizedUser)));
        savedFilter.setIsShared(true);
        when(filterRepository.findById(100L)).thenReturn(Optional.of(savedFilter));
        when(filterRepository.save(any(SavedFilter.class))).thenAnswer(inv -> inv.getArgument(0));
        when(subscriptionRepository.findByFilterIdAndUserId(100L, owner.getId())).thenReturn(Optional.empty());
        when(subscriptionRepository.findByFilterId(100L)).thenReturn(List.of());

        Project p10 = new Project();
        p10.setId(10L);
        Project p99 = new Project();
        p99.setId(99L);
        when(projectMemberRepository.findByUserId(authorizedUser.getId())).thenReturn(List.of(new ProjectMember(p10, authorizedUser, null)));
        when(projectMemberRepository.findByUserId(unauthorizedUser.getId())).thenReturn(List.of(new ProjectMember(p99, unauthorizedUser, null)));

        CreateFilterRequest req = new CreateFilterRequest();
        req.setCriteria("{\"projectId\": 10}");
        var res = savedFilterService.updateFilter(100L, req, owner);
        assertEquals(1, res.getSharedWith().size());
        assertEquals(authorizedUser.getId(), res.getSharedWith().get(0).getId());
        assertTrue(res.isShared());

        // Blank/zero projectId in criteria should not require project membership
        CreateFilterRequest blankProjReq = new CreateFilterRequest();
        blankProjReq.setName("All Projects");
        blankProjReq.setCriteria("{\"projectId\": \"\", \"projectIds\": [0, -1]}");
        var createdBlank = savedFilterService.createFilter(blankProjReq, owner);
        assertEquals("All Projects", createdBlank.getName());
    }
}

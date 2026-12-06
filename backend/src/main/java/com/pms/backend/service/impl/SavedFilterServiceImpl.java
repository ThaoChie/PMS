package com.pms.backend.service.impl;

import com.pms.backend.service.interfaces.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.dao.FilterSubscriptionRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.SavedFilterRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.CreateFilterRequest;
import com.pms.backend.dto.SavedFilterResponse;
import com.pms.backend.dto.UserResponse;
import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ForbiddenException;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.model.FilterSubscription;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.SavedFilter;
import com.pms.backend.model.User;
import com.pms.backend.util.DigestScheduleHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class SavedFilterServiceImpl implements ISavedFilterService {

    private final SavedFilterRepository filterRepository;
    private final FilterSubscriptionRepository subscriptionRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public SavedFilterServiceImpl(SavedFilterRepository filterRepository,
                              FilterSubscriptionRepository subscriptionRepository,
                              ProjectMemberRepository projectMemberRepository,
                              UserRepository userRepository,
                              ObjectMapper objectMapper) {
        this.filterRepository = filterRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<SavedFilterResponse> getAccessibleFilters(User currentUser) {
        List<SavedFilter> filters = filterRepository.findAccessibleFilters(currentUser.getId());
        Set<Long> userProjectIds = getUserProjectIds(currentUser.getId());
        List<SavedFilterResponse> responses = new ArrayList<>();

        for (SavedFilter filter : filters) {
            if (!hasProjectAccessForFilter(filter, currentUser.getId(), userProjectIds)) {
                continue;
            }
            Optional<FilterSubscription> sub = subscriptionRepository.findByFilterIdAndUserId(filter.getId(), currentUser.getId());
            boolean subscribed = sub.isPresent();
            String freq = sub.map(FilterSubscription::getFrequency).orElse(null);
            Integer sendHour = sub.map(FilterSubscription::getSendHour).orElse(null);
            responses.add(SavedFilterResponse.from(filter, objectMapper, subscribed, freq, sendHour));
        }

        return responses;
    }

    @Transactional(readOnly = true)
    public SavedFilterResponse getFilterById(Long filterId, User currentUser) {
        SavedFilter filter = filterRepository.findById(filterId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved filter not found: " + filterId));

        boolean hasAccess = filter.getUser().getId().equals(currentUser.getId()) ||
                filter.getSharedUsers().stream().anyMatch(u -> u.getId().equals(currentUser.getId()));
        if (!hasAccess) {
            throw new ForbiddenException("You do not have access to this filter");
        }

        Set<Long> userProjectIds = getUserProjectIds(currentUser.getId());
        if (!hasProjectAccessForFilter(filter, currentUser.getId(), userProjectIds)) {
            throw new ForbiddenException("You do not have access to this filter");
        }

        Optional<FilterSubscription> sub = subscriptionRepository.findByFilterIdAndUserId(filter.getId(), currentUser.getId());
        return SavedFilterResponse.from(
                filter,
                objectMapper,
                sub.isPresent(),
                sub.map(FilterSubscription::getFrequency).orElse(null),
                sub.map(FilterSubscription::getSendHour).orElse(null)
        );
    }

    private Set<Long> getUserProjectIds(Long userId) {
        if (projectMemberRepository == null || userId == null) {
            return Collections.emptySet();
        }
        return projectMemberRepository.findByUserId(userId).stream()
                .map(pm -> pm.getProject().getId())
                .collect(Collectors.toSet());
    }

    private boolean hasProjectAccessForFilter(SavedFilter filter, Long userId, Set<Long> userProjectIds) {
        if (filter.getUser() != null && filter.getUser().getId().equals(userId)) {
            return true;
        }
        List<Long> criteriaProjectIds = extractProjectIdsFromCriteria(filter.getCriteria());
        return criteriaProjectIds.isEmpty() || userProjectIds.containsAll(criteriaProjectIds);
    }

    @Transactional
    public SavedFilterResponse createFilter(CreateFilterRequest request, User currentUser) {
        String criteriaStr = request.getCriteria();
        if ((criteriaStr == null || criteriaStr.isBlank()) && request.getFilters() != null) {
            try {
                criteriaStr = objectMapper.writeValueAsString(request.getFilters());
            } catch (Exception e) {
                criteriaStr = "{}";
            }
        }
        if (criteriaStr == null || criteriaStr.isBlank()) {
            criteriaStr = "{}";
        }
        assertValidCriteriaJson(criteriaStr);

        SavedFilter filter = new SavedFilter(request.getName(), criteriaStr, currentUser);

        if (request.getSharedWithUserIds() != null && !request.getSharedWithUserIds().isEmpty()) {
            validateSharePermissions(criteriaStr, request.getSharedWithUserIds());
            Set<User> sharedUsers = new HashSet<>(userRepository.findAllById(request.getSharedWithUserIds()));
            filter.setSharedUsers(sharedUsers);
            filter.setIsShared(true);
        }

        SavedFilter saved = filterRepository.save(filter);

        boolean subscribed = false;
        String frequency = null;
        Integer resolvedSendHour = null;
        if (Boolean.TRUE.equals(request.getEmailSubscription())) {
            frequency = (request.getFrequency() != null && !request.getFrequency().isBlank()) ?
                    request.getFrequency().toUpperCase() : "DAILY";
            validateFrequency(frequency);
            int hourVn = DigestScheduleHelper.normalizeSendHour(request.getSendHour());
            FilterSubscription sub = new FilterSubscription(
                    saved,
                    currentUser,
                    frequency,
                    calculateNextRun(frequency, hourVn)
            );
            sub.setSendHour(hourVn);
            subscriptionRepository.save(sub);
            subscribed = true;
            resolvedSendHour = hourVn;
        }

        return SavedFilterResponse.from(saved, objectMapper, subscribed, frequency, resolvedSendHour);
    }

    @Transactional
    public SavedFilterResponse updateFilter(Long filterId, CreateFilterRequest request, User currentUser) {
        SavedFilter filter = filterRepository.findById(filterId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved filter not found: " + filterId));

        if (!filter.getUser().getId().equals(currentUser.getId())) {
            throw new ForbiddenException("Chỉ chủ sở hữu bộ lọc mới có quyền chỉnh sửa");
        }

        if (request.getName() != null && !request.getName().isBlank()) {
            filter.setName(request.getName());
        }

        String criteriaStr = request.getCriteria();
        if ((criteriaStr == null || criteriaStr.isBlank()) && request.getFilters() != null) {
            try {
                criteriaStr = objectMapper.writeValueAsString(request.getFilters());
            } catch (Exception e) {
                // Keep existing
            }
        }
        boolean criteriaChanged = false;
        if (criteriaStr != null && !criteriaStr.isBlank()) {
            assertValidCriteriaJson(criteriaStr);
            criteriaChanged = !criteriaStr.equals(filter.getCriteria());
            filter.setCriteria(criteriaStr);
        }

        if (request.getSharedWithUserIds() != null) {
            validateSharePermissions(filter.getCriteria(), request.getSharedWithUserIds());
            Set<User> sharedUsers = new HashSet<>(userRepository.findAllById(request.getSharedWithUserIds()));
            filter.setSharedUsers(sharedUsers);
            filter.setIsShared(!sharedUsers.isEmpty());
        } else if (criteriaChanged && filter.getSharedUsers() != null && !filter.getSharedUsers().isEmpty()) {
            List<Long> newProjectIds = extractProjectIdsFromCriteria(filter.getCriteria());
            if (!newProjectIds.isEmpty()) {
                filter.getSharedUsers().removeIf(u -> {
                    if (u == null) return true;
                    Set<Long> memberProjects = getUserProjectIds(u.getId());
                    return !memberProjects.containsAll(newProjectIds);
                });
                filter.setIsShared(!filter.getSharedUsers().isEmpty());
            }
        }

        filter.setUpdatedAt(LocalDateTime.now());
        SavedFilter saved = filterRepository.save(filter);

        if (request.getSharedWithUserIds() != null || criteriaChanged) {
            pruneRevokedSubscriptions(saved);
        }

        Optional<FilterSubscription> sub = subscriptionRepository.findByFilterIdAndUserId(saved.getId(), currentUser.getId());
        return SavedFilterResponse.from(
                saved,
                objectMapper,
                sub.isPresent(),
                sub.map(FilterSubscription::getFrequency).orElse(null),
                sub.map(FilterSubscription::getSendHour).orElse(null)
        );
    }

    @Transactional
    public void deleteFilter(Long filterId, User currentUser) {
        SavedFilter filter = filterRepository.findById(filterId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved filter not found: " + filterId));

        if (!filter.getUser().getId().equals(currentUser.getId())) {
            throw new ForbiddenException("Chỉ chủ sở hữu bộ lọc mới có quyền xoá");
        }

        filterRepository.delete(filter);
    }

    @Transactional
    public void shareFilter(Long filterId, List<Long> userIds, User currentUser) {
        SavedFilter filter = filterRepository.findById(filterId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved filter not found: " + filterId));

        if (!filter.getUser().getId().equals(currentUser.getId())) {
            throw new ForbiddenException("Chỉ chủ sở hữu bộ lọc mới có quyền chia sẻ");
        }

        if (userIds == null || userIds.isEmpty()) {
            filter.getSharedUsers().clear();
            filter.setIsShared(false);
            filterRepository.save(filter);
            pruneRevokedSubscriptions(filter);
            return;
        }

        validateSharePermissions(filter.getCriteria(), userIds);

        List<User> targetUsers = userRepository.findAllById(userIds);
        filter.getSharedUsers().clear();
        filter.getSharedUsers().addAll(targetUsers);
        filter.setIsShared(true);
        filterRepository.save(filter);
        pruneRevokedSubscriptions(filter);
    }

    private void pruneRevokedSubscriptions(SavedFilter filter) {
        List<FilterSubscription> subscriptions = subscriptionRepository.findByFilterId(filter.getId());
        if (subscriptions == null || subscriptions.isEmpty()) {
            return;
        }
        List<FilterSubscription> revoked = subscriptions.stream()
                .filter(sub -> sub.getUser() == null || !filter.isAccessibleBy(sub.getUser().getId()))
                .collect(Collectors.toList());
        if (!revoked.isEmpty()) {
            subscriptionRepository.deleteAll(revoked);
        }
    }

    @Transactional
    public void updateSubscription(Long filterId, String frequency, User currentUser) {
        updateSubscription(filterId, frequency, null, currentUser);
    }

    @Transactional
    public void updateSubscription(Long filterId, String frequency, Integer sendHour, User currentUser) {
        SavedFilter filter = filterRepository.findById(filterId)
                .orElseThrow(() -> new ResourceNotFoundException("Saved filter not found: " + filterId));

        boolean hasAccess = filter.getUser().getId().equals(currentUser.getId()) ||
                filter.getSharedUsers().stream().anyMatch(u -> u.getId().equals(currentUser.getId()));
        if (!hasAccess) {
            throw new ForbiddenException("You do not have access to subscribe to this filter");
        }

        String normFreq = frequency != null ? frequency.trim().toUpperCase() : "DAILY";
        validateFrequency(normFreq);
        int hourVn = DigestScheduleHelper.normalizeSendHour(sendHour);
        LocalDateTime nextRun = calculateNextRun(normFreq, hourVn);

        FilterSubscription subscription = subscriptionRepository.findByFilterIdAndUserId(filterId, currentUser.getId())
                .orElse(new FilterSubscription(filter, currentUser, normFreq, nextRun));

        subscription.setFrequency(normFreq);
        subscription.setSendHour(hourVn);
        subscription.setNextRunAt(nextRun);
        subscription.setRetryCount(0);
        subscription.setUpdatedAt(LocalDateTime.now());
        subscriptionRepository.save(subscription);
    }

    @Transactional
    public void cancelSubscription(Long filterId, User currentUser) {
        subscriptionRepository.deleteByFilterIdAndUserId(filterId, currentUser.getId());
    }

    /**
     * Verifies that each user in targetUserIds is a member in ALL projects specified in criteria (BR-SRCH-02)
     */
    public void validateSharePermissions(String criteriaJson, List<Long> targetUserIds) {
        if (targetUserIds == null || targetUserIds.isEmpty()) return;

        List<Long> criteriaProjectIds = extractProjectIdsFromCriteria(criteriaJson);
        if (criteriaProjectIds.isEmpty()) {
            return; // No specific project restriction
        }

        for (Long userId : targetUserIds) {
            User targetUser = userRepository.findById(userId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

            List<ProjectMember> memberships = projectMemberRepository.findByUserId(userId);
            Set<Long> userProjectIds = memberships.stream()
                    .map(pm -> pm.getProject().getId())
                    .collect(Collectors.toSet());

            for (Long reqProjectId : criteriaProjectIds) {
                if (!userProjectIds.contains(reqProjectId)) {
                    throw new BusinessException(
                            ErrorCode.FILTER_SHARE_FORBIDDEN,
                            "Không thể chia sẻ bộ lọc cho người dùng " + targetUser.getFullName() +
                                    " do không có quyền truy cập vào dự án trong bộ lọc."
                    );
                }
            }
        }
    }

    public List<Long> extractProjectIdsFromCriteria(String criteriaJson) {
        return extractProjectIdsFromCriteria(objectMapper, criteriaJson);
    }

    public static List<Long> extractProjectIdsFromCriteria(ObjectMapper mapper, String criteriaJson) {
        if (criteriaJson == null || criteriaJson.isBlank() || mapper == null) return Collections.emptyList();
        List<Long> result = new ArrayList<>();
        try {
            JsonNode root = mapper.readTree(criteriaJson);
            if (root.has("projectIds") && root.get("projectIds").isArray()) {
                for (JsonNode n : root.get("projectIds")) {
                    Long pid = parsePositiveLong(n);
                    if (pid != null && !result.contains(pid)) result.add(pid);
                }
            }
            if (root.has("projectId") && !root.get("projectId").isNull()) {
                Long pid = parsePositiveLong(root.get("projectId"));
                if (pid != null && !result.contains(pid)) result.add(pid);
            }
        } catch (Exception ignored) {}
        return result;
    }

    private static Long parsePositiveLong(JsonNode node) {
        if (node == null || node.isNull()) return null;
        if (node.isNumber()) {
            long val = node.asLong();
            return val > 0 ? val : null;
        }
        if (node.isTextual()) {
            String txt = node.asText().trim();
            if (txt.isEmpty()) return null;
            try {
                long val = Long.parseLong(txt);
                return val > 0 ? val : null;
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    /** criteria phải là JSON object hợp lệ (cột lưu dạng TEXT) — tránh lưu dữ liệu hỏng làm lỗi trang Bộ lọc. */
    private void assertValidCriteriaJson(String criteriaJson) {
        try {
            JsonNode node = objectMapper.readTree(criteriaJson);
            if (node == null || !node.isObject()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Điều kiện lọc không hợp lệ (phải là JSON object)");
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Điều kiện lọc không hợp lệ (phải là JSON object)");
        }
    }

    private void validateFrequency(String frequency) {
        if (!"DAILY".equalsIgnoreCase(frequency) && !"WEEKLY".equalsIgnoreCase(frequency)) {
            throw new BusinessException(ErrorCode.INVALID_SUBSCRIPTION_FREQUENCY, "Tần suất đăng ký phải là DAILY hoặc WEEKLY.");
        }
    }

    private LocalDateTime calculateNextRun(String frequency, int sendHourVn) {
        return DigestScheduleHelper.calculateInitialNextRun(
                frequency,
                sendHourVn,
                LocalDateTime.now(),
                ZoneId.systemDefault()
        );
    }
}

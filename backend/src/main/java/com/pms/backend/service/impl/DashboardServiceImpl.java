package com.pms.backend.service.impl;

import com.pms.backend.service.interfaces.*;

import com.pms.backend.dao.AuditLogRepository;
import com.pms.backend.dao.IssueRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dao.UserRepository;
import com.pms.backend.dto.DashboardResponse;
import com.pms.backend.dto.IssueResponse;
import com.pms.backend.dto.SavedFilterResponse;
import com.pms.backend.enu.StatusCategory;
import com.pms.backend.model.AuditLog;
import com.pms.backend.model.Issue;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.User;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class DashboardServiceImpl implements IDashboardService {

    private final IssueRepository issueRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final AuditLogRepository auditLogRepository;
    private final IWatcherService watcherService;
    private final ISavedFilterService savedFilterService;
    private final UserRepository userRepository;

    public DashboardServiceImpl(IssueRepository issueRepository,
                            ProjectMemberRepository projectMemberRepository,
                            AuditLogRepository auditLogRepository,
                            IWatcherService watcherService,
                            ISavedFilterService savedFilterService) {
        this(issueRepository, projectMemberRepository, auditLogRepository, watcherService, savedFilterService, null);
    }

    @Autowired
    public DashboardServiceImpl(IssueRepository issueRepository,
                            ProjectMemberRepository projectMemberRepository,
                            AuditLogRepository auditLogRepository,
                            IWatcherService watcherService,
                            ISavedFilterService savedFilterService,
                            UserRepository userRepository) {
        this.issueRepository = issueRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.auditLogRepository = auditLogRepository;
        this.watcherService = watcherService;
        this.savedFilterService = savedFilterService;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public DashboardResponse getDashboard(User currentUser) {
        return getDashboard(currentUser, null);
    }

    @Transactional(readOnly = true)
    public DashboardResponse getDashboard(User currentUser, Long projectId) {
        DashboardResponse response = new DashboardResponse();

        // 1. User projects
        List<ProjectMember> memberships = projectMemberRepository.findByUserId(currentUser.getId());
        List<Long> userProjectIds = memberships.stream()
                .map(pm -> pm.getProject().getId())
                .collect(Collectors.toList());

        List<Long> scopedProjectIds;
        if (projectId != null) {
            scopedProjectIds = userProjectIds.contains(projectId)
                    ? List.of(projectId)
                    : Collections.emptyList();
        } else {
            scopedProjectIds = userProjectIds;
        }

        // 2. Assigned Issues (not DONE, limit 10, scoped to selected project when provided)
        if (!scopedProjectIds.isEmpty()) {
            List<Issue> assigned = issueRepository.findTopAssignedIssues(
                    currentUser.getId(),
                    scopedProjectIds,
                    StatusCategory.DONE,
                    PageRequest.of(0, 10)
            );
            response.setAssignedIssues(assigned.stream().map(IssueResponse::from).collect(Collectors.toList()));
        }

        // 3. Watching issues (limit 10, scoped to selected project when provided)
        if (!scopedProjectIds.isEmpty()) {
            List<Issue> watched = watcherService.getWatchedIssues(currentUser).stream()
                    .filter(i -> i.getProject() != null && scopedProjectIds.contains(i.getProject().getId()))
                    .limit(10)
                    .collect(Collectors.toList());
            response.setWatchingIssues(watched.stream().map(IssueResponse::from).collect(Collectors.toList()));
        }

        // 4. Recent activities (top 20) — strictly scoped to ISSUE logs where user is reporter, assignee, or watcher
        if (!scopedProjectIds.isEmpty()) {
            List<AuditLog> recentLogs = auditLogRepository.findRecentIssueActivitiesForUser(
                    scopedProjectIds,
                    currentUser.getId(),
                    PageRequest.of(0, 20)
            );

            Set<Long> issueIds = recentLogs.stream()
                    .map(AuditLog::getEntityId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<Long, Issue> issueById = issueIds.isEmpty()
                    ? Collections.emptyMap()
                    : issueRepository.findAllById(issueIds).stream()
                            .filter(i -> i.getDeletedAt() == null)
                            .collect(Collectors.toMap(Issue::getId, Function.identity(), (a, b) -> a));

            Map<String, String> actorNameByEmail = resolveActorNames(recentLogs);

            List<DashboardResponse.DashboardActivityDto> activities = new ArrayList<>();
            for (AuditLog log : recentLogs) {
                Issue issue = log.getEntityId() != null ? issueById.get(log.getEntityId()) : null;
                if (issue == null) {
                    continue;
                }
                String issueKey = issue.getIssueKey();
                String issueSummary = issue.getSummary() != null ? issue.getSummary() : "";
                String actor = resolveActorDisplay(log.getUserEmail(), actorNameByEmail);
                String actionText = formatIssueActivityAction(log, issueKey);

                activities.add(new DashboardResponse.DashboardActivityDto(
                        String.valueOf(log.getId()),
                        actionText,
                        actor,
                        issueKey,
                        issueSummary,
                        // Kèm múi giờ: máy chủ Render chạy UTC, thiếu múi giờ thì mọi hoạt động hiện "7 giờ trước"
                        log.getCreatedAt() != null ? com.pms.backend.common.TimeFormat.isoWithZone(log.getCreatedAt()) : ""
                ));
            }
            response.setRecentActivities(activities);
        }

        // 5. Saved filters
        List<SavedFilterResponse> filters = savedFilterService.getAccessibleFilters(currentUser);
        response.setSavedFilters(filters);

        return response;
    }

    private Map<String, String> resolveActorNames(List<AuditLog> logs) {
        if (userRepository == null || logs.isEmpty()) {
            return Collections.emptyMap();
        }
        Set<String> lowerEmails = logs.stream()
                .map(AuditLog::getUserEmail)
                .filter(e -> e != null && !e.isBlank())
                .map(e -> e.trim().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
        if (lowerEmails.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<String, String> map = new HashMap<>();
        for (User u : userRepository.findByLowerEmailIn(lowerEmails)) {
            if (u.getEmail() != null && u.getFullName() != null && !u.getFullName().isBlank()) {
                map.put(u.getEmail().trim().toLowerCase(Locale.ROOT), u.getFullName().trim());
            }
        }
        return map;
    }

    private String resolveActorDisplay(String email, Map<String, String> actorNameByEmail) {
        if (email == null || email.isBlank()) {
            return "Hệ thống";
        }
        String mapped = actorNameByEmail.get(email.trim().toLowerCase(Locale.ROOT));
        return mapped != null && !mapped.isBlank() ? mapped : email;
    }

    static String formatIssueActivityAction(AuditLog log, String issueKey) {
        String action = log.getAction() != null ? log.getAction().trim().toUpperCase(Locale.ROOT) : "";
        String before = log.getBeforeState();
        String after = log.getAfterState();
        switch (action) {
            case "CHANGE_STATUS":
                if (before != null && !before.isBlank() && after != null && !after.isBlank()) {
                    return "đã chuyển " + issueKey + " từ " + before + " sang " + after;
                }
                return "đã thay đổi trạng thái " + issueKey;
            case "APPROVE_ISSUE":
                if (before != null && !before.isBlank() && after != null && !after.isBlank()) {
                    return "đã phê duyệt " + issueKey + " từ " + before + " sang " + after;
                }
                return "đã phê duyệt " + issueKey;
            case "REJECT_ISSUE":
                if (before != null && !before.isBlank() && after != null && !after.isBlank()) {
                    return "đã từ chối phê duyệt " + issueKey + " (" + before + " → " + after + ")";
                }
                return "đã từ chối phê duyệt " + issueKey;
            case "CREATE_ISSUE":
                return "đã tạo công việc " + issueKey;
            case "UPDATE_ISSUE":
                return "đã cập nhật công việc " + issueKey;
            case "DELETE_ISSUE":
                return "đã xóa công việc " + issueKey;
            case "ASSIGN_ISSUE":
                return "đã phân công công việc " + issueKey;
            case "ADD_COMMENT":
                return "đã bình luận trên " + issueKey;
            case "UPDATE_COMMENT":
                return "đã chỉnh sửa bình luận trên " + issueKey;
            case "DELETE_COMMENT":
                return "đã xóa bình luận trên " + issueKey;
            case "LOG_WORK":
                if (after != null && !after.isBlank() && after.startsWith("Ghi nhận ")) {
                    return "đã ghi nhận " + after.substring("Ghi nhận ".length());
                }
                return "đã ghi nhận thời gian làm việc trên " + issueKey;
            case "LINK_ISSUE":
                return "đã liên kết công việc trên " + issueKey;
            case "SET_EPIC":
                return "đã cập nhật Epic cho " + issueKey;
            case "UPLOAD_ATTACHMENT":
                return "đã tải tệp đính kèm lên " + issueKey;
            case "DELETE_ATTACHMENT":
                return "đã xóa tệp đính kèm khỏi " + issueKey;
            case "CONVERT_TO_SUBTASK":
                return "đã chuyển " + issueKey + " thành công việc con";
            case "CONVERT_TO_ISSUE":
                return "đã chuyển " + issueKey + " thành công việc độc lập";
            case "SHARE_ISSUE":
                return "đã chia sẻ công việc " + issueKey;
            default:
                return "đã cập nhật công việc " + issueKey;
        }
    }
}

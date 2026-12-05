package com.pms.backend.security;

import com.pms.backend.dao.IssueRepository;
import com.pms.backend.model.Issue;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Component("issueSecurity")
@Transactional(readOnly = true)
public class IssueSecurity {

    private final IssueRepository issueRepository;
    private final ProjectSecurity projectSecurity;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pms.backend.dao.NotificationRepository notificationRepository;

    public IssueSecurity(IssueRepository issueRepository, ProjectSecurity projectSecurity) {
        this.issueRepository = issueRepository;
        this.projectSecurity = projectSecurity;
    }

    private AuthUserPrincipal getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal;
        }
        return null;
    }

    private Optional<Issue> findIssue(String keyOrId) {
        if (keyOrId == null || keyOrId.isBlank()) return Optional.empty();
        Optional<Issue> issueOpt = issueRepository.findByIssueKeyAndDeletedAtIsNull(keyOrId);
        if (issueOpt.isEmpty() && keyOrId.matches("^\\d+$")) {
            try {
                issueOpt = issueRepository.findById(Long.parseLong(keyOrId))
                        .filter(i -> i.getDeletedAt() == null);
            } catch (Exception ignored) {}
        }
        return issueOpt;
    }

    public boolean canView(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Long projectId = issueOpt.get().getProject().getId();
        if (projectSecurity.isMember(projectId)) {
            return true;
        }

        // Cho phép xem nếu công việc được giao, được báo cáo, hoặc được chia sẻ trực tiếp với người dùng
        Long userId = user.getId();
        Issue issue = issueOpt.get();
        if (issue.getAssignee() != null && userId.equals(issue.getAssignee().getId())) return true;
        if (issue.getReporter() != null && userId.equals(issue.getReporter().getId())) return true;

        if (notificationRepository != null && notificationRepository.existsByRecipientIdAndData(userId, issue.getIssueKey())) {
            return true;
        }

        return false;
    }

    public boolean canEdit(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Issue issue = issueOpt.get();
        Long projectId = issue.getProject().getId();

        // PM of project can always edit
        if (projectSecurity.isPmOrAdmin(projectId)) {
            return true;
        }

        // Reporter or Assignee can edit (BR-COL-01)
        Long userId = user.getId();
        boolean isReporter = issue.getReporter() != null && userId.equals(issue.getReporter().getId());
        boolean isAssignee = issue.getAssignee() != null && userId.equals(issue.getAssignee().getId());

        return isReporter || isAssignee;
    }

    public boolean canDelete(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Issue issue = issueOpt.get();
        com.pms.backend.model.Project project = issue.getProject();
        Long projectId = project.getId();

        // PM of project can always delete
        if (projectSecurity.isPmOrAdmin(projectId)) {
            return true;
        }

        boolean isSubtask = issue.getType() == com.pms.backend.enu.IssueType.SUB_TASK || issue.getParent() != null;
        if (isSubtask) {
            if (!Boolean.TRUE.equals(project.getAllowMemberDeleteSubtask())) {
                return false;
            }
        } else {
            if (!Boolean.TRUE.equals(project.getAllowMemberDeleteIssue())) {
                return false;
            }
        }

        Long userId = user.getId();
        boolean isReporter = issue.getReporter() != null && userId.equals(issue.getReporter().getId());
        boolean isAssignee = issue.getAssignee() != null && userId.equals(issue.getAssignee().getId());
        return isReporter || isAssignee;
    }

    public boolean canConvert(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Issue issue = issueOpt.get();
        com.pms.backend.model.Project project = issue.getProject();
        Long projectId = project.getId();

        if (projectSecurity.isPmOrAdmin(projectId)) {
            return true;
        }

        if (!Boolean.TRUE.equals(project.getAllowMemberConvertSubtask())) {
            return false;
        }

        return canEdit(issueKey);
    }

    public boolean canAssign(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Issue issue = issueOpt.get();
        Long projectId = issue.getProject().getId();

        if (projectSecurity.isPmOrAdmin(projectId)) {
            return true;
        }

        Long userId = user.getId();
        boolean isReporter = issue.getReporter() != null && userId.equals(issue.getReporter().getId());
        boolean isAssignee = issue.getAssignee() != null && userId.equals(issue.getAssignee().getId());
        return isReporter || isAssignee;
    }

    public boolean canApprove(String issueKey) {
        AuthUserPrincipal user = getCurrentUser();
        if (user == null) return false;

        Optional<Issue> issueOpt = findIssue(issueKey);
        if (issueOpt.isEmpty()) return false;

        Long projectId = issueOpt.get().getProject().getId();
        return projectSecurity.isPmOrAdmin(projectId);
    }
}

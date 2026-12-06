package com.pms.backend.job;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.FilterSubscriptionRepository;
import com.pms.backend.dao.ProjectMemberRepository;
import com.pms.backend.dto.IssueSearchRequest;
import com.pms.backend.hibernateDao.IssueSearchDao;
import com.pms.backend.model.FilterSubscription;
import com.pms.backend.model.Issue;
import com.pms.backend.model.ProjectMember;
import com.pms.backend.model.SavedFilter;
import com.pms.backend.model.User;
import com.pms.backend.service.interfaces.IMailService;
import com.pms.backend.util.DigestScheduleHelper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Component
public class FilterDigestJob {

    private static final Logger log = LoggerFactory.getLogger(FilterDigestJob.class);
    private static final String DEFAULT_FRONTEND_URL = "https://pms-chi-self.vercel.app";
    public static final int MAX_RETRIES = 5;

    private final FilterSubscriptionRepository subscriptionRepository;
    private final IssueSearchDao issueSearchDao;
    private final ProjectMemberRepository projectMemberRepository;
    private final IMailService mailService;
    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;

    public FilterDigestJob(FilterSubscriptionRepository subscriptionRepository,
                           IssueSearchDao issueSearchDao,
                           ProjectMemberRepository projectMemberRepository,
                           IMailService mailService,
                           ObjectMapper objectMapper) {
        this(subscriptionRepository, issueSearchDao, projectMemberRepository, mailService, objectMapper, null);
    }

    @Autowired
    public FilterDigestJob(FilterSubscriptionRepository subscriptionRepository,
                           IssueSearchDao issueSearchDao,
                           ProjectMemberRepository projectMemberRepository,
                           IMailService mailService,
                           ObjectMapper objectMapper,
                           AppProperties appProperties) {
        this.subscriptionRepository = subscriptionRepository;
        this.issueSearchDao = issueSearchDao;
        this.projectMemberRepository = projectMemberRepository;
        this.mailService = mailService;
        this.objectMapper = objectMapper;
        this.appProperties = appProperties;
    }

    @Scheduled(cron = "${app.digest.cron:0 * * * * *}") // Check every minute so timer jitter or cold-starts never slip by an hour
    @Transactional
    public void executeDueSubscriptions() {
        LocalDateTime now = LocalDateTime.now();
        List<FilterSubscription> dueSubs = subscriptionRepository.findDueSubscriptions(now.plusSeconds(10));

        if (dueSubs.isEmpty()) {
            return;
        }

        log.info("Processing {} due filter subscriptions for digest emails", dueSubs.size());

        for (FilterSubscription sub : dueSubs) {
            try {
                processSubscription(sub, now);
            } catch (Exception e) {
                log.error("Failed to process digest for subscription ID {}", sub.getId(), e);
            }
        }
    }

    public void processSubscription(FilterSubscription sub, LocalDateTime now) {
        User user = sub.getUser();
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            return;
        }

        SavedFilter filter = sub.getFilter();
        if (filter == null || !filter.isAccessibleBy(user.getId())) {
            log.info("Revoking digest subscription ID {} because user ID {} no longer has access to filter ID {}",
                    sub.getId(), user.getId(), filter != null ? filter.getId() : null);
            subscriptionRepository.delete(sub);
            return;
        }

        // Evaluate criteria strictly under subscriber's current project permissions (BR-SRCH-03)
        List<Long> accessibleProjectIds = projectMemberRepository.findByUserId(user.getId())
                .stream()
                .map(pm -> pm.getProject().getId())
                .collect(Collectors.toList());

        IssueSearchRequest searchReq = new IssueSearchRequest();
        String criteriaStr = sub.getFilter().getCriteria();
        if (criteriaStr != null && !criteriaStr.isBlank()) {
            try {
                searchReq = objectMapper.readValue(criteriaStr, IssueSearchRequest.class);
            } catch (Exception e) {
                log.warn("Could not deserialize criteria for filter ID {}: {}", sub.getFilter().getId(), criteriaStr);
            }
        }

        List<Long> requiredProjectIds = searchReq.getProjectIds();
        if (requiredProjectIds != null && !requiredProjectIds.isEmpty()
                && !accessibleProjectIds.containsAll(requiredProjectIds)) {
            log.info("Revoking digest subscription ID {} because user ID {} no longer has access to project(s) {}",
                    sub.getId(), user.getId(), requiredProjectIds);
            subscriptionRepository.delete(sub);
            return;
        }

        List<Issue> issues = issueSearchDao.searchIssues(searchReq, accessibleProjectIds, user.getId(), null);

        // Format message
        StringBuilder summaryBuilder = new StringBuilder();
        summaryBuilder.append("Bộ lọc '").append(sub.getFilter().getName()).append("' có ")
                .append(issues.size()).append(" công việc phù hợp:\n\n");

        int displayLimit = Math.min(issues.size(), 10);
        for (int i = 0; i < displayLimit; i++) {
            Issue issue = issues.get(i);
            summaryBuilder.append("- [").append(issue.getIssueKey()).append("] ")
                    .append(issue.getSummary())
                    .append(" (").append(issue.getStatus() != null ? issue.getStatus().getName() : "N/A").append(")\n");
        }
        if (issues.size() > displayLimit) {
            summaryBuilder.append("\n... và ").append(issues.size() - displayLimit).append(" công việc khác.");
        }

        String digestLink = buildDigestLink(filter, searchReq);

        // Send digest email synchronously so transient failures trigger retry on the next scan
        try {
            mailService.sendMailSync(
                    user.getEmail(),
                    "[EPMS Digest] Cập nhật bộ lọc: " + sub.getFilter().getName(),
                    "notification",
                    Map.of(
                            "recipientName", user.getFullName(),
                            "title", "Cập nhật định kỳ: " + sub.getFilter().getName(),
                            "message", summaryBuilder.toString(),
                            "link", digestLink
                    )
            );
            sub.setRetryCount(0);
            sub.setNextRunAt(calculateNextCycleRun(sub, now));
            sub.setUpdatedAt(now);
            subscriptionRepository.save(sub);
        } catch (Exception ex) {
            int nextRetry = sub.getRetryCount() + 1;
            if (nextRetry < MAX_RETRIES) {
                // Keep nextRunAt due (<= next scan) so the digest is retried once mail recovers
                sub.setRetryCount(nextRetry);
                sub.setUpdatedAt(now);
                subscriptionRepository.save(sub);
                log.warn("Digest email failed for subscription ID {} (attempt {}/{}). Will retry on next scan: {}",
                        sub.getId(), nextRetry, MAX_RETRIES, ex.getMessage());
            } else {
                // Exhausted retries for this period; advance to next cycle to avoid infinite loop
                sub.setRetryCount(0);
                sub.setNextRunAt(calculateNextCycleRun(sub, now));
                sub.setUpdatedAt(now);
                subscriptionRepository.save(sub);
                log.error("Digest email failed for subscription ID {} after {} retries; advancing to next cycle: {}",
                        sub.getId(), MAX_RETRIES, ex.getMessage(), ex);
            }
        }
    }

    /**
     * Builds the full frontend URL to open the issue list with the subscribed saved filter applied.
     */
    String buildDigestLink(SavedFilter filter, IssueSearchRequest searchReq) {
        String frontendBase = (appProperties != null && appProperties.getFrontendUrl() != null
                && !appProperties.getFrontendUrl().isBlank())
                ? org.springframework.util.StringUtils.trimTrailingCharacter(appProperties.getFrontendUrl(), '/')
                : DEFAULT_FRONTEND_URL;

        Long projectId = (searchReq != null && searchReq.getProjectIds() != null && !searchReq.getProjectIds().isEmpty())
                ? searchReq.getProjectIds().get(0)
                : null;

        String path = (projectId != null)
                ? "/projects/" + projectId + "/issues"
                : "/issues";

        if (filter != null && filter.getId() != null) {
            return frontendBase + path + "?filterId=" + filter.getId();
        }
        return frontendBase + path;
    }

    /**
     * Advances nextRunAt strictly in cycle multiples at the configured Vietnam hour (08:00 by default),
     * keeping DAILY every day at sendHour and WEEKLY strictly on Mondays at sendHour.
     */
    private LocalDateTime calculateNextCycleRun(FilterSubscription sub, LocalDateTime now) {
        return DigestScheduleHelper.calculateNextCycleRun(
                sub.getFrequency(),
                sub.getSendHour(),
                sub.getNextRunAt(),
                now,
                ZoneId.systemDefault()
        );
    }
}

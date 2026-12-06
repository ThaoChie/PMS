package com.pms.backend.hibernateDao;

import com.pms.backend.dto.ProgressPointDto;
import com.pms.backend.dto.ProgressReportResponse;
import com.pms.backend.enu.StatusCategory;
import com.pms.backend.model.Issue;
import com.pms.backend.model.IssueStatusHistory;
import jakarta.persistence.criteria.*;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Repository
public class ProgressReportHibernateDao extends BaseHibernateDao {

    public ProgressReportResponse generateProgressReport(Long projectId, LocalDate from, LocalDate to, String metric) {
        if (from == null) {
            from = com.pms.backend.util.VnTimeUtils.todayVn().minusDays(30);
        }
        if (to == null) {
            to = com.pms.backend.util.VnTimeUtils.todayVn();
        }
        if (from.isAfter(to)) {
            LocalDate tmp = from;
            from = to;
            to = tmp;
        }
        if (metric == null || metric.isBlank()) {
            metric = "issues";
        }

        LocalDateTime endOfTo = com.pms.backend.util.VnTimeUtils.vnEndOfDayInSystemZone(to);

        // Query active (non-deleted) issues in project created on or before endOfTo
        CriteriaBuilder cb = em().getCriteriaBuilder();
        CriteriaQuery<Issue> issueQuery = cb.createQuery(Issue.class);
        Root<Issue> issueRoot = issueQuery.from(Issue.class);
        issueRoot.fetch("status", JoinType.LEFT);

        List<Predicate> issuePreds = new ArrayList<>();
        issuePreds.add(cb.equal(issueRoot.get("project").get("id"), projectId));
        issuePreds.add(cb.lessThanOrEqualTo(issueRoot.get("createdAt"), endOfTo));
        issuePreds.add(cb.isNull(issueRoot.get("deletedAt")));
        issueQuery.select(issueRoot).where(issuePreds.toArray(new Predicate[0]));

        List<Issue> issues = em().createQuery(issueQuery).getResultList();

        if (issues.isEmpty()) {
            return new ProgressReportResponse(projectId, from, to, metric, false, 0, 0, 0, false, Collections.emptyList());
        }

        // Query status history for these issues up to endOfTo
        CriteriaQuery<IssueStatusHistory> histQuery = cb.createQuery(IssueStatusHistory.class);
        Root<IssueStatusHistory> histRoot = histQuery.from(IssueStatusHistory.class);
        histRoot.fetch("toStatus", JoinType.LEFT);

        List<Predicate> histPreds = new ArrayList<>();
        histPreds.add(cb.equal(histRoot.get("issue").get("project").get("id"), projectId));
        histPreds.add(cb.lessThanOrEqualTo(histRoot.get("changedAt"), endOfTo));
        histQuery.select(histRoot)
                .where(histPreds.toArray(new Predicate[0]))
                .orderBy(cb.asc(histRoot.get("changedAt")));

        List<IssueStatusHistory> historyList = em().createQuery(histQuery).getResultList();

        // Group history by issue id
        Map<Long, List<IssueStatusHistory>> historyByIssue = new HashMap<>();
        for (IssueStatusHistory h : historyList) {
            if (h.getIssue() != null) {
                historyByIssue.computeIfAbsent(h.getIssue().getId(), k -> new ArrayList<>()).add(h);
            }
        }

        boolean useHours = "hours".equalsIgnoreCase(metric);
        List<ProgressPointDto> series = new ArrayList<>();
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd/MM");

        long totalDays = java.time.temporal.ChronoUnit.DAYS.between(from, to) + 1;
        if (totalDays <= 0) totalDays = 1;

        // Calculate initial scope at start date (active issues only)
        double initialTotalScope = 0;
        for (Issue issue : issues) {
            if (issue.getDeletedAt() != null) {
                continue;
            }
            LocalDate createdDate = issue.getCreatedAt() != null ? com.pms.backend.util.VnTimeUtils.toVnLocalDate(issue.getCreatedAt()) : from;
            if (!createdDate.isAfter(from)) {
                double weight = useHours
                        ? (issue.getOriginalEstimateMin() != null && issue.getOriginalEstimateMin() > 0
                                ? issue.getOriginalEstimateMin() / 60.0 : 0.0)
                        : 1.0;
                initialTotalScope += weight;
            }
        }
        if (initialTotalScope == 0) {
            // fallback to total scope across active issues
            for (Issue issue : issues) {
                if (issue.getDeletedAt() != null) {
                    continue;
                }
                double weight = useHours
                        ? (issue.getOriginalEstimateMin() != null && issue.getOriginalEstimateMin() > 0
                                ? issue.getOriginalEstimateMin() / 60.0 : 0.0)
                        : 1.0;
                initialTotalScope += weight;
            }
        }

        double latestRemaining = 0;
        double latestCompleted = 0;
        double latestTotalScope = 0;
        boolean atRisk = false;

        LocalDate cur = from;
        int dayIndex = 0;
        while (!cur.isAfter(to)) {
            LocalDateTime endOfDay = com.pms.backend.util.VnTimeUtils.vnEndOfDayInSystemZone(cur);
            double dayTotalScope = 0;
            double dayCompleted = 0;
            double dayRemaining = 0;

            for (Issue issue : issues) {
                if (issue.getDeletedAt() != null) {
                    continue;
                }
                // Must be created on or before this day
                LocalDate createdDate = issue.getCreatedAt() != null ? com.pms.backend.util.VnTimeUtils.toVnLocalDate(issue.getCreatedAt()) : from;
                if (createdDate.isAfter(cur)) {
                    continue;
                }

                double weight = 1.0;
                if (useHours) {
                    weight = (issue.getOriginalEstimateMin() != null && issue.getOriginalEstimateMin() > 0)
                            ? issue.getOriginalEstimateMin() / 60.0 : 0.0;
                }

                dayTotalScope += weight;

                // Determine status category at endOfDay
                List<IssueStatusHistory> issueHist = historyByIssue.get(issue.getId());
                StatusCategory statusCatAtDay = null;
                if (issueHist != null) {
                    for (IssueStatusHistory h : issueHist) {
                        if (!h.getChangedAt().isAfter(endOfDay) && h.getToStatus() != null) {
                            statusCatAtDay = h.getToStatus().getCategory();
                        }
                    }
                }
                if (statusCatAtDay == null) {
                    // check initial status
                    statusCatAtDay = (issue.getStatus() != null && issue.getStatus().getCategory() != null)
                            ? issue.getStatus().getCategory() : StatusCategory.TODO;
                }

                if (statusCatAtDay == StatusCategory.DONE) {
                    dayCompleted += weight;
                } else {
                    double remWeight = weight;
                    if (useHours && issue.getRemainingEstimateMin() != null) {
                        remWeight = Math.max(0.0, issue.getRemainingEstimateMin() / 60.0);
                    }
                    dayRemaining += remWeight;
                }
            }

            // Ideal burn-down line linearly goes from initialTotalScope to 0
            double idealFraction = (totalDays > 1) ? ((double) (totalDays - 1 - dayIndex) / (totalDays - 1)) : 0;
            double ideal = Math.max(0, initialTotalScope * idealFraction);

            double roundedRemaining = Math.round(dayRemaining * 100.0) / 100.0;
            double roundedCompleted = Math.round(dayCompleted * 100.0) / 100.0;
            double roundedIdeal = Math.round(ideal * 100.0) / 100.0;
            double roundedScope = Math.round(dayTotalScope * 100.0) / 100.0;

            ProgressPointDto point = new ProgressPointDto(cur.format(fmt), roundedRemaining, roundedCompleted, roundedIdeal);
            point.setDate(cur.toString());
            point.setTotalScope(roundedScope);
            series.add(point);

            latestRemaining = roundedRemaining;
            latestCompleted = roundedCompleted;
            latestTotalScope = roundedScope;
            if (cur.equals(com.pms.backend.util.VnTimeUtils.todayVn()) || cur.equals(to)) {
                atRisk = (roundedRemaining > roundedIdeal);
            }

            cur = cur.plusDays(1);
            dayIndex++;
        }

        boolean hasEnoughData = latestTotalScope > 0 && !series.isEmpty();

        return new ProgressReportResponse(
                projectId, from, to, metric, hasEnoughData,
                latestTotalScope, latestRemaining, latestCompleted, atRisk, series
        );
    }
}

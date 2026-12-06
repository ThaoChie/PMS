package com.pms.backend.hibernateDao;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dto.MemberDetailProductivityResponse;
import com.pms.backend.dto.ProductivityFilterRequest;
import com.pms.backend.dto.ProductivityReportResponse;
import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.enu.ProjectRole;
import com.pms.backend.enu.StatusCategory;
import com.pms.backend.model.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;
import jakarta.persistence.criteria.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ProductivityReportHibernateDaoTest {

    private EntityManager entityManager;
    private ProductivityReportHibernateDao dao;

    @BeforeEach
    void setup() {
        entityManager = mock(EntityManager.class);
        dao = new ProductivityReportHibernateDao(new AppProperties());
        ReflectionTestUtils.setField(dao, "entityManager", entityManager);
    }

    @SuppressWarnings("unchecked")
    private void stubQueries(List<ProjectMember> members,
                             List<Issue> issues,
                             List<IssueStatusHistory> histories,
                             List<Worklog> worklogs) {
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        when(entityManager.getCriteriaBuilder()).thenReturn(cb);

        Path<Object> path = mock(Path.class);
        Predicate pred = mock(Predicate.class);
        when(path.get(anyString())).thenReturn(path);
        when(path.in(any(java.util.Collection.class))).thenReturn(pred);

        when(cb.equal(any(), any())).thenReturn(pred);
        when(cb.isNull(any())).thenReturn(pred);
        when(cb.disjunction()).thenReturn(pred);
        when(cb.between(any(), any(LocalDateTime.class), any(LocalDateTime.class))).thenReturn(pred);
        when(cb.between(any(), any(LocalDate.class), any(LocalDate.class))).thenReturn(pred);
        when(cb.or(any(), any())).thenReturn(pred);
        when(cb.asc(any())).thenReturn(mock(Order.class));
        when(cb.desc(any())).thenReturn(mock(Order.class));

        // ProjectMember query
        CriteriaQuery<ProjectMember> pmQuery = mock(CriteriaQuery.class, RETURNS_SELF);
        Root<ProjectMember> pmRoot = mock(Root.class);
        TypedQuery<ProjectMember> pmTyped = mock(TypedQuery.class);
        when(cb.createQuery(ProjectMember.class)).thenReturn(pmQuery);
        when(pmQuery.from(ProjectMember.class)).thenReturn(pmRoot);
        when(pmRoot.get(anyString())).thenReturn(path);
        when(entityManager.createQuery(pmQuery)).thenReturn(pmTyped);
        when(pmTyped.getResultList()).thenReturn(members);

        // Issue query
        CriteriaQuery<Issue> issueQuery = mock(CriteriaQuery.class, RETURNS_SELF);
        Root<Issue> issueRoot = mock(Root.class);
        TypedQuery<Issue> issueTyped = mock(TypedQuery.class);
        when(cb.createQuery(Issue.class)).thenReturn(issueQuery);
        when(issueQuery.from(Issue.class)).thenReturn(issueRoot);
        when(issueRoot.get(anyString())).thenReturn(path);
        when(entityManager.createQuery(issueQuery)).thenReturn(issueTyped);
        when(issueTyped.getResultList()).thenReturn(issues);

        // History query
        CriteriaQuery<IssueStatusHistory> histQuery = mock(CriteriaQuery.class, RETURNS_SELF);
        Root<IssueStatusHistory> histRoot = mock(Root.class);
        TypedQuery<IssueStatusHistory> histTyped = mock(TypedQuery.class);
        when(cb.createQuery(IssueStatusHistory.class)).thenReturn(histQuery);
        when(histQuery.from(IssueStatusHistory.class)).thenReturn(histRoot);
        when(histRoot.get(anyString())).thenReturn(path);
        when(entityManager.createQuery(histQuery)).thenReturn(histTyped);
        when(histTyped.getResultList()).thenReturn(histories);

        // Worklog query
        CriteriaQuery<Worklog> wlQuery = mock(CriteriaQuery.class, RETURNS_SELF);
        Root<Worklog> wlRoot = mock(Root.class);
        TypedQuery<Worklog> wlTyped = mock(TypedQuery.class);
        when(cb.createQuery(Worklog.class)).thenReturn(wlQuery);
        when(wlQuery.from(Worklog.class)).thenReturn(wlRoot);
        when(wlRoot.get(anyString())).thenReturn(path);
        when(entityManager.createQuery(wlQuery)).thenReturn(wlTyped);
        when(wlTyped.getResultList()).thenReturn(worklogs);
    }

    private List<Object> sampleData() {
        User dev = new User();
        dev.setId(10L);
        dev.setFullName("Dev One");
        dev.setEmail("dev@test.com");

        ProjectMember pm = new ProjectMember();
        pm.setUser(dev);
        pm.setRole(ProjectRole.DEVELOPER);

        WorkflowStatus done = new WorkflowStatus();
        done.setId(1L);
        done.setName("Done");
        done.setCategory(StatusCategory.DONE);

        WorkflowStatus inProg = new WorkflowStatus();
        inProg.setId(2L);
        inProg.setName("In Progress");
        inProg.setCategory(StatusCategory.IN_PROGRESS);

        WorkflowStatus todo = new WorkflowStatus();
        todo.setId(3L);
        todo.setName("To Do");
        todo.setCategory(StatusCategory.TODO);

        LocalDateTime now = LocalDateTime.now();

        Issue i1 = new Issue();
        i1.setId(100L);
        i1.setIssueKey("PMS-1");
        i1.setSummary("Bug 1");
        i1.setType(IssueType.BUG);
        i1.setPriority(Priority.HIGH);
        i1.setStatus(done);
        i1.setAssignee(dev);
        i1.setCreatedAt(now.minusDays(5));
        i1.setDueDate(LocalDate.now().plusDays(1));
        i1.setOriginalEstimateMin(120);

        Issue i2 = new Issue();
        i2.setId(101L);
        i2.setIssueKey("PMS-2");
        i2.setSummary("Task 2");
        i2.setType(IssueType.TASK);
        i2.setPriority(Priority.MEDIUM);
        i2.setStatus(inProg);
        i2.setAssignee(dev);
        i2.setCreatedAt(now.minusDays(10));
        i2.setDueDate(LocalDate.now().minusDays(2)); // overdue
        i2.setOriginalEstimateMin(60);

        Issue i3 = new Issue();
        i3.setId(102L);
        i3.setIssueKey("PMS-3");
        i3.setSummary("Unassigned");
        i3.setType(IssueType.STORY);
        i3.setPriority(Priority.LOW);
        i3.setStatus(todo);
        i3.setAssignee(null);
        i3.setCreatedAt(now.minusDays(1));

        IssueStatusHistory h1 = new IssueStatusHistory();
        h1.setIssue(i1);
        h1.setFromStatus(inProg);
        h1.setToStatus(done);
        h1.setChangedAt(now.minusDays(2));

        IssueStatusHistory h2 = new IssueStatusHistory();
        h2.setIssue(i1);
        h2.setFromStatus(done);
        h2.setToStatus(inProg);
        h2.setChangedAt(now.minusDays(1));

        Worklog wl = new Worklog();
        wl.setId(1L);
        wl.setIssue(i1);
        wl.setUser(dev);
        wl.setWorkDate(LocalDate.now().minusDays(1));
        wl.setTimeSpentMin(90);

        return List.of(List.of(pm), List.of(i1, i2, i3), List.of(h1, h2), List.of(wl));
    }

    @SuppressWarnings("unchecked")
    @Test
    void generateProductivityReport_AndMemberDetail_AndExports() {
        List<Object> data = sampleData();
        stubQueries((List<ProjectMember>) data.get(0),
                (List<Issue>) data.get(1),
                (List<IssueStatusHistory>) data.get(2),
                (List<Worklog>) data.get(3));

        // 1. Default date range & PM view
        ProductivityReportResponse r1 = dao.generateProductivityReport(1L, null, null, true);
        assertEquals(3, r1.getTotalAssigned());
        assertEquals(1, r1.getTotalCompleted());

        // 2. Inverted dates & non-PM view
        ProductivityReportResponse r2 = dao.generateProductivityReport(
                1L, LocalDate.now(), LocalDate.now().minusDays(15), false);
        assertNotNull(r2);

        // 3. Full filter with memberIds (including 0L), roles, types, priorities, statuses, overdueOnly
        ProductivityFilterRequest filter = new ProductivityFilterRequest();
        filter.setFrom(LocalDate.now().minusDays(30));
        filter.setTo(LocalDate.now());
        filter.setMemberIds(List.of(0L, 10L));
        filter.setRoles(List.of("DEVELOPER"));
        filter.setIssueTypes(List.of("BUG", "TASK", "STORY"));
        filter.setPriorities(List.of("HIGH", "MEDIUM", "LOW"));
        filter.setStatuses(List.of("Done", "IN_PROGRESS", "3"));
        filter.setOverdueOnly(true);

        ProductivityReportResponse r3 = dao.generateProductivityReport(1L, filter, true);
        assertNotNull(r3);

        // 4. Member detail for user 10L and unassigned 0L
        ProductivityFilterRequest simpleFilter = new ProductivityFilterRequest();
        MemberDetailProductivityResponse d1 = dao.getMemberProductivityDetail(1L, 10L, simpleFilter);
        assertNotNull(d1);

        MemberDetailProductivityResponse d0 = dao.getMemberProductivityDetail(1L, 0L, simpleFilter);
        assertNotNull(d0);
        assertEquals(0L, d0.getMember().getUserId());

        // 5. Export queries
        assertFalse(dao.fetchIssuesForExport(1L, filter).isEmpty());
        assertEquals(0, dao.fetchWorklogsForExport(1L, filter).size());
        assertEquals(1, dao.fetchWorklogsForExport(1L, simpleFilter).size());
    }
}

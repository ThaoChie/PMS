package com.pms.backend.service.impl;

import com.pms.backend.service.interfaces.*;

import com.pms.backend.config.AppProperties;
import com.pms.backend.dao.*;
import com.pms.backend.dto.*;
import com.pms.backend.enu.*;
import com.pms.backend.exception.BusinessException;
import com.pms.backend.exception.ResourceNotFoundException;
import com.pms.backend.exception.ValidationException;
import com.pms.backend.model.*;
import com.pms.backend.security.ProjectSecurity;
import com.pms.backend.util.DurationParser;
import com.pms.backend.util.HtmlSanitizer;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class IssueServiceImpl implements IIssueService {

    private final IssueRepository issueRepository;
    private final ProjectRepository projectRepository;
    private final UserRepository userRepository;
    private final ProjectMemberRepository memberRepository;
    private final WorkflowStatusRepository statusRepository;
    private final LabelRepository labelRepository;
    private final IssueLinkRepository linkRepository;
    private final IssueAttachmentRepository attachmentRepository;
    private final IssueStatusHistoryRepository historyRepository;
    private final IIssueKeyGenerator keyGenerator;
    private final IWorkflowService workflowService;
    private final ProjectSecurity projectSecurity;
    private final INotificationService notificationService;
    private final IAuditService auditService;
    private final IFileStorageService fileStorageService;
    private final AppProperties appProperties;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private IWatcherService watcherService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private IRecentViewService recentViewService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private IMailService mailService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ICustomFieldService customFieldService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private NotificationRepository notificationRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private InvitationRepository invitationRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ProjectEventService projectEventService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AuditLogRepository auditLogRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private CommentRepository commentRepository;

    public IssueServiceImpl(IssueRepository issueRepository,
                        ProjectRepository projectRepository,
                        UserRepository userRepository,
                        ProjectMemberRepository memberRepository,
                        WorkflowStatusRepository statusRepository,
                        LabelRepository labelRepository,
                        IssueLinkRepository linkRepository,
                        IssueAttachmentRepository attachmentRepository,
                        IssueStatusHistoryRepository historyRepository,
                        IIssueKeyGenerator keyGenerator,
                        IWorkflowService workflowService,
                        ProjectSecurity projectSecurity,
                        INotificationService notificationService,
                        IAuditService auditService,
                        IFileStorageService fileStorageService,
                        AppProperties appProperties) {
        this.issueRepository = issueRepository;
        this.projectRepository = projectRepository;
        this.userRepository = userRepository;
        this.memberRepository = memberRepository;
        this.statusRepository = statusRepository;
        this.labelRepository = labelRepository;
        this.linkRepository = linkRepository;
        this.attachmentRepository = attachmentRepository;
        this.historyRepository = historyRepository;
        this.keyGenerator = keyGenerator;
        this.workflowService = workflowService;
        this.projectSecurity = projectSecurity;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.fileStorageService = fileStorageService;
        this.appProperties = appProperties;
    }

    @Transactional
    public IssueResponse createIssue(Long projectId, CreateIssueRequest request, User currentUser) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found"));
        projectSecurity.assertProjectWritable(project);

        if (request.getSummary() == null || request.getSummary().isBlank()) {
            throw new ValidationException("Summary is required");
        }
        if (request.getType() == null) {
            throw new ValidationException("Issue type is required");
        }
        if (request.getAssigneeId() == null || request.getAssigneeId() <= 0) {
            throw new ValidationException("Người thực hiện là bắt buộc");
        }
        if (request.getDueDate() == null) {
            throw new ValidationException("Hạn chót là bắt buộc");
        }

        // Parse estimates
        int origEst = request.getOriginalEstimateMin() != null ? request.getOriginalEstimateMin() : 0;
        int remEst = request.getRemainingEstimateMin() != null ? request.getRemainingEstimateMin() : 0;
        if (origEst < 0 || remEst < 0) {
            throw new ValidationException("Thời gian ước tính không được âm");
        }
        if (request.getOriginalEstimateMin() != null && origEst > 0 && request.getRemainingEstimateMin() == null) {
            remEst = origEst;
        }
        if (request.getEstimates() != null && !request.getEstimates().isBlank()) {
            if (!DurationParser.isValidDurationFormat(request.getEstimates())) {
                throw new ValidationException("Định dạng ước tính không hợp lệ");
            }
            int parsed = DurationParser.parseToMinutes(request.getEstimates());
            if (origEst == 0) origEst = parsed;
            if (remEst == 0) remEst = parsed;
        }

        // Rule BR-ISS-03: Remaining <= Original (bao gồm cả trường hợp original = 0)
        if (remEst > origEst) {
            throw new BusinessException(ErrorCode.ESTIMATE_INVALID, "Thời gian còn lại không được vượt quá ước lượng ban đầu");
        }

        // Rule A-15: Due Date >= today (Asia/Ho_Chi_Minh) when setting
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
        if (request.getDueDate() != null && request.getDueDate().isBefore(today)) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Hạn chót phải lớn hơn hoặc bằng ngày hiện tại");
        }

        Issue issue = new Issue();
        issue.setProject(project);
        issue.setSummary(request.getSummary().trim());
        issue.setDescription(HtmlSanitizer.sanitize(request.getDescription()));
        issue.setType(request.getType());
        issue.setPriority(request.getPriority() != null ? request.getPriority() : Priority.MEDIUM);
        issue.setReporter(currentUser);
        issue.setOriginalEstimateMin(origEst);
        issue.setRemainingEstimateMin(remEst);
        issue.setDueDate(request.getDueDate());
        issue.setEnvironment(request.getEnvironment());

        // Assignee
        if (request.getAssigneeId() != null) {
            User assignee = userRepository.findById(request.getAssigneeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Assignee user not found"));
            if (!memberRepository.existsByProjectIdAndUserId(projectId, assignee.getId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Assignee must be a member of the project");
            }
            issue.setAssignee(assignee);
        }

        // Initial Workflow Status
        WorkflowStatus initialStatus = statusRepository.findFirstByProjectIdAndIsInitialTrueOrderByPositionAscIdAsc(projectId)
                .orElseGet(() -> {
                    List<WorkflowStatus> list = statusRepository.findByProjectIdOrderByPositionAsc(projectId);
                    return list.isEmpty() ? null : list.get(0);
                });
        issue.setStatus(initialStatus);

        // Subtask / Parent check (BR-ISS-05)
        if (request.getType() == IssueType.SUB_TASK && request.getParentId() == null) {
            throw new ValidationException("Sub-task phải thuộc về một công việc cha");
        }
        if (request.getParentId() != null) {
            Issue parent = issueRepository.findById(request.getParentId())
                    .filter(p -> p.getDeletedAt() == null)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy công việc cha"));
            if (parent.getProject() == null || !parent.getProject().getId().equals(projectId)) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Công việc cha phải thuộc cùng dự án");
            }
            if (parent.getType() == IssueType.SUB_TASK) {
                throw new BusinessException(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, "Sub-task cannot be nested under another sub-task");
            }
            issue.setParent(parent);
            issue.setType(IssueType.SUB_TASK);
        }

        // Epic link check
        if (request.getEpicId() != null) {
            if (issue.getType() == IssueType.EPIC || issue.getType() == IssueType.SUB_TASK) {
                throw new ValidationException("Không thể gắn Epic cho công việc loại Epic hoặc Sub-task");
            }
            Issue epic = issueRepository.findById(request.getEpicId())
                    .filter(e -> e.getDeletedAt() == null)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy Epic"));
            if (epic.getProject() == null || !epic.getProject().getId().equals(projectId)) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Epic phải thuộc cùng dự án");
            }
            if (epic.getType() != IssueType.EPIC) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Selected epic issue is not of type EPIC");
            }
            issue.setEpic(epic);
        }

        // Generate consecutive atomic key
        String key = keyGenerator.generateNextKey(projectId, project.getProjectKey());
        issue.setIssueKey(key);

        // Labels
        if (request.getLabels() != null && !request.getLabels().isEmpty()) {
            Set<Label> labelSet = new HashSet<>();
            for (String lblName : request.getLabels()) {
                String trimmed = lblName.trim();
                if (!trimmed.isEmpty()) {
                    Label label = labelRepository.findByProjectIdAndName(projectId, trimmed)
                            .orElseGet(() -> labelRepository.save(new Label(project, trimmed)));
                    labelSet.add(label);
                }
            }
            issue.setLabels(labelSet);
        }

        Issue saved = issueRepository.save(issue);

        // Record initial status history
        if (initialStatus != null) {
            historyRepository.save(new IssueStatusHistory(saved, null, initialStatus, currentUser, "Khởi tạo công việc " + saved.getIssueKey()));
        }

        auditService.log("CREATE_ISSUE", "ISSUE", saved.getId(), projectId, null, "Khởi tạo công việc " + saved.getIssueKey());
        if (saved.getParent() != null) {
            auditService.log("ADD_SUBTASK", "ISSUE", saved.getParent().getId(), projectId, saved.getParent().getIssueKey(),
                    "Đã thêm công việc con " + saved.getIssueKey() + ": " + saved.getSummary());
        }

        // Notify assignee if not self
        if (saved.getAssignee() != null && !saved.getAssignee().getId().equals(currentUser.getId())) {
            notificationService.notify(
                    NotificationType.ASSIGNED,
                    List.of(saved.getAssignee()),
                    "Bạn được giao Issue: " + saved.getIssueKey(),
                    "Bạn đã được " + currentUser.getFullName() + " giao Issue " + saved.getIssueKey() + ": " + saved.getSummary(),
                    "/projects/" + project.getProjectKey() + "/issues/" + saved.getIssueKey(),
                    saved.getIssueKey(),
                    currentUser
            );
        }

        // Auto-watch hook (T3.07)
        if (watcherService != null) {
            watcherService.watchIssue(saved, currentUser);
        }

        if (customFieldService != null) {
            customFieldService.validateAndSaveIssueCustomFields(saved, request.getCustomFields(), true);
        }

        IssueResponse res = IssueResponse.from(saved);
        if (customFieldService != null) {
            res.setCustomFields(customFieldService.getIssueCustomFields(saved.getId(), project.getId()));
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(project.getId(), "create", saved.getIssueKey(), saved.getId());
            if (saved.getParent() != null) {
                projectEventService.publishIssueEvent(project.getId(), "update", saved.getParent().getIssueKey(), saved.getParent().getId());
            }
        }
        return res;
    }

    @Transactional(readOnly = true)
    public Page<IssueResponse> getProjectIssues(Long projectId, IssueType type, Priority priority, Long statusId, Long assigneeId, Pageable pageable) {
        Page<Issue> page = issueRepository.findFilteredIssues(projectId, type, priority, statusId, assigneeId, pageable);
        return page.map(IssueResponse::from);
    }

    private Issue findIssue(String issueKeyOrId) {
        if (issueKeyOrId == null || issueKeyOrId.isBlank()) {
            throw new ResourceNotFoundException("Issue not found");
        }
        Optional<Issue> issueOpt = issueRepository.findByIssueKeyAndDeletedAtIsNull(issueKeyOrId);
        if (issueOpt.isEmpty() && issueKeyOrId.matches("^\\d+$")) {
            try {
                issueOpt = issueRepository.findById(Long.parseLong(issueKeyOrId))
                        .filter(i -> i.getDeletedAt() == null);
            } catch (Exception ignored) {}
        }
        return issueOpt.orElseThrow(() -> new ResourceNotFoundException("Issue not found: " + issueKeyOrId));
    }

    @Transactional
    public IssueResponse getIssueDetail(String issueKey, User currentUser) {
        Issue issue = findIssue(issueKey);

        if (recentViewService != null && currentUser != null) {
            recentViewService.recordView(issue, currentUser);
        }

        IssueResponse res = IssueResponse.from(issue);
        if (watcherService != null && currentUser != null) {
            res.setIsWatching(watcherService.isWatching(issue.getId(), currentUser.getId()));
        }

        // Linked issues (bỏ qua liên kết trỏ tới công việc đã xóa mềm)
        List<IssueLink> links = linkRepository.findAllLinksForIssue(issue.getId());
        List<LinkedIssueResponse> linkedResponses = links.stream()
                .filter(l -> (l.getSourceIssue() == null || l.getSourceIssue().getDeletedAt() == null)
                        && (l.getTargetIssue() == null || l.getTargetIssue().getDeletedAt() == null))
                .map(l -> LinkedIssueResponse.from(l, issue.getId()))
                .collect(Collectors.toList());
        res.setLinkedIssues(linkedResponses);

        // Available transitions for this user
        List<TransitionOptionResponse> transitions = workflowService.getTransitionsForIssue(issue.getIssueKey(), currentUser);
        res.setAvailableTransitions(transitions);

        if (customFieldService != null) {
            res.setCustomFields(customFieldService.getIssueCustomFields(issue.getId(), issue.getProject().getId()));
        }
        if (commentRepository != null) {
            res.setCommentCount((int) commentRepository.countByIssueId(issue.getId()));
        }

        return res;
    }

    @Transactional
    public IssueResponse updateIssue(String issueKey, UpdateIssueRequest request, User currentUser) {
        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());

        // Optimistic locking check
        if (request.getVersion() != null && !request.getVersion().equals(issue.getVersion())) {
            throw new BusinessException(ErrorCode.CONCURRENT_MODIFICATION,
                    "Issue has been modified by another user (expected version " + request.getVersion() + ", actual version " + issue.getVersion() + ")");
        }

        // Snapshot old values for audit trail (BUG-109)
        String oldSummary = issue.getSummary();
        String oldDescription = issue.getDescription();
        IssueType oldType = issue.getType();
        Priority oldPriority = issue.getPriority();
        LocalDate oldDueDate = issue.getDueDate();
        Integer oldOriginalMin = issue.getOriginalEstimateMin();
        Integer oldRemainingMin = issue.getRemainingEstimateMin();
        String oldEnvironment = issue.getEnvironment();
        String oldResolution = issue.getResolution();
        String oldAssigneeName = issue.getAssignee() != null ? issue.getAssignee().getFullName() : "Chưa phân công";
        String oldLabels = issue.getLabels() != null
                ? issue.getLabels().stream().map(Label::getName).sorted().collect(Collectors.joining(", "))
                : "";

        // Check estimates
        if (request.getOriginalEstimateMin() != null) {
            if (request.getOriginalEstimateMin() < 0) {
                throw new ValidationException("Thời gian ước lượng ban đầu không được âm");
            }
            issue.setOriginalEstimateMin(request.getOriginalEstimateMin());
            if (request.getRemainingEstimateMin() == null) {
                int spentMin = issue.getTimeSpentMin() != null ? issue.getTimeSpentMin() : 0;
                issue.setRemainingEstimateMin(Math.max(0, request.getOriginalEstimateMin() - spentMin));
            }
        }
        if (request.getRemainingEstimateMin() != null) {
            if (request.getRemainingEstimateMin() < 0) {
                throw new ValidationException("Thời gian còn lại không được âm");
            }
            issue.setRemainingEstimateMin(request.getRemainingEstimateMin());
        }
        if (request.getEstimates() != null) {
            if (request.getEstimates().isBlank()) {
                issue.setOriginalEstimateMin(0);
                issue.setRemainingEstimateMin(0);
            } else {
                if (!DurationParser.isValidDurationFormat(request.getEstimates())) {
                    throw new ValidationException("Định dạng ước tính không hợp lệ (ví dụ hợp lệ: 2d 4h, 30m, không nhập số âm)");
                }
                int parsed = DurationParser.parseToMinutes(request.getEstimates());
                if (parsed <= 0) {
                    throw new ValidationException("Thời gian ước tính phải lớn hơn 0");
                }
                issue.setOriginalEstimateMin(parsed);
                int spentMin = issue.getTimeSpentMin() != null ? issue.getTimeSpentMin() : 0;
                if (request.getRemainingEstimateMin() == null) {
                    issue.setRemainingEstimateMin(Math.max(0, parsed - spentMin));
                }
            }
        }
        int effectiveOriginal = issue.getOriginalEstimateMin() != null ? issue.getOriginalEstimateMin() : 0;
        int effectiveRemaining = issue.getRemainingEstimateMin() != null ? issue.getRemainingEstimateMin() : 0;
        if (effectiveRemaining > effectiveOriginal) {
            throw new BusinessException(ErrorCode.ESTIMATE_INVALID, "Thời gian còn lại không được vượt quá ước lượng ban đầu");
        }

        if (request.getSummary() != null) {
            String trimmedSummary = request.getSummary().trim();
            if (trimmedSummary.isEmpty()) {
                throw new ValidationException("Tên công việc không được để trống");
            }
            if (trimmedSummary.length() > 255) {
                throw new ValidationException("Tên công việc không được vượt quá 255 ký tự");
            }
            issue.setSummary(trimmedSummary);
        }
        if (request.getDescription() != null) {
            issue.setDescription(HtmlSanitizer.sanitize(request.getDescription()));
        }
        if (request.getType() != null && request.getType() != issue.getType()) {
            boolean currentlySubtask = issue.getType() == IssueType.SUB_TASK || issue.getParent() != null;
            if (currentlySubtask && request.getType() != IssueType.SUB_TASK) {
                throw new ValidationException("Không thể đổi trực tiếp loại của Sub-task. Vui lòng sử dụng chức năng 'Tách thành công việc độc lập'.");
            }
            if (!currentlySubtask && request.getType() == IssueType.SUB_TASK) {
                throw new ValidationException("Không thể đổi trực tiếp sang Sub-task. Vui lòng sử dụng chức năng 'Chuyển thành Subtask'.");
            }
            if (issue.getType() == IssueType.EPIC && request.getType() != IssueType.EPIC) {
                List<Issue> epicChildren = issueRepository.findByEpicIdAndDeletedAtIsNull(issue.getId());
                if (epicChildren != null && !epicChildren.isEmpty()) {
                    throw new ValidationException("Không thể đổi loại của Epic đang chứa công việc con. Vui lòng gỡ liên kết các công việc con trước.");
                }
            }
            if (request.getType() == IssueType.EPIC && issue.getEpic() != null) {
                throw new ValidationException("Không thể đổi công việc đang thuộc một Epic thành Epic. Vui lòng gỡ liên kết Epic cha trước.");
            }
            issue.setType(request.getType());
        }
        if (request.getPriority() != null) {
            issue.setPriority(request.getPriority());
        }
        if (Boolean.TRUE.equals(request.getClearDueDate())) {
            throw new ValidationException("Hạn chót là bắt buộc, không thể để trống");
        } else if (request.getDueDate() != null) {
            LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
            if (!request.getDueDate().equals(issue.getDueDate()) && request.getDueDate().isBefore(today)) {
                throw new ValidationException("Hạn chót phải lớn hơn hoặc bằng ngày hiện tại");
            }
            issue.setDueDate(request.getDueDate());
        }
        if (request.getEnvironment() != null) {
            issue.setEnvironment(request.getEnvironment().isBlank() ? null : request.getEnvironment().trim());
        }
        if (request.getResolution() != null) {
            issue.setResolution(request.getResolution());
        }

        // Assignee change (UC006: chỉ PM/Admin hoặc Người thực hiện hiện tại mới có quyền phân công)
        boolean clearingAssignee = Boolean.TRUE.equals(request.getClearAssignee())
                || (request.getAssigneeId() != null && request.getAssigneeId() <= 0);
        if (clearingAssignee) {
            throw new ValidationException("Người thực hiện là bắt buộc, không thể để trống");
        }
        boolean settingAssignee = request.getAssigneeId() != null && request.getAssigneeId() > 0;
        boolean assigneeChanged = (clearingAssignee && issue.getAssignee() != null)
                || (settingAssignee && (issue.getAssignee() == null || !request.getAssigneeId().equals(issue.getAssignee().getId())));
        if (assigneeChanged && currentUser != null) {
            boolean isPmOrAdmin = projectSecurity != null && projectSecurity.isPmOrAdmin(issue.getProject().getId());
            boolean isCurrentAssignee = issue.getAssignee() != null && currentUser.getId().equals(issue.getAssignee().getId());
            if (!isPmOrAdmin && !isCurrentAssignee) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Bạn không có quyền phân công người thực hiện cho công việc này");
            }
        }
        if (clearingAssignee) {
            issue.setAssignee(null);
        } else if (settingAssignee) {
            User newAssignee = userRepository.findById(request.getAssigneeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Assignee not found"));
            if (!memberRepository.existsByProjectIdAndUserId(issue.getProject().getId(), newAssignee.getId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Assignee must be a project member");
            }
            User oldAssignee = issue.getAssignee();
            issue.setAssignee(newAssignee);

            if (watcherService != null) {
                watcherService.watchIssue(issue, newAssignee);
            }

            if (!newAssignee.getId().equals(currentUser.getId()) && (oldAssignee == null || !oldAssignee.getId().equals(newAssignee.getId()))) {
                notificationService.notify(
                        NotificationType.ASSIGNED,
                        List.of(newAssignee),
                        "Bạn được giao Issue: " + issue.getIssueKey(),
                        "Bạn đã được " + currentUser.getFullName() + " giao Issue " + issue.getIssueKey() + ": " + issue.getSummary(),
                        "/projects/" + issue.getProject().getProjectKey() + "/issues/" + issue.getIssueKey(),
                        issue.getIssueKey(),
                        currentUser
                );
            }
        }

        // Labels
        if (request.getLabels() != null) {
            Set<Label> labelSet = new HashSet<>();
            for (String lblName : request.getLabels()) {
                String trimmed = lblName.trim();
                if (!trimmed.isEmpty()) {
                    Label label = labelRepository.findByProjectIdAndName(issue.getProject().getId(), trimmed)
                            .orElseGet(() -> labelRepository.save(new Label(issue.getProject(), trimmed)));
                    labelSet.add(label);
                }
            }
            issue.setLabels(labelSet);
        }

        Map<String, CustomFieldValueDto> oldCustomFieldMap = new LinkedHashMap<>();
        if (customFieldService != null && request.getCustomFields() != null) {
            for (CustomFieldValueDto cf : customFieldService.getIssueCustomFields(issue.getId(), issue.getProject().getId())) {
                if (cf.getFieldKey() != null) {
                    oldCustomFieldMap.put(cf.getFieldKey(), cf);
                }
            }
            customFieldService.validateAndSaveIssueCustomFields(issue, request.getCustomFields(), false);
        }

        Issue saved = issueRepository.save(issue);
        List<String> changeDetails = new ArrayList<>();
        if (!Objects.equals(oldSummary, saved.getSummary())) {
            changeDetails.add("Tên công việc: \"" + oldSummary + "\" → \"" + saved.getSummary() + "\"");
        }
        if (!Objects.equals(oldDescription, saved.getDescription())) {
            changeDetails.add("Mô tả: đã cập nhật");
        }
        if (!Objects.equals(oldType, saved.getType())) {
            changeDetails.add("Loại: " + oldType + " → " + saved.getType());
        }
        if (!Objects.equals(oldPriority, saved.getPriority())) {
            changeDetails.add("Độ ưu tiên: " + oldPriority + " → " + saved.getPriority());
        }
        if (!Objects.equals(oldDueDate, saved.getDueDate())) {
            changeDetails.add("Hạn chót: " + (oldDueDate != null ? oldDueDate : "Trống") + " → " + (saved.getDueDate() != null ? saved.getDueDate() : "Trống"));
        }
        if (!Objects.equals(oldOriginalMin, saved.getOriginalEstimateMin())) {
            String oldEst = oldOriginalMin != null && oldOriginalMin > 0 ? DurationParser.formatMinutes(oldOriginalMin) : "Trống";
            String newEst = saved.getOriginalEstimateMin() != null && saved.getOriginalEstimateMin() > 0 ? DurationParser.formatMinutes(saved.getOriginalEstimateMin()) : "Trống";
            changeDetails.add("Ước tính: " + oldEst + " → " + newEst);
        }
        if (!Objects.equals(oldRemainingMin, saved.getRemainingEstimateMin())) {
            String oldRem = oldRemainingMin != null && oldRemainingMin > 0 ? DurationParser.formatMinutes(oldRemainingMin) : "0m";
            String newRem = saved.getRemainingEstimateMin() != null && saved.getRemainingEstimateMin() > 0 ? DurationParser.formatMinutes(saved.getRemainingEstimateMin()) : "0m";
            changeDetails.add("Thời gian còn lại: " + oldRem + " → " + newRem);
        }
        if (!Objects.equals(oldEnvironment, saved.getEnvironment())) {
            changeDetails.add("Môi trường: " + (oldEnvironment != null ? oldEnvironment : "Trống") + " → " + (saved.getEnvironment() != null ? saved.getEnvironment() : "Trống"));
        }
        if (!Objects.equals(oldResolution, saved.getResolution())) {
            String oldResLabel = oldResolution != null && !oldResolution.isBlank() ? oldResolution : "Trống";
            String newResLabel = saved.getResolution() != null && !saved.getResolution().isBlank() ? saved.getResolution() : "Trống";
            changeDetails.add("Kết quả xử lý: " + oldResLabel + " → " + newResLabel);
        }
        String newAssigneeName = saved.getAssignee() != null ? saved.getAssignee().getFullName() : "Chưa phân công";
        if (!Objects.equals(oldAssigneeName, newAssigneeName)) {
            changeDetails.add("Người thực hiện: " + oldAssigneeName + " → " + newAssigneeName);
        }
        String newLabels = saved.getLabels() != null
                ? saved.getLabels().stream().map(Label::getName).sorted().collect(Collectors.joining(", "))
                : "";
        if (!Objects.equals(oldLabels, newLabels)) {
            changeDetails.add("Nhãn: " + (oldLabels.isEmpty() ? "Trống" : oldLabels) + " → " + (newLabels.isEmpty() ? "Trống" : newLabels));
        }
        if (customFieldService != null && request.getCustomFields() != null) {
            for (CustomFieldValueDto newCf : customFieldService.getIssueCustomFields(saved.getId(), saved.getProject().getId())) {
                String key = newCf.getFieldKey();
                if (key == null) continue;
                CustomFieldValueDto oldCf = oldCustomFieldMap.get(key);
                String oldVal = oldCf != null && oldCf.getValue() != null ? oldCf.getValue().trim() : "";
                String newVal = newCf.getValue() != null ? newCf.getValue().trim() : "";
                if (!Objects.equals(oldVal, newVal)) {
                    String label = newCf.getFieldName() != null && !newCf.getFieldName().isBlank() ? newCf.getFieldName() : key;
                    changeDetails.add(label + ": " + (oldVal.isEmpty() ? "Trống" : oldVal) + " → " + (newVal.isEmpty() ? "Trống" : newVal));
                }
            }
        }
        String auditSummary = changeDetails.isEmpty()
                ? "Cập nhật công việc " + saved.getIssueKey()
                : String.join("\n", changeDetails);
        auditService.log("UPDATE_ISSUE", "ISSUE", saved.getId(), saved.getProject().getId(), null, auditSummary);
        if (!changeDetails.isEmpty() && watcherService != null && currentUser != null) {
            List<User> watcherRecipients = new ArrayList<>(watcherService.getWatchers(saved.getId()));
            watcherRecipients.removeIf(u -> u == null || u.getId().equals(currentUser.getId()));
            if (!watcherRecipients.isEmpty()) {
                String summaryLine = String.join("; ", changeDetails);
                if (summaryLine.length() > 160) summaryLine = summaryLine.substring(0, 157) + "...";
                notificationService.notify(
                        NotificationType.STATUS_CHANGED,
                        watcherRecipients,
                        "Công việc đã cập nhật: " + saved.getIssueKey(),
                        currentUser.getFullName() + " đã cập nhật " + saved.getIssueKey() + ": " + summaryLine,
                        "/projects/" + saved.getProject().getProjectKey() + "/issues/" + saved.getIssueKey(),
                        saved.getIssueKey(),
                        currentUser
                );
            }
        }

        IssueResponse res = IssueResponse.from(saved);
        if (customFieldService != null) {
            res.setCustomFields(customFieldService.getIssueCustomFields(saved.getId(), saved.getProject().getId()));
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(saved.getProject().getId(), "update", saved.getIssueKey(), saved.getId());
            if (saved.getParent() != null) {
                projectEventService.publishIssueEvent(saved.getProject().getId(), "update", saved.getParent().getIssueKey(), saved.getParent().getId());
            }
        }
        return res;
    }

    @Transactional
    public void deleteIssue(String issueKey, User currentUser) {
        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());

        LocalDateTime now = LocalDateTime.now();
        issue.setDeletedAt(now);

        // Cascade soft delete to subtasks (A-11)
        List<Issue> subtasks = issueRepository.findByParentIdAndDeletedAtIsNull(issue.getId());
        for (Issue st : subtasks) {
            st.setDeletedAt(now);
            issueRepository.save(st);
            linkRepository.deleteBySourceIssueIdOrTargetIssueId(st.getId(), st.getId());
        }

        // Gỡ liên kết chết tới công việc/Epic vừa xóa
        linkRepository.deleteBySourceIssueIdOrTargetIssueId(issue.getId(), issue.getId());
        if (issue.getType() == IssueType.EPIC) {
            List<Issue> epicChildren = issueRepository.findByEpicIdAndDeletedAtIsNull(issue.getId());
            for (Issue child : epicChildren) {
                child.setEpic(null);
                issueRepository.save(child);
            }
        }

        issueRepository.save(issue);
        auditService.log("DELETE_ISSUE", "ISSUE", issue.getId(), issue.getProject().getId(), issue.getIssueKey(), "Đã xóa công việc và " + subtasks.size() + " công việc con");
        if (issue.getParent() != null) {
            auditService.log("REMOVE_SUBTASK", "ISSUE", issue.getParent().getId(), issue.getProject().getId(), issue.getParent().getIssueKey(),
                    "Đã xóa công việc con " + issue.getIssueKey() + ": " + issue.getSummary());
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "delete", issue.getIssueKey(), issue.getId());
            if (issue.getParent() != null) {
                projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getParent().getIssueKey(), issue.getParent().getId());
            }
        }
    }

    @Transactional
    public void assignIssue(String issueKey, Long assigneeId, User currentUser) {
        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());
        String oldAssigneeName = issue.getAssignee() != null ? issue.getAssignee().getFullName() : "Chưa phân công";

        if (assigneeId == null || assigneeId <= 0) {
            throw new ValidationException("Người thực hiện là bắt buộc, không thể để trống");
        } else {
            User assignee = userRepository.findById(assigneeId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found"));
            if (!memberRepository.existsByProjectIdAndUserId(issue.getProject().getId(), assignee.getId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Assignee must be a project member");
            }
            issue.setAssignee(assignee);

            if (!assignee.getId().equals(currentUser.getId())) {
                notificationService.notify(
                        NotificationType.ASSIGNED,
                        List.of(assignee),
                        "Bạn được giao Issue: " + issue.getIssueKey(),
                        "Bạn đã được " + currentUser.getFullName() + " giao Issue " + issue.getIssueKey() + ": " + issue.getSummary(),
                        "/projects/" + issue.getProject().getProjectKey() + "/issues/" + issue.getIssueKey(),
                        issue.getIssueKey(),
                        currentUser
                );
            }
            if (watcherService != null) {
                watcherService.watchIssue(issue, assignee);
            }
        }

        issueRepository.save(issue);
        String newAssigneeName = issue.getAssignee() != null ? issue.getAssignee().getFullName() : "Chưa phân công";
        auditService.log("ASSIGN_ISSUE", "ISSUE", issue.getId(), issue.getProject().getId(), null,
                "Người thực hiện: " + oldAssigneeName + " → " + newAssigneeName);
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "assign", issue.getIssueKey(), issue.getId());
        }
    }

    @Transactional
    public void linkIssue(String issueKey, String targetKey, String relation, User currentUser) {
        if (issueKey.equalsIgnoreCase(targetKey)) {
            throw new ValidationException("Cannot link an issue to itself");
        }

        Issue source = findIssue(issueKey);
        projectSecurity.assertProjectWritable(source.getProject());
        Issue target = findIssue(targetKey);

        // Must be member of target project
        if (!projectSecurity.isMember(target.getProject().getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Cannot link to an issue in an inaccessible project");
        }

        String normRel = relation != null ? relation.trim().toLowerCase(Locale.ROOT) : "relates to";
        boolean reverseBlockedBy = normRel.equals("is blocked by") || normRel.equals("is_blocked_by")
                || normRel.equals("blocked by") || normRel.equals("blocked_by");

        LinkType linkType;
        if (reverseBlockedBy) {
            linkType = LinkType.BLOCKS;
        } else {
            try {
                linkType = LinkType.valueOf(normRel.toUpperCase(Locale.ROOT).replace(" ", "_"));
            } catch (IllegalArgumentException e) {
                linkType = switch (normRel) {
                    case "blocks" -> LinkType.BLOCKS;
                    case "duplicates" -> LinkType.DUPLICATES;
                    default -> LinkType.RELATES_TO;
                };
            }
        }

        Issue effectiveSource = reverseBlockedBy ? target : source;
        Issue effectiveTarget = reverseBlockedBy ? source : target;

        List<IssueLink> existingLinks = linkRepository.findAllLinksForIssue(effectiveSource.getId());
        for (IssueLink existing : existingLinks) {
            if (existing.getSourceIssue() == null || existing.getTargetIssue() == null) continue;
            Long exSrcId = existing.getSourceIssue().getId();
            Long exTgtId = existing.getTargetIssue().getId();
            boolean sameDirection = exSrcId.equals(effectiveSource.getId()) && exTgtId.equals(effectiveTarget.getId());
            boolean reverseDirection = exSrcId.equals(effectiveTarget.getId()) && exTgtId.equals(effectiveSource.getId());

            if (!sameDirection && !reverseDirection) continue;

            if (existing.getLinkType() == linkType) {
                if (linkType == LinkType.BLOCKS) {
                    if (sameDirection) {
                        throw new ValidationException("Liên kết giữa hai công việc này đã tồn tại");
                    } else {
                        throw new ValidationException("Không thể tạo liên kết chặn vòng lặp giữa hai công việc");
                    }
                } else {
                    throw new ValidationException("Liên kết giữa hai công việc này đã tồn tại");
                }
            }
        }

        IssueLink link = new IssueLink(effectiveSource, effectiveTarget, linkType);
        linkRepository.save(link);

        String sourceLinkLabel = switch (linkType) {
            case BLOCKS -> reverseBlockedBy ? "Bị chặn bởi" : "Chặn";
            case DUPLICATES -> "Trùng lặp với";
            default -> "Liên quan đến";
        };
        String targetLinkLabel = switch (linkType) {
            case BLOCKS -> reverseBlockedBy ? "Chặn" : "Bị chặn bởi";
            case DUPLICATES -> "Trùng lặp với";
            default -> "Liên quan đến";
        };
        auditService.log("LINK_ISSUE", "ISSUE", source.getId(), source.getProject().getId(), source.getIssueKey(),
                "Đã liên kết tới " + target.getIssueKey() + " (" + sourceLinkLabel + ")");
        if (!source.getId().equals(target.getId())) {
            auditService.log("LINK_ISSUE", "ISSUE", target.getId(), target.getProject().getId(), target.getIssueKey(),
                    "Được liên kết từ " + source.getIssueKey() + " (" + targetLinkLabel + ")");
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(source.getProject().getId(), "update", source.getIssueKey(), source.getId());
            if (!source.getId().equals(target.getId())) {
                projectEventService.publishIssueEvent(target.getProject().getId(), "update", target.getIssueKey(), target.getId());
            }
        }
    }

    @Transactional
    public void removeLink(String issueKey, Long linkId, User currentUser) {
        Issue issue = findIssue(issueKey);
        projectSecurity.assertProjectWritable(issue.getProject());

        IssueLink link = linkRepository.findById(linkId)
                .orElseThrow(() -> new ResourceNotFoundException("Link not found"));

        boolean belongsToIssue =
                (link.getSourceIssue() != null && issue.getId().equals(link.getSourceIssue().getId())) ||
                (link.getTargetIssue() != null && issue.getId().equals(link.getTargetIssue().getId()));
        if (!belongsToIssue) {
            throw new ResourceNotFoundException("Liên kết không thuộc công việc " + issueKey);
        }

        Issue otherIssue = (link.getSourceIssue() != null && issue.getId().equals(link.getSourceIssue().getId()))
                ? link.getTargetIssue()
                : link.getSourceIssue();
        linkRepository.delete(link);
        String otherKey = otherIssue != null ? otherIssue.getIssueKey() : ("#" + linkId);
        auditService.log("UNLINK_ISSUE", "ISSUE", issue.getId(), issue.getProject().getId(), issue.getIssueKey(),
                "Đã gỡ liên kết với " + otherKey);
        if (otherIssue != null && !otherIssue.getId().equals(issue.getId())) {
            auditService.log("UNLINK_ISSUE", "ISSUE", otherIssue.getId(), otherIssue.getProject().getId(), otherIssue.getIssueKey(),
                    "Đã gỡ liên kết từ " + issue.getIssueKey());
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
            if (otherIssue != null && !otherIssue.getId().equals(issue.getId())) {
                projectEventService.publishIssueEvent(otherIssue.getProject().getId(), "update", otherIssue.getIssueKey(), otherIssue.getId());
            }
        }
    }

    @Transactional
    public void setEpic(String issueKey, String epicKey, User currentUser) {
        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());
        String oldEpicKey = issue.getEpic() != null ? issue.getEpic().getIssueKey() : "Trống";

        if (epicKey == null || epicKey.isBlank()) {
            issue.setEpic(null);
        } else {
            if (issue.getType() == IssueType.EPIC) {
                throw new BusinessException(ErrorCode.EPIC_LINK_CYCLE, "Không thể gắn Epic cho một công việc đang là Epic");
            }
            if (issue.getType() == IssueType.SUB_TASK || issue.getParent() != null) {
                throw new ValidationException("Không thể gắn Epic trực tiếp cho Sub-task");
            }
            if (epicKey.equalsIgnoreCase(issueKey)) {
                throw new BusinessException(ErrorCode.EPIC_LINK_CYCLE, "An issue cannot be its own Epic");
            }
            Issue epic = findIssue(epicKey);

            if (issue.getProject() == null || epic.getProject() == null
                    || !issue.getProject().getId().equals(epic.getProject().getId())) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "Epic phải thuộc cùng dự án với công việc");
            }
            if (epic.getType() != IssueType.EPIC) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Target issue is not of type EPIC");
            }
            if (epic.getEpic() != null) {
                throw new BusinessException(ErrorCode.EPIC_LINK_CYCLE, "Epic cannot have an Epic link (no hierarchical nesting of Epics)");
            }

            issue.setEpic(epic);
        }

        issueRepository.save(issue);
        String newEpicKey = (epicKey != null && !epicKey.isBlank()) ? epicKey.trim() : "Trống";
        auditService.log("SET_EPIC", "ISSUE", issue.getId(), issue.getProject().getId(), null,
                "Liên kết Epic: " + oldEpicKey + " → " + newEpicKey);
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
        }
    }

    @Transactional
    public SubtaskResponse createSubtask(String issueKey, String summary, Long assigneeId, User currentUser) {
        return createSubtask(issueKey, summary, assigneeId, null, currentUser);
    }

    @Transactional
    public SubtaskResponse createSubtask(String issueKey, String summary, Long assigneeId, LocalDate dueDate, User currentUser) {
        return createSubtask(issueKey, summary, assigneeId, dueDate, null, currentUser);
    }

    @Transactional
    public SubtaskResponse createSubtask(String issueKey, String summary, Long assigneeId, LocalDate dueDate, Map<String, String> customFields, User currentUser) {
        Issue parent = findIssue(issueKey);

        projectSecurity.assertProjectWritable(parent.getProject());

        if (parent.getType() == IssueType.SUB_TASK) {
            throw new BusinessException(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, "Sub-tasks cannot have sub-tasks");
        }

        if (summary == null || summary.isBlank()) {
            throw new ValidationException("Vui lòng nhập tiêu đề công việc con.");
        }
        if (assigneeId == null) {
            throw new ValidationException("Vui lòng chọn người thực hiện.");
        }
        if (dueDate == null) {
            throw new ValidationException("Vui lòng chọn hạn chót.");
        }

        CreateIssueRequest req = new CreateIssueRequest();
        req.setSummary(summary);
        req.setType(IssueType.SUB_TASK);
        req.setParentId(parent.getId());
        req.setAssigneeId(assigneeId);
        req.setDueDate(dueDate);
        req.setCustomFields(customFields);

        IssueResponse res = createIssue(parent.getProject().getId(), req, currentUser);
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(parent.getProject().getId(), "update", parent.getIssueKey(), parent.getId());
        }
        SubtaskResponse stRes = new SubtaskResponse();
        stRes.setId(res.getId());
        stRes.setKey(res.getKey());
        stRes.setSummary(res.getSummary());
        stRes.setStatus(res.getStatus());
        stRes.setAssignee(res.getAssignee());
        stRes.setDueDate(res.getDueDate());
        return stRes;
    }

    @Transactional
    public AttachmentResponse uploadAttachment(String issueKey, MultipartFile file, User currentUser) {
        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());

        if (file.isEmpty()) {
            throw new ValidationException("Cannot upload an empty file");
        }

        // Check file size (BR-ISS-04)
        long maxFileSize = appProperties.getUpload().getMaxFileSize();
        if (file.getSize() > maxFileSize) {
            throw new BusinessException(ErrorCode.FILE_TOO_LARGE, "File size exceeds allowed limit of " + (maxFileSize / 1024 / 1024) + "MB");
        }

        // Check actual file signature (magic bytes) & extension against allowedContentTypes (BR-ISS-04)
        String detectedContentType = detectSafeAttachmentContentType(file);
        List<String> allowedTypes = appProperties.getUpload().getAllowedContentTypes();
        if (detectedContentType == null || (allowedTypes != null && !allowedTypes.isEmpty() && !allowedTypes.contains(detectedContentType))) {
            throw new BusinessException(
                    ErrorCode.FILE_TYPE_NOT_ALLOWED,
                    "Định dạng tệp không hợp lệ. Hệ thống chỉ cho phép tải lên ảnh (JPG, PNG, GIF, WEBP) và tài liệu PDF đúng chuẩn."
            );
        }

        // Check total issue attachment size
        long currentTotalSize = attachmentRepository.calculateTotalAttachmentSizeForIssue(issue.getId());
        long maxIssueSize = appProperties.getUpload().getMaxIssueSize();
        if (currentTotalSize + file.getSize() > maxIssueSize) {
            throw new BusinessException(ErrorCode.FILE_TOO_LARGE, "Total attachments size for this issue exceeds limit of " + (maxIssueSize / 1024 / 1024) + "MB");
        }

        // Store file
        String fileName = fileStorageService.uploadFile(file);
        String fileUrl = fileStorageService.getFileUrl(fileName);

        IssueAttachment attachment = new IssueAttachment();
        attachment.setIssue(issue);
        attachment.setFileName(file.getOriginalFilename() != null ? file.getOriginalFilename() : "attachment");
        attachment.setFileUrl(fileUrl);
        attachment.setFileSize(file.getSize());
        attachment.setContentType(detectedContentType);
        attachment.setUploadedBy(currentUser);

        IssueAttachment saved = attachmentRepository.save(attachment);
        auditService.log("UPLOAD_ATTACHMENT", "ISSUE", issue.getId(), issue.getProject().getId(), null, "Đã tải lên tệp đính kèm: " + saved.getFileName());
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
        }

        return AttachmentResponse.from(saved);
    }

    private String detectSafeAttachmentContentType(MultipartFile file) {
        String originalName = file.getOriginalFilename();
        if (originalName == null || !originalName.contains(".")) {
            return null;
        }
        String ext = originalName.substring(originalName.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT).trim();
        byte[] header = new byte[16];
        int bytesRead;
        try (java.io.InputStream is = file.getInputStream()) {
            bytesRead = is.read(header);
        } catch (java.io.IOException e) {
            return null;
        }
        if (bytesRead <= 0) {
            return null;
        }

        // JPEG: FF D8 FF
        if ((ext.equals("jpg") || ext.equals("jpeg")) && bytesRead >= 3
                && (header[0] & 0xFF) == 0xFF
                && (header[1] & 0xFF) == 0xD8
                && (header[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (ext.equals("png") && bytesRead >= 8
                && (header[0] & 0xFF) == 0x89
                && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47
                && header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A) {
            return "image/png";
        }
        // GIF: GIF87a or GIF89a
        if (ext.equals("gif") && bytesRead >= 6) {
            String sig = new String(header, 0, 6, java.nio.charset.StandardCharsets.US_ASCII);
            if ("GIF87a".equals(sig) || "GIF89a".equals(sig)) {
                return "image/gif";
            }
        }
        // WEBP: RIFF....WEBP
        if (ext.equals("webp") && bytesRead >= 12) {
            String riff = new String(header, 0, 4, java.nio.charset.StandardCharsets.US_ASCII);
            String webp = new String(header, 8, 4, java.nio.charset.StandardCharsets.US_ASCII);
            if ("RIFF".equals(riff) && "WEBP".equals(webp)) {
                return "image/webp";
            }
        }
        // PDF: %PDF-
        if (ext.equals("pdf") && bytesRead >= 5) {
            String prefix = new String(header, 0, bytesRead, java.nio.charset.StandardCharsets.US_ASCII);
            if (prefix.contains("%PDF-")) {
                return "application/pdf";
            }
        }
        return null;
    }

    @Transactional
    public void deleteAttachment(String issueKey, Long attachmentId, User currentUser) {
        Issue issue = findIssue(issueKey);
        projectSecurity.assertProjectWritable(issue.getProject());

        IssueAttachment attachment = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Attachment not found"));

        if (attachment.getIssue() == null || !attachment.getIssue().getId().equals(issue.getId())) {
            throw new ResourceNotFoundException("Tệp đính kèm không thuộc công việc " + issueKey);
        }

        fileStorageService.deleteFile(attachment.getFileUrl());
        attachmentRepository.delete(attachment);
        auditService.log("DELETE_ATTACHMENT", "ISSUE", attachment.getIssue().getId(), attachment.getIssue().getProject().getId(), null, "Đã xóa tệp đính kèm: " + attachment.getFileName());
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
        }
    }

    @Transactional(readOnly = true)
    public List<IssueStatusHistoryResponse> getIssueHistory(String issueKey) {
        Issue issue = findIssue(issueKey);

        List<IssueStatusHistoryResponse> combined = new ArrayList<>(
                historyRepository.findByIssueIdOrderByChangedAtAsc(issue.getId())
                        .stream()
                        .map(IssueStatusHistoryResponse::from)
                        .collect(Collectors.toList())
        );

        if (auditLogRepository != null) {
            boolean hasInitialStatusHistory = combined.stream().anyMatch(h -> h.getFromStatus() == null);
            List<AuditLog> logs = auditLogRepository.findByEntityTypeAndEntityIdOrderByCreatedAtAsc("ISSUE", issue.getId());
            Map<String, UserResponse> userCache = new HashMap<>();
            for (AuditLog al : logs) {
                String action = al.getAction() != null ? al.getAction() : "";
                if ("CHANGE_STATUS".equals(action) || "APPROVE_ISSUE".equals(action) || "REJECT_ISSUE".equals(action)) {
                    continue;
                }
                if ("CREATE_ISSUE".equals(action) && hasInitialStatusHistory) {
                    continue;
                }
                IssueStatusHistoryResponse item = new IssueStatusHistoryResponse();
                item.setId(al.getId() != null ? -al.getId() : null);
                item.setFromStatus("ACTIVITY");
                item.setToStatus(mapAuditActionLabel(action));
                item.setComment(al.getAfterState());
                item.setChangedAt(al.getCreatedAt());
                if (al.getUserEmail() != null && !al.getUserEmail().isBlank()) {
                    UserResponse actor = userCache.computeIfAbsent(al.getUserEmail(), email ->
                            userRepository.findByEmailIgnoreCase(email).map(UserResponse::from).orElse(null));
                    if (actor == null) {
                        actor = new UserResponse();
                        actor.setEmail(al.getUserEmail());
                        actor.setFullName(al.getUserEmail());
                    }
                    item.setChangedBy(actor);
                }
                combined.add(item);
            }
            combined.sort(Comparator.comparing(
                    IssueStatusHistoryResponse::getChangedAt,
                    Comparator.nullsLast(Comparator.naturalOrder())
            ));
        }

        return combined;
    }

    private String mapAuditActionLabel(String action) {
        return switch (action) {
            case "CREATE_ISSUE" -> "Tạo công việc";
            case "UPDATE_ISSUE" -> "Cập nhật thông tin";
            case "ASSIGN_ISSUE" -> "Phân công";
            case "UPLOAD_ATTACHMENT" -> "Tải lên tệp";
            case "DELETE_ATTACHMENT" -> "Xóa tệp";
            case "LINK_ISSUE" -> "Thêm liên kết";
            case "UNLINK_ISSUE" -> "Gỡ liên kết";
            case "SET_EPIC" -> "Cập nhật Epic";
            case "LOG_WORK" -> "Ghi nhận thời gian";
            case "ADD_COMMENT" -> "Thêm bình luận";
            case "UPDATE_COMMENT" -> "Sửa bình luận";
            case "DELETE_COMMENT" -> "Xóa bình luận";
            case "CONVERT_TO_SUBTASK" -> "Chuyển thành Subtask";
            case "CONVERT_TO_ISSUE" -> "Tách thành công việc";
            case "ADD_SUBTASK" -> "Thêm công việc con";
            case "REMOVE_SUBTASK" -> "Gỡ công việc con";
            case "SHARE_ISSUE" -> "Chia sẻ công việc";
            default -> action;
        };
    }

    @Transactional
    public void convertToSubtask(String issueKey, String parentKey, User currentUser) {
        if (issueKey.equalsIgnoreCase(parentKey)) {
            throw new ValidationException("Cannot convert issue to subtask of itself");
        }

        Issue issue = findIssue(issueKey);

        projectSecurity.assertProjectWritable(issue.getProject());

        Issue parent = findIssue(parentKey);

        if (issue.getProject() == null || parent.getProject() == null
                || !issue.getProject().getId().equals(parent.getProject().getId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "Công việc cha và Sub-task phải thuộc cùng một dự án");
        }

        if (parent.getType() == IssueType.SUB_TASK) {
            throw new BusinessException(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, "Sub-task cannot have sub-tasks");
        }

        // Check if issue already has subtasks (BR-ISS-05: không cho lồng Sub-task 2 cấp)
        List<Issue> existingSubtasks = issueRepository.findByParentIdAndDeletedAtIsNull(issue.getId());
        if (existingSubtasks != null && !existingSubtasks.isEmpty()) {
            throw new BusinessException(ErrorCode.SUBTASK_NESTING_NOT_ALLOWED, "Không thể chuyển công việc đang chứa công việc con thành Sub-task");
        }

        // Check if issue is an Epic with child issues (BR-COL-03)
        if (issue.getType() == IssueType.EPIC) {
            List<Issue> epicChildren = issueRepository.findByEpicIdAndDeletedAtIsNull(issue.getId());
            if (!epicChildren.isEmpty()) {
                throw new BusinessException(ErrorCode.UNPROCESSABLE_ENTITY, "Không thể chuyển Epic có chứa issue con thành Sub-task");
            }
        }

        // Chỉ xóa liên kết trực tiếp giữa công việc con và công việc cha (giữ nguyên các liên kết khác)
        issue.setEpic(null);
        List<IssueLink> issueLinks = linkRepository.findAllLinksForIssue(issue.getId());
        for (IssueLink link : issueLinks) {
            Long srcId = link.getSourceIssue() != null ? link.getSourceIssue().getId() : null;
            Long tgtId = link.getTargetIssue() != null ? link.getTargetIssue().getId() : null;
            boolean betweenIssueAndParent =
                    (issue.getId().equals(srcId) && parent.getId().equals(tgtId)) ||
                    (parent.getId().equals(srcId) && issue.getId().equals(tgtId));
            if (betweenIssueAndParent) {
                linkRepository.delete(link);
            }
        }

        issue.setType(IssueType.SUB_TASK);
        issue.setParent(parent);
        issueRepository.save(issue);

        auditService.log("CONVERT_TO_SUBTASK", "ISSUE", issue.getId(), issue.getProject().getId(), issueKey,
                "Đã chuyển " + issueKey + " thành công việc con của " + parentKey);
        auditService.log("ADD_SUBTASK", "ISSUE", parent.getId(), parent.getProject().getId(), parentKey,
                "Đã thêm công việc con " + issueKey + ": " + issue.getSummary());
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
            projectEventService.publishIssueEvent(parent.getProject().getId(), "update", parent.getIssueKey(), parent.getId());
        }
    }

    @Override
    @Transactional
    public void convertToIssue(String issueKey, IssueType targetType, User currentUser) {
        Issue issue = findIssue(issueKey);
        projectSecurity.assertProjectWritable(issue.getProject());

        if (issue.getType() != IssueType.SUB_TASK && issue.getParent() == null) {
            throw new ValidationException("Chỉ có thể chuyển Sub-task thành công việc độc lập");
        }

        IssueType newType = targetType != null ? targetType : IssueType.TASK;
        if (newType == IssueType.SUB_TASK) {
            newType = IssueType.TASK;
        }

        Issue oldParent = issue.getParent();
        issue.setParent(null);
        issue.setType(newType);
        issueRepository.save(issue);

        auditService.log("CONVERT_TO_ISSUE", "ISSUE", issue.getId(), issue.getProject().getId(), issueKey,
                "Đã tách công việc con " + issueKey + " thành công việc độc lập (" + newType + ")");
        if (oldParent != null) {
            Long parentProjId = oldParent.getProject() != null
                    ? oldParent.getProject().getId()
                    : (issue.getProject() != null ? issue.getProject().getId() : null);
            auditService.log("REMOVE_SUBTASK", "ISSUE", oldParent.getId(), parentProjId, oldParent.getIssueKey(),
                    "Đã tách công việc con " + issueKey + " khỏi danh sách công việc phụ");
        }
        if (projectEventService != null) {
            projectEventService.publishIssueEvent(issue.getProject().getId(), "update", issue.getIssueKey(), issue.getId());
            if (oldParent != null) {
                Long parentProjId = oldParent.getProject() != null
                        ? oldParent.getProject().getId()
                        : (issue.getProject() != null ? issue.getProject().getId() : null);
                if (parentProjId != null) {
                    projectEventService.publishIssueEvent(parentProjId, "update", oldParent.getIssueKey(), oldParent.getId());
                }
            }
        }
    }

    @Transactional
    public ShareIssueResponse shareIssue(String issueKey, ShareIssueRequest request, User currentUser) {
        Issue issue = findIssue(issueKey);
        projectSecurity.assertProjectWritable(issue.getProject());

        List<String> warnings = new ArrayList<>();
        if (request.getRecipients() == null || request.getRecipients().isEmpty()) {
            return new ShareIssueResponse(warnings);
        }

        String note = request.getNote() != null ? request.getNote().trim() : "";
        String frontendBase = appProperties != null && appProperties.getFrontendUrl() != null 
                ? org.springframework.util.StringUtils.trimTrailingCharacter(appProperties.getFrontendUrl(), '/')
                : "https://pms-chi-self.vercel.app";
        String issuePath = "/issues/" + issue.getIssueKey();
        String fullLink = frontendBase + issuePath;

        for (String recipient : request.getRecipients()) {
            if (recipient == null || recipient.isBlank()) continue;
            String recTrimmed = recipient.trim();

            Optional<User> userOpt = Optional.empty();
            if (recTrimmed.matches("^\\d+$")) {
                userOpt = userRepository.findById(Long.parseLong(recTrimmed));
            }
            if (userOpt.isEmpty()) {
                userOpt = userRepository.findByEmailIgnoreCase(recTrimmed);
            }

            String targetEmail = userOpt.map(User::getEmail).orElse(recTrimmed);
            String recipientDisplayName = userOpt.map(User::getFullName).orElse(targetEmail);

            if (userOpt.isPresent()) {
                User internalUser = userOpt.get();
                boolean isMember = memberRepository.existsByProjectIdAndUserId(issue.getProject().getId(), internalUser.getId());
                if (!isMember) {
                    warnings.add("Người dùng " + recipientDisplayName + " (" + targetEmail + ") chưa thuộc dự án '"
                            + issue.getProject().getName()
                            + "', nên chưa thể xem chi tiết công việc cho đến khi được Quản lý dự án (PM) thêm vào dự án.");
                }

                // Lưu thông báo trong ứng dụng
                if (notificationRepository != null) {
                    Notification notification = new Notification();
                    notification.setRecipient(internalUser);
                    notification.setSender(currentUser);
                    notification.setType(NotificationType.MENTION);
                    notification.setTitle(currentUser.getFullName() + " đã chia sẻ công việc với bạn: " + issue.getIssueKey());
                    notification.setMessage((note.isBlank() ? "Bạn được chia sẻ công việc " : (note + " - ")) + issue.getIssueKey() + ": " + issue.getSummary());
                    notification.setLink(issuePath);
                    notification.setData(issue.getIssueKey());
                    notification.setRead(false);
                    notificationRepository.save(notification);
                }
            } else {
                warnings.add("Email '" + targetEmail
                        + "' chưa có tài khoản trong hệ thống. Hệ thống chỉ gửi email thông báo liên kết công việc (không tự động mời vào dự án).");
            }

            // Gửi email thông báo chứa link tuyệt đối đến task được chia sẻ
            if (targetEmail != null && targetEmail.contains("@") && mailService != null) {
                mailService.sendMailAsync(
                        targetEmail,
                        "[EPMS] " + currentUser.getFullName() + " đã chia sẻ công việc " + issue.getIssueKey(),
                        "notification",
                        Map.of(
                                "recipientName", recipientDisplayName,
                                "title", currentUser.getFullName() + " đã chia sẻ công việc: " + issue.getIssueKey(),
                                "message", (note.isBlank() ? "Nội dung công việc: " : (note + "\n\n")) + issue.getSummary(),
                                "link", fullLink,
                                "buttonText", "Xem chi tiết công việc",
                                "footerNote", "* Lưu ý: Bạn cần đăng ký/đăng nhập tài khoản và phải là thành viên của dự án để truy cập xem chi tiết công việc được chia sẻ."
                        )
                );
            }
        }

        auditService.log("SHARE_ISSUE", "ISSUE", issue.getId(), issue.getProject().getId(), issue.getIssueKey(),
                "Chia sẻ Issue " + issue.getIssueKey() + " tới " + request.getRecipients().size() + " người nhận");

        return new ShareIssueResponse(warnings);
    }
}

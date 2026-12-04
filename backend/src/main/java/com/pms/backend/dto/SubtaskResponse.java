package com.pms.backend.dto;

import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.model.Issue;

import java.time.LocalDate;

public class SubtaskResponse {
    private Long id;
    private String key;
    private String summary;
    private IssueType type;
    private Priority priority;
    private String status;
    private String statusCategory;
    private UserResponse assignee;
    private LocalDate dueDate;

    public static SubtaskResponse from(Issue subtask) {
        if (subtask == null) return null;
        SubtaskResponse res = new SubtaskResponse();
        res.setId(subtask.getId());
        res.setKey(subtask.getIssueKey());
        res.setSummary(subtask.getSummary());
        res.setType(subtask.getType());
        res.setPriority(subtask.getPriority());
        if (subtask.getStatus() != null) {
            res.setStatus(subtask.getStatus().getName());
            res.setStatusCategory(
                    subtask.getStatus().getCategory() != null
                            ? subtask.getStatus().getCategory().name()
                            : "TODO");
        } else {
            res.setStatus("");
        }
        res.setAssignee(UserResponse.from(subtask.getAssignee()));
        res.setDueDate(subtask.getDueDate());
        return res;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getKey() { return key; }
    public void setKey(String key) { this.key = key; }

    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }

    public IssueType getType() { return type; }
    public void setType(IssueType type) { this.type = type; }

    public Priority getPriority() { return priority; }
    public void setPriority(Priority priority) { this.priority = priority; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getStatusCategory() { return statusCategory; }
    public void setStatusCategory(String statusCategory) { this.statusCategory = statusCategory; }

    public UserResponse getAssignee() { return assignee; }
    public void setAssignee(UserResponse assignee) { this.assignee = assignee; }

    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate dueDate) { this.dueDate = dueDate; }
}

package com.pms.backend.dto;

import com.pms.backend.enu.IssueType;
import com.pms.backend.enu.Priority;
import com.pms.backend.enu.StatusCategory;
import com.pms.backend.model.Issue;
import com.pms.backend.model.WorkflowStatus;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class SubtaskResponseTest {

    @Test
    void from_IncludesStatusCategoryTypeAndPriorityForCustomDoneStatusNames() {
        WorkflowStatus closedStatus = new WorkflowStatus();
        closedStatus.setId(40L);
        closedStatus.setName("Closed");
        closedStatus.setCategory(StatusCategory.DONE);

        Issue subtask = new Issue();
        subtask.setId(6L);
        subtask.setIssueKey("DEBUG-6");
        subtask.setSummary("Subtask completed with Closed status");
        subtask.setType(IssueType.SUB_TASK);
        subtask.setPriority(Priority.HIGHEST);
        subtask.setStatus(closedStatus);

        SubtaskResponse dto = SubtaskResponse.from(subtask);
        assertNotNull(dto);
        assertEquals("Closed", dto.getStatus());
        assertEquals("DONE", dto.getStatusCategory());
        assertEquals(IssueType.SUB_TASK, dto.getType());
        assertEquals(Priority.HIGHEST, dto.getPriority());
    }

    @Test
    void from_IncludesStatusCategoryForTodoAndInProgress() {
        WorkflowStatus inProgress = new WorkflowStatus();
        inProgress.setName("In Progress");
        inProgress.setCategory(StatusCategory.IN_PROGRESS);

        Issue subtask = new Issue();
        subtask.setId(7L);
        subtask.setIssueKey("DEBUG-7");
        subtask.setSummary("Subtask in progress");
        subtask.setStatus(inProgress);

        SubtaskResponse dto = SubtaskResponse.from(subtask);
        assertNotNull(dto);
        assertEquals("In Progress", dto.getStatus());
        assertEquals("IN_PROGRESS", dto.getStatusCategory());
    }
}

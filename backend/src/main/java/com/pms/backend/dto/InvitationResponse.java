package com.pms.backend.dto;

import com.pms.backend.enu.InvitationStatus;
import com.pms.backend.enu.ProjectStatus;
import com.pms.backend.model.Invitation;

import java.time.LocalDateTime;

public class InvitationResponse {
    private Long id;
    private Long projectId;
    private String projectName;
    private String projectKey;
    private String projectStatus;
    private String email;
    private String role;
    private String status;
    private LocalDateTime expiresAt;
    private String inviterName;

    public InvitationResponse() {}

    public static InvitationResponse from(Invitation invitation) {
        if (invitation == null) return null;
        InvitationResponse res = new InvitationResponse();
        res.setId(invitation.getId());
        if (invitation.getProject() != null) {
            res.setProjectId(invitation.getProject().getId());
            res.setProjectName(invitation.getProject().getName());
            res.setProjectKey(invitation.getProject().getProjectKey());
            if (invitation.getProject().getStatus() != null) {
                res.setProjectStatus(invitation.getProject().getStatus().name());
            }
        }
        res.setEmail(invitation.getEmail());
        res.setRole(invitation.getRole() != null ? invitation.getRole().name() : "MEMBER");
        InvitationStatus effectiveStatus = invitation.getStatus() != null
                ? invitation.getStatus()
                : InvitationStatus.PENDING;
        if (effectiveStatus == InvitationStatus.PENDING
                && invitation.getProject() != null
                && invitation.getProject().getStatus() == ProjectStatus.CLOSED) {
            effectiveStatus = InvitationStatus.CANCELLED;
        }
        if (effectiveStatus == InvitationStatus.PENDING
                && invitation.getExpiresAt() != null
                && invitation.getExpiresAt().isBefore(LocalDateTime.now())) {
            effectiveStatus = InvitationStatus.EXPIRED;
        }
        res.setStatus(effectiveStatus.name());
        res.setExpiresAt(invitation.getExpiresAt());
        if (invitation.getInvitedBy() != null) {
            try {
                res.setInviterName(invitation.getInvitedBy().getFullName());
            } catch (Exception ignored) {
                res.setInviterName("Quản trị viên");
            }
        }
        return res;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getProjectName() { return projectName; }
    public void setProjectName(String projectName) { this.projectName = projectName; }
    public String getProjectKey() { return projectKey; }
    public void setProjectKey(String projectKey) { this.projectKey = projectKey; }
    public String getProjectStatus() { return projectStatus; }
    public void setProjectStatus(String projectStatus) { this.projectStatus = projectStatus; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public LocalDateTime getExpiresAt() { return expiresAt; }
    public void setExpiresAt(LocalDateTime expiresAt) { this.expiresAt = expiresAt; }
    public String getInviterName() { return inviterName; }
    public void setInviterName(String inviterName) { this.inviterName = inviterName; }
}

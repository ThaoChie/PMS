package com.pms.backend.controller;

import com.pms.backend.common.ApiResponse;
import com.pms.backend.dto.InviteMemberRequest;
import com.pms.backend.dto.InvitationResponse;
import com.pms.backend.model.Invitation;
import com.pms.backend.model.User;
import com.pms.backend.security.AuthUserPrincipal;
import com.pms.backend.service.interfaces.IInvitationService;
import com.pms.backend.service.interfaces.IUserService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
public class InvitationController {

    private final IInvitationService invitationService;
    private final IUserService userService;

    public InvitationController(IInvitationService invitationService, IUserService userService) {
        this.invitationService = invitationService;
        this.userService = userService;
    }

    private User getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return userService.getUserById(principal.getId());
        }
        throw new IllegalStateException("User not authenticated");
    }

    @Transactional
    @PostMapping({"/api/projects/{projectId}/invitations", "/projects/{projectId}/invitations"})
    @PreAuthorize("@projectSecurity.canInviteMember(#projectId)")
    public ApiResponse<InvitationResponse> createInvitation(@PathVariable Long projectId,
                                                           @Valid @RequestBody InviteMemberRequest request) {
        User currentUser = getCurrentUser();
        Invitation invitation = invitationService.createInvitation(projectId, request, currentUser);
        return ApiResponse.success(InvitationResponse.from(invitation));
    }

    @Transactional(readOnly = true)
    @GetMapping({"/api/projects/{projectId}/invitations", "/projects/{projectId}/invitations"})
    @PreAuthorize("@projectSecurity.canInviteMember(#projectId)")
    public ApiResponse<List<InvitationResponse>> getProjectInvitations(@PathVariable Long projectId) {
        List<Invitation> invitations = invitationService.getProjectInvitations(projectId);
        return ApiResponse.success(invitations.stream().map(InvitationResponse::from).collect(Collectors.toList()));
    }

    @Transactional(readOnly = true)
    @GetMapping({"/api/invitations/mine", "/invitations/mine"})
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<List<InvitationResponse>> getMyInvitations(
            @RequestParam(name = "includeAll", defaultValue = "false") boolean includeAll) {
        User currentUser = getCurrentUser();
        List<Invitation> invitations = includeAll
                ? invitationService.getAllMyInvitations(currentUser.getEmail())
                : invitationService.getMyInvitations(currentUser.getEmail());
        return ApiResponse.success(invitations.stream().map(InvitationResponse::from).collect(Collectors.toList()));
    }

    @Transactional(readOnly = true)
    @GetMapping({"/api/invitations/{id:\\d+}", "/invitations/{id:\\d+}"})
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<InvitationResponse> getInvitationById(@PathVariable Long id) {
        User currentUser = getCurrentUser();
        Invitation invitation = invitationService.getInvitationForRecipient(id, currentUser);
        return ApiResponse.success(InvitationResponse.from(invitation));
    }

    @PostMapping({"/api/invitations/{id}/accept", "/invitations/{id}/accept"})
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<String> acceptInvitation(@PathVariable Long id) {
        User currentUser = getCurrentUser();
        invitationService.acceptInvitation(id, currentUser);
        return ApiResponse.success("Đã chấp nhận lời mời tham gia dự án");
    }

    @PostMapping({"/api/invitations/{id}/decline", "/invitations/{id}/decline"})
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<String> declineInvitation(@PathVariable Long id) {
        User currentUser = getCurrentUser();
        invitationService.declineInvitation(id, currentUser);
        return ApiResponse.success("Đã từ chối lời mời tham gia dự án");
    }

    @DeleteMapping({"/api/projects/{projectId}/invitations/{invitationId}", "/projects/{projectId}/invitations/{invitationId}"})
    @PreAuthorize("@projectSecurity.isPmOrAdmin(#projectId)")
    public ApiResponse<String> cancelInvitation(@PathVariable Long projectId,
                                                @PathVariable Long invitationId) {
        User currentUser = getCurrentUser();
        invitationService.cancelInvitation(projectId, invitationId, currentUser);
        return ApiResponse.success("Đã thu hồi lời mời tham gia dự án");
    }
}

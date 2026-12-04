package com.pms.backend.enu;

public enum ProjectRole {
    PM("Quản lý dự án (PM)"),
    DEVELOPER("Lập trình viên (Developer)"),
    QA("Kiểm thử viên (QA)"),
    MEMBER("Thành viên"),
    VIEWER("Người xem");

    private final String vietnameseLabel;

    ProjectRole(String vietnameseLabel) {
        this.vietnameseLabel = vietnameseLabel;
    }

    public String getVietnameseLabel() {
        return vietnameseLabel;
    }
}

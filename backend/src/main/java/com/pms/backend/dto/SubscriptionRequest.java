package com.pms.backend.dto;

import jakarta.validation.constraints.NotBlank;

public class SubscriptionRequest {
    @NotBlank(message = "Frequency is required")
    private String frequency;

    private Integer sendHour;

    public SubscriptionRequest() {}

    public SubscriptionRequest(String frequency) {
        this.frequency = frequency;
    }

    public SubscriptionRequest(String frequency, Integer sendHour) {
        this.frequency = frequency;
        this.sendHour = sendHour;
    }

    public String getFrequency() { return frequency; }
    public void setFrequency(String frequency) { this.frequency = frequency; }

    public Integer getSendHour() { return sendHour; }
    public void setSendHour(Integer sendHour) { this.sendHour = sendHour; }
}

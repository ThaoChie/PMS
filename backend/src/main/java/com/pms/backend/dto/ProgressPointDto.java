package com.pms.backend.dto;

public class ProgressPointDto {
    private String day;
    private String date;
    private Double ideal;
    private Double idealRemaining;
    private Double actualRemaining;
    private Double remaining;
    private Double completed;
    private Double totalScope;

    public ProgressPointDto() {}

    public ProgressPointDto(String day, Integer remaining, Integer completed, Integer ideal) {
        this(
                day,
                remaining != null ? remaining.doubleValue() : null,
                completed != null ? completed.doubleValue() : null,
                ideal != null ? ideal.doubleValue() : null
        );
    }

    public ProgressPointDto(String day, Double remaining, Double completed, Double ideal) {
        this.day = day;
        this.date = day;
        this.remaining = remaining;
        this.actualRemaining = remaining;
        this.completed = completed;
        this.ideal = ideal;
        this.idealRemaining = ideal;
    }

    public String getDay() { return day; }
    public void setDay(String day) { this.day = day; this.date = day; }
    public String getDate() { return date; }
    public void setDate(String date) { this.date = date; this.day = date; }
    public Double getIdeal() { return ideal; }
    public void setIdeal(Double ideal) { this.ideal = ideal; this.idealRemaining = ideal; }
    public Double getIdealRemaining() { return idealRemaining; }
    public void setIdealRemaining(Double idealRemaining) { this.idealRemaining = idealRemaining; this.ideal = idealRemaining; }
    public Double getActualRemaining() { return actualRemaining; }
    public void setActualRemaining(Double actualRemaining) { this.actualRemaining = actualRemaining; this.remaining = actualRemaining; }
    public Double getRemaining() { return remaining; }
    public void setRemaining(Double remaining) { this.remaining = remaining; this.actualRemaining = remaining; }
    public Double getCompleted() { return completed; }
    public void setCompleted(Double completed) { this.completed = completed; }
    public Double getTotalScope() { return totalScope; }
    public void setTotalScope(Double totalScope) { this.totalScope = totalScope; }
}

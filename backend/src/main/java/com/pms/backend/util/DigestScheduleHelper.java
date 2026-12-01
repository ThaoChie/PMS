package com.pms.backend.util;

import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;

/**
 * Computes fixed-hour digest schedules anchored to Vietnam business hours (Asia/Ho_Chi_Minh, UTC+7).
 * Ensures DAILY runs at the configured hour every day and WEEKLY runs strictly on Mondays at the configured hour.
 */
public final class DigestScheduleHelper {

    public static final ZoneId VIETNAM_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public static final int DEFAULT_SEND_HOUR_VN = 8;

    private DigestScheduleHelper() {}

    public static int normalizeSendHour(Integer sendHour) {
        if (sendHour == null) {
            return DEFAULT_SEND_HOUR_VN;
        }
        if (sendHour < 0 || sendHour > 23) {
            throw new BusinessException(
                    ErrorCode.VALIDATION_ERROR,
                    "Khung giờ gửi email phải nằm trong khoảng 0 đến 23 giờ."
            );
        }
        return sendHour;
    }

    public static LocalDateTime calculateInitialNextRun(
            String frequency,
            int sendHourVn,
            LocalDateTime nowServer,
            ZoneId serverZone
    ) {
        ZonedDateTime nowVn = nowServer.atZone(serverZone).withZoneSameInstant(VIETNAM_ZONE);
        ZonedDateTime candidateVn;
        if ("WEEKLY".equalsIgnoreCase(frequency)) {
            candidateVn = nowVn.with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY))
                    .toLocalDate()
                    .atTime(sendHourVn, 0)
                    .atZone(VIETNAM_ZONE);
            if (!candidateVn.isAfter(nowVn)) {
                candidateVn = candidateVn.plusWeeks(1);
            }
        } else {
            candidateVn = nowVn.toLocalDate()
                    .atTime(sendHourVn, 0)
                    .atZone(VIETNAM_ZONE);
            if (!candidateVn.isAfter(nowVn)) {
                candidateVn = candidateVn.plusDays(1);
            }
        }
        return candidateVn.withZoneSameInstant(serverZone).toLocalDateTime();
    }

    public static LocalDateTime calculateNextCycleRun(
            String frequency,
            int sendHourVn,
            LocalDateTime currentAnchorServer,
            LocalDateTime nowServer,
            ZoneId serverZone
    ) {
        ZonedDateTime nowVn = nowServer.atZone(serverZone).withZoneSameInstant(VIETNAM_ZONE);
        LocalDateTime effectiveAnchor = currentAnchorServer != null ? currentAnchorServer : nowServer;
        ZonedDateTime anchorVn = effectiveAnchor.atZone(serverZone).withZoneSameInstant(VIETNAM_ZONE);

        ZonedDateTime nextVn;
        if ("WEEKLY".equalsIgnoreCase(frequency)) {
            nextVn = anchorVn.with(TemporalAdjusters.next(DayOfWeek.MONDAY))
                    .toLocalDate()
                    .atTime(sendHourVn, 0)
                    .atZone(VIETNAM_ZONE);
            while (!nextVn.isAfter(nowVn)) {
                nextVn = nextVn.plusWeeks(1);
            }
        } else {
            nextVn = anchorVn.toLocalDate()
                    .atTime(sendHourVn, 0)
                    .atZone(VIETNAM_ZONE)
                    .plusDays(1);
            while (!nextVn.isAfter(nowVn)) {
                nextVn = nextVn.plusDays(1);
            }
        }
        return nextVn.withZoneSameInstant(serverZone).toLocalDateTime();
    }
}

package com.pms.backend.util;

import com.pms.backend.enu.ErrorCode;
import com.pms.backend.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.*;

class DigestScheduleHelperTest {

    @Test
    void lateNightWednesdaySubscription_schedulesDailyAt0800VnAndWeeklyOnMonday0800Vn() {
        // Wednesday 2026-12-02 23:15 in Vietnam time
        LocalDateTime wedNightVn = LocalDateTime.of(2026, 12, 2, 23, 15);
        ZoneId vnZone = DigestScheduleHelper.VIETNAM_ZONE;

        LocalDateTime nextDaily = DigestScheduleHelper.calculateInitialNextRun(
                "DAILY",
                DigestScheduleHelper.DEFAULT_SEND_HOUR_VN,
                wedNightVn,
                vnZone
        );
        // Must be Thursday 08:00 VN (not 00:00 midnight)
        assertEquals(LocalDateTime.of(2026, 12, 3, 8, 0), nextDaily);

        LocalDateTime nextWeekly = DigestScheduleHelper.calculateInitialNextRun(
                "WEEKLY",
                DigestScheduleHelper.DEFAULT_SEND_HOUR_VN,
                wedNightVn,
                vnZone
        );
        // Must be 7 days later on Wednesday 2026-12-09 08:00 VN
        assertEquals(DayOfWeek.WEDNESDAY, nextWeekly.getDayOfWeek());
        assertEquals(LocalDateTime.of(2026, 12, 9, 8, 0), nextWeekly);
    }

    @Test
    void convertsVietnam0800CorrectlyWhenServerRunsInUtc() {
        // Wednesday 2026-12-02 23:15 VN == 2026-12-02 16:15 UTC
        LocalDateTime wedNightUtc = LocalDateTime.of(2026, 12, 2, 16, 15);
        ZoneId utc = ZoneOffset.UTC;

        LocalDateTime nextDailyUtc = DigestScheduleHelper.calculateInitialNextRun("DAILY", 8, wedNightUtc, utc);
        // 08:00 VN Thursday = 01:00 UTC Thursday
        assertEquals(LocalDateTime.of(2026, 12, 3, 1, 0), nextDailyUtc);

        LocalDateTime nextWeeklyUtc = DigestScheduleHelper.calculateInitialNextRun("WEEKLY", 8, wedNightUtc, utc);
        // 08:00 VN Wednesday 2026-12-09 = 01:00 UTC Wednesday 2026-12-09
        assertEquals(LocalDateTime.of(2026, 12, 9, 1, 0), nextWeeklyUtc);
    }

    @Test
    void delayedExecutionResetsBackToFixedSendHourAndMonday() {
        ZoneId vnZone = DigestScheduleHelper.VIETNAM_ZONE;
        LocalDateTime monday0800 = LocalDateTime.of(2026, 12, 7, 8, 0);
        LocalDateTime delayedMonday1500 = LocalDateTime.of(2026, 12, 7, 15, 0);

        LocalDateTime nextWeekly = DigestScheduleHelper.calculateNextCycleRun(
                "WEEKLY",
                8,
                monday0800,
                delayedMonday1500,
                vnZone
        );
        assertEquals(DayOfWeek.MONDAY, nextWeekly.getDayOfWeek());
        assertEquals(LocalDateTime.of(2026, 12, 14, 8, 0), nextWeekly);

        LocalDateTime daily1000 = LocalDateTime.of(2026, 12, 3, 10, 0);
        LocalDateTime delayedDaily1100 = LocalDateTime.of(2026, 12, 3, 11, 0);
        LocalDateTime nextDaily = DigestScheduleHelper.calculateNextCycleRun(
                "DAILY",
                10,
                daily1000,
                delayedDaily1100,
                vnZone
        );
        assertEquals(LocalDateTime.of(2026, 12, 4, 10, 0), nextDaily);
    }

    @Test
    void normalizeSendHour_validatesRange0To23() {
        assertEquals(8, DigestScheduleHelper.normalizeSendHour(null));
        assertEquals(17, DigestScheduleHelper.normalizeSendHour(17));
        BusinessException ex = assertThrows(BusinessException.class, () -> DigestScheduleHelper.normalizeSendHour(24));
        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
    }
}

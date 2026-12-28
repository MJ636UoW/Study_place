/**
 * Sanctuary Date & Duration Engine
 * Strict calendar rules with month-end and leap-year handling.
 * Customized for Elite Study Zone's 4 Official Plans.
 */

export type DurationType = "hour" | "week" | "month" | "weekend" | "day" | "quarter" | "year";

export interface DurationRule {
  id: DurationType;
  label: string;
  sublabel: string;
  description: string;
  basePrice: number;
}

export const DURATION_RULES: DurationRule[] = [
  {
    id: "hour",
    label: "Hourly Plan",
    sublabel: "One Visit / Hourly Pass",
    description: "Quick focused revision & study sprint. Select preferred hours & custom time slot. Zero registration fee.",
    basePrice: 99,
  },
  {
    id: "week",
    label: "Weekly Plan",
    sublabel: "7 Consecutive Days",
    description: "Seven continuous days of dedicated desk access with high-speed internet & QR door scanner pass.",
    basePrice: 549,
  },
  {
    id: "month",
    label: "Monthly Plan",
    sublabel: "30 Calendar Days",
    description: "Full calendar month of dedicated desk access, QR code door scanner access, and optional locker.",
    basePrice: 1349,
  },
  {
    id: "weekend",
    label: "Weekend Plan",
    sublabel: "8 Days of Month (Sat & Sun)",
    description: "8 dedicated weekend days (4 consecutive Saturdays & Sundays) tailored for working professionals and aspirants.",
    basePrice: 699,
  },
];

/**
 * Check if a given year is a leap year.
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Days in a specific month, accounting for leap years.
 */
export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

/**
 * Calculate the exact end date based on documented calendar rules:
 * - Hour / Day: Same day as start date.
 * - Week: Exactly 7 days (startDate + 6 days inclusive).
 * - Month: Exactly 30 calendar days or month-end clipping.
 * - Weekend: 4 consecutive weekends (8 weekend days = 28 calendar days inclusive).
 */
export function calculateEndDate(startDateStr: string, duration: DurationType): string {
  const parts = startDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return startDateStr;
  }

  const [year, month, day] = parts;
  const start = new Date(year, month - 1, day);

  if (duration === "hour" || duration === "day") {
    return formatDate(start);
  }

  if (duration === "week") {
    // 7 days total inclusive: startDate + 6 days
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return formatDate(end);
  }

  if (duration === "weekend") {
    // 4 full weekends (8 weekend days total = 28 days inclusive)
    const end = new Date(start);
    end.setDate(end.getDate() + 27);
    return formatDate(end);
  }

  if (duration === "month") {
    const targetMonth0 = start.getMonth() + 1;
    const targetYear = start.getFullYear() + Math.floor(targetMonth0 / 12);
    const normalizedMonth0 = targetMonth0 % 12;

    const maxDaysInTarget = getDaysInMonth(targetYear, normalizedMonth0);
    const targetDay = Math.min(day, maxDaysInTarget);

    const end = new Date(targetYear, normalizedMonth0, targetDay);
    end.setDate(end.getDate() - 1);
    return formatDate(end);
  }

  if (duration === "quarter") {
    const targetMonth0 = start.getMonth() + 3;
    const targetYear = start.getFullYear() + Math.floor(targetMonth0 / 12);
    const normalizedMonth0 = targetMonth0 % 12;

    const maxDaysInTarget = getDaysInMonth(targetYear, normalizedMonth0);
    const targetDay = Math.min(day, maxDaysInTarget);

    const end = new Date(targetYear, normalizedMonth0, targetDay);
    end.setDate(end.getDate() - 1);
    return formatDate(end);
  }

  if (duration === "year") {
    const targetYear = start.getFullYear() + 1;
    const isTargetLeap = isLeapYear(targetYear);
    const targetMonth0 = start.getMonth();
    let targetDay = day;

    if (start.getMonth() === 1 && day === 29 && !isTargetLeap) {
      targetDay = 28;
    }

    const end = new Date(targetYear, targetMonth0, targetDay);
    end.setDate(end.getDate() - 1);
    return formatDate(end);
  }

  return formatDate(start);
}

export function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Check if two date ranges [s1, e1] and [s2, e2] overlap.
 */
export function doIntervalsOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 <= e2 && e1 >= s2;
}

/**
 * Normalize various desk identifiers ("12", "desk-12", "seat-12", "Workstation Desk 12")
 * to canonical "seat-01" .. "seat-18" form when numeric.
 */
export function normalizeSeatId(raw: string): string {
  const s = (raw || "").trim().toLowerCase();
  const numMatch = s.match(/(\d{1,2})/);
  if (numMatch) {
    return `seat-${numMatch[1].padStart(2, "0")}`;
  }
  return s;
}

import {
  doHourIntervalSetsOverlap,
  formatSplitSessionsSummary,
  type SplitSession,
} from "./booking/splitSessions";

export interface SlotBounds {
  startDate: string;
  endDate?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  splitSessions?: SplitSession[];
}

function getDailyHourIntervals(slot: SlotBounds): Array<{ startHour: number; endHour: number }> {
  if (Array.isArray(slot.splitSessions) && slot.splitSessions.length > 0) {
    return slot.splitSessions
      .filter((s) => Number.isFinite(s.startHour) && Number.isFinite(s.endHour) && s.endHour > s.startHour)
      .map((s) => ({ startHour: s.startHour, endHour: s.endHour }));
  }
  const hrs = Number(slot.hours || 0);
  const sHour = resolveStartHour(slot.startHour, slot.dailySlot);
  if (sHour !== null && hrs > 0 && hrs < 15) {
    return [{ startHour: sHour, endHour: Math.min(23, sHour + hrs) }];
  }
  if (sHour !== null && hrs === 0) {
    return [{ startHour: sHour, endHour: Math.min(23, sHour + 2) }];
  }
  return [{ startHour: 7, endHour: 23 }];
}

/**
 * Checks whether two bookings overlap BOTH on calendar date range AND daily study hours (IST).
 * Supports both continuous bookings and split sessions (gaps between sessions do NOT conflict).
 * Adjacent slots like 10:00-12:00 and 12:00-14:00 do NOT conflict; overlapping hours DO conflict.
 */
export function doDateAndTimeSlotsOverlap(a: SlotBounds, b: SlotBounds): boolean {
  const aStart = (a.startDate || "").slice(0, 10);
  const aEnd = (a.endDate || a.startDate || "").slice(0, 10);
  const bStart = (b.startDate || "").slice(0, 10);
  const bEnd = (b.endDate || b.startDate || "").slice(0, 10);

  if (!aStart || !bStart || !doIntervalsOverlap(aStart, aEnd, bStart, bEnd)) {
    return false;
  }

  return doHourIntervalSetsOverlap(getDailyHourIntervals(a), getDailyHourIntervals(b));
}

/**
 * Get current date (YYYY-MM-DD) and hour (0-23) in Indian Standard Time (Asia/Kolkata)
 */
export function getIstDateAndHour(): { todayStr: string; currentHour: number } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });
  const formatted = formatter.format(now);
  const [datePart, hourPart] = formatted.split(", ");
  return {
    todayStr: datePart,
    currentHour: parseInt(hourPart, 10),
  };
}

/**
 * Compute the next day (YYYY-MM-DD) given a date string
 */
export function getTomorrowDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface BookingTimeWindowStatus {
  isActiveNow: boolean;
  status: "active" | "upcoming" | "expired";
  windowLabel: string;
  reason: string;
}

/**
 * Get current date, hour, and minute in Indian Standard Time (Asia/Kolkata)
 */
export function getIstNowDetails(): { todayStr: string; currentHour: number; currentMinute: number; totalMinutes: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const todayStr = `${get("year")}-${get("month")}-${get("day")}`;
  const currentHour = parseInt(get("hour"), 10) % 24;
  const currentMinute = parseInt(get("minute"), 10);
  return {
    todayStr,
    currentHour,
    currentMinute,
    totalMinutes: currentHour * 60 + currentMinute,
  };
}

function formatHour12(h24: number): string {
  const normalized = ((h24 % 24) + 24) % 24;
  const suffix = normalized >= 12 ? "PM" : "AM";
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${String(h12).padStart(2, "0")}:00 ${suffix}`;
}

function formatMinutes12(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${suffix}`;
}

export function formatIstDateOnly(ymd: string): string {
  const parts = (ymd || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return ymd;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return dt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatIstTimestamp(dateInput?: Date | string): string {
  const dt = dateInput ? new Date(dateInput) : new Date();
  const validDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const datePart = validDate.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timePart = validDate.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${datePart}, ${timePart.toUpperCase()} IST`;
}

export function resolveStartHour(startHour?: number | null, dailySlot?: string): number | null {
  if (startHour !== undefined && startHour !== null && !Number.isNaN(Number(startHour))) {
    return Number(startHour);
  }
  if (dailySlot) {
    const m = dailySlot.match(/(\d{1,2})(?::\d{2})?\s*(AM|PM)/i);
    if (m) {
      let h = parseInt(m[1], 10);
      const ampm = m[2].toUpperCase();
      if (ampm === "PM" && h < 12) h += 12;
      if (ampm === "AM" && h === 12) h = 0;
      return h;
    }
  }
  return null;
}

export interface QrPassValidityDetails {
  generatedAtLabel: string;
  slotHoursLabel: string;
  validFromLabel: string;
  validUntilLabel: string;
  durationLabel: string;
  compactSummary: string;
}

/**
 * Computes human-readable QR generation timestamp and exact IST validity/expiry details
 * used consistently across Confirmation Emails, WhatsApp messages, and the Student Dashboard.
 */
export function describeQrPassValidity(booking: {
  startDate: string;
  endDate?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  generatedAt?: Date | string;
}): QrPassValidityDetails {
  const startYmd = (booking.startDate || "").slice(0, 10) || getIstNowDetails().todayStr;
  const endYmd = (booking.endDate || booking.startDate || startYmd).slice(0, 10);
  const startDisp = formatIstDateOnly(startYmd);
  const endDisp = formatIstDateOnly(endYmd);
  const generatedAtLabel = formatIstTimestamp(booking.generatedAt);

  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ey, em, ed] = endYmd.split("-").map(Number);
  const totalDays =
    sy && ey
      ? Math.max(1, Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1)
      : 1;

  const hours = Number(booking.hours || 0);
  const startH = resolveStartHour(booking.startHour, booking.dailySlot);
  const slotHours = hours > 0 && hours < 24 ? hours : 2;
  const hasClockSlot = startH !== null && ((hours > 0 && hours < 24) || startYmd === endYmd);

  if (hasClockSlot && startH !== null) {
    const endH = Math.min(23, startH + slotHours);
    const graceStartMin = Math.max(0, startH * 60 - 15);
    const graceEndMin = Math.min(23 * 60 + 59, endH * 60 + 15);
    const slotWindow = `${formatHour12(startH)} – ${formatHour12(endH)} IST`;

    const validFromLabel = `${startDisp}, ${formatMinutes12(graceStartMin)} IST (Slot starts ${formatHour12(startH)})`;
    const validUntilLabel = `${endDisp}, ${formatMinutes12(graceEndMin)} IST (Slot ends ${formatHour12(endH)})`;
    const durationLabel =
      totalDays === 1
        ? `${slotHours} Hour${slotHours === 1 ? "" : "s"} (${startDisp}, ${slotWindow}, incl. ±15 min door grace)`
        : `${totalDays} Days (${startDisp} to ${endDisp}) • ${slotHours} Hrs/Day (${slotWindow}, incl. ±15 min grace)`;

    return {
      generatedAtLabel,
      slotHoursLabel: slotWindow,
      validFromLabel,
      validUntilLabel,
      durationLabel,
      compactSummary: `Generated: ${generatedAtLabel} • Available: ${durationLabel}`,
    };
  }

  const slotHoursLabel = booking.dailySlot?.trim() || "07:00 AM – 11:00 PM IST (Full Day)";
  const validFromLabel = `${startDisp}, 07:00 AM IST`;
  const validUntilLabel = `${endDisp}, 11:00 PM IST`;
  const durationLabel =
    totalDays === 1
      ? `Full Day (${startDisp}, 07:00 AM – 11:00 PM IST)`
      : `${totalDays} Days (${startDisp} to ${endDisp}, expires ${endDisp} at 11:00 PM IST)`;

  return {
    generatedAtLabel,
    slotHoursLabel,
    validFromLabel,
    validUntilLabel,
    durationLabel,
    compactSummary: `Generated: ${generatedAtLabel} • Available: ${durationLabel}`,
  };
}

/**
 * Evaluate whether a confirmed booking is currently inside its active access window (IST).
 * Applies a 15-minute early/exit grace period around slotted hours.
 */
export function evaluateBookingTimeWindow(booking: {
  startDate: string;
  endDate: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  splitSessions?: SplitSession[];
}): BookingTimeWindowStatus {
  const startYmd = (booking.startDate || "").slice(0, 10);
  const endYmd = ((booking.endDate || booking.startDate) || "").slice(0, 10);
  const { todayStr, totalMinutes } = getIstNowDetails();

  const validSplits =
    Array.isArray(booking.splitSessions) && booking.splitSessions.length > 0
      ? [...booking.splitSessions].sort((x, y) => x.startHour - y.startHour)
      : null;

  if (validSplits) {
    const summary = formatSplitSessionsSummary(validSplits);
    const windowLabel = `${startYmd} • Split: ${summary}`;

    if (todayStr < startYmd) {
      return {
        isActiveNow: false,
        status: "upcoming",
        windowLabel,
        reason: `QR scanner unlocks on ${startYmd} at ${formatHour12(validSplits[0].startHour)}.`,
      };
    }

    if (todayStr > endYmd) {
      return {
        isActiveNow: false,
        status: "expired",
        windowLabel,
        reason: `Your booking window ended on ${endYmd}. Please book a new slot to re-enable QR door access.`,
      };
    }

    for (const seg of validSplits) {
      // Strict half-open interval [start, end) in IST: gap minutes are ALWAYS denied
      const sMin = seg.startHour * 60;
      const eMin = seg.endHour * 60;
      if (totalMinutes >= sMin && totalMinutes < eMin) {
        return {
          isActiveNow: true,
          status: "active",
          windowLabel: `${startYmd} • ${formatHour12(seg.startHour)} – ${formatHour12(seg.endHour)}`,
          reason: `Active now (${formatHour12(seg.startHour)} – ${formatHour12(seg.endHour)} IST).`,
        };
      }
    }

    const nextSeg = validSplits.find((seg) => totalMinutes < seg.startHour * 60);
    if (nextSeg) {
      return {
        isActiveNow: false,
        status: "upcoming",
        windowLabel,
        reason: `Access denied outside approved split sessions. Next session starts at ${formatHour12(nextSeg.startHour)} IST (${formatHour12(nextSeg.startHour)} – ${formatHour12(nextSeg.endHour)}).`,
      };
    }

    return {
      isActiveNow: false,
      status: "expired",
      windowLabel,
      reason: `All of today's split sessions (${summary} IST) have ended.`,
    };
  }

  const hours = Number(booking.hours || 0);
  const startH = resolveStartHour(booking.startHour, booking.dailySlot);

  const slotHours = hours > 0 && hours < 24 ? hours : 2;
  const endH = startH !== null ? Math.min(23, startH + slotHours) : null;
  const windowLabel =
    startH !== null && endH !== null
      ? `${startYmd} • ${formatHour12(startH)} – ${formatHour12(endH)}`
      : startYmd === endYmd
        ? `${startYmd} (All Day)`
        : `${startYmd} to ${endYmd}`;

  if (todayStr < startYmd) {
    return {
      isActiveNow: false,
      status: "upcoming",
      windowLabel,
      reason: `QR scanner unlocks on ${startYmd}${startH !== null ? ` at ${formatHour12(startH)}` : ""}.`,
    };
  }

  if (todayStr > endYmd) {
    return {
      isActiveNow: false,
      status: "expired",
      windowLabel,
      reason: `Your booking window ended on ${endYmd}. Please book a new slot to re-enable QR door access.`,
    };
  }

  if (startH !== null && endH !== null && ((hours > 0 && hours < 24) || startYmd === endYmd)) {
    // Strict half-open interval [start, end) in Asia/Kolkata:
    // e.g. 10:00 AM – 08:00 PM allows 10:00 AM..07:59 PM and denies 09:59 AM & 08:00 PM.
    const startMin = startH * 60;
    const endMin = endH * 60;
    if (totalMinutes < startMin) {
      return {
        isActiveNow: false,
        status: "upcoming",
        windowLabel,
        reason: `Access denied before your approved start time (${formatHour12(startH)} – ${formatHour12(endH)} IST).`,
      };
    }
    if (totalMinutes >= endMin) {
      return {
        isActiveNow: false,
        status: "expired",
        windowLabel,
        reason: `Access denied: your approved slot (${formatHour12(startH)} – ${formatHour12(endH)} IST) has ended.`,
      };
    }
  }

  return {
    isActiveNow: true,
    status: "active",
    windowLabel,
    reason: `Active now (${windowLabel} IST). Scan the door QR to unlock entry.`,
  };
}

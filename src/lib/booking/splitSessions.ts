export const OPERATING_START_HOUR = 7; // 07:00 AM IST
export const OPERATING_END_HOUR = 23; // 11:00 PM IST
export const SPLIT_ELIGIBLE_MIN_HOURS = 5; // Bookings > 5 hours allow split sessions

export type BookingMode = "continuous" | "split";

export interface SplitSession {
  startHour: number;
  endHour: number;
  durationHours: number;
  label: string;
}

export interface SplitSessionInput {
  startHour: number;
  endHour: number;
}

export interface SplitValidationResult {
  valid: boolean;
  error?: string;
  sessions: SplitSession[];
  totalAllocatedHours: number;
  remainingHours: number;
  summaryLabel: string;
}

export function formatHour12Short(h24: number): string {
  const h = ((Math.floor(h24) % 24) + 24) % 24;
  if (h24 === 24) return "12:00 AM";
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:00 ${period}`;
}

export function formatSessionLabel(startHour: number, endHour: number): string {
  const duration = Math.max(0, endHour - startHour);
  return `${formatHour12Short(startHour)} – ${formatHour12Short(endHour)} (${duration} ${duration === 1 ? "hr" : "hrs"})`;
}

export function formatSplitSessionsSummary(sessions: SplitSession[]): string {
  if (!Array.isArray(sessions) || sessions.length === 0) return "";
  return sessions.map((s) => formatSessionLabel(s.startHour, s.endHour)).join(" + ");
}

export function getDefaultSplitSessions(totalHours: number): SplitSessionInput[] {
  if (totalHours === 10) {
    return [
      { startHour: 9, endHour: 12 }, // 3 hrs
      { startHour: 16, endHour: 23 }, // 7 hrs
    ];
  }
  if (totalHours === 8) {
    return [
      { startHour: 8, endHour: 11 }, // 3 hrs
      { startHour: 17, endHour: 22 }, // 5 hrs
    ];
  }
  if (totalHours === 6) {
    return [
      { startHour: 9, endHour: 11 }, // 2 hrs
      { startHour: 15, endHour: 19 }, // 4 hrs
    ];
  }
  if (totalHours === 15) {
    return [
      { startHour: 7, endHour: 12 }, // 5 hrs
      { startHour: 13, endHour: 23 }, // 10 hrs
    ];
  }
  const firstDur = Math.max(1, Math.floor(totalHours / 3));
  const secondDur = totalHours - firstDur;
  const firstStart = 9;
  const firstEnd = firstStart + firstDur;
  const secondStart = Math.min(OPERATING_END_HOUR - secondDur, firstEnd + 1);
  const secondEnd = secondStart + secondDur;
  if (secondStart >= firstEnd && secondEnd <= OPERATING_END_HOUR) {
    return [
      { startHour: firstStart, endHour: firstEnd },
      { startHour: secondStart, endHour: secondEnd },
    ];
  }
  return [{ startHour: OPERATING_START_HOUR, endHour: Math.min(OPERATING_END_HOUR, OPERATING_START_HOUR + totalHours) }];
}

/**
 * Validates split sessions against operating hours, overlaps, exact total duration,
 * and (when booking for today) past start hours.
 */
export function validateSplitSessions(params: {
  sessions: SplitSessionInput[];
  expectedTotalHours: number;
  isToday?: boolean;
  currentHour?: number;
}): SplitValidationResult {
  const { sessions, expectedTotalHours, isToday = false, currentHour = -1 } = params;

  if (!Number.isFinite(expectedTotalHours) || expectedTotalHours <= SPLIT_ELIGIBLE_MIN_HOURS) {
    return {
      valid: false,
      error: `Split booking is only available for bookings exceeding ${SPLIT_ELIGIBLE_MIN_HOURS} hours.`,
      sessions: [],
      totalAllocatedHours: 0,
      remainingHours: expectedTotalHours || 0,
      summaryLabel: "",
    };
  }

  if (!Array.isArray(sessions) || sessions.length < 1) {
    return {
      valid: false,
      error: "Please add at least one study session.",
      sessions: [],
      totalAllocatedHours: 0,
      remainingHours: expectedTotalHours,
      summaryLabel: "",
    };
  }

  const normalized: SplitSession[] = [];
  for (let i = 0; i < sessions.length; i++) {
    const raw = sessions[i];
    const startHour = Number(raw?.startHour);
    const endHour = Number(raw?.endHour);

    if (!Number.isInteger(startHour) || !Number.isInteger(endHour)) {
      return {
        valid: false,
        error: `Session ${i + 1}: start and end times must be whole hours.`,
        sessions: normalized,
        totalAllocatedHours: normalized.reduce((s, x) => s + x.durationHours, 0),
        remainingHours: expectedTotalHours - normalized.reduce((s, x) => s + x.durationHours, 0),
        summaryLabel: "",
      };
    }

    if (startHour < OPERATING_START_HOUR || endHour > OPERATING_END_HOUR) {
      return {
        valid: false,
        error: `Session ${i + 1} (${formatHour12Short(startHour)} – ${formatHour12Short(endHour)}) is outside operating hours (${formatHour12Short(OPERATING_START_HOUR)} – ${formatHour12Short(OPERATING_END_HOUR)}).`,
        sessions: normalized,
        totalAllocatedHours: normalized.reduce((s, x) => s + x.durationHours, 0),
        remainingHours: expectedTotalHours - normalized.reduce((s, x) => s + x.durationHours, 0),
        summaryLabel: "",
      };
    }

    if (endHour <= startHour) {
      return {
        valid: false,
        error: `Session ${i + 1}: end time must be after start time.`,
        sessions: normalized,
        totalAllocatedHours: normalized.reduce((s, x) => s + x.durationHours, 0),
        remainingHours: expectedTotalHours - normalized.reduce((s, x) => s + x.durationHours, 0),
        summaryLabel: "",
      };
    }

    if (isToday && currentHour >= 0 && startHour < currentHour) {
      return {
        valid: false,
        error: `Session ${i + 1} starts at ${formatHour12Short(startHour)}, which has already passed today.`,
        sessions: normalized,
        totalAllocatedHours: normalized.reduce((s, x) => s + x.durationHours, 0),
        remainingHours: expectedTotalHours - normalized.reduce((s, x) => s + x.durationHours, 0),
        summaryLabel: "",
      };
    }

    const durationHours = endHour - startHour;
    normalized.push({
      startHour,
      endHour,
      durationHours,
      label: formatSessionLabel(startHour, endHour),
    });
  }

  // Sort chronologically to detect overlaps clearly
  const sorted = [...normalized].sort((a, b) => a.startHour - b.startHour || a.endHour - b.endHour);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.startHour < prev.endHour) {
      return {
        valid: false,
        error: `Sessions overlap: ${formatSessionLabel(prev.startHour, prev.endHour)} overlaps with ${formatSessionLabel(curr.startHour, curr.endHour)}.`,
        sessions: sorted,
        totalAllocatedHours: sorted.reduce((s, x) => s + x.durationHours, 0),
        remainingHours: expectedTotalHours - sorted.reduce((s, x) => s + x.durationHours, 0),
        summaryLabel: "",
      };
    }
  }

  const totalAllocatedHours = sorted.reduce((sum, s) => sum + s.durationHours, 0);
  const remainingHours = expectedTotalHours - totalAllocatedHours;

  if (totalAllocatedHours !== expectedTotalHours) {
    return {
      valid: false,
      error:
        totalAllocatedHours < expectedTotalHours
          ? `Total allocated is ${totalAllocatedHours}/${expectedTotalHours} hours. Please allocate ${remainingHours} more hour(s).`
          : `Total allocated is ${totalAllocatedHours}/${expectedTotalHours} hours. Please remove ${Math.abs(remainingHours)} hour(s).`,
      sessions: sorted,
      totalAllocatedHours,
      remainingHours,
      summaryLabel: formatSplitSessionsSummary(sorted),
    };
  }

  return {
    valid: true,
    sessions: sorted,
    totalAllocatedHours,
    remainingHours: 0,
    summaryLabel: formatSplitSessionsSummary(sorted),
  };
}

/**
 * Checks if two sets of daily hour intervals overlap.
 * Adjacent intervals (e.g. 09-12 and 12-15) do NOT overlap.
 */
export function doHourIntervalSetsOverlap(
  a: Array<{ startHour: number; endHour: number }>,
  b: Array<{ startHour: number; endHour: number }>
): boolean {
  for (const ia of a) {
    for (const ib of b) {
      if (ia.startHour < ib.endHour && ib.startHour < ia.endHour) {
        return true;
      }
    }
  }
  return false;
}

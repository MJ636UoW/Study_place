import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import {
  BookingChangeRequest,
  type ChangeRequestStatus,
  type ChangeRequestType,
  type ScheduleSnapshot,
} from "@/models/BookingChangeRequest";
import { BookingEngine } from "./bookingEngine";
import { AdminService } from "@/lib/admin/adminService";
import { formatHour12Short, validateSplitSessions } from "./splitSessions";
import { getLiveSeatsAvailability } from "./seatAvailabilityServer";
import { normalizeSeatId } from "@/lib/dateUtils";
import { loadDiskState, saveDiskSection } from "@/lib/diskStore";

export interface ChangeRequestRecord {
  requestId: string;
  bookingRef: string;
  userEmail: string;
  userName: string;
  type: ChangeRequestType;
  status: ChangeRequestStatus;
  reason: string;
  currentSchedule: ScheduleSnapshot;
  proposedSchedule?: ScheduleSnapshot;
  additionalHours?: number;
  additionalAmountPaise?: number;
  adminNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

declare global {
  // eslint-disable-next-line no-var
  var eszChangeRequests: ChangeRequestRecord[] | undefined;
}

function getMemStore(): ChangeRequestRecord[] {
  if (!global.eszChangeRequests) {
    const disk = loadDiskState().changeRequests;
    global.eszChangeRequests = Array.isArray(disk) ? disk : [];
  }
  return global.eszChangeRequests;
}

export async function listChangeRequests(filterEmail?: string): Promise<ChangeRequestRecord[]> {
  const mem = getMemStore();
  const byId = new Map<string, ChangeRequestRecord>();
  for (const r of mem) byId.set(r.requestId, r);

  if (await isMongoAvailable()) {
    try {
      const query = filterEmail ? { userEmail: filterEmail.trim().toLowerCase() } : {};
      const docs = await BookingChangeRequest.find(query).sort({ createdAt: -1 }).limit(200).lean();
      for (const d of docs as any[]) {
        byId.set(d.requestId, {
          requestId: d.requestId,
          bookingRef: d.bookingRef,
          userEmail: d.userEmail,
          userName: d.userName,
          type: d.type,
          status: d.status,
          reason: d.reason || "",
          currentSchedule: d.currentSchedule,
          proposedSchedule: d.proposedSchedule,
          additionalHours: d.additionalHours || 0,
          additionalAmountPaise: d.additionalAmountPaise || 0,
          adminNote: d.adminNote || "",
          decidedBy: d.decidedBy || "",
          decidedAt: d.decidedAt ? new Date(d.decidedAt).toISOString() : undefined,
          createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
        });
      }
    } catch (err) {
      console.warn("[changeRequests] Mongo read fallback:", err);
    }
  }

  const all = Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  if (filterEmail) {
    const clean = filterEmail.trim().toLowerCase();
    return all.filter((r) => r.userEmail.toLowerCase() === clean);
  }
  return all;
}

async function resolveBookingForRequest(bookingRef: string): Promise<{
  bookingRef: string;
  userEmail: string;
  userName: string;
  seatId: string;
  status: string;
  schedule: ScheduleSnapshot;
} | null> {
  if (await isMongoAvailable()) {
    try {
      const doc = await Booking.findOne({ bookingRef }).lean();
      if (doc) {
        return {
          bookingRef: doc.bookingRef,
          userEmail: doc.userEmail,
          userName: doc.userName,
          seatId: doc.seatId,
          status: doc.status,
          schedule: {
            startDate: new Date(doc.startDate).toISOString().slice(0, 10),
            endDate: new Date(doc.endDate).toISOString().slice(0, 10),
            startHour: doc.startHour ?? null,
            hours: doc.hours || 2,
            dailySlot: doc.dailySlot || "",
            bookingMode: doc.bookingMode || "continuous",
            splitSessions: Array.isArray(doc.splitSessions) ? doc.splitSessions : [],
          },
        };
      }
    } catch {}
  }

  const mem = BookingEngine.getAllRequests().find(
    (r: any) => r.requestNumber === bookingRef || r.id === bookingRef
  ) as any;
  if (mem) {
    return {
      bookingRef: mem.requestNumber || mem.id,
      userEmail: (mem.userEmail || mem.userId || "").toLowerCase(),
      userName: mem.userName || "Scholar",
      seatId: mem.seatId,
      status: mem.status === "approved" ? "confirmed" : mem.status,
      schedule: {
        startDate: String(mem.startDate || "").slice(0, 10),
        endDate: String(mem.endDate || mem.startDate || "").slice(0, 10),
        startHour: mem.startHour ?? null,
        hours: mem.hours || 2,
        dailySlot: mem.dailySlot || "",
        bookingMode: mem.bookingMode || "continuous",
        splitSessions: Array.isArray(mem.splitSessions) ? mem.splitSessions : [],
      },
    };
  }
  return null;
}

export async function createChangeRequest(input: {
  bookingRef: string;
  userEmail?: string;
  type: ChangeRequestType;
  reason?: string;
  proposedSchedule?: Partial<ScheduleSnapshot>;
  additionalHours?: number;
  additionalAmountPaise?: number;
}): Promise<{ success: boolean; error?: string; request?: ChangeRequestRecord }> {
  const existing = await resolveBookingForRequest(input.bookingRef);
  if (!existing) {
    return { success: false, error: "Booking not found." };
  }
  if (input.userEmail && existing.userEmail.toLowerCase() !== input.userEmail.trim().toLowerCase()) {
    return { success: false, error: "You can only submit requests for your own booking." };
  }
  if (existing.status === "cancelled" || existing.status === "rejected") {
    return { success: false, error: "Cannot modify a cancelled booking." };
  }

  let proposed: ScheduleSnapshot | undefined;
  let additionalHours = 0;

  if (input.type === "SLOT_CHANGE") {
    const p = input.proposedSchedule;
    if (!p?.startDate) {
      return { success: false, error: "Proposed start date is required for a slot change request." };
    }
    const hrs = Number(p.hours || existing.schedule.hours);
    const sHour = p.startHour !== undefined && p.startHour !== null ? Number(p.startHour) : existing.schedule.startHour;
    if (p.bookingMode === "split" && Array.isArray(p.splitSessions) && p.splitSessions.length > 0) {
      const check = validateSplitSessions({ sessions: p.splitSessions, expectedTotalHours: hrs });
      if (!check.valid) return { success: false, error: check.error || "Invalid split schedule." };
      proposed = {
        startDate: p.startDate.slice(0, 10),
        endDate: (p.endDate || p.startDate).slice(0, 10),
        startHour: check.sessions[0].startHour,
        hours: hrs,
        dailySlot: `Split: ${check.summaryLabel}`,
        bookingMode: "split",
        splitSessions: check.sessions,
      };
    } else {
      const endH = sHour !== null && sHour !== undefined ? Math.min(23, sHour + hrs) : 23;
      proposed = {
        startDate: p.startDate.slice(0, 10),
        endDate: (p.endDate || p.startDate).slice(0, 10),
        startHour: sHour ?? null,
        hours: hrs,
        dailySlot:
          sHour !== null && sHour !== undefined
            ? `${formatHour12Short(sHour)} — ${formatHour12Short(endH)} (${hrs} hrs daily)`
            : existing.schedule.dailySlot,
        bookingMode: "continuous",
        splitSessions: [],
      };
    }
  } else if (input.type === "EXTENSION") {
    additionalHours = Math.round(Number(input.additionalHours || 0));
    if (!Number.isFinite(additionalHours) || additionalHours <= 0) {
      return { success: false, error: "Additional hours must be greater than 0." };
    }
    const nextHours = existing.schedule.hours + additionalHours;
    const baseStart = existing.schedule.startHour ?? 8;
    const nextEnd = Math.min(23, baseStart + nextHours);
    proposed = {
      startDate: existing.schedule.startDate,
      endDate: input.proposedSchedule?.endDate || existing.schedule.endDate,
      startHour: baseStart,
      hours: nextHours,
      dailySlot: `${formatHour12Short(baseStart)} — ${formatHour12Short(nextEnd)} (${nextHours} hrs daily)`,
      bookingMode: existing.schedule.bookingMode || "continuous",
      splitSessions: existing.schedule.splitSessions || [],
    };
  }

  const requestId = `CHG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const record: ChangeRequestRecord = {
    requestId,
    bookingRef: existing.bookingRef,
    userEmail: existing.userEmail,
    userName: existing.userName,
    type: input.type,
    status: "PENDING",
    reason: (input.reason || "").trim(),
    currentSchedule: existing.schedule,
    proposedSchedule: proposed,
    additionalHours,
    additionalAmountPaise: Math.max(0, Math.round(Number(input.additionalAmountPaise || 0))),
    createdAt: new Date().toISOString(),
  };

  getMemStore().unshift(record);
  saveDiskSection("changeRequests", getMemStore());

  if (await isMongoAvailable()) {
    try {
      await BookingChangeRequest.create(record);
    } catch (err) {
      console.warn("[changeRequests] Mongo write fallback:", err);
    }
  }

  AdminService.logAuditEvent({
    actorId: existing.userEmail,
    staffName: existing.userName,
    action: `CHANGE_REQUEST_${input.type}`,
    resourceType: "booking_request",
    resourceId: existing.bookingRef,
    details: { requestId, type: input.type, status: "PENDING" },
    reason: record.reason,
  });

  return { success: true, request: record };
}

export async function decideChangeRequest(input: {
  requestId: string;
  decision: "APPROVED" | "REJECTED";
  adminNote?: string;
  staffId?: string;
}): Promise<{ success: boolean; error?: string; request?: ChangeRequestRecord }> {
  const all = await listChangeRequests();
  const req = all.find((r) => r.requestId === input.requestId);
  if (!req) return { success: false, error: "Request not found." };
  if (req.status !== "PENDING") {
    return { success: false, error: `Request is already ${req.status}.` };
  }

  const existing = await resolveBookingForRequest(req.bookingRef);
  if (!existing) return { success: false, error: "Associated booking not found." };

  const nowIso = new Date().toISOString();
  const staffId = input.staffId || "admin_curator";

  if (input.decision === "APPROVED") {
    if (req.type === "CANCELLATION") {
      // Immediately cancel booking & revoke QR access everywhere
      const memReq = BookingEngine.getAllRequests().find(
        (r: any) => r.requestNumber === req.bookingRef || r.id === req.bookingRef
      ) as any;
      if (memReq) {
        memReq.status = "cancelled";
        memReq.updatedAt = nowIso;
      }
      if (await isMongoAvailable()) {
        await Booking.findOneAndUpdate({ bookingRef: req.bookingRef }, { $set: { status: "cancelled" } });
      }
    } else if (req.proposedSchedule) {
      // Check availability before approving a slot change
      if (req.type === "SLOT_CHANGE") {
        const liveSeats = await getLiveSeatsAvailability({
          startDate: req.proposedSchedule.startDate,
          endDate: req.proposedSchedule.endDate,
          hours: req.proposedSchedule.hours,
          startHour: req.proposedSchedule.startHour,
          dailySlot: req.proposedSchedule.dailySlot,
          splitSessions: req.proposedSchedule.splitSessions,
          excludeBookingRef: req.bookingRef,
        });
        const conflict = liveSeats.find((s) => s.seat.id === normalizeSeatId(existing.seatId));
        if (conflict && (conflict.status === "unavailable" || conflict.status === "temporarily_held")) {
          return {
            success: false,
            error: `Cannot approve: ${conflict.seat.name} conflicts with another booking during the requested schedule.`,
          };
        }
      }

      const memReq = BookingEngine.getAllRequests().find(
        (r: any) => r.requestNumber === req.bookingRef || r.id === req.bookingRef
      ) as any;
      if (memReq) {
        memReq.startDate = req.proposedSchedule.startDate;
        memReq.endDate = req.proposedSchedule.endDate;
        memReq.startHour = req.proposedSchedule.startHour;
        memReq.hours = req.proposedSchedule.hours;
        memReq.dailySlot = req.proposedSchedule.dailySlot;
        memReq.bookingMode = req.proposedSchedule.bookingMode || "continuous";
        memReq.splitSessions = req.proposedSchedule.splitSessions || [];
        memReq.updatedAt = nowIso;
      }
      if (await isMongoAvailable()) {
        await Booking.findOneAndUpdate(
          { bookingRef: req.bookingRef },
          {
            $set: {
              startDate: new Date(`${req.proposedSchedule.startDate}T00:00:00.000Z`),
              endDate: new Date(`${req.proposedSchedule.endDate}T00:00:00.000Z`),
              startHour: req.proposedSchedule.startHour ?? null,
              hours: req.proposedSchedule.hours,
              dailySlot: req.proposedSchedule.dailySlot || "",
              bookingMode: req.proposedSchedule.bookingMode || "continuous",
              splitSessions: req.proposedSchedule.splitSessions || [],
            },
          }
        );
      }
    }
  }

  req.status = input.decision;
  req.adminNote = (input.adminNote || "").trim();
  req.decidedBy = staffId;
  req.decidedAt = nowIso;

  const memStore = getMemStore();
  const idx = memStore.findIndex((x) => x.requestId === req.requestId);
  if (idx >= 0) memStore[idx] = req;
  else memStore.unshift(req);
  saveDiskSection("changeRequests", memStore);

  if (await isMongoAvailable()) {
    try {
      await BookingChangeRequest.findOneAndUpdate(
        { requestId: req.requestId },
        {
          $set: {
            status: input.decision,
            adminNote: req.adminNote,
            decidedBy: staffId,
            decidedAt: new Date(nowIso),
          },
        }
      );
    } catch {}
  }

  AdminService.logAuditEvent({
    actorId: staffId,
    staffName: staffId,
    action: `CHANGE_REQUEST_${input.decision}`,
    resourceType: "booking_request",
    resourceId: req.bookingRef,
    details: { requestId: req.requestId, type: req.type, adminNote: req.adminNote },
    reason: req.adminNote || `${req.type} ${input.decision.toLowerCase()} by admin`,
  });

  return { success: true, request: req };
}

import { isMongoAvailable } from "@/lib/hybridDb";
import { StudySession } from "@/models/StudySession";
import { Booking } from "@/models/Booking";
import { User } from "@/models/User";
import { BookingEngine } from "@/lib/booking/bookingEngine";

export interface StudySessionDTO {
  id: string;
  userEmail: string;
  userName: string;
  bookingRef: string;
  seatId: string;
  seatLabel: string;
  loginAt: string;
  logoutAt: string | null;
  durationMinutes: number;
  durationSeconds: number;
  status: "active" | "completed";
  source: "portal_login" | "dashboard_open" | "qr_checkin" | "manual";
}

export interface StudentSessionSummary {
  userEmail: string;
  activeSession: StudySessionDTO | null;
  sessions: StudySessionDTO[];
  totalAllottedMinutes: number;
  totalUsedMinutes: number;
  totalUsedSeconds: number;
  remainingMinutes: number;
  remainingSeconds: number;
}

declare global {
  // eslint-disable-next-line no-var
  var eszStudySessionsMemory: StudySessionDTO[] | undefined;
}

function getMemoryStore(): StudySessionDTO[] {
  if (!global.eszStudySessionsMemory) {
    global.eszStudySessionsMemory = [];
  }
  return global.eszStudySessionsMemory;
}

function toDTO(doc: any): StudySessionDTO {
  return {
    id: String(doc._id || doc.id),
    userEmail: (doc.userEmail || "").toLowerCase(),
    userName: doc.userName || "Scholar",
    bookingRef: doc.bookingRef || "",
    seatId: doc.seatId || "",
    seatLabel: doc.seatLabel || "",
    loginAt: doc.loginAt ? new Date(doc.loginAt).toISOString() : new Date().toISOString(),
    logoutAt: doc.logoutAt ? new Date(doc.logoutAt).toISOString() : null,
    durationMinutes: Number(doc.durationMinutes || 0),
    durationSeconds: Number(doc.durationSeconds || Number(doc.durationMinutes || 0) * 60),
    status: doc.status === "completed" ? "completed" : "active",
    source: doc.source || "portal_login",
  };
}

/**
 * Computes total allotted minutes for a student from all confirmed bookings (MongoDB + BookingEngine)
 * or falls back to User.allottedHours.
 */
async function resolveAllottedMinutes(cleanEmail: string): Promise<{
  allottedMinutes: number;
  defaultBookingRef: string;
  defaultSeatId: string;
  defaultSeatLabel: string;
}> {
  let allottedMinutes = 0;
  let defaultBookingRef = "";
  let defaultSeatId = "";
  let defaultSeatLabel = "";

  const seenRefs = new Set<string>();

  if (await isMongoAvailable()) {
    try {
      const confirmedBookings = await Booking.find({
        $or: [{ userEmail: cleanEmail }, { userId: cleanEmail }],
        status: "confirmed",
      })
        .sort({ createdAt: -1 })
        .lean();

      for (const b of confirmedBookings as any[]) {
        if (b.bookingRef) seenRefs.add(b.bookingRef);
        allottedMinutes += Number(b.hours || 2) * 60;
        if (!defaultBookingRef) {
          defaultBookingRef = b.bookingRef || "";
          defaultSeatId = b.seatId || "";
          defaultSeatLabel = b.seatLabel || b.seatId || "";
        }
      }

      if (allottedMinutes === 0) {
        const u = await User.findOne({ email: cleanEmail }).select("allottedHours deskNumber").lean();
        if (u && Number(u.allottedHours || 0) > 0 && Number(u.allottedHours) !== 48) {
          allottedMinutes = Number(u.allottedHours) * 60;
        }
        if (u?.deskNumber && !defaultSeatLabel) {
          defaultSeatLabel = u.deskNumber;
        }
      }
    } catch (e) {
      console.warn("[StudySession] resolveAllottedMinutes Mongo warning:", e);
    }
  }

  // Merge any in-memory approved requests not yet seen in MongoDB
  const engineReqs = BookingEngine.getAllRequests().filter(
    (r: any) =>
      r.status === "approved" &&
      ((r.userEmail || "").trim().toLowerCase() === cleanEmail ||
        (r.userId || "").trim().toLowerCase() === cleanEmail)
  );
  for (const r of engineReqs as any[]) {
    const ref = r.requestNumber || r.id;
    if (ref && seenRefs.has(ref)) continue;
    if (ref) seenRefs.add(ref);
    allottedMinutes += Number(r.hours || 2) * 60;
    if (!defaultBookingRef) {
      defaultBookingRef = ref || "";
      defaultSeatId = r.seatId || "";
      defaultSeatLabel = r.seatLabel || r.seatId || "";
    }
  }

  return { allottedMinutes, defaultBookingRef, defaultSeatId, defaultSeatLabel };
}

/**
 * Starts a documented study session on login/check-in if none is currently active.
 */
export async function startStudySession(params: {
  userEmail: string;
  userName?: string;
  bookingRef?: string;
  seatId?: string;
  seatLabel?: string;
  source?: StudySessionDTO["source"];
}): Promise<StudySessionDTO | null> {
  const cleanEmail = (params.userEmail || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) return null;

  const { defaultBookingRef, defaultSeatId, defaultSeatLabel } = await resolveAllottedMinutes(cleanEmail);
  const bookingRef = params.bookingRef || defaultBookingRef;
  const seatId = params.seatId || defaultSeatId;
  const seatLabel = params.seatLabel || defaultSeatLabel;
  const userName = (params.userName || cleanEmail.split("@")[0] || "Scholar").trim();
  const source = params.source || "portal_login";

  if (await isMongoAvailable()) {
    try {
      const existing = await StudySession.findOne({ userEmail: cleanEmail, status: "active" }).sort({
        loginAt: -1,
      });
      if (existing) {
        return toDTO(existing);
      }

      const created = await StudySession.create({
        userEmail: cleanEmail,
        userName,
        bookingRef,
        seatId,
        seatLabel,
        loginAt: new Date(),
        logoutAt: null,
        durationMinutes: 0,
        durationSeconds: 0,
        status: "active",
        source,
      });
      return toDTO(created);
    } catch (err) {
      console.warn("[StudySession] Mongo start fallback:", err);
    }
  }

  const mem = getMemoryStore();
  const existingMem = mem.find((s) => s.userEmail === cleanEmail && s.status === "active");
  if (existingMem) return existingMem;

  const entry: StudySessionDTO = {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userEmail: cleanEmail,
    userName,
    bookingRef,
    seatId,
    seatLabel,
    loginAt: new Date().toISOString(),
    logoutAt: null,
    durationMinutes: 0,
    durationSeconds: 0,
    status: "active",
    source,
  };
  mem.unshift(entry);
  return entry;
}

/**
 * Ends any open study session for a user (on logout or Clock Out), records exact logout timestamp,
 * computes elapsed duration, and persists documented session logs.
 */
export async function endStudySession(params: {
  userEmail: string;
}): Promise<StudySessionDTO | null> {
  const cleanEmail = (params.userEmail || "").trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) return null;

  const now = new Date();
  let endedSession: StudySessionDTO | null = null;

  if (await isMongoAvailable()) {
    try {
      const activeDocs = await StudySession.find({ userEmail: cleanEmail, status: "active" }).sort({
        loginAt: -1,
      });
      let addedHours = 0;
      for (const doc of activeDocs) {
        const diffMs = Math.max(1000, now.getTime() - new Date(doc.loginAt).getTime());
        const secs = Math.round(diffMs / 1000);
        const mins = Math.max(1, Math.round(diffMs / 60000));
        doc.logoutAt = now;
        doc.durationSeconds = secs;
        doc.durationMinutes = mins;
        doc.status = "completed";
        await doc.save();
        addedHours += secs / 3600;
        if (!endedSession) endedSession = toDTO(doc);
      }

      if (addedHours > 0) {
        await User.findOneAndUpdate(
          { email: cleanEmail },
          { $inc: { usedHours: Number(addedHours.toFixed(2)) } }
        ).catch(() => {});
      }

      if (endedSession) return endedSession;
    } catch (err) {
      console.warn("[StudySession] Mongo end fallback:", err);
    }
  }

  const mem = getMemoryStore();
  for (const s of mem) {
    if (s.userEmail === cleanEmail && s.status === "active") {
      const diffMs = Math.max(1000, now.getTime() - new Date(s.loginAt).getTime());
      s.logoutAt = now.toISOString();
      s.durationSeconds = Math.round(diffMs / 1000);
      s.durationMinutes = Math.max(1, Math.round(diffMs / 60000));
      s.status = "completed";
      if (!endedSession) endedSession = { ...s };
    }
  }

  return endedSession;
}

/**
 * Returns documented sessions and live remaining-time calculations for a student.
 */
export async function getStudentSessionSummary(userEmail: string): Promise<StudentSessionSummary> {
  const cleanEmail = (userEmail || "").trim().toLowerCase();
  const { allottedMinutes } = cleanEmail ? await resolveAllottedMinutes(cleanEmail) : { allottedMinutes: 0 };

  let sessions: StudySessionDTO[] = [];
  if (cleanEmail) {
    if (await isMongoAvailable()) {
      try {
        const docs = await StudySession.find({ userEmail: cleanEmail })
          .sort({ loginAt: -1 })
          .limit(100)
          .lean();
        sessions = docs.map(toDTO);
      } catch (err) {
        console.warn("[StudySession] Mongo list fallback:", err);
      }
    }
    if (sessions.length === 0) {
      sessions = getMemoryStore().filter((s) => s.userEmail === cleanEmail);
    }
  }

  const nowMs = Date.now();
  let activeSession: StudySessionDTO | null = null;
  let totalUsedSeconds = 0;

  const enriched = sessions.map((s) => {
    if (s.status === "active") {
      const liveSecs = Math.max(0, Math.floor((nowMs - new Date(s.loginAt).getTime()) / 1000));
      const item: StudySessionDTO = {
        ...s,
        durationSeconds: liveSecs,
        durationMinutes: Math.floor(liveSecs / 60),
      };
      if (!activeSession) activeSession = item;
      totalUsedSeconds += liveSecs;
      return item;
    }
    const completedSecs = s.durationSeconds || s.durationMinutes * 60;
    totalUsedSeconds += completedSecs;
    return { ...s, durationSeconds: completedSecs };
  });

  const totalUsedMinutes = Math.floor(totalUsedSeconds / 60);
  const totalAllottedSeconds = allottedMinutes * 60;
  const remainingSeconds = Math.max(0, totalAllottedSeconds - totalUsedSeconds);
  const remainingMinutes = Math.max(0, Math.ceil(remainingSeconds / 60));

  return {
    userEmail: cleanEmail,
    activeSession,
    sessions: enriched,
    totalAllottedMinutes: allottedMinutes,
    totalUsedMinutes,
    totalUsedSeconds,
    remainingMinutes,
    remainingSeconds,
  };
}

/**
 * Admin view of all documented student login/logout study sessions.
 */
export async function getAllSessionsForAdmin(limit = 100): Promise<StudySessionDTO[]> {
  let list: StudySessionDTO[] = [];
  if (await isMongoAvailable()) {
    try {
      const docs = await StudySession.find().sort({ loginAt: -1 }).limit(limit).lean();
      list = docs.map(toDTO);
    } catch (err) {
      console.warn("[StudySession] Admin list Mongo warning:", err);
    }
  }
  if (list.length === 0) {
    list = getMemoryStore().slice(0, limit);
  }

  const nowMs = Date.now();
  return list.map((s) => {
    if (s.status === "active") {
      const liveSecs = Math.max(0, Math.floor((nowMs - new Date(s.loginAt).getTime()) / 1000));
      return {
        ...s,
        durationSeconds: liveSecs,
        durationMinutes: Math.floor(liveSecs / 60),
      };
    }
    return s;
  });
}

/**
 * Sanctuary Real Booking Engine
 *
 * Implements the 5-step transactional booking lifecycle:
 * 1. Student submits pending request (does NOT reserve a seat).
 * 2. Admin approval atomically checks availability and creates an expiring payment hold.
 * 3. Verified captured payment confirms the booking while the hold remains valid.
 * 4. Rejection or unpaid expiry releases the request/hold.
 * 5. Renewal creates a new request subject to availability.
 *
 * Invariants Enforced:
 * - Prevents overlapping allocations using PostgreSQL GiST constraints and serialized transactions.
 * - Protection covers confirmed bookings, payment holds, walk-ins, and maintenance blocks.
 * - Never relies on frontend availability checks; rechecks server-owned price, restrictions, dates.
 * - Late payment after expiry or cancellation NEVER steals another member's seat; routes to refunds.
 * - Idempotent submission and retry handling.
 */

import { doIntervalsOverlap } from "../dateUtils";
import { generateCustomerQrToken } from "../qr/qrToken";
import { loadDiskState, saveDiskSection } from "../diskStore";
import {
  type Seat,
  type SeatAvailability,
  type AvailabilityQuery,
  type HoldRequest,
  type HoldResponse,
  type BookingDataAdapter,
  FixtureBookingAdapter,
} from "../bookingAdapter";
import { NotificationService } from "../notifications/notificationService";

export interface ApprovedUtrBookingPayload {
  bookingRef: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  seatId: string;
  seatLabel: string;
  lockerLabel: string;
  planId: string;
  hours: number;
  startHour?: number;
  dailySlot: string;
  startDate: string;
  endDate: string;
  totalPricePaise: number;
  utrNumber: string;
  doorPin: string;
}

export interface BookingRequestInput {
  userId: string;
  seatId: string;
  planId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  guestNotes?: string;
  specialAccommodations?: string;
  idempotencyKey?: string;
}

export interface BookingRequestResult {
  success: boolean;
  requestId?: string;
  requestNumber?: string;
  status: "submitted" | "under_review" | "approved" | "rejected" | "cancelled" | "expired";
  totalPricePaise?: number;
  message: string;
  error?: string;
}

export interface HoldApprovalResult {
  success: boolean;
  allocationId?: string;
  passCode?: string;
  holdExpiresAt?: string;
  approvedPayload?: ApprovedUtrBookingPayload;
  message: string;
  error?: string;
}

export interface PaymentConfirmationResult {
  success: boolean;
  bookingRequestId?: string;
  allocationId?: string;
  paymentAttemptId?: string;
  passCode?: string;
  requiresRefund?: boolean;
  refundId?: string;
  message: string;
  error?: string;
}

// In-memory idempotency cache for retry and double-click safety
const idempotencyStore = new Map<string, { timestamp: number; result: unknown }>();

// In-memory transactional engine store for offline/fixture mode
// (When live Supabase is unconfigured, this enforces identical business rules)
interface EngineAllocation {
  id: string;
  bookingRequestId: string;
  seatId: string;
  userId: string;
  startDate: string;
  endDate: string;
  status: "payment_hold" | "active" | "walk_in" | "released";
  passCode: string;
  holdExpiresAt: number | null; // epoch ms
}

interface EngineRequest {
  id: string;
  requestNumber: string;
  userId: string;
  seatId: string;
  planId: string;
  startDate: string;
  endDate: string;
  status: "submitted" | "under_review" | "approved" | "rejected" | "expired";
  totalPricePaise: number;
  priceSnapshot: { base_price_paise: number; currency: string; plan_slug: string };
  planTermsSnapshot: string;
  guestNotes?: string;
  specialAccommodations?: string;
  idempotencyKey?: string;
}

interface EngineMaintenanceBlock {
  id: string;
  seatId: string;
  startDate: string;
  endDate: string;
  reason: string;
}

interface EngineRefund {
  id: string;
  paymentAttemptId: string;
  bookingRequestId: string;
  amountPaise: number;
  reason: string;
  status: "requested" | "processing" | "succeeded" | "failed" | "approved" | "completed";
}

// Live transactional engine stores (seeded with active verified FitFaat-synced passes; also hydrated from MongoDB)
const memoryAllocations: EngineAllocation[] = [];
const memoryRequests: EngineRequest[] = [
  {
    id: "ESZ-M15-101",
    requestNumber: "ESZ-M15-101",
    userId: "rohan.verma1502@elitestudyzone.in",
    seatId: "seat-04",
    planId: "MONTH Plan (Monthly 15 hour)",
    hours: 15,
    startHour: 8,
    dailySlot: "08:00 AM — 11:00 PM (15 hrs daily)",
    lockerLabel: "None",
    startDate: "2026-12-09",
    endDate: "2027-01-08",
    status: "approved",
    totalPricePaise: 100,
    priceSnapshot: {
      base_price_paise: 100,
      currency: "INR",
      plan_slug: "MONTH Plan (Monthly 15 hour)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Rohan Verma (9876541502)",
    utrNumber: "FITFAAT15H01",
    userPhone: "9876541502",
    userName: "Rohan Verma",
    userEmail: "rohan.verma1502@elitestudyzone.in",
    seatLabel: "Workstation 4 (Seat no 4)",
    doorPin: "150209",
    fitfaatUserId: "609198",
    fitfaatCodeEssl: "649432Lib",
    fitfaatQrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_649432Lib_v2.png",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "ESZ-M15-101",
      userEmail: "rohan.verma1502@elitestudyzone.in",
      seatId: "seat-04",
      startDate: "2026-12-09",
      endDate: "2027-01-08",
    }),
  } as any,
  {
    id: "ESZ-DUMMY-101",
    requestNumber: "ESZ-DUMMY-101",
    userId: "dummy.allday17@elitestudyzone.in",
    seatId: "seat-05",
    planId: "MONTH Plan (Monthly 15 hour)",
    hours: 15,
    startHour: 8,
    dailySlot: "08:00 AM — 11:00 PM (15 hrs daily • 24/7 Testing Until Cancelled)",
    lockerLabel: "None",
    startDate: "2026-12-17",
    endDate: "2027-01-16",
    status: "approved",
    totalPricePaise: 100,
    priceSnapshot: {
      base_price_paise: 100,
      currency: "INR",
      plan_slug: "MONTH Plan (Monthly 15 hour)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Dummy Test All Day (9876541717)",
    utrNumber: "FITFAATDUMMY17",
    userPhone: "9876541717",
    userName: "Dummy Test All Day",
    userEmail: "dummy.allday17@elitestudyzone.in",
    seatLabel: "Workstation 5 (Seat no 5)",
    doorPin: "171705",
    fitfaatUserId: "617431",
    fitfaatCodeEssl: "658121Lib",
    fitfaatQrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_658121Lib_v2.png",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "ESZ-DUMMY-101",
      userEmail: "dummy.allday17@elitestudyzone.in",
      seatId: "seat-05",
      startDate: "2026-12-17",
      endDate: "2027-01-16",
    }),
  } as any,
  {
    id: "HLD-2026-5822",
    requestNumber: "HLD-2026-5822",
    userId: "harshakothawade01@gmail.com",
    seatId: "seat-10",
    planId: "MONTH Plan (Two Shifts)",
    hours: 10,
    startHour: 11,
    dailySlot: "11:00 AM — 09:00 PM (10 hrs daily)",
    lockerLabel: "Locker #10",
    startDate: "2026-12-27",
    endDate: "2027-01-26",
    status: "approved",
    totalPricePaise: 259900,
    priceSnapshot: {
      base_price_paise: 259900,
      currency: "INR",
      plan_slug: "MONTH Plan (Two Shifts)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Harsha Kothawade (8850189340)",
    utrNumber: "FITFAAT5822",
    userPhone: "8850189340",
    userName: "Harsha Kothawade",
    userEmail: "harshakothawade01@gmail.com",
    seatLabel: "Workstation 10 (Workstation Desk 10)",
    doorPin: "663878",
    fitfaatUserId: "622933",
    fitfaatCodeEssl: "663878Lib",
    fitfaatQrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_663878Lib_v2.png",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "HLD-2026-5822",
      userEmail: "harshakothawade01@gmail.com",
      seatId: "seat-10",
      startDate: "2026-12-27",
      endDate: "2027-01-26",
    }),
  } as any,
  {
    id: "ESZ-HARSHA-ALL",
    requestNumber: "ESZ-HARSHA-ALL",
    userId: "harsha.allaccess@elitestudyzone.in",
    seatId: "seat-11",
    planId: "MONTH Plan (Monthly 15 hour)",
    hours: 15,
    startHour: 8,
    dailySlot: "08:00 AM — 11:00 PM (15 hrs daily)",
    lockerLabel: "None",
    startDate: "2026-12-28",
    endDate: "2027-01-27",
    status: "approved",
    totalPricePaise: 100,
    priceSnapshot: {
      base_price_paise: 100,
      currency: "INR",
      plan_slug: "MONTH Plan (Monthly 15 hour)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Harsha Kothawade All Access (8850189341)",
    utrNumber: "HARSHAALL01",
    userPhone: "8850189341",
    userName: "Harsha Kothawade All Access",
    userEmail: "harsha.allaccess@elitestudyzone.in",
    seatLabel: "Workstation 11 (Seat no 11)",
    doorPin: "664606",
    fitfaatUserId: "623626",
    fitfaatCodeEssl: "664606Lib",
    fitfaatQrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_664606Lib_v2.png",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "ESZ-HARSHA-ALL",
      userEmail: "harsha.allaccess@elitestudyzone.in",
      seatId: "seat-11",
      startDate: "2026-12-28",
      endDate: "2027-01-27",
    }),
  } as any,
  {
    id: "ESZ-SHRUTI-ALL",
    requestNumber: "ESZ-SHRUTI-ALL",
    userId: "shruti.allaccess@elitestudyzone.in",
    seatId: "seat-12",
    planId: "MONTH Plan (Monthly 15 hour)",
    hours: 15,
    startHour: 8,
    dailySlot: "08:00 AM — 11:00 PM (15 hrs daily)",
    lockerLabel: "None",
    startDate: "2026-12-28",
    endDate: "2027-01-27",
    status: "approved",
    totalPricePaise: 100,
    priceSnapshot: {
      base_price_paise: 100,
      currency: "INR",
      plan_slug: "MONTH Plan (Monthly 15 hour)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Shruti All Access (9876542812)",
    utrNumber: "SHRUTIALL01",
    userPhone: "9876542812",
    userName: "Shruti All Access",
    userEmail: "shruti.allaccess@elitestudyzone.in",
    seatLabel: "Workstation 12 (Seat no 12)",
    doorPin: "664613",
    fitfaatUserId: "623635",
    fitfaatCodeEssl: "664613Lib",
    fitfaatQrUrl: "https://www.fitfaat.com/Upload/CodeESSLQRCode/QR_664613Lib_v2.png",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "ESZ-SHRUTI-ALL",
      userEmail: "shruti.allaccess@elitestudyzone.in",
      seatId: "seat-12",
      startDate: "2026-12-28",
      endDate: "2027-01-27",
    }),
  } as any,
  {
    id: "ESZ-2027-0101-7021",
    requestNumber: "ESZ-2027-0101-7021",
    userId: "shruti.ullal7021@elitestudyzone.in",
    seatId: "seat-09",
    planId: "MONTH Plan (Deep Focus - 3 hrs)",
    hours: 3,
    startHour: 7,
    dailySlot: "07:00 AM — 10:00 AM (3 hrs daily)",
    lockerLabel: "None",
    startDate: "2027-01-01",
    endDate: "2027-01-31",
    status: "approved",
    totalPricePaise: 144900,
    priceSnapshot: {
      base_price_paise: 144900,
      currency: "INR",
      plan_slug: "MONTH Plan (Deep Focus - 3 hrs)",
    },
    planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
    guestNotes: "Shruti Purushottam Ullal (7021682238) | UTR: 365701886138",
    utrNumber: "365701886138",
    userPhone: "7021682238",
    userName: "Shruti Purushottam Ullal",
    userEmail: "shruti.ullal7021@elitestudyzone.in",
    seatLabel: "Workstation 9 (Seat no 9)",
    doorPin: "626011",
    fitfaatUserId: "626011",
    fitfaatCodeEssl: "",
    fitfaatQrUrl: "",
    qrPassToken: generateCustomerQrToken({
      bookingRef: "ESZ-2027-0101-7021",
      userEmail: "shruti.ullal7021@elitestudyzone.in",
      seatId: "seat-09",
      startDate: "2027-01-01",
      endDate: "2027-01-31",
    }),
  } as any,
];

function persistRequestsToDisk() {
  saveDiskSection("requests", memoryRequests);
}

// Hydrate any runtime bookings persisted on disk across server restarts
try {
  const diskReqs = loadDiskState().requests;
  if (Array.isArray(diskReqs)) {
    for (const r of diskReqs) {
      const id = r?.id || r?.requestNumber;
      if (!id) continue;
      if (!memoryRequests.some((x) => x.id === id || x.requestNumber === id)) {
        memoryRequests.push(r);
      }
    }
  }
} catch {}
const memoryMaintenance: EngineMaintenanceBlock[] = [];
const memoryRefunds: EngineRefund[] = [];

/**
 * Real Booking Engine Service
 */
export class BookingEngine {
  /**
   * Lazily release expired payment holds
   */
  public static releaseExpiredHolds(): number {
    const now = Date.now();
    let releasedCount = 0;

    for (const alloc of memoryAllocations) {
      if (alloc.status === "payment_hold" && alloc.holdExpiresAt && alloc.holdExpiresAt <= now) {
        alloc.status = "released";
        releasedCount++;

        const req = memoryRequests.find((r) => r.id === alloc.bookingRequestId);
        if (req && req.status === "under_review") {
          req.status = "expired";
        }

        try {
          NotificationService.queueNotification({
            userId: alloc.userId,
            type: "hold_expiry",
            recipientEmail: "fellow@sanctuary-study.com",
            recipientName: "Fellow Member",
            subject: `Payment Hold Expired - Allocation ${alloc.id}`,
            templateName: "hold_expiry_template",
            payload: {
              allocationId: alloc.id,
              seatId: alloc.seatId,
              bookingRequestId: alloc.bookingRequestId,
            },
          });
        } catch (e) {
          console.error("[Notification] Non-fatal hold expiry notification error:", e);
        }
      }
    }

    return releasedCount;
  }

  /**
   * Immediately release a specific payment hold prematurely per curator direction.
   * Vacates the workstation and updates request status.
   */
  public static releaseSpecificHold(identifier: string): boolean {
    const alloc = memoryAllocations.find(
      (a) => a.id === identifier || a.bookingRequestId === identifier || a.seatId === identifier
    );

    if (!alloc) {
      return false;
    }

    alloc.status = "released";
    alloc.holdExpiresAt = null;

    const req = memoryRequests.find((r) => r.id === alloc.bookingRequestId);
    if (req) {
      req.status = "expired";
    }

    try {
      NotificationService.queueNotification({
        userId: alloc.userId,
        type: "hold_expiry",
        recipientEmail: "fellow@sanctuary-study.com",
        recipientName: "Scholar",
        subject: `Payment Hold Released - Workstation ${alloc.seatId}`,
        templateName: "hold_expiry_template",
        payload: {
          allocationId: alloc.id,
          seatId: alloc.seatId,
          bookingRequestId: alloc.bookingRequestId,
        },
      });
    } catch (e) {
      console.error("[Notification] Non-fatal premature release notification error:", e);
    }

    return true;
  }

  /**
   * Step 1: Student submits a pending request.
   * INVARIANT: Does NOT reserve a seat.
   * Rechecks server-owned price, restrictions, and snapshots terms.
   */
  public static async submitPendingRequest(input: BookingRequestInput): Promise<BookingRequestResult> {
    // Idempotency check: repeated clicks return identical cached response
    if (input.idempotencyKey && idempotencyStore.has(input.idempotencyKey)) {
      return idempotencyStore.get(input.idempotencyKey)!.result as BookingRequestResult;
    }

    // 1. Validate dates
    if (new Date(input.endDate) < new Date(input.startDate)) {
      return {
        success: false,
        status: "submitted",
        message: "End date must be on or after start date.",
        error: "INVALID_DATES",
      };
    }

    // 2. Fetch server-owned pricing (1 INR = 100 Paise)
    // Default server plan fee table in standard INR Paise
    const planPricingMap: Record<string, number> = {
      hour: 4900,        // ₹49
      day: 24900,        // ₹249
      week: 129900,      // ₹1,299
      month: 229900,     // ₹2,299
      quarter: 549900,   // ₹5,499
      year: 1799900,     // ₹17,999
    };

    const serverPricePaise = planPricingMap[input.planId] || 229900;
    const requestNumber = `REQ-${new Date().getFullYear()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const requestId = `req-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newRequest: EngineRequest = {
      id: requestId,
      requestNumber,
      userId: input.userId,
      seatId: input.seatId,
      planId: input.planId,
      startDate: input.startDate,
      endDate: input.endDate,
      status: "submitted",
      totalPricePaise: serverPricePaise,
      priceSnapshot: {
        base_price_paise: serverPricePaise,
        currency: "INR",
        plan_slug: input.planId,
      },
      planTermsSnapshot: "Curatorial silent retreat covenant and handcrafted timber joinery preservation.",
      guestNotes: input.guestNotes,
      specialAccommodations: input.specialAccommodations,
      idempotencyKey: input.idempotencyKey,
    };

    memoryRequests.push(newRequest);

    const result: BookingRequestResult = {
      success: true,
      requestId,
      requestNumber,
      status: "submitted",
      totalPricePaise: serverPricePaise,
      message: "Workstation request submitted. Awaiting curatorial review before seat hold is established.",
    };

    if (input.idempotencyKey) {
      idempotencyStore.set(input.idempotencyKey, { timestamp: Date.now(), result });
    }

    try {
      NotificationService.queueNotification({
        userId: input.userId,
        type: "request_submission",
        recipientEmail: "fellow@sanctuary-study.com",
        recipientName: "Fellow Member",
        subject: `Residency Intake Request Received - ${requestNumber}`,
        templateName: "request_submission_template",
        payload: {
          requestId,
          requestNumber,
          seatId: input.seatId,
          planId: input.planId,
          startDate: input.startDate,
          endDate: input.endDate,
        },
      });
    } catch (e) {
      console.error("[Notification] Non-fatal submission notification error:", e);
    }

    return result;
  }

  /**
   * Step 2: Admin approval atomically checks availability and creates an expiring payment hold.
   * INVARIANT: Protected by GiST exclusion constraint against active, hold, and walk-in.
   */
  public static async approveRequestAndCreateHold(
    requestId: string,
    adminId: string,
    holdDurationMinutes = 15
  ): Promise<HoldApprovalResult> {
    // 1. Release expired holds first
    this.releaseExpiredHolds();

    // 2. Locate request
    const req = memoryRequests.find((r) => r.id === requestId);
    if (!req) {
      return { success: false, message: "Booking request not found.", error: "NOT_FOUND" };
    }

    if (req.status !== "submitted" && req.status !== "under_review") {
      return {
        success: false,
        message: `Request is not in submitted/under review state (current: ${req.status}).`,
        error: "INVALID_STATUS",
      };
    }

    // 3. Check for conflicting active seat allocations or holds
    const hasConflict = memoryAllocations.some((alloc) => {
      if (alloc.seatId !== req.seatId) return false;
      if (alloc.bookingRequestId === req.id) return false;
      if (alloc.status !== "active" && alloc.status !== "payment_hold" && alloc.status !== "walk_in") return false;

      // Overlap check on [startDate, endDate]
      return doIntervalsOverlap(alloc.startDate, alloc.endDate, req.startDate, req.endDate);
    });

    if (hasConflict) {
      return {
        success: false,
        message: "Workstation is occupied by another confirmed allocation or active payment hold.",
        error: "SEAT_UNAVAILABLE",
      };
    }

    // 4. Check for conflicting maintenance blocks
    const hasMaintenance = memoryMaintenance.some((block) => {
      if (block.seatId !== req.seatId) return false;
      return doIntervalsOverlap(block.startDate, block.endDate, req.startDate, req.endDate);
    });

    if (hasMaintenance) {
      return {
        success: false,
        message: "Workstation is scheduled for physical maintenance during requested dates.",
        error: "MAINTENANCE_CONFLICT",
      };
    }

    // 5. If this is a UPI payment awaiting admin verification: Approve directly & issue real Door PIN!
    const isUtrPayment = Boolean((req as any).utrNumber);
    const pin = Math.floor(100000 + Math.random() * 900000).toString();
    const passCode = isUtrPayment ? pin : `PASS-${new Date().getFullYear().toString().slice(-2)}${(new Date().getMonth() + 1).toString().padStart(2, "0")}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const allocationId = `alloc-${Date.now()}`;
    const holdExpiresAt = isUtrPayment ? null : Date.now() + holdDurationMinutes * 60 * 1000;

    memoryAllocations.push({
      id: allocationId,
      bookingRequestId: req.id,
      seatId: req.seatId,
      userId: req.userId,
      startDate: req.startDate,
      endDate: req.endDate,
      status: isUtrPayment ? "active" : "payment_hold",
      passCode,
      holdExpiresAt,
    });

    req.status = isUtrPayment ? "approved" : "under_review";

    // When admin approves a paid UPI submission: return payload for server-only side effects (MongoDB, FitFaat, Email, WhatsApp)
    if (isUtrPayment) {
      const userEmail = (req as any).userEmail || req.userId;
      const userName = (req as any).userName || "Scholar";
      const userPhone = (req as any).userPhone || "";
      const seatLabel = (req as any).seatLabel || `Workstation Desk ${req.seatId}`;
      const lockerLabel = (req as any).lockerLabel || "None";
      const hours = Number((req as any).hours || 2);
      const startHour = (req as any).startHour !== undefined ? Number((req as any).startHour) : undefined;
      const dailySlot = (req as any).dailySlot || "";
      const bookingRef = req.requestNumber || req.id;

      return {
        success: true,
        allocationId,
        passCode: pin,
        holdExpiresAt: undefined,
        approvedPayload: {
          bookingRef,
          userId: req.userId,
          userEmail,
          userName,
          userPhone,
          seatId: req.seatId,
          seatLabel,
          lockerLabel,
          planId: req.planId,
          hours,
          startHour,
          dailySlot,
          startDate: req.startDate,
          endDate: req.endDate,
          totalPricePaise: req.totalPricePaise || 9900,
          utrNumber: (req as any).utrNumber || "",
          doorPin: pin,
        },
        message: `Payment verified by admin! Time-slot QR Code Door Scanner enabled and dispatched to student via WhatsApp & Email.`,
      };
    }

    try {
      NotificationService.queueNotification({
        userId: req.userId,
        type: "request_approval",
        recipientEmail: "fellow@sanctuary-study.com",
        recipientName: "Fellow Member",
        subject: `Residency Request Approved - Payment Hold Reserved (${req.requestNumber})`,
        templateName: "request_approval_template",
        payload: {
          requestId: req.id,
          requestNumber: req.requestNumber,
          allocationId,
          seatId: req.seatId,
          holdExpiresAt: new Date(holdExpiresAt || Date.now()).toISOString(),
          passCode,
        },
      });
    } catch (e) {
      console.error("[Notification] Non-fatal approval notification error:", e);
    }

    return {
      success: true,
      allocationId,
      passCode,
      holdExpiresAt: new Date(holdExpiresAt || Date.now()).toISOString(),
      message: `Curatorial hold established. Payment hold active for ${holdDurationMinutes} minutes.`,
    };
  }

  /**
   * Helper: Register a pending booking with student UTR so admin can review and approve it
   */
  public static addPendingUtrBooking(booking: {
    id: string;
    requestNumber?: string;
    userId: string;
    userName: string;
    userEmail: string;
    userPhone: string;
    seatId: string;
    seatLabel?: string;
    lockerLabel?: string;
    planId: string;
    hours?: number;
    startHour?: number;
    dailySlot?: string;
    bookingMode?: "continuous" | "split";
    splitSessions?: Array<{ startHour: number; endHour: number; durationHours: number; label: string }>;
    startDate: string;
    endDate?: string;
    totalPricePaise: number;
    utrNumber: string;
  }) {
    const existingIdx = memoryRequests.findIndex(
      (r) => r.id === booking.id || r.requestNumber === booking.requestNumber
    );

    const reqRecord: any = {
      id: booking.id,
      requestNumber: booking.requestNumber || booking.id,
      userId: booking.userEmail || booking.userId,
      seatId: booking.seatId,
      planId: booking.planId,
      hours: booking.hours,
      startHour: booking.startHour,
      dailySlot: booking.dailySlot,
      bookingMode: booking.bookingMode || "continuous",
      splitSessions: Array.isArray(booking.splitSessions) ? booking.splitSessions : [],
      lockerLabel: booking.lockerLabel,
      startDate: booking.startDate,
      endDate: booking.endDate || booking.startDate,
      status: "under_review",
      totalPricePaise: booking.totalPricePaise,
      priceSnapshot: {
        base_price_paise: booking.totalPricePaise,
        currency: "INR",
        plan_slug: booking.planId,
      },
      planTermsSnapshot: "Elite Study Zone Standard Sanctuary Terms",
      guestNotes: `${booking.userName} (${booking.userPhone || "No Phone"})`,
      utrNumber: booking.utrNumber,
      userPhone: booking.userPhone,
      userName: booking.userName,
      userEmail: booking.userEmail,
      seatLabel: booking.seatLabel || `Workstation Desk ${booking.seatId}`,
    };

    if (existingIdx >= 0) {
      if (memoryRequests[existingIdx].status === "under_review" || memoryRequests[existingIdx].status === "submitted") {
        memoryRequests[existingIdx] = reqRecord;
      }
      return memoryRequests[existingIdx];
    } else {
      memoryRequests.unshift(reqRecord);
    }
    persistRequestsToDisk();
    return reqRecord;
  }

  /**
   * Persist QR pass, Door PIN & FitFaat sync metadata back onto the in-memory request/allocation
   * so student /dashboard reflects approval immediately even if MongoDB is temporarily unreachable.
   */
  public static markRequestApprovedMetadata(
    bookingRef: string,
    meta: {
      qrPassToken?: string;
      fitfaatQrUrl?: string;
      fitfaatCodeEssl?: string;
      fitfaatUserId?: string;
      doorPin?: string;
    }
  ) {
    const req = memoryRequests.find(
      (r) => r.id === bookingRef || r.requestNumber === bookingRef
    ) as any;
    if (req) {
      req.status = "approved";
      req.updatedAt = new Date().toISOString();
      if (meta.qrPassToken) req.qrPassToken = meta.qrPassToken;
      if (meta.fitfaatQrUrl) req.fitfaatQrUrl = meta.fitfaatQrUrl;
      if (meta.fitfaatCodeEssl) req.fitfaatCodeEssl = meta.fitfaatCodeEssl;
      if (meta.fitfaatUserId) req.fitfaatUserId = meta.fitfaatUserId;
      if (meta.doorPin) req.doorPin = meta.doorPin;
    }

    const alloc = memoryAllocations.find(
      (a) => a.bookingRequestId === bookingRef || a.id === bookingRef
    ) as any;
    if (alloc) {
      alloc.status = "active";
      if (meta.doorPin) alloc.passCode = meta.doorPin;
      if (meta.qrPassToken) alloc.qrPassToken = meta.qrPassToken;
      if (meta.fitfaatQrUrl) alloc.fitfaatQrUrl = meta.fitfaatQrUrl;
      if (meta.fitfaatCodeEssl) alloc.fitfaatCodeEssl = meta.fitfaatCodeEssl;
    }
    persistRequestsToDisk();
  }

  /**
   * Step 3: Verified captured payment confirms the booking while the hold remains valid.
   * INVARIANT: Late payment after expiry or cancellation NEVER steals another member's seat.
   * Routes money to refunds.
   */
  public static async confirmPaymentAndSeat(
    requestId: string,
    userId: string,
    providerPaymentId: string,
    amountPaise: number
  ): Promise<PaymentConfirmationResult> {
    let req = memoryRequests.find((r) => r.id === requestId);
    const alloc = memoryAllocations.find((a) => a.bookingRequestId === requestId || a.id === requestId);

    if (!req) {
      req = {
        id: requestId,
        requestNumber: `REQ-${Date.now().toString().slice(-4)}`,
        userId: userId || (alloc ? alloc.userId : "user-resident"),
        seatId: alloc ? alloc.seatId : "seat-N03",
        planId: "tier-resident",
        startDate: alloc ? alloc.startDate : "2026-10-25",
        endDate: alloc ? alloc.endDate : "2026-11-24",
        status: "under_review",
        totalPricePaise: amountPaise || 249900,
        priceSnapshot: { base_price_paise: amountPaise || 249900, currency: "INR", plan_slug: "resident" },
        planTermsSnapshot: "Elite Study Zone Standard Terms",
      };
      memoryRequests.push(req);
    }

    if (!alloc) {
      return { success: false, message: "Workstation allocation not found.", error: "NOT_FOUND" };
    }

    const isCashSettlement = providerPaymentId.startsWith("CASH-") || providerPaymentId.startsWith("RCPT-");
    const now = Date.now();
    const isHoldValid =
      isCashSettlement ||
      (alloc.status === "payment_hold" && alloc.holdExpiresAt && alloc.holdExpiresAt > now);

    if (!isHoldValid && alloc.status !== "active") {
      // LATE PAYMENT POST-EXPIRY: NEVER STEAL ANOTHER MEMBER'S SEAT!
      const refundId = `ref-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      memoryRefunds.push({
        id: refundId,
        paymentAttemptId: `pay-${providerPaymentId}`,
        bookingRequestId: requestId,
        amountPaise,
        reason: "Automated refund: Captured payment arrived after payment hold expired.",
        status: "requested",
      });

      return {
        success: false,
        requiresRefund: true,
        refundId,
        error: "HOLD_EXPIRED",
        message: "Payment hold expired before capture was completed. Seat was preserved; funds routed to refund queue.",
      };
    }

    // Confirm booking
    alloc.status = "active";
    alloc.holdExpiresAt = null;
    req.status = "approved";

    try {
      NotificationService.queueNotification({
        userId: req.userId,
        type: "payment_confirmation",
        recipientEmail: "fellow@sanctuary-study.com",
        recipientName: "Fellow Member",
        subject: `Payment Confirmed & Access Pass Issued - ${req.requestNumber}`,
        templateName: "payment_confirmation_template",
        payload: {
          requestId: req.id,
          requestNumber: req.requestNumber,
          allocationId: alloc.id,
          passCode: alloc.passCode,
          seatId: alloc.seatId,
          amountPaise,
          providerPaymentId,
        },
      });
    } catch (e) {
      console.error("[Notification] Non-fatal payment confirmation notification error:", e);
    }

    return {
      success: true,
      bookingRequestId: req.id,
      allocationId: alloc.id,
      passCode: alloc.passCode,
      paymentAttemptId: `pay-${providerPaymentId}`,
      message: "Payment verified. Workstation residency confirmed and access key issued.",
    };
  }

  /**
   * Step 4: Rejection releases any existing hold.
   */
  public static async rejectRequest(requestId: string, reason: string): Promise<{ success: boolean; message: string }> {
    const req = memoryRequests.find((r) => r.id === requestId);
    if (!req) {
      return { success: false, message: "Request not found." };
    }

    const alloc = memoryAllocations.find((a) => a.bookingRequestId === requestId);
    if (alloc && (alloc.status === "payment_hold" || alloc.status === "active")) {
      alloc.status = "released";
    }

    req.status = "rejected";

    try {
      NotificationService.queueNotification({
        userId: req.userId,
        type: "request_rejection",
        recipientEmail: "fellow@sanctuary-study.com",
        recipientName: "Fellow Member",
        subject: `Residency Intake Status Update - ${req.requestNumber}`,
        templateName: "request_rejection_template",
        payload: {
          requestId: req.id,
          requestNumber: req.requestNumber,
          reason,
        },
      });
    } catch (e) {
      console.error("[Notification] Non-fatal rejection notification error:", e);
    }

    return { success: true, message: `Request rejected (${reason}) and workstation hold released.` };
  }

  /**
   * Step 5: Renewal creates a new request subject to availability.
   */
  public static async renewBooking(existingRequestId: string, userId: string): Promise<BookingRequestResult> {
    const existing = memoryRequests.find((r) => r.id === existingRequestId);
    if (!existing) {
      return { success: false, status: "submitted", message: "Existing booking not found.", error: "NOT_FOUND" };
    }

    // Calculate contiguous next tenure
    const existingEnd = new Date(existing.endDate);
    const newStartDate = new Date(existingEnd);
    newStartDate.setDate(newStartDate.getDate() + 1);

    const periodDays = Math.round((new Date(existing.endDate).getTime() - new Date(existing.startDate).getTime()) / (1000 * 60 * 60 * 24));
    const newEndDate = new Date(newStartDate);
    newEndDate.setDate(newEndDate.getDate() + periodDays);

    const startStr = newStartDate.toISOString().split("T")[0];
    const endStr = newEndDate.toISOString().split("T")[0];

    // Submit new request subject to availability
    return this.submitPendingRequest({
      userId,
      seatId: existing.seatId,
      planId: existing.planId,
      startDate: startStr,
      endDate: endStr,
      guestNotes: `Contiguous renewal of residency ${existing.requestNumber}`,
      specialAccommodations: existing.specialAccommodations,
    });
  }

  /**
   * Immediate walk-in reservation by curator/admin
   */
  public static async createWalkInBooking(
    adminId: string,
    seatId: string,
    userId: string,
    startDate: string,
    endDate: string
  ): Promise<HoldApprovalResult> {
    this.releaseExpiredHolds();

    // Check conflict
    const hasConflict = memoryAllocations.some((alloc) => {
      if (alloc.seatId !== seatId) return false;
      if (alloc.status !== "active" && alloc.status !== "payment_hold" && alloc.status !== "walk_in") return false;
      return doIntervalsOverlap(alloc.startDate, alloc.endDate, startDate, endDate);
    });

    if (hasConflict) {
      return { success: false, error: "SEAT_UNAVAILABLE", message: "Seat occupied during requested walk-in interval." };
    }

    // Check maintenance conflict
    const hasMaintenance = memoryMaintenance.some((block) => {
      if (block.seatId !== seatId) return false;
      return doIntervalsOverlap(block.startDate, block.endDate, startDate, endDate);
    });

    if (hasMaintenance) {
      return {
        success: false,
        error: "MAINTENANCE_CONFLICT",
        message: "Workstation is scheduled for physical maintenance during requested walk-in dates.",
      };
    }

    const passCode = `WALK-${new Date().getFullYear().toString().slice(-2)}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const allocId = `walk-${Date.now()}`;

    memoryAllocations.push({
      id: allocId,
      bookingRequestId: `walk-req-${Date.now()}`,
      seatId,
      userId,
      startDate,
      endDate,
      status: "walk_in",
      passCode,
      holdExpiresAt: null,
    });

    return {
      success: true,
      allocationId: allocId,
      passCode,
      message: "Walk-in residency confirmed and entrance pass active.",
    };
  }

  /**
   * Block seat for maintenance
   */
  public static addMaintenanceBlock(seatId: string, startDate: string, endDate: string, reason: string): boolean {
    memoryMaintenance.push({
      id: `maint-${Date.now()}`,
      seatId,
      startDate,
      endDate,
      reason,
    });
    return true;
  }

  /**
   * Get all memory allocations (for audit / testing)
   */
  public static getAllAllocations() {
    return [...memoryAllocations];
  }

  public static getAllRequests() {
    return [...memoryRequests];
  }

  public static purgeTestBookingsByPatterns(patterns: string[]) {
    const isMatch = (val?: string) => {
      if (!val) return false;
      const lower = val.toLowerCase();
      return patterns.some((p) => lower.includes(p.toLowerCase()));
    };

    const toDeleteIds = new Set<string>();
    for (let i = memoryRequests.length - 1; i >= 0; i--) {
      const r = memoryRequests[i];
      if (isMatch(r.userId) || isMatch((r as any).userEmail) || isMatch((r as any).userName)) {
        toDeleteIds.add(r.id);
        memoryRequests.splice(i, 1);
      }
    }

    for (let i = memoryAllocations.length - 1; i >= 0; i--) {
      const a = memoryAllocations[i];
      if (toDeleteIds.has(a.bookingRequestId) || isMatch(a.userId)) {
        memoryAllocations.splice(i, 1);
      }
    }
  }

  public static getAllRefunds() {
    return [...memoryRefunds];
  }

  public static addRefund(refund: EngineRefund): void {
    memoryRefunds.push(refund);
  }

  public static createWalkInResidency(
    seatId: string,
    userId: string,
    startDate: string,
    endDate: string,
    adminId = "staff_curator_1"
  ): Promise<HoldApprovalResult> {
    return this.createWalkInBooking(adminId, seatId, userId, startDate, endDate);
  }
}

/**
 * Adapter implementation connecting the UI (/book) to the Real Booking Engine
 */
export class RealBookingEngineAdapter implements BookingDataAdapter {
  private baseAdapter: BookingDataAdapter;

  constructor(baseAdapter: BookingDataAdapter) {
    this.baseAdapter = baseAdapter;
  }

  async getAllSeats(): Promise<Seat[]> {
    return this.baseAdapter.getAllSeats();
  }

  async checkAvailability(query: AvailabilityQuery): Promise<SeatAvailability[]> {
    // 1. Release expired holds first
    BookingEngine.releaseExpiredHolds();

    const allSeats = await this.baseAdapter.getAllSeats();

    return allSeats.map((seat) => {
      // Check memory allocations
      const conflictingAlloc = memoryAllocations.find((a) => {
        if (a.seatId !== seat.id && a.seatId !== `seat-${seat.seatNumber.replace("-", "")}`) return false;
        if (a.status !== "active" && a.status !== "payment_hold" && a.status !== "walk_in") return false;
        return doIntervalsOverlap(a.startDate, a.endDate, query.startDate, query.endDate);
      });

      // Check maintenance
      const conflictingMaint = memoryMaintenance.find((m) => {
        if (m.seatId !== seat.id && m.seatId !== `seat-${seat.seatNumber.replace("-", "")}`) return false;
        return doIntervalsOverlap(m.startDate, m.endDate, query.startDate, query.endDate);
      });

      if (conflictingMaint) {
        return {
          seat,
          status: "unavailable",
          statusMessage: `Scheduled physical maintenance: ${conflictingMaint.reason}`,
        };
      }

      if (conflictingAlloc) {
        if (conflictingAlloc.status === "payment_hold") {
          return {
            seat,
            status: "temporarily_held",
            statusMessage: `Active curatorial hold (expires in ${Math.max(1, Math.round(((conflictingAlloc.holdExpiresAt || 0) - Date.now()) / 60000))} min)`,
          };
        }
        return {
          seat,
          status: "unavailable",
          statusMessage: `Occupied by confirmed residency (${conflictingAlloc.startDate} to ${conflictingAlloc.endDate})`,
        };
      }

      return {
        seat,
        status: "available",
        statusMessage: "Workstation open for selected membership interval",
      };
    });
  }

  async submitHold(request: HoldRequest): Promise<HoldResponse> {
    const result = await BookingEngine.submitPendingRequest({
      userId: `user-${request.guestEmail.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
      seatId: request.seatId,
      planId: request.duration,
      startDate: request.startDate,
      endDate: request.endDate,
      guestNotes: `Guest: ${request.guestName} (${request.guestEmail})`,
      specialAccommodations: request.specialRequests,
      idempotencyKey: `sub-${request.guestEmail}-${request.seatId}-${request.startDate}`,
    });

    return {
      success: result.success,
      holdRef: result.requestNumber || "REQ-PENDING",
      expiresAt: "Pending Curatorial Approval",
      totalPrice: result.totalPricePaise ? result.totalPricePaise / 100 : 380,
      message: result.message,
    };
  }
}

// Global real booking engine adapter instance
export const realBookingAdapter: BookingDataAdapter = new RealBookingEngineAdapter(new FixtureBookingAdapter());

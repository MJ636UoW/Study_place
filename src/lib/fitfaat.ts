/**
 * FitFaat & eSSL Biometric Integration Service
 * Connects Elite Study Zone bookings directly to FitFaat Partner Web APIs & eSSL Door Keypad
 * Based on official _Web Api Gym Fitfaat Postman Collection.
 */

export const FITFAAT_CONFIG = {
  baseUrl: process.env.FITFAAT_BASE_URL || "https://www.fitfaat.com",
  masterId: process.env.FITFAAT_MASTER_ID || "Ihs8s9ycjkbOJw1mWNQq6Q",
  bearerToken: process.env.FITFAAT_BEARER_TOKEN || "elite@22zone",
  deviceId: process.env.FITFAAT_DEVICE_ID || "SDE7261100184",
  gymId: 5619,
};

export interface FitFaatHourOption {
  GymMembershipHoursId: number;
  GymMembershipId: number;
  Name: string;
  Hours: number;
  Amount: number;
  OrderBy: number;
  Description?: string;
  IsActive?: boolean;
}

export interface FitFaatMembership {
  GymId: number;
  GymMembershipId: number;
  MembershipName: string;
  MembershipDays: number;
  MembershipAmount: number;
  ImageUrl?: string;
  GymMembershipHourVMList?: FitFaatHourOption[];
}

export interface FitFaatLockerOrSeat {
  GymId: number;
  GymLibraryLockerId?: number;
  GymLibrarySeatId?: number;
  Name: string;
  SpaicialTagName?: string | null;
  Amount: number;
  ImageUrl?: string;
  ShortDescription?: string | null;
  LongDescription?: string | null;
  OrderBy?: number;
  IsActive?: boolean;
}

export interface FitFaatLibraryCatalog {
  success: boolean;
  memberships: FitFaatMembership[];
  lockers: FitFaatLockerOrSeat[];
  seats: FitFaatLockerOrSeat[];
  fetchedAt: string;
  error?: string;
}

// 60-second in-memory catalog cache to keep booking UI snappy
let catalogCache: { data: FitFaatLibraryCatalog; expiresAt: number } | null = null;

async function fitfaatPost<T = any>(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  timeoutMs = 25000
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cleanParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      cleanParams[k] = String(v);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${FITFAAT_CONFIG.baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${FITFAAT_CONFIG.bearerToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(cleanParams).toString(),
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { rawText: text };
    }

    return {
      ok: res.ok,
      status: res.status,
      data: parsed as T,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "FitFaat request failed";
    return { ok: false, status: 0, data: null, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Convert YYYY-MM-DD -> dd/MM/yyyy (required by FitFaat Library APIs)
 */
export function toFitFaatDate(ymd?: string): string {
  const source = ymd && /^\d{4}-\d{2}-\d{2}/.test(ymd)
    ? ymd.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const [y, m, d] = source.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Convert 24h hour number (e.g. 14) or slot label -> hh:mm AM/PM (required by FitFaat)
 */
export function toFitFaatTime(startHour?: number | null, dailySlot?: string): string {
  if (dailySlot) {
    const match = dailySlot.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    if (match) return match[1].toUpperCase();
  }
  const h = typeof startHour === "number" && !Number.isNaN(startHour) ? startHour : 10;
  const suffix = h >= 12 ? "PM" : "AM";
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return `${String(h12).padStart(2, "0")}:00 ${suffix}`;
}

/**
 * Extract numeric desk number from strings like "seat-10", "Desk-04", "Workstation Desk 18"
 */
function extractDeskNumber(val?: string): number | null {
  if (!val) return null;
  const m = val.match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

/**
 * Fetch live Memberships, Hours, Seats, and Lockers from FitFaat Partner Backend
 */
export async function getFitFaatLibraryCatalog(forceRefresh = false): Promise<FitFaatLibraryCatalog> {
  if (!forceRefresh && catalogCache && Date.now() < catalogCache.expiresAt) {
    return catalogCache.data;
  }

  const [memRes, lockRes, seatRes] = await Promise.all([
    fitfaatPost<{ IsSuccess?: boolean; Data?: FitFaatMembership[] }>("/Api/Web/Get_GymLibraryMembershipList", {
      MasterId: FITFAAT_CONFIG.masterId,
    }),
    fitfaatPost<{ IsSuccess?: boolean; Data?: FitFaatLockerOrSeat[] }>("/Api/Web/Get_GymLibraryLockerList", {
      MasterId: FITFAAT_CONFIG.masterId,
    }),
    fitfaatPost<{ IsSuccess?: boolean; Data?: FitFaatLockerOrSeat[] }>("/Api/Web/Get_GymLibrarySeatList", {
      MasterId: FITFAAT_CONFIG.masterId,
    }),
  ]);

  const memberships = Array.isArray(memRes.data?.Data) ? memRes.data!.Data! : [];
  const lockers = Array.isArray(lockRes.data?.Data) ? lockRes.data!.Data! : [];
  const seats = Array.isArray(seatRes.data?.Data) ? seatRes.data!.Data! : [];

  const catalog: FitFaatLibraryCatalog = {
    success: memberships.length > 0 || lockers.length > 0 || seats.length > 0,
    memberships,
    lockers,
    seats,
    fetchedAt: new Date().toISOString(),
  };

  if (catalog.success) {
    catalogCache = { data: catalog, expiresAt: Date.now() + 60 * 1000 };
  }

  return catalog;
}

/**
 * Resolve website plan/shift/desk choices -> exact FitFaat IDs
 */
export async function resolveFitFaatIds(options: {
  planText?: string;
  hours?: number;
  seatId?: string;
  lockerId?: string;
}) {
  const catalog = await getFitFaatLibraryCatalog();
  const planLower = (options.planText || "hourly").toLowerCase();

  // 1. Resolve Membership
  let matchedMembership = catalog.memberships.find((m) => {
    const n = (m.MembershipName || "").toLowerCase();
    if (planLower.includes("month")) return n.includes("month");
    if (planLower.includes("weekend")) return n.includes("weekend");
    if (planLower.includes("week")) return n.includes("week") && !n.includes("weekend");
    return n.includes("hour") || n.includes("visit");
  });
  if (!matchedMembership) {
    matchedMembership = catalog.memberships[0];
  }

  // Fallback hardcoded IDs observed live if API temporarily unreachable
  let membershipId = matchedMembership?.GymMembershipId || 14396;
  if (!matchedMembership) {
    if (planLower.includes("month")) membershipId = 14394;
    else if (planLower.includes("weekend")) membershipId = 14397;
    else if (planLower.includes("week")) membershipId = 14395;
  }

  // 2. Resolve MembershipHour
  const targetHours = options.hours || extractDeskNumber(options.planText) || 2;
  const hourList = matchedMembership?.GymMembershipHourVMList || [];
  const matchedHour =
    hourList.find((h) => Number(h.Hours) === Number(targetHours)) ||
    hourList[0];

  const defaultHourIdByMembership = (): number => {
    if (membershipId === 14394) {
      if (targetHours >= 15) return 9; // Monthly 15 hour
      if (targetHours >= 10) return 10; // Monthly Quick focus 10 hr
      return 7; // Monthly Quick Focus 2 hr
    }
    if (membershipId === 14395) return 6; // Weekly Plan (2h=6)
    if (membershipId === 14397) return 8; // Weekend Plan (2h=8)
    if (targetHours >= 15) return 5;
    if (targetHours >= 10) return 4;
    if (targetHours >= 5) return 3;
    if (targetHours >= 3) return 2;
    return 1;
  };
  const membershipHoursId = matchedHour?.GymMembershipHoursId || defaultHourIdByMembership();

  // 3. Resolve Seat (from Get_GymLibrarySeatList — strictly match Name number first, since Seat 11 & 12 IDs are swapped in FitFaat!)
  const seatNum = extractDeskNumber(options.seatId);
  const matchedSeat = seatNum
    ? catalog.seats.find((s) => extractDeskNumber(s.Name) === seatNum) ||
      catalog.seats.find((s) => s.GymLibrarySeatId === seatNum)
    : undefined;

  // Only resolve a FitFaat Locker when student explicitly requested a Locker add-on
  const lockerNum = extractDeskNumber(options.lockerId);
  const matchedLocker = lockerNum
    ? catalog.lockers.find((l) => extractDeskNumber(l.Name) === lockerNum) ||
      catalog.lockers.find((l) => l.GymLibraryLockerId === lockerNum)
    : undefined;

  const fitfaatSeatId = matchedSeat?.GymLibrarySeatId ?? (seatNum || 1);
  const fitfaatLockerId = lockerNum ? (matchedLocker?.GymLibraryLockerId ?? lockerNum) : 0;

  return {
    catalogSuccess: catalog.success,
    membershipId,
    membershipName: matchedMembership?.MembershipName || options.planText || "Hourly / One Visit",
    membershipHoursId,
    membershipHourName: matchedHour?.Name || `${targetHours} Hours`,
    fitfaatSeatId,
    fitfaatLockerId,
  };
}

/**
 * Check real-time Library Slot availability on FitFaat
 */
export async function checkFitFaatSlotAvailability(params: {
  planText?: string;
  hours?: number;
  seatId?: string;
  lockerId?: string;
  startDate?: string;
  startHour?: number | null;
  dailySlot?: string;
}) {
  const resolved = await resolveFitFaatIds({
    planText: params.planText,
    hours: params.hours,
    seatId: params.seatId,
    lockerId: params.lockerId,
  });

  const fromDate = toFitFaatDate(params.startDate);
  const fromTime = toFitFaatTime(params.startHour, params.dailySlot);

  const res = await fitfaatPost("/Api/Web/User_Check_LibrarySlot_Availability", {
    MasterId: FITFAAT_CONFIG.masterId,
    GymMembershipId: resolved.membershipId,
    GymMembershipHoursId: resolved.membershipHoursId,
    FromDate: fromDate,
    FromTime: fromTime,
    GymLibrarySeatId: resolved.fitfaatSeatId,
    GymLibraryLockerId: resolved.fitfaatLockerId > 0 ? resolved.fitfaatLockerId : "",
  });

  return {
    ...resolved,
    fromDate,
    fromTime,
    apiSuccess: Boolean(res.data?.IsSuccess),
    isSeatAvailable: res.data?.Data?.IsSeatAvailable ?? Boolean(res.data?.IsSuccess),
    isLockerAvailable: res.data?.Data?.IsLockerAvailable ?? true,
    apiMessage: res.data?.Message || res.error || "Unknown response",
    raw: res.data,
  };
}

interface SyncStudentParams {
  name: string;
  mobile: string;
  email?: string;
  biometricPin?: string;
  qrPassToken?: string;
  planDuration?: string;
  hours?: number;
  seatId?: string;
  lockerId?: string;
  startDate?: string;
  startHour?: number | null;
  dailySlot?: string;
  amountRupees?: string | number;
  existingFitFaatUserId?: string;
}

export interface FitFaatSyncResult {
  success: boolean;
  syncStatus: "synced" | "partial" | "failed";
  message: string;
  fitfaatUserId?: string;
  fitfaatGymUserId?: string;
  codeEssl?: string;
  fitfaatQrCode?: string;
  fitfaatQrCodeUrl?: string;
  fitfaatMembershipId?: number;
  fitfaatMembershipHoursId?: number;
  fitfaatSeatId?: number;
  fitfaatLockerId?: number;
  raw?: Record<string, unknown>;
}

/**
 * Fetches active Library slot bookings & official FitFaat Door QR URLs (`Code_ESSL_QRCodeUrl`)
 * via /Api/Web/User_Get_LibrarySlot_List for a FitFaat UserId.
 */
export async function getFitFaatLibrarySlotList(fitfaatUserId: string) {
  return fitfaatPost<{
    IsSuccess?: boolean;
    Message?: string;
    Data?: Array<{
      GymUserLibraryMembershipId?: number;
      GymUserId?: number;
      Code_ESSL?: string;
      Code_ESSL_QRCodeUrl?: string;
      GymLibrarySeatId?: number;
      SeatName?: string;
      FromDate?: string;
      ToDate?: string;
      FromTime?: string;
      ToTime?: string;
      IsActive?: boolean;
      ActiveStatus?: string;
    }>;
  }>("/Api/Web/User_Get_LibrarySlot_List", {
    MasterId: FITFAAT_CONFIG.masterId,
    UserId: fitfaatUserId,
  });
}

/**
 * Official 3-Step FitFaat Library & eSSL Door QR Sync (Confirmed with FitFaat Dev):
 * 1. Register / locate user in FitFaat (User_Registration + OTP detail lookup if already taken)
 * 2. Purchase Library Slot (User_Purchase_LibrarySlot with IsPaymentFitfaatAccount="0") — also syncs eSSL biometric/QR inside FitFaat
 * 3. Fetch official eSSL Door QR Code URL & Code_ESSL from User_Get_LibrarySlot_List
 */
export async function syncStudentWithFitFaat(params: SyncStudentParams): Promise<FitFaatSyncResult> {
  const {
    name,
    mobile,
    email = "",
    biometricPin,
    qrPassToken,
    planDuration,
    hours,
    seatId,
    lockerId,
    startDate,
    startHour,
    dailySlot,
    amountRupees,
    existingFitFaatUserId,
  } = params;

  const cleanMobile = mobile.replace(/\D/g, "").slice(-10);
  if (!cleanMobile || cleanMobile.length !== 10) {
    return {
      success: false,
      syncStatus: "failed",
      message: "Valid 10-digit mobile number required for FitFaat & eSSL sync.",
    };
  }

  const rawTrace: Record<string, unknown> = {};

  try {
    // ------------------------------------------------------------------
    // STEP 1: Register Member / Prospect in FitFaat & get UserId
    // ------------------------------------------------------------------
    let fitfaatUserId = existingFitFaatUserId || "";

    const regRes = await fitfaatPost("/Api/Web/User_Registration", {
      MasterId: FITFAAT_CONFIG.masterId,
      Name: name || "Elite Scholar",
      Mobile: cleanMobile,
      Email: email,
      Gender: "Male",
      CountryId: "1",
      Image_base64String: "",
    });
    rawTrace.registration = regRes.data;

    const extractUserId = (payload: any): string => {
      if (!payload) return "";
      const d = payload.Data || payload.data || payload;
      if (d?.UserId) return String(d.UserId);
      if (d?.Id) return String(d.Id);
      if (payload.UserId) return String(payload.UserId);
      return "";
    };

    fitfaatUserId = fitfaatUserId || extractUserId(regRes.data);

    // Resolve existing UserId if User_Registration returned "Email/Mobile Already Taken" without UserId
    if (!fitfaatUserId) {
      const lookupRes = await fitfaatPost("/Api/Web/User_Send_OTP_Get_Detail", {
        MasterId: FITFAAT_CONFIG.masterId,
        CountryId: "1",
        Mobile: cleanMobile,
        ATokenId: "",
        ITokenId: "",
      });
      rawTrace.userLookup = lookupRes.data;
      fitfaatUserId = extractUserId(lookupRes.data);
    }

    const prospectRes = { data: { IsSuccess: Boolean(fitfaatUserId), Message: "" } };

    // ------------------------------------------------------------------
    // STEP 2: Resolve FitFaat Membership, Hour, Seat / Locker & Purchase Slot
    // (FitFaat automatically performs biometric / eSSL sync inside User_Purchase_LibrarySlot)
    // ------------------------------------------------------------------
    const resolved = await resolveFitFaatIds({
      planText: planDuration,
      hours,
      seatId,
      lockerId,
    });

    const fromDate = toFitFaatDate(startDate);
    const fromTime = toFitFaatTime(startHour, dailySlot);
    const totalAmount = amountRupees ? String(Math.round(Number(amountRupees))) : "99";

    const slotRes = await fitfaatPost("/Api/Web/User_Purchase_LibrarySlot", {
      MasterId: FITFAAT_CONFIG.masterId,
      UserId: fitfaatUserId || cleanMobile,
      GymMembershipId: resolved.membershipId,
      GymMembershipHoursId: resolved.membershipHoursId,
      GymLibrarySeatId: resolved.fitfaatSeatId,
      IsLocker: resolved.fitfaatLockerId > 0 ? "true" : "false",
      GymLibraryLockerId: resolved.fitfaatLockerId > 0 ? resolved.fitfaatLockerId : "",
      FromDate: fromDate,
      FromTime: fromTime,
      CouponCode: "",
      TotalAmount: totalAmount,
      Remark: `Elite Study Zone Web Booking | Seat ${seatId || "Desk"} | QR ${qrPassToken || ""}`,
      IsPaymentFitfaatAccount: "0",
    });
    rawTrace.purchaseSlot = slotRes.data;

    let gymUserMembershipId = "";
    let fitfaatGymUserId = "";
    let codeEssl = "";
    let fitfaatQrCodeUrl = "";

    const purchasedMembershipId =
      slotRes.data?.Data?.GymUserLibraryMembershipId ||
      slotRes.data?.Data?.GymUserMembershipId ||
      slotRes.data?.Data?.Id ||
      "";
    if (purchasedMembershipId) {
      gymUserMembershipId = String(purchasedMembershipId);
    }
    if (slotRes.data?.Data?.GymUserId) {
      fitfaatGymUserId = String(slotRes.data.Data.GymUserId);
    }
    if (slotRes.data?.Data?.Code_ESSL) {
      codeEssl = String(slotRes.data.Data.Code_ESSL).trim();
    }
    if (slotRes.data?.Data?.Code_ESSL_QRCodeUrl) {
      fitfaatQrCodeUrl = String(slotRes.data.Data.Code_ESSL_QRCodeUrl).trim();
    }

    // ------------------------------------------------------------------
    // STEP 3: Fetch official Code_ESSL_QRCodeUrl from User_Get_LibrarySlot_List
    // ------------------------------------------------------------------
    let qrListOk = false;
    if (fitfaatUserId) {
      const slotListRes = await getFitFaatLibrarySlotList(fitfaatUserId);
      rawTrace.librarySlotList = slotListRes.data;
      qrListOk = Boolean(slotListRes.data?.IsSuccess);
      const list = Array.isArray(slotListRes.data?.Data) ? slotListRes.data!.Data! : [];
      const matched =
        list.find(
          (item) =>
            (gymUserMembershipId && String(item.GymUserLibraryMembershipId) === gymUserMembershipId) ||
            (Number(item.GymLibrarySeatId) === Number(resolved.fitfaatSeatId) &&
              item.FromDate === fromDate &&
              (item.FromTime || "").toUpperCase() === fromTime.toUpperCase())
        ) || list[0];

      if (matched) {
        if (matched.GymUserId) fitfaatGymUserId = String(matched.GymUserId);
        if (matched.Code_ESSL) codeEssl = String(matched.Code_ESSL).trim();
        if (matched.Code_ESSL_QRCodeUrl) fitfaatQrCodeUrl = String(matched.Code_ESSL_QRCodeUrl).trim();
      }
    }

    const fitfaatQrString = codeEssl
      ? (codeEssl.startsWith("QR_") ? codeEssl : `QR_${codeEssl}`)
      : "";

    const regOk = Boolean(regRes.data?.IsSuccess);
    const prospectOk = Boolean(prospectRes.data?.IsSuccess);
    const slotOk = Boolean(slotRes.data?.IsSuccess);

    const statusMessages: string[] = [];
    if (regRes.data?.Message) statusMessages.push(`Reg(${regOk ? "OK" : "ERR"}): ${regRes.data.Message}`);
    if (prospectRes.data?.Message) statusMessages.push(`Prospect(${prospectOk ? "OK" : "ERR"}): ${prospectRes.data.Message}`);
    if (slotRes.data?.Message) statusMessages.push(`Slot(${slotOk ? "OK" : "ERR"}): ${slotRes.data.Message}`);
    if (fitfaatQrCodeUrl) statusMessages.push(`QR(${qrListOk ? "OK" : "ERR"}): ${fitfaatQrCodeUrl}`);

    const syncStatus: "synced" | "partial" | "failed" =
      slotOk && Boolean(fitfaatQrCodeUrl) ? "synced" : slotOk || regOk || prospectOk ? "partial" : "failed";

    return {
      success: syncStatus !== "failed",
      syncStatus,
      message:
        statusMessages.join(" | ") ||
        `Synced student to FitFaat & eSSL machine ${FITFAAT_CONFIG.deviceId}`,
      fitfaatUserId: fitfaatUserId || undefined,
      fitfaatGymUserId: fitfaatGymUserId || undefined,
      codeEssl: codeEssl || undefined,
      fitfaatQrCode: fitfaatQrString || undefined,
      fitfaatQrCodeUrl: fitfaatQrCodeUrl || undefined,
      fitfaatMembershipId: resolved.membershipId,
      fitfaatMembershipHoursId: resolved.membershipHoursId,
      fitfaatSeatId: resolved.fitfaatSeatId,
      fitfaatLockerId: resolved.fitfaatLockerId,
      raw: rawTrace,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "FitFaat sync failed";
    console.warn("[FitFaat] Sync error:", msg);
    return {
      success: false,
      syncStatus: "failed",
      message: msg,
      raw: rawTrace,
    };
  }
}

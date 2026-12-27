import React from "react";
import Link from "next/link";
import { CheckCircle2, Clock, XCircle, AlertTriangle, ShieldCheck, Calendar, Armchair } from "lucide-react";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { TEST_101_PASS, isTest101Active, matchesTest101Qr } from "@/lib/testPass101";
import {
  extractBookingRefFromQr,
  extractTokenFromQrOrUrl,
  verifyCustomerQrSignature,
} from "@/lib/qr/qrToken";
import { evaluateBookingTimeWindow } from "@/lib/dateUtils";
import { formatSessionLabel, type SplitSession } from "@/lib/booking/splitSessions";

export const dynamic = "force-dynamic";

interface VerifyPageProps {
  params: Promise<{ code: string }>;
}

export default async function VerifyBookingPage({ params }: VerifyPageProps) {
  const { code } = await params;
  const decodedRaw = extractTokenFromQrOrUrl(decodeURIComponent(code || ""));

  // Permanent 24/7 Dummy Test Pass check
  if (matchesTest101Qr(decodedRaw)) {
    const active = await isTest101Active();
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            {active ? (
              <CheckCircle2 className="w-10 h-10 text-emerald-600 shrink-0" />
            ) : (
              <XCircle className="w-10 h-10 text-rose-600 shrink-0" />
            )}
            <div>
              <span
                className={`text-[11px] font-mono uppercase font-bold px-2.5 py-0.5 rounded-full border ${
                  active
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
              >
                {active ? "VERIFIED • ACTIVE 24/7" : "DISBANDED / CANCELLED"}
              </span>
              <h1 className="font-serif text-2xl font-bold text-slate-900 mt-1">
                {TEST_101_PASS.name}
              </h1>
            </div>
          </div>

          <div className="text-sm text-slate-700 space-y-2 border-t border-slate-100 pt-4 font-sans">
            <div className="flex justify-between">
              <span className="text-slate-500">Booking Ref</span>
              <span className="font-mono font-bold">{TEST_101_PASS.bookingRef}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Seat</span>
              <span className="font-semibold">{TEST_101_PASS.seatLabel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">FitFaat Code</span>
              <span className="font-mono font-bold text-emerald-700">{TEST_101_PASS.codeEssl}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Access Window</span>
              <span className="font-semibold">
                {active ? "24/7 Until Disbanded by Admin" : "Revoked by Admin"}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const bookingRef = extractBookingRefFromQr(decodedRaw);
  const upperCode = decodedRaw.toUpperCase();
  const isFitFaatCode = /^((?:GU\d+)|(?:\d+[A-Z]+\d*))$/i.test(upperCode);
  const digits = upperCode.match(/\d+/)?.[0] || "";
  const variants = digits
    ? Array.from(new Set([upperCode, `${digits}LIB`, `GU${digits}`, digits]))
    : [upperCode];

  let record: {
    bookingRef: string;
    userName: string;
    userEmail: string;
    seatId: string;
    seatLabel: string;
    lockerLabel: string;
    tierName: string;
    startDate: string;
    endDate: string;
    hours: number;
    startHour?: number | null;
    dailySlot: string;
    splitSessions: SplitSession[];
    status: string;
    fitfaatCodeEssl?: string;
    matchedViaFitFaat: boolean;
  } | null = null;

  if (bookingRef || isFitFaatCode) {
    if (await isMongoAvailable()) {
      const doc = bookingRef
        ? await Booking.findOne({ bookingRef }).lean()
        : await Booking.findOne({
            $or: variants.map((v) => ({
              fitfaatCodeEssl: { $regex: new RegExp(`^${v}$`, "i") },
            })),
          })
            .sort({ createdAt: -1 })
            .lean();
      if (doc) {
        record = {
          bookingRef: doc.bookingRef,
          userName: doc.userName,
          userEmail: doc.userEmail,
          seatId: doc.seatId,
          seatLabel: doc.seatLabel || doc.seatId,
          lockerLabel: doc.lockerLabel || "None",
          tierName: doc.tierName,
          startDate: new Date(doc.startDate).toISOString().slice(0, 10),
          endDate: new Date(doc.endDate).toISOString().slice(0, 10),
          hours: doc.hours || 2,
          startHour: doc.startHour ?? null,
          dailySlot: doc.dailySlot || "",
          splitSessions: Array.isArray(doc.splitSessions) ? doc.splitSessions : [],
          status: doc.status,
          fitfaatCodeEssl: doc.fitfaatCodeEssl || "",
          matchedViaFitFaat: !bookingRef && isFitFaatCode,
        };
      }
    }

    if (!record) {
      const match = BookingEngine.getAllRequests().find((r: any) =>
        bookingRef
          ? r.requestNumber === bookingRef || r.id === bookingRef
          : variants.includes((r.fitfaatCodeEssl || "").trim().toUpperCase())
      ) as any;
      if (match) {
        record = {
          bookingRef: match.requestNumber || match.id,
          userName: match.userName || "Scholar",
          userEmail: match.userEmail || match.userId || "",
          seatId: match.seatId,
          seatLabel: match.seatLabel || match.seatId,
          lockerLabel: match.lockerLabel || "None",
          tierName: match.planId || "Workstation Pass",
          startDate: String(match.startDate || "").slice(0, 10),
          endDate: String(match.endDate || match.startDate || "").slice(0, 10),
          hours: match.hours || 2,
          startHour: match.startHour ?? null,
          dailySlot: match.dailySlot || "",
          splitSessions: Array.isArray(match.splitSessions) ? match.splitSessions : [],
          status: match.status === "approved" ? "confirmed" : match.status,
          fitfaatCodeEssl: match.fitfaatCodeEssl || "",
          matchedViaFitFaat: !bookingRef && isFitFaatCode,
        };
      }
    }
  }

  if (!record) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl shadow-md p-6 text-center space-y-4">
          <XCircle className="w-12 h-12 text-rose-600 mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-slate-900">Invalid QR Code</h1>
          <p className="text-sm text-slate-600">
            No matching Elite Study Zone booking was found for this QR code. Please check with the front desk.
          </p>
          <Link
            href="/"
            className="inline-block px-5 py-2.5 bg-slate-900 text-white text-xs font-mono uppercase font-bold rounded-lg"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const signatureOk = record.matchedViaFitFaat
    ? true
    : verifyCustomerQrSignature(decodedRaw, {
        bookingRef: record.bookingRef,
        userEmail: record.userEmail,
        seatId: record.seatId,
        startDate: record.startDate,
        endDate: record.endDate,
      });

  if (!signatureOk) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-slate-50">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl shadow-md p-6 text-center space-y-4">
          <AlertTriangle className="w-12 h-12 text-rose-600 mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-slate-900">Tampered / Mismatched QR</h1>
          <p className="text-sm text-slate-600">
            The QR signature does not match this reservation. Access denied.
          </p>
        </div>
      </div>
    );
  }

  const windowStatus = evaluateBookingTimeWindow({
    startDate: record.startDate,
    endDate: record.endDate,
    hours: record.hours,
    startHour: record.startHour,
    dailySlot: record.dailySlot,
    splitSessions: record.splitSessions,
  });

  const isConfirmed = record.status === "confirmed";
  const isCancelled = record.status === "cancelled" || record.status === "rejected";
  const badge = !isConfirmed
    ? isCancelled
      ? { label: "CANCELLED", cls: "bg-rose-50 text-rose-800 border-rose-200", icon: "x" }
      : { label: "PENDING APPROVAL", cls: "bg-amber-50 text-amber-800 border-amber-200", icon: "clock" }
    : windowStatus.isActiveNow
      ? { label: "ACTIVE NOW", cls: "bg-emerald-50 text-emerald-800 border-emerald-200", icon: "ok" }
      : windowStatus.status === "upcoming"
        ? { label: "UPCOMING", cls: "bg-sky-50 text-sky-800 border-sky-200", icon: "clock" }
        : { label: "EXPIRED / OUTSIDE SLOT", cls: "bg-amber-50 text-amber-800 border-amber-200", icon: "warn" };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          {badge.icon === "ok" && <CheckCircle2 className="w-10 h-10 text-emerald-600 shrink-0" />}
          {badge.icon === "clock" && <Clock className="w-10 h-10 text-sky-600 shrink-0" />}
          {badge.icon === "warn" && <AlertTriangle className="w-10 h-10 text-amber-600 shrink-0" />}
          {badge.icon === "x" && <XCircle className="w-10 h-10 text-rose-600 shrink-0" />}
          <div>
            <span className={`text-[11px] font-mono uppercase font-bold px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
              {badge.label}
            </span>
            <h1 className="font-serif text-2xl font-bold text-slate-900 mt-1">
              {record.userName}
            </h1>
            <p className="text-xs font-mono text-slate-500">Ref: {record.bookingRef}</p>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{isConfirmed ? windowStatus.reason : `Booking status: ${record.status.toUpperCase()}.`}</span>
        </div>

        <div className="space-y-3 text-sm border-t border-slate-100 pt-4 font-sans">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Armchair className="w-4 h-4" /> Workstation
            </span>
            <span className="font-semibold text-right">{record.seatLabel}</span>
          </div>
          {record.lockerLabel && record.lockerLabel !== "None" && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Locker</span>
              <span className="font-semibold">{record.lockerLabel}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Plan</span>
            <span className="font-semibold text-right">{record.tierName} ({record.hours} hrs/day)</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-4 h-4" /> Validity
            </span>
            <span className="font-mono font-semibold">{record.startDate} → {record.endDate}</span>
          </div>
          {record.splitSessions.length > 0 ? (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-xs font-mono uppercase text-slate-500 font-bold">
                Split Study Sessions
              </div>
              {record.splitSessions.map((s, idx) => (
                <div
                  key={`${s.startHour}-${s.endHour}-${idx}`}
                  className="flex justify-between text-xs bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2 font-mono"
                >
                  <span className="font-bold text-slate-800">Session {idx + 1}</span>
                  <span className="text-emerald-900">{formatSessionLabel(s.startHour, s.endHour)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Daily Timing</span>
              <span className="font-mono font-semibold text-right">{record.dailySlot || windowStatus.windowLabel}</span>
            </div>
          )}
          {record.fitfaatCodeEssl && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Door Scanner Code</span>
              <span className="font-mono font-bold text-emerald-700">{record.fitfaatCodeEssl}</span>
            </div>
          )}
        </div>

        <div className="pt-2 flex justify-center">
          <Link
            href="/"
            className="text-xs font-mono uppercase font-bold text-slate-600 hover:text-slate-900 underline"
          >
            Elite Study Zone • Ghatkopar West
          </Link>
        </div>
      </div>
    </div>
  );
}

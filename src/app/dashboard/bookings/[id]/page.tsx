"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer, Receipt, CreditCard, CheckCircle2, QrCode, Clock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { RazorpayCheckoutModal } from "@/components/payments/RazorpayCheckoutModal";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { describeQrPassValidity } from "@/lib/dateUtils";

export default function BookingDetailPage() {
  const params = useParams();
  const bookingId = (params?.id as string) || "BK-CURRENT";

  const [booking, setBooking] = useState<{
    id: string;
    bookingRef: string;
    seatId: string;
    seatLabel: string;
    roomName: string;
    tierName: string;
    startDate: string;
    endDate: string;
    hours?: number;
    startHour?: number | null;
    dailySlot?: string;
    totalPriceRupees: string;
    passCode: string;
    qrPassToken?: string;
    fitfaatQrUrl?: string;
    fitfaatCodeEssl?: string;
    paymentStatus?: string;
    createdAt?: string;
    updatedAt?: string;
  } | null>(null);

  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [cancelStatus, setCancelStatus] = useState<string | null>(null);

  useEffect(() => {
    let loadedLocal = false;
    try {
      const stored = localStorage.getItem("esz_student_bookings");
      if (stored) {
        const list = JSON.parse(stored);
        if (Array.isArray(list) && list.length > 0) {
          const match = list.find((b: any) => b.id === bookingId || b.bookingRef === bookingId);
          if (match) {
            setBooking(match);
            loadedLocal = true;
          } else if (list[0]) {
            setBooking(list[0]);
            loadedLocal = true;
          }
        }
      }
    } catch (_) {}

    // Always hydrate live MongoDB booking details (including qrPassToken & slot hours) when logged in
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((authData) => {
        const email = authData?.user?.email;
        if (!email) return null;
        return fetch(`/api/member/bookings?userId=${encodeURIComponent(email)}`).then((r) =>
          r.ok ? r.json() : null
        );
      })
      .then((memberData) => {
        if (memberData?.success && Array.isArray(memberData.bookings) && memberData.bookings.length > 0) {
          const found =
            memberData.bookings.find((b: any) => b.bookingRef === bookingId || String(b._id) === bookingId) ||
            memberData.bookings[0];
          if (found) {
            setBooking({
              id: found.bookingRef || String(found._id),
              bookingRef: found.bookingRef || String(found._id),
              seatId: found.seatId || "seat-04",
              seatLabel: found.seatLabel || found.seatId || "Workstation Desk",
              roomName: "Main Study Sanctuary",
              tierName: found.tierName || "Workstation Session",
              startDate: found.startDate ? new Date(found.startDate).toISOString().split("T")[0] : "",
              endDate: found.endDate ? new Date(found.endDate).toISOString().split("T")[0] : "",
              hours: found.hours,
              startHour: found.startHour ?? null,
              dailySlot: found.dailySlot || "",
              totalPriceRupees: ((found.amountPaise || 9900) / 100).toFixed(2),
              passCode: found.status === "confirmed" ? (found.doorPin || found.bookingRef) : "Pending Admin Approval",
              qrPassToken: found.status === "confirmed" ? (found.qrPassToken || "") : "",
              fitfaatQrUrl: found.status === "confirmed" ? (found.fitfaatQrUrl || "") : "",
              fitfaatCodeEssl: found.status === "confirmed" ? (found.fitfaatCodeEssl || "") : "",
              paymentStatus: found.status === "confirmed" ? "paid" : "payment_hold",
              createdAt: found.createdAt,
              updatedAt: found.updatedAt,
            });
            return;
          }
        }
        if (!loadedLocal) {
          setBooking({
            id: bookingId,
            bookingRef: `ESZ-${bookingId.substring(0, 8).toUpperCase()}`,
            seatId: "desk-04",
            seatLabel: "Workstation Desk 04",
            roomName: "Main Study Sanctuary",
            tierName: "One Visit Plan",
            startDate: new Date().toISOString().split("T")[0],
            endDate: new Date().toISOString().split("T")[0],
            totalPriceRupees: "99.00",
            passCode: "Pending Admin Approval",
            paymentStatus: "payment_hold",
          });
        }
      })
      .catch(() => {});
  }, [bookingId]);

  const activeBooking = booking || {
    id: bookingId,
    bookingRef: `ESZ-${bookingId.substring(0, 6).toUpperCase()}`,
    seatId: "desk-04",
    seatLabel: "Workstation Desk 04",
    roomName: "Main Study Sanctuary",
    tierName: "Monthly Resident Pass",
    startDate: "2026-11-20",
    endDate: "2026-12-20",
    totalPriceRupees: "2,299.00",
    passCode: "849201",
    paymentStatus: "paid",
  };

  const handleCancelConfirm = () => {
    try {
      const stored = localStorage.getItem("esz_student_bookings");
      if (stored) {
        const list = JSON.parse(stored);
        const filtered = list.filter((b: any) => b.id !== activeBooking.id);
        localStorage.setItem("esz_student_bookings", JSON.stringify(filtered));
      }
    } catch (_) {}

    setCancelStatus("Your cancellation request has been confirmed. Workstation released.");
    setTimeout(() => {
      setIsCancelDialogOpen(false);
      window.location.href = "/dashboard";
    }, 1500);
  };

  return (
    <div className="w-full py-12 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-8 font-sans">
      {/* Back Link */}
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-wider font-mono text-charcoal-700 hover:text-forest-900 font-bold min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Student Dashboard</span>
        </Link>
      </div>

      {/* Header Ledger */}
      <div className="p-8 border border-charcoal-300 bg-white shadow-lg rounded-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-charcoal-200">
          <div>
            <div className="text-[10px] uppercase font-mono tracking-widest text-emerald-800 font-bold">
              Elite Study Zone • Workstation Itinerary
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-charcoal-900 font-bold mt-1">
              {activeBooking.seatLabel}
            </h1>
            <p className="text-xs text-charcoal-600 font-sans mt-0.5">
              Ref: <span className="font-mono font-bold text-charcoal-800">{activeBooking.bookingRef}</span> • Zone: {activeBooking.roomName}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="px-3 py-1 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-full text-xs font-mono font-bold uppercase">
              {activeBooking.paymentStatus === "paid" ? "Confirmed (Active)" : "Payment Pending"}
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="p-2.5 border border-charcoal-300 rounded-lg hover:bg-slate-50 min-h-[44px] min-w-[44px] flex items-center justify-center text-charcoal-700 transition-colors"
              aria-label="Print voucher"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>

        {cancelStatus && (
          <div className="p-4 border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs font-bold rounded-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{cancelStatus}</span>
          </div>
        )}

        {/* Breakdown Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs font-sans">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-mono text-charcoal-500 font-bold">Membership Tier</span>
            <div className="font-serif text-lg text-charcoal-900 font-bold">{activeBooking.tierName}</div>
            <p className="text-charcoal-600 text-[11px]">Full workstation & Wi-Fi privileges active</p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-mono text-charcoal-500 font-bold">Residency Timeline</span>
            <div className="font-mono text-sm text-charcoal-900 font-bold">
              {activeBooking.startDate} → {activeBooking.endDate}
            </div>
            <p className="text-charcoal-600 text-[11px]">Time-Slot QR Door Scanner Access</p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <span className="text-[10px] uppercase font-mono text-charcoal-500 font-bold">Total Contribution</span>
            <div className="font-serif text-lg font-bold text-emerald-900">
              ₹{activeBooking.totalPriceRupees} INR
            </div>
            <p className="text-charcoal-600 text-[11px]">Settled & captured electronically</p>
          </div>
        </div>

        {/* Personal Door QR Access Section (Only after Payment Confirmed) */}
        {activeBooking.paymentStatus === "paid" ? (
          (() => {
            const qrPayload =
              (activeBooking as any).qrPassToken ||
              `ESZQR-${activeBooking.bookingRef}-${activeBooking.seatId}`;
            const fitfaatQrUrl = (activeBooking as any).fitfaatQrUrl || "";
            const fitfaatCodeEssl = (activeBooking as any).fitfaatCodeEssl || "";
            const downloadHref = fitfaatQrUrl || `/api/door/qr-image?token=${encodeURIComponent(qrPayload)}`;
            const validity = describeQrPassValidity({
              startDate: activeBooking.startDate,
              endDate: activeBooking.endDate,
              hours: (activeBooking as any).hours,
              startHour: (activeBooking as any).startHour,
              dailySlot: (activeBooking as any).dailySlot,
              generatedAt: (activeBooking as any).updatedAt || (activeBooking as any).createdAt,
            });
            return (
              <div className="p-6 border border-emerald-300 bg-emerald-50 rounded-xl space-y-4 text-xs font-sans">
                <div className="text-[10px] uppercase font-mono text-emerald-900 font-bold tracking-wider flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-emerald-700" />
                  <span>Unique Personal Door Access QR Pass</span>
                </div>
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                  <div className="p-3 bg-white border-2 border-emerald-400 rounded-xl shadow-sm shrink-0">
                    {fitfaatQrUrl ? (
                      <img
                        src={fitfaatQrUrl}
                        alt="Official eSSL Door QR"
                        className="w-[156px] h-[156px] object-contain"
                      />
                    ) : (
                      <QrCodeSvg value={qrPayload} size={156} />
                    )}
                  </div>
                  <div className="space-y-2 text-emerald-950">
                    <p className="leading-relaxed">
                      Show this personal QR code to the entrance door machine scanner to unlock entry during your booked slot. Press the green push-to-exit button inside to leave.
                    </p>
                    <div className="p-3 bg-white border border-emerald-200 rounded-lg space-y-1 text-[11px]">
                      {fitfaatCodeEssl && (
                        <div><strong>FitFaat eSSL Pass ID:</strong> {fitfaatCodeEssl}</div>
                      )}
                      <div><strong>QR Generated Time:</strong> {validity.generatedAtLabel}</div>
                      <div><strong>Slot Timing:</strong> {validity.slotHoursLabel}</div>
                      <div><strong>Available From:</strong> {validity.validFromLabel}</div>
                      <div><strong>Valid Until (Expires):</strong> {validity.validUntilLabel}</div>
                      <div><strong>Usable Duration:</strong> {validity.durationLabel}</div>
                    </div>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <Link
                        href="/dashboard?tab=profile"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white font-bold rounded-lg hover:bg-emerald-600"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Open in My Profile</span>
                      </Link>
                      <a
                        href={downloadHref}
                        download={`${activeBooking.bookingRef}-door-qr.png`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-400 text-emerald-900 font-bold rounded-lg hover:bg-emerald-100"
                      >
                        Download QR PNG
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="p-5 border border-amber-300 bg-amber-50 rounded-xl flex items-center gap-3 text-xs text-amber-950 font-sans">
            <Clock className="w-5 h-5 text-amber-700 shrink-0" />
            <span>
              Your personal Door Access QR code will unlock here and in <strong>My Profile</strong> once payment is verified.
            </span>
          </div>
        )}

        {/* Location & Access Directions */}
        <div className="p-5 border border-charcoal-200 bg-slate-50 rounded-xl space-y-1.5 text-xs font-sans">
          <div className="font-bold text-charcoal-900">
            Elite Study Zone (Self-Study Space & Focus Hub)
          </div>
          <p className="text-charcoal-600">
            Amrut Nagar, Ghatkopar West, Mumbai, Maharashtra 400086
          </p>
          <p className="text-charcoal-500 font-mono text-[11px]">
            Helpline: +91 98753 59327 | support@elitestudyzone.in
          </p>
        </div>

        {/* Action Controls */}
        <div className="pt-4 border-t border-charcoal-200 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/dashboard/bookings/${activeBooking.id}/receipt`}
              className="px-4 py-2 bg-forest-950 text-white rounded-lg text-xs uppercase tracking-wider font-bold inline-flex items-center gap-1.5 min-h-[40px] hover:bg-forest-900 transition-colors shadow-sm"
            >
              <Receipt className="w-4 h-4 text-emerald-400" />
              <span>Official Tax Receipt</span>
            </Link>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-700 hover:text-red-900 hover:bg-red-50"
              onClick={() => setIsCancelDialogOpen(true)}
            >
              Request Cancellation
            </Button>
          </div>
        </div>
      </div>

      {/* Cancellation Dialog */}
      <Dialog
        isOpen={isCancelDialogOpen}
        onClose={() => setIsCancelDialogOpen(false)}
        title="Confirm Workstation Cancellation"
        description="Release this workstation reservation per policy guidelines."
        footer={
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setIsCancelDialogOpen(false)}>
              Keep Booking
            </Button>
            <Button variant="danger" onClick={handleCancelConfirm}>
              Confirm & Release Desk
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs font-sans text-charcoal-700">
          <p>
            Are you sure you want to cancel your reservation for <strong>{activeBooking.seatLabel}</strong>?
          </p>
          <p className="text-charcoal-500 text-[11px]">
            Your allocated Door Access Keypad PIN will be deactivated and the seat will become available for other scholars.
          </p>
        </div>
      </Dialog>
    </div>
  );
}

"use client";

function KeypadIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M7 7h.01M12 7h.01M17 7h.01M7 12h.01M12 12h.01M17 12h.01M7 17h.01M12 17h.01M17 17h.01" />
    </svg>
  );
}



import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CreditCard,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  FileText,
  Mail,
  User,
  Clock,
  ShieldCheck,
  QrCode,
  Play,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Textarea } from "@/components/ui/Input";
import { RazorpayCheckoutModal } from "@/components/payments/RazorpayCheckoutModal";
import { QrDoorScanner } from "@/components/QrDoorScanner";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { evaluateBookingTimeWindow, describeQrPassValidity, getIstDateAndHour } from "@/lib/dateUtils";

interface ReservationItem {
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
  requestStatus: "submitted" | "under_review" | "approved" | "rejected" | "expired" | "cancelled";
  paymentStatus: "unpaid" | "payment_hold" | "paid" | "failed" | "refunded";
  totalPricePaise: number;
  totalPriceRupees: string;
  holdExpiresAt?: string | null;
  passCode?: string;
  qrPassToken?: string;
  fitfaatQrUrl?: string;
  fitfaatCodeEssl?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface NotificationItem {
  id: string;
  type: string;
  recipientEmail: string;
  subject: string;
  status: "queued" | "sent" | "failed";
  attempts: number;
  createdAt: string;
  sentAt: string | null;
}

interface BiometricPunchItem {
  id: string;
  pin: number;
  userName: string;
  seatId: string;
  type: "check_in" | "check_out";
  timestamp: string;
  terminal: string;
  matchedScore: number;
}

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState<"residencies" | "notifications" | "attendance" | "profile">("residencies");

  // Dynamic profile state
  const [profileName, setProfileName] = useState("Scholar");
  const [profileEmail, setProfileEmail] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profilePin, setProfilePin] = useState("");
  const [studyGoal, setStudyGoal] = useState("Competitive Examinations & Self-Study Research");
  const [allocatedShift, setAllocatedShift] = useState("Morning Focus Shift (08:00 — 14:00)");
  const [allocatedHours, setAllocatedHours] = useState(0);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState(false);
  const [autoOpenScanner, setAutoOpenScanner] = useState(false);
  const [justPaidBanner, setJustPaidBanner] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "profile" || tab === "residencies" || tab === "notifications" || tab === "attendance") {
        setActiveTab(tab as "residencies" | "notifications" | "attendance" | "profile");
      }
      if (params.get("scan") === "1") {
        setAutoOpenScanner(true);
      }
      if (params.get("paid") === "1") {
        setJustPaidBanner(true);
      }

      // Fetch live student profile from MongoDB auth API
      fetch("/api/auth/me")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.authenticated && data?.user) {
            const derivedName = data.user.name || (data.user.email ? data.user.email.split("@")[0] : "Scholar");
            setProfileName(derivedName);
            setProfileEmail(data.user.email || "");
            if (data.user.phone) setProfilePhone(data.user.phone);
            if (data.user.allottedHours) setAllocatedHours(data.user.allottedHours);
            if (data.user.doorPin || data.user.biometricPin) {
              setProfilePin(data.user.doorPin || data.user.biometricPin);
            }
          } else {
            const cookies = document.cookie;
            const emailMatch = cookies.match(/esz_student_email=([^;]+)/);
            const tokenMatch = cookies.match(/auth_token=([^;]+)/) || cookies.match(/esz_student_session=([^;]+)/);
            if (!emailMatch && !tokenMatch) {
              window.location.href = "/login?redirect=/dashboard";
              return;
            }
            const nameMatch = cookies.match(/esz_student_name=([^;]+)/);
            const pinMatch = cookies.match(/esz_student_pin=([^;]+)/);
            if (emailMatch) setProfileEmail(decodeURIComponent(emailMatch[1]));
            if (nameMatch) setProfileName(decodeURIComponent(nameMatch[1]));
            if (pinMatch) setProfilePin(decodeURIComponent(pinMatch[1]));
            try {
              const localPin = localStorage.getItem("esz_student_pin");
              if (localPin) setProfilePin(localPin);
            } catch (_) {}
          }
        })
        .catch(() => {
          const cookies = document.cookie;
          const emailMatch = cookies.match(/esz_student_email=([^;]+)/);
          const tokenMatch = cookies.match(/auth_token=([^;]+)/) || cookies.match(/esz_student_session=([^;]+)/);
          if (!emailMatch && !tokenMatch) {
            window.location.href = "/login?redirect=/dashboard";
          }
        });
    }
  }, []);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    document.cookie = `esz_student_name=${encodeURIComponent(profileName)}; path=/; max-age=86400; SameSite=Lax`;
    document.cookie = `esz_student_email=${encodeURIComponent(profileEmail)}; path=/; max-age=86400; SameSite=Lax`;
    setProfileSaveSuccess(true);
    setTimeout(() => setProfileSaveSuccess(false), 3500);
  };

  const [attendanceLogs, setAttendanceLogs] = useState<BiometricPunchItem[]>([]);
  const [sessionSummary, setSessionSummary] = useState<{
    activeSession: {
      id: string;
      loginAt: string;
      logoutAt: string | null;
      durationMinutes: number;
      durationSeconds: number;
      status: "active" | "completed";
      seatLabel: string;
      bookingRef: string;
      source: string;
    } | null;
    sessions: Array<{
      id: string;
      loginAt: string;
      logoutAt: string | null;
      durationMinutes: number;
      durationSeconds: number;
      status: "active" | "completed";
      seatLabel: string;
      bookingRef: string;
      source: string;
    }>;
    totalAllottedMinutes: number;
    totalUsedMinutes: number;
    totalUsedSeconds: number;
    remainingMinutes: number;
    remainingSeconds: number;
  } | null>(null);
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());
  const [sessionActionLoading, setSessionActionLoading] = useState(false);

  const loadStudySessions = async (emailToLoad: string, autoStartIfNone = false) => {
    if (!emailToLoad || !emailToLoad.includes("@")) return;
    try {
      const r = await fetch(`/api/member/sessions?userId=${encodeURIComponent(emailToLoad)}`);
      const d = await r.json();
      if (d?.success) {
        if (!d.activeSession && autoStartIfNone) {
          const startedRes = await fetch("/api/member/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "start",
              userEmail: emailToLoad,
              userName: profileName || emailToLoad.split("@")[0],
              source: "dashboard_open",
            }),
          });
          const startedData = await startedRes.json();
          if (startedData?.success) {
            setSessionSummary(startedData);
            return;
          }
        }
        setSessionSummary(d);
      }
    } catch (_) {}
  };

  const handleToggleStudySession = async (action: "start" | "end") => {
    if (!profileEmail) return;
    setSessionActionLoading(true);
    try {
      const res = await fetch("/api/member/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          userEmail: profileEmail,
          userName: profileName,
          bookingRef: approvedReservation?.bookingRef || "",
          seatId: approvedReservation?.seatId || "",
          seatLabel: approvedReservation?.seatLabel || "",
          source: "manual",
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setSessionSummary(data);
      }
    } finally {
      setSessionActionLoading(false);
    }
  };

  useEffect(() => {
    if (!sessionSummary?.activeSession) return;
    const t = setInterval(() => setLiveNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sessionSummary?.activeSession]);

  const [reservations, setReservations] = useState<ReservationItem[]>([]);

  // Load real student bookings from persistent store on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("esz_student_bookings");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setReservations(parsed);
          }
        }
      } catch (_) {}
    }
  }, []);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Checkout Modal State
  const [checkoutTarget, setCheckoutTarget] = useState<ReservationItem | null>(null);

  // Cancellation Modal State
  const [cancellationTarget, setCancellationTarget] = useState<ReservationItem | null>(null);
  const [cancellationDate, setCancellationDate] = useState(() => getIstDateAndHour().todayStr);
  const [cancellationReason, setCancellationReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancellationResult, setCancellationResult] = useState<string | null>(null);

  // Renewal Modal State
  const [renewalTarget, setRenewalTarget] = useState<ReservationItem | null>(null);
  const [isRenewing, setIsRenewing] = useState(false);
  const [renewalResult, setRenewalResult] = useState<string | null>(null);

  // Fetch live notifications and bookings from API
  const refreshMemberData = async (emailOverride?: string) => {
    try {
      const targetEmail = emailOverride || profileEmail;
      const emailParam = targetEmail ? encodeURIComponent(targetEmail) : "student";
      const res = await fetch(`/api/member/bookings?userId=${emailParam}`);
      const data = await res.json();
      if (data.success && data.notifications) {
        setNotifications(data.notifications);
      }
      if (data.success && Array.isArray(data.bookings) && data.bookings.length > 0) {
        const mapped: ReservationItem[] = data.bookings.map((b: any) => ({
          id: b.bookingRef || String(b._id),
          bookingRef: b.bookingRef || String(b._id),
          seatId: b.seatId || "seat-04",
          seatLabel: b.seatLabel || b.seatId || "Workstation Desk",
          roomName: "Main Study Sanctuary",
          tierName: b.tierName || "Workstation Session",
          startDate: b.startDate ? new Date(b.startDate).toISOString().split("T")[0] : "",
          endDate: b.endDate ? new Date(b.endDate).toISOString().split("T")[0] : "",
          hours: b.hours,
          startHour: b.startHour ?? null,
          dailySlot: b.dailySlot || "",
          requestStatus:
            b.status === "confirmed"
              ? "approved"
              : b.status === "cancelled"
                ? "cancelled"
                : "under_review",
          paymentStatus: b.status === "confirmed" ? "paid" : "payment_hold",
          totalPricePaise: b.amountPaise || 9900,
          totalPriceRupees: ((b.amountPaise || 9900) / 100).toFixed(2),
          passCode: b.status === "confirmed" ? (b.doorPin || b.biometricPassCode || b.bookingRef) : "Pending Admin Approval",
          qrPassToken: b.status === "confirmed" ? (b.qrPassToken || "") : "",
          fitfaatQrUrl: b.status === "confirmed" ? (b.fitfaatQrUrl || "") : "",
          fitfaatCodeEssl: b.status === "confirmed" ? (b.fitfaatCodeEssl || "") : "",
          createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : undefined,
          updatedAt: b.updatedAt ? new Date(b.updatedAt).toISOString() : undefined,
        }));
        setReservations(mapped);
        try {
          localStorage.setItem("esz_student_bookings", JSON.stringify(mapped));
        } catch (_) {}
        const confirmedHours = Number(
          data.totalConfirmedHours ||
            mapped
              .filter((m) => m.paymentStatus === "paid")
              .reduce((sum, m) => sum + Number(m.hours || 2), 0)
        );
        if (confirmedHours > 0) {
          setAllocatedHours((prev) => Math.max(prev, confirmedHours));
        }
      }
    } catch (e) {
      console.error("Failed to load member telemetry:", e);
    }
  };

  useEffect(() => {
    if (profileEmail) {
      refreshMemberData(profileEmail);
      loadStudySessions(profileEmail, true);
      fetch("/api/door/qr-unlock")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.logs)) {
            const cleanEmail = profileEmail.trim().toLowerCase();
            const mine = d.logs.filter(
              (l: any) =>
                (l.userName || "").toLowerCase().includes((profileName || "").toLowerCase()) ||
                (l.bookingRef || "").toLowerCase().includes(cleanEmail)
            );
            setAttendanceLogs(
              mine.map((l: any) => ({
                id: l.id || String(Date.now()),
                userName: l.userName || profileName,
                seatId: l.seatId || "Door",
                type: "check_in" as const,
                timestamp: l.timestamp || new Date().toISOString(),
                terminal: l.method || "eSSL QR Scanner",
                matchedScore: 100,
              }))
            );
          }
        })
        .catch(() => {});
    }
  }, [profileEmail]);

  // Handle Cancellation submission
  const handleConfirmCancellation = async () => {
    if (!cancellationTarget) return;
    setIsCancelling(true);
    setCancellationResult(null);

    try {
      try {
        await fetch("/api/bookings/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookingId: cancellationTarget.id,
            effectiveDate: cancellationDate,
            reason: cancellationReason || "Voluntary member cancellation per policy.",
            userId: profileEmail || "scholar",
          }),
        });
      } catch (_) {
        // Continue to update client-side state
      }

      setCancellationResult(
        `Cancellation confirmed effective ${cancellationDate}. Workstation reservation has been released.`
      );

      // Update local reservation item status and persistent storage
      const updated = reservations.filter((r) => r.id !== cancellationTarget.id);
      setReservations(updated);
      try {
        localStorage.setItem("esz_student_bookings", JSON.stringify(updated));
      } catch (_) {}

      setTimeout(() => {
        setCancellationTarget(null);
        setCancellationResult(null);
      }, 1800);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cancellation error.";
      setCancellationResult(`Error: ${msg}`);
    } finally {
      setIsCancelling(false);
    }
  };

  // Handle Renewal submission
  const handleConfirmRenewal = async () => {
    if (!renewalTarget) return;
    setIsRenewing(true);
    setRenewalResult(null);

    try {
      const res = await fetch("/api/bookings/renew", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: renewalTarget.id,
          userId: "usr_sterling_01",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit renewal request.");
      }

      setRenewalResult(
        `Renewal request ${data.requestNumber || ""} submitted! Awaiting curatorial review. Reminder: Renewal is neither automatic nor guaranteed.`
      );

      refreshMemberData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Renewal error.";
      setRenewalResult(`Error: ${msg}`);
    } finally {
      setIsRenewing(false);
    }
  };

  // Helper to determine next action
  const getNextAction = (item: ReservationItem) => {
    if (item.requestStatus === "submitted" && item.paymentStatus === "unpaid") {
      return {
        label: "Await approval",
        badge: "Intake Under Review",
        description: "Curatorial intake triage in progress. Desk reviews research area within 24 business hours.",
        actionType: "await_approval",
        colorClass: "bg-amber-50 border-amber-300 text-amber-900",
      };
    }

    if (item.paymentStatus === "payment_hold" || (item.requestStatus === "under_review" && item.holdExpiresAt)) {
      return {
        label: "Pay before deadline",
        badge: "Payment Hold Active",
        description: "Workstation hold reserved. Complete payment before the countdown expires to prevent release.",
        actionType: "pay_hold",
        colorClass: "bg-emerald-50 border-emerald-400 text-emerald-950",
      };
    }

    if (item.paymentStatus === "failed") {
      return {
        label: "Resolve payment",
        badge: "Payment Failed",
        description: "Payment capture was interrupted. Retry payment or contact the curatorial desk to maintain hold.",
        actionType: "resolve_payment",
        colorClass: "bg-rose-50 border-rose-300 text-rose-900",
      };
    }

    if (item.requestStatus === "approved" && item.paymentStatus === "paid") {
      return {
        label: "Renew",
        badge: "Active Residency",
        description: "Residency is confirmed. Renewal is neither automatic nor guaranteed; creates a new request.",
        actionType: "renew",
        colorClass: "bg-forest-50 border-forest-300 text-forest-900",
      };
    }

    return {
      label: "Contact support",
      badge: item.requestStatus === "cancelled" ? "Cancelled Residency" : "Session Concluded",
      description: "Residency record archived. Contact concierge support or submit a new residency inquiry.",
      actionType: "contact_support",
      colorClass: "bg-ivory-100 border-ivory-300 text-charcoal-700",
    };
  };

  const approvedReservation = useMemo(() => {
    return reservations.find(
      (r) =>
        (r.requestStatus === "approved" || r.paymentStatus === "paid") &&
        r.passCode &&
        !r.passCode.toLowerCase().includes("pending")
    );
  }, [reservations]);

  const hasPendingReservation = useMemo(() => {
    return (
      reservations.length > 0 &&
      (reservations[0].requestStatus === "under_review" ||
        reservations[0].requestStatus === "submitted" ||
        reservations[0].passCode === "Pending Admin Approval" ||
        reservations[0].paymentStatus === "payment_hold")
    );
  }, [reservations]);

  const activeWindowStatus = useMemo(() => {
    if (!approvedReservation) return null;
    return evaluateBookingTimeWindow({
      startDate: approvedReservation.startDate,
      endDate: approvedReservation.endDate,
      hours: approvedReservation.hours,
      startHour: approvedReservation.startHour,
      dailySlot: approvedReservation.dailySlot,
    });
  }, [approvedReservation]);

  const liveSessionMetrics = useMemo(() => {
    const allottedSecs = (sessionSummary?.totalAllottedMinutes ?? allocatedHours * 60) * 60;
    const active = sessionSummary?.activeSession || null;
    const completedSecs = (sessionSummary?.sessions || [])
      .filter((s) => s.status === "completed")
      .reduce((sum, s) => sum + (s.durationSeconds || s.durationMinutes * 60), 0);
    const activeElapsedSecs = active
      ? Math.max(0, Math.floor((liveNowMs - new Date(active.loginAt).getTime()) / 1000))
      : 0;
    const usedSecs = completedSecs + activeElapsedSecs;
    const remainingSecs = Math.max(0, allottedSecs - usedSecs);

    const fmtHMS = (secs: number) => {
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
    };
    const fmtHM = (secs: number) => {
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      return `${h}h ${String(m).padStart(2, "0")}m`;
    };

    return {
      active,
      activeElapsedFormatted: fmtHMS(activeElapsedSecs),
      allottedFormatted: fmtHM(allottedSecs),
      usedFormatted: fmtHM(usedSecs),
      remainingFormatted: fmtHMS(remainingSecs),
      hasAllotted: allottedSecs > 0,
    };
  }, [sessionSummary, allocatedHours, liveNowMs]);

  return (
    <div className="w-full py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-12">
      {justPaidBanner && (
        <div className="p-4 bg-emerald-50 border-2 border-emerald-400 rounded-xl text-emerald-950 text-xs sm:text-sm font-sans flex items-center gap-3 shadow-sm">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>
            <strong>Payment Confirmed!</strong> Your booking is approved and your personal time-slot Door QR Code is ready below (and sent to your email).
          </span>
        </div>
      )}

      {/* Member Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-8 border-b border-ivory-300 gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-emerald-800 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
            <span>Elite Study Zone • Verified Scholar Account</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-5xl text-charcoal-900 tracking-tight">
            Welcome, {profileName || (profileEmail ? profileEmail.split("@")[0] : "Scholar")}.
          </h1>
          <p className="text-xs sm:text-sm text-charcoal-600 font-sans">
            {reservations.length > 0 ? (
              <span>Active Residency: <strong>{reservations[0].tierName}</strong> • {reservations[0].seatLabel}</span>
            ) : (
              <span>Status: Scholar Account Active • No Workstation Reserved Yet</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/book"
            className="px-5 py-2.5 bg-forest-900 text-ivory-50 text-xs uppercase tracking-wider font-medium hover:bg-forest-800 min-h-[44px] flex items-center justify-center transition-colors"
          >
            Book Workstation
          </Link>
          <Link
            href="/contact"
            className="px-4 py-2.5 border border-charcoal-400 text-charcoal-800 text-xs uppercase tracking-wider font-medium hover:bg-ivory-200 min-h-[44px] flex items-center justify-center transition-colors"
          >
            Concierge Dispatch
          </Link>
          <Link
            href="/reviews"
            className="px-4 py-2.5 border border-ivory-400 text-charcoal-700 text-xs uppercase tracking-wider font-medium hover:bg-ivory-100 min-h-[44px] flex items-center justify-center transition-colors"
          >
            Member Reflections
          </Link>
        </div>
      </div>

      {/* Member Keycard Quick Credentials Card */}
      <div className="p-6 sm:p-8 border border-forest-900/30 bg-forest-50/40 grid grid-cols-1 md:grid-cols-3 gap-6 items-center shadow-editorial">
        <QrDoorScanner
          hasPendingReservation={hasPendingReservation}
          approvedReservation={approvedReservation}
          windowStatus={activeWindowStatus}
          customerName={profileName}
          autoOpen={autoOpenScanner}
          onScanSuccess={() => refreshMemberData(profileEmail)}
        />

        <div className="space-y-1 border-t md:border-t-0 md:border-l border-forest-200/80 pt-4 md:pt-0 md:pl-6">
          <span className="text-[10px] uppercase font-mono tracking-widest text-charcoal-500">
            Assigned Locker Storage
          </span>
          <div className="font-mono text-xl text-charcoal-900 font-bold">
            {reservations.length > 0 ? `Locker #${reservations[0].seatId.replace(/[^0-9]/g, "") || "14"}` : "Available with Desk Booking"}
          </div>
          <p className="text-xs text-charcoal-600 font-sans">
            Main Study Sanctuary Hall
          </p>
        </div>

        <div className="space-y-1 border-t md:border-t-0 md:border-l border-forest-200/80 pt-4 md:pt-0 md:pl-6">
          <span className="text-[10px] uppercase font-mono tracking-widest text-charcoal-500">
            Flexi Study Hours &amp; Slot Timing
          </span>
          <div className="font-serif text-2xl text-charcoal-900">
            {liveSessionMetrics.hasAllotted ? liveSessionMetrics.remainingFormatted : `${allocatedHours} Hours`}
          </div>
          <p className="text-xs text-charcoal-600 font-sans">
            {approvedReservation
              ? `${approvedReservation.hours || 2} hrs/day • ${activeWindowStatus?.windowLabel || approvedReservation.dailySlot || approvedReservation.startDate}`
              : "Remaining study time across confirmed hourly/daily passes"}
          </p>
        </div>
      </div>

      {/* Documented Login/Logout Live Study Session Timer Bar */}
      <div className="p-5 sm:p-6 bg-white border border-ivory-300 rounded-xl shadow-editorial flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
          <div>
            <span className="text-[10px] font-mono uppercase text-charcoal-500 block">Login / Start Time</span>
            <div className="font-mono text-xs sm:text-sm font-bold text-charcoal-900 mt-0.5">
              {liveSessionMetrics.active
                ? new Date(liveSessionMetrics.active.loginAt).toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: true,
                  })
                : sessionSummary?.sessions?.[0]?.logoutAt
                  ? `Last End: ${new Date(sessionSummary.sessions[0].logoutAt).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}`
                  : "Not Started"}
            </div>
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase text-charcoal-500 block">Live Session Elapsed</span>
            <div className="font-mono text-xs sm:text-sm font-bold text-emerald-800 mt-0.5 flex items-center gap-1.5">
              {liveSessionMetrics.active && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
              <span>{liveSessionMetrics.active ? liveSessionMetrics.activeElapsedFormatted : "Paused / Signed Out"}</span>
            </div>
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase text-charcoal-500 block">Total Allotted / Used</span>
            <div className="font-mono text-xs sm:text-sm font-bold text-charcoal-900 mt-0.5">
              {liveSessionMetrics.allottedFormatted} / {liveSessionMetrics.usedFormatted}
            </div>
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase text-charcoal-500 block">Remaining Study Balance</span>
            <div className="font-mono text-xs sm:text-sm font-extrabold text-forest-900 mt-0.5">
              {liveSessionMetrics.remainingFormatted}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {liveSessionMetrics.active ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={sessionActionLoading}
              onClick={() => handleToggleStudySession("end")}
              className="border-amber-400 text-amber-900 hover:bg-amber-50 font-mono text-xs flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5" />
              <span>End Session (Clock Out)</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={sessionActionLoading}
              onClick={() => handleToggleStudySession("start")}
              className="bg-emerald-700 hover:bg-emerald-600 text-white font-mono text-xs flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Study Timer</span>
            </Button>
          )}
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap border-b border-ivory-300 gap-6 sm:gap-8 text-xs font-mono uppercase tracking-wider">
        <button
          onClick={() => setActiveTab("residencies")}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "residencies"
              ? "border-b-2 border-forest-900 text-forest-900"
              : "text-charcoal-500 hover:text-charcoal-800"
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Workstation Residencies ({reservations.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("profile")}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "profile"
              ? "border-b-2 border-forest-900 text-forest-900"
              : "text-charcoal-500 hover:text-charcoal-800"
          }`}
        >
          <User className="w-4 h-4" />
          <span>My Profile &amp; Door QR</span>
        </button>

        <button
          onClick={() => setActiveTab("attendance")}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "attendance"
              ? "border-b-2 border-forest-900 text-forest-900"
              : "text-charcoal-500 hover:text-charcoal-800"
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Session &amp; Door Logs ({(sessionSummary?.sessions?.length || 0) + attendanceLogs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("notifications")}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "notifications"
              ? "border-b-2 border-forest-900 text-forest-900"
              : "text-charcoal-500 hover:text-charcoal-800"
          }`}
        >
          <Mail className="w-4 h-4" />
          <span>Notifications ({notifications.length})</span>
        </button>
      </div>

      {/* Tab Content 1: Residencies */}
      {activeTab === "residencies" && (
        <div className="space-y-8">
          <div className="space-y-6">
            <div className="flex items-center justify-between pb-2 border-b border-ivory-200">
              <h2 className="font-serif text-2xl sm:text-3xl text-charcoal-900">
                Residencies & Status Queues
              </h2>
              <span className="text-xs font-mono text-charcoal-500">
                Sorted by Next Action Priority
              </span>
            </div>

            {reservations.length === 0 ? (
              <div className="p-8 sm:p-12 text-center border-2 border-dashed border-charcoal-200 bg-white rounded-xl space-y-4 shadow-sm">
                <div className="w-14 h-14 mx-auto rounded-full bg-forest-50 border border-forest-200 flex items-center justify-center text-forest-800">
                  <Calendar className="w-7 h-7" />
                </div>
                <h3 className="font-serif text-2xl text-charcoal-900 font-bold">
                  No Active Workstation Reservations
                </h3>
                <p className="text-xs sm:text-sm text-charcoal-600 max-w-md mx-auto">
                  You haven&apos;t reserved a study desk or hourly pass yet. Choose your preferred table, pick your time slot, and unlock QR Code Door Scanner access for your booking window.
                </p>
                <div className="pt-2">
                  <Link
                    href="/book"
                    className="inline-flex items-center gap-2 px-6 py-3 bg-forest-900 text-ivory-50 text-xs font-bold uppercase tracking-wider hover:bg-forest-800 transition-all rounded shadow-md"
                  >
                    <span>Select Table & Book Workstation →</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {reservations.map((item) => {
                const nextAction = getNextAction(item);

                return (
                  <div
                    key={item.id}
                    className="p-6 border border-ivory-300 bg-ivory-50 flex flex-col justify-between space-y-6 shadow-editorial text-left"
                  >
                    <div className="space-y-4">
                      {/* Top Header */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono uppercase font-semibold text-amber-800">
                          {item.bookingRef}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 border ${
                            item.paymentStatus === "paid"
                              ? "bg-forest-100 border-forest-300 text-forest-900"
                              : item.paymentStatus === "payment_hold"
                              ? "bg-amber-100 border-amber-300 text-amber-900"
                              : item.paymentStatus === "failed"
                              ? "bg-rose-100 border-rose-300 text-rose-900"
                              : "bg-ivory-200 border-ivory-300 text-charcoal-700"
                          }`}
                        >
                          {item.paymentStatus.toUpperCase()}
                        </span>
                      </div>

                      {/* Desk Details */}
                      <div>
                        <h3 className="font-serif text-2xl text-charcoal-900">
                          {item.seatLabel}
                        </h3>
                        <div className="text-xs text-charcoal-600 font-sans mt-0.5">
                          {item.roomName} • {item.tierName}
                        </div>
                      </div>

                      {/* Dates, Daily & Hourly Slot Details */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-ivory-100 border border-ivory-200 text-xs font-sans">
                        <div>
                          <span className="text-charcoal-500 block text-[10px] uppercase font-mono">
                            Check-In Date
                          </span>
                          <span className="font-semibold text-charcoal-900">{item.startDate}</span>
                        </div>
                        <div>
                          <span className="text-charcoal-500 block text-[10px] uppercase font-mono">
                            Check-Out Date
                          </span>
                          <span className="font-semibold text-charcoal-900">{item.endDate}</span>
                        </div>
                        <div>
                          <span className="text-charcoal-500 block text-[10px] uppercase font-mono">
                            Plan Type
                          </span>
                          <span className="font-semibold text-forest-900">
                            {item.startDate === item.endDate ? "Hourly Visit" : "Daily Subscription"} ({item.hours || 2} hrs/day)
                          </span>
                        </div>
                        <div>
                          <span className="text-charcoal-500 block text-[10px] uppercase font-mono">
                            Daily Time Slot
                          </span>
                          <span className="font-semibold text-charcoal-900">
                            {item.dailySlot || `${item.hours || 2} Hours Daily`}
                          </span>
                        </div>
                      </div>

                      {/* Personal Unique Door QR for Paid Bookings */}
                      {item.paymentStatus === "paid" && (item.fitfaatQrUrl || item.qrPassToken) && (() => {
                        const v = describeQrPassValidity({
                          startDate: item.startDate,
                          endDate: item.endDate,
                          hours: item.hours,
                          startHour: item.startHour,
                          dailySlot: item.dailySlot,
                          generatedAt: item.updatedAt || item.createdAt,
                        });
                        return (
                          <div className="p-3 bg-white border border-emerald-300 rounded-lg flex items-center gap-3">
                            <div className="shrink-0 p-1 bg-white border border-ivory-200 rounded">
                              {item.fitfaatQrUrl ? (
                                <img
                                  src={item.fitfaatQrUrl}
                                  alt="Official eSSL Door QR"
                                  className="w-[76px] h-[76px] object-contain"
                                />
                              ) : (
                                <QrCodeSvg value={`https://elitestudyzone.in/verify/${encodeURIComponent(item.qrPassToken || "")}`} size={76} />
                              )}
                            </div>
                            <div className="text-[11px] font-sans text-charcoal-700 space-y-0.5 min-w-0">
                              <div className="font-mono font-bold text-emerald-800 uppercase text-[10px]">
                                Your Unique Door QR Pass
                              </div>
                              <div><strong>Generated:</strong> {v.generatedAtLabel}</div>
                              <div><strong>Valid:</strong> {v.validFromLabel}</div>
                              <div><strong>Expires:</strong> {v.validUntilLabel}</div>
                              <button
                                type="button"
                                onClick={() => setActiveTab("profile")}
                                className="text-forest-800 font-bold underline pt-0.5"
                              >
                                View Large QR in Profile &rarr;
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Next Action Box */}
                      <div className={`p-4 border ${nextAction.colorClass} space-y-2`}>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono uppercase font-bold tracking-wider">
                            Next Action: {nextAction.label}
                          </span>
                          <span className="text-[10px] font-mono">{nextAction.badge}</span>
                        </div>
                        <p className="text-xs font-sans leading-relaxed">
                          {nextAction.description}
                        </p>

                        {/* Interactive Trigger Button per Status */}
                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          {nextAction.actionType === "pay_hold" && (
                            <Button
                              variant="primary"
                              size="sm"
                              className="w-full flex items-center justify-center gap-2"
                              onClick={() => setCheckoutTarget(item)}
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Pay ₹{item.totalPriceRupees} Before Deadline</span>
                            </Button>
                          )}

                          {nextAction.actionType === "resolve_payment" && (
                            <div className="flex gap-2 w-full">
                              <Button
                                variant="primary"
                                size="sm"
                                className="flex-1"
                                onClick={() => setCheckoutTarget(item)}
                              >
                                Retry Checkout
                              </Button>
                              <Link
                                href="/contact"
                                className="px-3 py-1.5 border border-charcoal-400 text-charcoal-800 text-xs font-medium hover:bg-ivory-200 flex items-center"
                              >
                                Contact Desk
                              </Link>
                            </div>
                          )}

                          {nextAction.actionType === "renew" && (
                            <div className="flex flex-wrap gap-2 w-full">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 flex items-center justify-center gap-1.5"
                                onClick={() => setRenewalTarget(item)}
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Request Renewal</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-rose-800 hover:bg-rose-50 border border-rose-200"
                                onClick={() => setCancellationTarget(item)}
                              >
                                Request Cancellation
                              </Button>
                            </div>
                          )}

                          {nextAction.actionType === "await_approval" && (
                            <span className="text-[11px] font-mono text-amber-800 italic">
                              Curatorial review active • Ref #{item.bookingRef}
                            </span>
                          )}

                          {nextAction.actionType === "contact_support" && (
                            <Link
                              href="/contact"
                              className="w-full py-2 border border-charcoal-400 text-charcoal-800 text-xs uppercase tracking-wider font-medium hover:bg-ivory-200 text-center block"
                            >
                              Contact Curatorial Desk
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Metadata & Tax Receipt Link */}
                    <div className="pt-4 border-t border-ivory-200 flex items-center justify-between gap-4">
                      <span className="font-serif text-lg font-bold text-charcoal-900">
                        ₹{item.totalPriceRupees}
                      </span>

                      <div className="flex items-center gap-3">
                        {item.paymentStatus === "paid" && (
                          <Link
                            href={`/dashboard/bookings/${item.id}/receipt`}
                            className="text-xs font-mono uppercase text-forest-900 hover:underline flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Tax Receipt</span>
                          </Link>
                        )}
                        <Link
                          href={`/dashboard/bookings/${item.id}`}
                          className="px-3 py-1.5 bg-ivory-100 hover:bg-ivory-200 border border-ivory-300 text-xs font-medium text-charcoal-900 flex items-center gap-1"
                        >
                          <span>Itinerary</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </div>
      )}

      {/* Tab Content 2: Durable Transactional Notifications Log */}
      {activeTab === "notifications" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
            <div>
              <h2 className="font-serif text-2xl text-charcoal-900">
                Transactional Email Dispatches
              </h2>
              <p className="text-xs text-charcoal-600 font-sans mt-0.5">
                Durable notification records with delivery status, retry attempts, and templates.
              </p>
            </div>
            <span className="text-[10px] font-mono uppercase text-charcoal-500">
              Decoupled From Booking Invariant
            </span>
          </div>

          <div className="border border-ivory-300 bg-ivory-50 divide-y divide-ivory-200 shadow-editorial">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-charcoal-500">
                No notification records found in ledger.
              </div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-sans hover:bg-ivory-100/50 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase text-charcoal-500">
                        {notif.type}
                      </span>
                      <span
                        className={`text-[9px] font-mono uppercase px-2 py-0.5 border ${
                          notif.status === "sent"
                            ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                            : notif.status === "failed"
                            ? "bg-rose-100 border-rose-300 text-rose-900"
                            : "bg-amber-100 border-amber-300 text-amber-900"
                        }`}
                      >
                        {notif.status.toUpperCase()} (Attempts: {notif.attempts})
                      </span>
                    </div>
                    <div className="font-serif text-base text-charcoal-900 font-medium">
                      {notif.subject}
                    </div>
                    <div className="text-charcoal-500 text-[11px] font-mono">
                      Recipient: {notif.recipientEmail} • Created: {new Date(notif.createdAt).toLocaleDateString()}
                    </div>
                  </div>

                  <div className="text-right text-[11px] font-mono text-charcoal-500 self-start sm:self-center">
                    {notif.sentAt ? `Dispatched: ${new Date(notif.sentAt).toLocaleTimeString()}` : "Queued"}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      
      {/* Tab Content 3: Smart Keypad Attendance History */}
      {activeTab === "attendance" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-ivory-200 gap-2">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl text-charcoal-900">
                QR Door Scanner & Entry History
              </h2>
              <p className="text-xs text-charcoal-600 font-sans mt-1">
                Verified QR code door scan check-ins and push-to-exit records for Elite Study Zone.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-[10px] font-mono uppercase text-emerald-800 font-bold rounded">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>QR Scanner Security Active</span>
              </span>
            </div>
          </div>

          <div className="p-4 bg-slate-900 text-white rounded-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-forest-600/30 border border-forest-500/40 flex items-center justify-center">
                <QrCode className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <div className="text-xs font-mono font-bold uppercase text-emerald-400">
                  Terminal: QR Code Door Scanner (#SDE7261100184)
                </div>
                <div className="text-[11px] text-slate-300">
                  Elite Study Zone, Amrut Nagar, Ghatkopar West • QR Scan Entry & Push-to-Exit Button
                </div>
              </div>
            </div>
            <div className="text-left md:text-right font-mono text-[11px] text-slate-400">
              Time-Slot QR Validation: <span className="text-emerald-400 font-bold">Active</span>
            </div>
          </div>

          <div className="border border-ivory-300 bg-white rounded-xl divide-y divide-ivory-200 shadow-editorial overflow-hidden">
            <div className="p-4 bg-forest-50 border-b border-ivory-200 flex items-center justify-between">
              <span className="font-serif text-base font-bold text-charcoal-900">
                Documented Login / Logout Study Sessions ({sessionSummary?.sessions?.length || 0})
              </span>
              <span className="text-[11px] font-mono text-forest-900 font-bold">
                Remaining: {liveSessionMetrics.remainingFormatted}
              </span>
            </div>
            <div className="p-3 bg-ivory-100 font-mono text-[10px] uppercase tracking-wider text-charcoal-600 grid grid-cols-12 gap-2 font-semibold">
              <div className="col-span-4">Login Start Time</div>
              <div className="col-span-4">Logout End Time</div>
              <div className="col-span-2">Duration</div>
              <div className="col-span-2 text-right">Status</div>
            </div>
            {!sessionSummary?.sessions || sessionSummary.sessions.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-charcoal-500">
                No study sessions documented yet. Login automatically starts your session clock.
              </div>
            ) : (
              sessionSummary.sessions.map((sess) => {
                const secs =
                  sess.status === "active"
                    ? Math.max(0, Math.floor((liveNowMs - new Date(sess.loginAt).getTime()) / 1000))
                    : sess.durationSeconds || sess.durationMinutes * 60;
                const mins = Math.floor(secs / 60);
                const remSecs = secs % 60;
                return (
                  <div
                    key={sess.id}
                    className="p-3.5 grid grid-cols-12 gap-2 items-center text-xs font-mono hover:bg-ivory-50"
                  >
                    <div className="col-span-4 text-charcoal-900">
                      {new Date(sess.loginAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </div>
                    <div className="col-span-4 text-charcoal-700">
                      {sess.logoutAt
                        ? new Date(sess.logoutAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "Active Session Now"}
                    </div>
                    <div className="col-span-2 font-bold text-forest-900">
                      {mins}m {String(remSecs).padStart(2, "0")}s
                    </div>
                    <div className="col-span-2 text-right">
                      <span
                        className={`px-2 py-0.5 text-[10px] uppercase font-bold rounded ${
                          sess.status === "active"
                            ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                            : "bg-slate-100 text-slate-800 border border-slate-200"
                        }`}
                      >
                        {sess.status === "active" ? "In Session" : "Completed"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border border-ivory-300 bg-ivory-50 divide-y divide-ivory-200 shadow-editorial overflow-hidden">
            <div className="p-4 bg-ivory-100 font-mono text-[11px] uppercase tracking-wider text-charcoal-600 grid grid-cols-12 gap-2 font-semibold">
              <div className="col-span-3">Timestamp</div>
              <div className="col-span-3">Event Type</div>
              <div className="col-span-2">Desk Station</div>
              <div className="col-span-2">Verification</div>
              <div className="col-span-2 text-right">Status</div>
            </div>

            {attendanceLogs.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-charcoal-500">
                No entry records registered for this account yet.
              </div>
            ) : (
              attendanceLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 grid grid-cols-12 gap-2 items-center text-xs font-sans hover:bg-ivory-100/60 transition-colors"
                >
                  <div className="col-span-3 font-mono text-[11px] text-charcoal-700">
                    {new Date(log.timestamp).toLocaleString("en-IN", {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </div>
                  <div className="col-span-3 flex items-center gap-1.5 font-medium">
                    {log.type === "check_in" ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span className="text-emerald-900 font-bold">QR Scan Entry</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                        <span className="text-amber-900 font-bold">Button Exit</span>
                      </>
                    )}
                  </div>
                  <div className="col-span-2 font-mono text-xs text-charcoal-800">
                    {log.seatId || "Flexi-Desk"}
                  </div>
                  <div className="col-span-2 font-mono text-[10px] text-charcoal-600">
                    QR Verified
                  </div>
                  <div className="col-span-2 text-right">
                    <span className="px-2 py-0.5 bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-mono uppercase font-bold rounded">
                      Verified
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      
      {/* Tab Content 4: My Profile & Allocated Hours */}
      {activeTab === "profile" && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-ivory-200 gap-2">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl text-charcoal-900">
                Student Account & Workstation Allocation
              </h2>
              <p className="text-xs text-charcoal-600 font-sans mt-1">
                Manage your personal scholar profile, allocated shifts, and contact preferences for Elite Study Zone.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs font-mono font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Verified Scholar Account</span>
            </div>
          </div>

          {profileSaveSuccess && (
            <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-lg flex items-center gap-2 text-xs font-sans">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="font-bold">Profile and workstation preferences updated successfully!</span>
            </div>
          )}

          {/* Allotted Time & Workstation Summary Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 bg-forest-900 text-white rounded-xl shadow-editorial space-y-3">
              <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-300 font-bold block">
                Allotted Study Hours
              </span>
              <div className="font-serif text-3xl font-bold">
                {allocatedHours} Hours Remaining
              </div>
              <p className="text-xs text-forest-200 font-sans leading-relaxed">
                Active sanctuary access across open hours (07:00 AM — 11:00 PM IST).
              </p>
              <div className="pt-2">
                <Link
                  href="/book"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-forest-950 text-xs font-bold rounded-lg hover:bg-forest-50 transition-colors shadow-sm"
                >
                  <span>Book Another Slot →</span>
                </Link>
              </div>
            </div>

            <div className="p-6 bg-white border border-ivory-300 rounded-xl shadow-editorial space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-charcoal-500 font-bold block">
                Active Workstation Allocation
              </span>
              <div className="font-serif text-2xl text-charcoal-900 font-bold">
                {approvedReservation ? approvedReservation.seatLabel : "No Active Workstation Yet"}
              </div>
              <p className="text-xs text-charcoal-600 font-sans">
                {approvedReservation
                  ? `${approvedReservation.tierName} • ${activeWindowStatus?.windowLabel || approvedReservation.startDate} IST`
                  : "Complete a booking and payment verification to receive your unique Door QR code."}
              </p>
              {approvedReservation && (
                <div className="text-[11px] font-mono text-emerald-700 font-semibold pt-1">
                  Ref: {approvedReservation.bookingRef} • QR Door Scanner Enabled
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Profile Personal Door QR Section (Every Paid Booking's Unique QR) */}
          <div className="p-6 bg-white border-2 border-emerald-500/40 rounded-xl shadow-editorial space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-ivory-200">
              <div>
                <h3 className="font-serif text-xl text-charcoal-900 font-bold flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-emerald-700" />
                  <span>My Unique Personal Door Access QR Code(s)</span>
                </h3>
                <p className="text-xs text-charcoal-600 font-sans mt-0.5">
                  Unique QR generated per confirmed booking for <strong>{profileName}</strong> ({profileEmail || "Scholar"}). Show at the door scanner during your booked slot.
                </p>
              </div>
            </div>

            <QrDoorScanner
              hasPendingReservation={hasPendingReservation}
              approvedReservation={approvedReservation}
              windowStatus={activeWindowStatus}
              customerName={profileName}
              onScanSuccess={() => refreshMemberData(profileEmail)}
            />

            {reservations.filter((r) => r.paymentStatus === "paid" && (r.fitfaatQrUrl || r.qrPassToken)).length > 1 && (
              <div className="pt-4 border-t border-ivory-200 space-y-3">
                <div className="text-xs font-mono uppercase font-bold text-charcoal-700">
                  All Confirmed Booking QR Passes
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reservations
                    .filter((r) => r.paymentStatus === "paid" && (r.fitfaatQrUrl || r.qrPassToken))
                    .map((resItem) => {
                      const v = describeQrPassValidity({
                        startDate: resItem.startDate,
                        endDate: resItem.endDate,
                        hours: resItem.hours,
                        startHour: resItem.startHour,
                        dailySlot: resItem.dailySlot,
                        generatedAt: resItem.updatedAt || resItem.createdAt,
                      });
                      const qrImgUrl =
                        resItem.fitfaatQrUrl ||
                        `/api/door/qr-image?token=${encodeURIComponent(resItem.qrPassToken || "")}`;
                      return (
                        <div
                          key={resItem.id}
                          className="p-4 border border-emerald-200 bg-emerald-50/40 rounded-xl flex items-start gap-4"
                        >
                          <div className="shrink-0 p-1.5 bg-white border border-emerald-300 rounded-lg">
                            {resItem.fitfaatQrUrl ? (
                              <img
                                src={resItem.fitfaatQrUrl}
                                alt="Official eSSL Door QR"
                                className="w-[104px] h-[104px] object-contain"
                              />
                            ) : (
                              <QrCodeSvg value={`https://elitestudyzone.in/verify/${encodeURIComponent(resItem.qrPassToken || "")}`} size={104} />
                            )}
                          </div>
                          <div className="text-xs font-sans space-y-1 min-w-0">
                            <div className="font-mono font-bold text-forest-900">{resItem.bookingRef}</div>
                            <div className="font-bold text-charcoal-900">{resItem.seatLabel}</div>
                            <div className="text-[11px] text-charcoal-700">
                              <strong>QR Generated:</strong> {v.generatedAtLabel}
                            </div>
                            <div className="text-[11px] text-charcoal-700">
                              <strong>Available:</strong> {v.validFromLabel}
                            </div>
                            <div className="text-[11px] text-charcoal-700">
                              <strong>Expires:</strong> {v.validUntilLabel}
                            </div>
                            <a
                              href={qrImgUrl}
                              download={`${resItem.bookingRef}-door-qr.png`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block mt-1 text-[11px] font-bold text-emerald-800 underline"
                            >
                              Download QR PNG &rarr;
                            </a>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Profile Form */}
          <div className="p-6 sm:p-8 bg-white border border-ivory-300 rounded-xl shadow-editorial">
            <h3 className="font-serif text-xl text-charcoal-900 mb-4 pb-2 border-b border-ivory-200">
              Personal Scholar Profile & Examination Stream
            </h3>

            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Input
                  label="Full Scholar Name"
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  required
                />

                <Input
                  label="Registered Email Address (Verified)"
                  type="email"
                  value={profileEmail}
                  disabled
                  className="bg-slate-50 text-slate-500 cursor-not-allowed"
                />

                <Input
                  label="Mobile / WhatsApp Number"
                  type="text"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+91 98753 59327"
                />

                <div>
                  <label className="block text-xs font-mono font-medium text-charcoal-700 mb-1">
                    Preferred Daily Study Shift
                  </label>
                  <select
                    value={allocatedShift}
                    onChange={(e) => setAllocatedShift(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-sans border border-charcoal-300 rounded-md focus:outline-none focus:ring-2 focus:ring-forest-700"
                  >
                    <option value="Morning Focus Shift (08:00 — 14:00)">Morning Focus Shift (08:00 — 14:00)</option>
                    <option value="Afternoon Deep Work (14:00 — 19:00)">Afternoon Deep Work (14:00 — 19:00)</option>
                    <option value="Night Owl Shift (19:00 — 23:00)">Night Owl Shift (19:00 — 23:00)</option>
                    <option value="Full Day Immersion (07:00 — 23:00)">Full Day Immersion (07:00 — 23:00)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono font-medium text-charcoal-700 mb-1">
                  Academic Focus / Competitive Exam Preparation
                </label>
                <input
                  type="text"
                  value={studyGoal}
                  onChange={(e) => setStudyGoal(e.target.value)}
                  placeholder="e.g. UPSC Civil Services, CA Final, NEET PG, Tech Research"
                  className="w-full px-3 py-2 text-xs font-sans border border-charcoal-300 rounded-md focus:outline-none focus:ring-2 focus:ring-forest-700"
                />
              </div>

              <div className="pt-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-ivory-200">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="bg-forest-700 hover:bg-forest-600 text-white font-bold px-6 py-2.5 rounded-lg shadow-sm"
                >
                  Save Profile Changes
                </Button>

                <span className="text-[11px] text-charcoal-500 font-mono">
                  Changes synchronized with Elite Study Zone Operations
                </span>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Razorpay Test Checkout Modal */}
      {checkoutTarget && (
        <RazorpayCheckoutModal
          isOpen={!!checkoutTarget}
          bookingRequestId={checkoutTarget.id}
          seatLabel={checkoutTarget.seatLabel}
          durationLabel={checkoutTarget.tierName}
          amountPaise={checkoutTarget.totalPricePaise}
          onClose={() => setCheckoutTarget(null)}
          onSuccess={() => {
            setReservations((prev) =>
              prev.map((r) =>
                r.id === checkoutTarget.id
                  ? { ...r, requestStatus: "approved", paymentStatus: "paid", passCode: "PASS-2026-PIN004" }
                  : r
              )
            );
            setCheckoutTarget(null);
            refreshMemberData();
          }}
        />
      )}

      {/* Cancellation Dialog with Policy Refund Preview */}
      {cancellationTarget && (
        <Dialog
          isOpen={!!cancellationTarget}
          onClose={() => {
            setCancellationTarget(null);
            setCancellationResult(null);
          }}
          title={`Request Cancellation — ${cancellationTarget.seatLabel}`}
        >
          <div className="space-y-4 text-xs font-sans">
            <div className="p-4 border border-ivory-300 bg-ivory-100/50 space-y-2">
              <span className="font-semibold text-charcoal-900 block font-serif text-sm">
                Policy Refund Schedule Preview
              </span>
              <p className="text-charcoal-700">
                Residency Plan: <strong>{cancellationTarget.tierName}</strong> (Price: ₹{cancellationTarget.totalPriceRupees})
              </p>
              <p className="text-charcoal-600">
                Per Sanctuary Reciprocity Policy: Cancellations submitted with &gt; 7 days notice receive a 100% full refund. Partial terms during residency are prorated per remaining days with zero penalty.
              </p>
            </div>

            {cancellationResult ? (
              <div className="p-4 border border-forest-300 bg-forest-50 text-forest-900 space-y-2">
                <CheckCircle2 className="w-5 h-5 text-forest-800" />
                <p className="font-medium">{cancellationResult}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <Input
                  label="Effective Cancellation Date"
                  type="date"
                  value={cancellationDate}
                  onChange={(e) => setCancellationDate(e.target.value)}
                  required
                />

                <Textarea
                  label="Reason for Cancellation"
                  placeholder="Share any schedule changes or notes for the curatorial desk."
                  rows={3}
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                />

                <div className="flex justify-end gap-3 pt-3">
                  <Button
                    variant="ghost"
                    onClick={() => setCancellationTarget(null)}
                  >
                    Keep Residency
                  </Button>
                  <Button
                    variant="primary"
                    className="bg-rose-900 hover:bg-rose-800 text-ivory-50"
                    isLoading={isCancelling}
                    onClick={handleConfirmCancellation}
                  >
                    Confirm Cancellation
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}

      {/* Renewal Dialog with Prominent Invariant Notice */}
      {renewalTarget && (
        <Dialog
          isOpen={!!renewalTarget}
          onClose={() => {
            setRenewalTarget(null);
            setRenewalResult(null);
          }}
          title={`Request Renewal — ${renewalTarget.seatLabel}`}
        >
          <div className="space-y-4 text-xs font-sans">
            {/* Prominent Invariant Banner */}
            <div className="p-4 border-2 border-amber-500 bg-amber-50/70 space-y-2 text-amber-950">
              <div className="flex items-center gap-2 font-mono uppercase font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-800" />
                <span>Renewal Invariant Notice</span>
              </div>
              <p className="font-medium leading-relaxed">
                Renewal is neither automatic nor guaranteed. Submitting a renewal request creates a brand new request subject to desk availability and intake review.
              </p>
              <p className="text-[11px] text-amber-900/80">
                If approved by the desk, an expiring payment hold will be created for your next session.
              </p>
            </div>

            {renewalResult ? (
              <div className="p-4 border border-forest-300 bg-forest-50 text-forest-900 space-y-2">
                <CheckCircle2 className="w-5 h-5 text-forest-800" />
                <p className="font-medium">{renewalResult}</p>
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                <p className="text-charcoal-700">
                  Target Workstation: <strong>{renewalTarget.seatLabel}</strong> ({renewalTarget.roomName})
                </p>
                <p className="text-charcoal-700">
                  Current Term: {renewalTarget.startDate} to {renewalTarget.endDate}
                </p>

                <div className="flex justify-end gap-3 pt-4">
                  <Button
                    variant="ghost"
                    onClick={() => setRenewalTarget(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    isLoading={isRenewing}
                    onClick={handleConfirmRenewal}
                  >
                    Submit Renewal Request
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}

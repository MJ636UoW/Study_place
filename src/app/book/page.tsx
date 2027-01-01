"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  Compass,
  ListFilter,
  Clock,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Lock,
  Sparkles,
  Calendar,
  Check,
  ChevronRight,
  ShieldCheck,
  Eye,
} from "lucide-react";
import {
  DurationType,
  DURATION_RULES,
  calculateEndDate,
  formatDisplayDate,
  formatDate,
  getIstDateAndHour,
  getTomorrowDateStr,
} from "@/lib/dateUtils";
import {
  getDefaultSplitSessions,
  validateSplitSessions,
  formatHour12Short,
  OPERATING_START_HOUR,
  OPERATING_END_HOUR,
  SPLIT_ELIGIBLE_MIN_HOURS,
  type BookingMode,
  type SplitSessionInput,
} from "@/lib/booking/splitSessions";
import {
  ShiftId,
  PlanTenure,
  SHIFTS,
  TENURES,
  DEFAULT_PRICING_MATRIX,
  getPlanPrice,
  LOCKER_RATES,
  LOCKERS_FIXTURE_15,
  generateLockersList,
  LockerItem,
} from "@/lib/pricingMatrix";
import {
  Seat,
  SeatAvailability,
  HoldResponse,
  bookingAdapter,
} from "@/lib/bookingAdapter";
import { SvgRoomMap } from "@/components/book/SvgRoomMap";
import { AccessibleSeatList } from "@/components/book/AccessibleSeatList";
import { SeatInspector } from "@/components/book/SeatInspector";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RazorpayCheckoutModal } from "@/components/payments/RazorpayCheckoutModal";
import { WorkstationVideoBar } from "@/components/media/SanctuaryTourShowcase";
import { motion } from "motion/react";

function BookContent() {
  const searchParams = useSearchParams();

  // Current Indian Standard Time (IST) Date and Hour
  const istInfo = useMemo(() => getIstDateAndHour(), []);

  // 1. Duration & Shift selection (Strictly 4 plans & 5 shifts)
  const initialDuration = (searchParams.get("duration") as PlanTenure) || "hour";
  const initialShift = (searchParams.get("shift") as ShiftId) || "deep_focus";

  const [tenure, setTenure] = useState<PlanTenure>(
    initialDuration === "week" || initialDuration === "month" || initialDuration === "weekend"
      ? initialDuration
      : "one_visit"
  );
  const [selectedShiftId, setSelectedShiftId] = useState<ShiftId>(
    SHIFTS.some((s) => s.id === initialShift) ? initialShift : "deep_focus"
  );

  // Selected shift definition
  const currentShift = useMemo(() => {
    return SHIFTS.find((s) => s.id === selectedShiftId) || SHIFTS[1];
  }, [selectedShiftId]);

  // Daily hours derived from shift
  const dailyHours = currentShift.hours;

  // Strict Restriction: Check if any slot can fit today strictly AFTER current hour (e.g. at 8:00 PM, slots must start > 8:00 PM)
  const canFitAnySlotToday = useMemo(() => {
    return [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].some(
      (h) => h > istInfo.currentHour && h + dailyHours <= 23
    );
  }, [istInfo.currentHour, dailyHours]);

  const earliestBookableDate = useMemo(() => {
    return canFitAnySlotToday ? istInfo.todayStr : getTomorrowDateStr(istInfo.todayStr);
  }, [canFitAnySlotToday, istInfo.todayStr]);

  // Commencement Date: Defaults to today (if slots available) or tomorrow (if today has concluded)
  const [startDate, setStartDate] = useState<string>(() => {
    const { todayStr, currentHour } = getIstDateAndHour();
    const canFit = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].some(
      (h) => h > currentHour && h + 4 <= 23
    );
    return canFit ? todayStr : getTomorrowDateStr(todayStr);
  });

  const [startHour, setStartHour] = useState<number>(() => {
    const { currentHour } = getIstDateAndHour();
    const upcoming = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].find(
      (h) => h > currentHour && h + 4 <= 23
    );
    return upcoming || 8;
  });

  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [isReturningMember, setIsReturningMember] = useState<boolean>(false);

  // Locker Selection State
  const [withLocker, setWithLocker] = useState<boolean>(false);
  const [selectedLockerId, setSelectedLockerId] = useState<string>("locker-02");

  // Custom Admin Layout & Images State
  const [seatCustomImages, setSeatCustomImages] = useState<Record<string, string>>({});
  const [lockerCustomImages, setLockerCustomImages] = useState<Record<string, string>>({});
  const [lockerLayoutImage, setLockerLayoutImage] = useState<string>("/workstations/seat-10.jpg");
  const [workstationLayoutImage, setWorkstationLayoutImage] = useState<string>("/room-layout.png");
  const [isLockerLayoutModalOpen, setIsLockerLayoutModalOpen] = useState<boolean>(false);
  const [fitfaatSlotStatus, setFitfaatSlotStatus] = useState<{
    seatId: string;
    available: boolean;
    message: string;
  } | null>(null);

  // Format hour label
  const formatHourLabel = (h: number) => {
    if (h < 12) return `${h.toString().padStart(2, "0")}:00 AM`;
    if (h === 12) return "12:00 PM";
    return `${(h - 12).toString().padStart(2, "0")}:00 PM`;
  };

  const endHour = Math.min(23, startHour + dailyHours);
  const canSplitBooking = dailyHours > SPLIT_ELIGIBLE_MIN_HOURS;
  const [bookingMode, setBookingMode] = useState<BookingMode>("continuous");
  const [splitSessionInputs, setSplitSessionInputs] = useState<SplitSessionInput[]>(() =>
    getDefaultSplitSessions(10)
  );

  // Reset to continuous when switching to <= 5 hrs; seed sensible split defaults when switching to > 5 hrs
  useEffect(() => {
    if (!canSplitBooking) {
      setBookingMode("continuous");
    } else {
      setSplitSessionInputs(getDefaultSplitSessions(dailyHours));
    }
  }, [canSplitBooking, dailyHours]);

  // Strict Restriction: Check which hours are valid for the selected date
  const isSelectedDateToday = startDate === istInfo.todayStr;

  const splitValidation = useMemo(() => {
    if (!canSplitBooking || bookingMode !== "split") return null;
    return validateSplitSessions({
      sessions: splitSessionInputs,
      expectedTotalHours: dailyHours,
      isToday: isSelectedDateToday,
      currentHour: istInfo.currentHour,
    });
  }, [canSplitBooking, bookingMode, splitSessionInputs, dailyHours, isSelectedDateToday, istInfo.currentHour]);

  const activeSplitSessions = useMemo(
    () => (canSplitBooking && bookingMode === "split" && splitValidation?.valid ? splitValidation.sessions : []),
    [canSplitBooking, bookingMode, splitValidation]
  );
  const activeSplitKey = useMemo(() => JSON.stringify(activeSplitSessions), [activeSplitSessions]);

  const timeSlotLabel =
    canSplitBooking && bookingMode === "split" && splitValidation?.summaryLabel
      ? `Split: ${splitValidation.summaryLabel}`
      : `${formatHourLabel(startHour)} — ${formatHourLabel(endHour)} (${dailyHours} hrs daily)`;

  const availableHours = useMemo(() => {
    const ALL_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    return ALL_HOURS.map((h) => {
      // If booking for today, slots at or before the current hour are completely passed / disabled
      const isPast = isSelectedDateToday && h <= istInfo.currentHour;
      const exceedsClosing = h + dailyHours > 23;
      const canFit = !isPast && !exceedsClosing;
      return {
        hour: h,
        isPast,
        exceedsClosing,
        canFit,
      };
    });
  }, [isSelectedDateToday, istInfo.currentHour, dailyHours]);

  // Keep startHour pointing to a valid future slot
  useEffect(() => {
    const currentHourObj = availableHours.find((item) => item.hour === startHour);
    if (!currentHourObj || !currentHourObj.canFit) {
      const firstValid = availableHours.find((item) => item.canFit);
      if (firstValid) {
        setStartHour(firstValid.hour);
      } else if (isSelectedDateToday) {
        // Today has no slots left for this duration -> advance to tomorrow
        const tomorrow = getTomorrowDateStr(istInfo.todayStr);
        setStartDate(tomorrow);
        setStartHour(8);
      }
    }
  }, [availableHours, startHour, isSelectedDateToday, istInfo.todayStr]);

  // Live admin-managed pricing state (synced from /api/admin/settings)
  const [pricingMatrix, setPricingMatrix] = useState(DEFAULT_PRICING_MATRIX);
  const [lockerRates, setLockerRates] = useState(LOCKER_RATES);
  const [oneTimeRegFee, setOneTimeRegFee] = useState<number>(200);

  // Pricing calculations
  const basePlanPrice = useMemo(() => {
    return getPlanPrice(selectedShiftId, tenure, pricingMatrix);
  }, [selectedShiftId, tenure, pricingMatrix]);

  // One-time registration fee: ₹0 for one_visit; dynamic fee for week, month, weekend (waived for renewals)
  const isRegistrationApplicable = tenure !== "one_visit" && !isReturningMember;
  const registrationFee = isRegistrationApplicable ? oneTimeRegFee : 0;

  // Locker fee
  const lockerFee = withLocker ? lockerRates[tenure] : 0;

  // Total amount payable
  const totalPayableAmount = basePlanPrice + registrationFee + lockerFee;

  // Map PlanTenure to dateUtils DurationType
  const durationTypeForEngine: DurationType = useMemo(() => {
    if (tenure === "one_visit") return "hour";
    if (tenure === "week") return "week";
    if (tenure === "month") return "month";
    if (tenure === "weekend") return "weekend";
    return "hour";
  }, [tenure]);

  // Calculated End Date
  const calculatedEndDate = useMemo(() => {
    return calculateEndDate(startDate, durationTypeForEngine);
  }, [startDate, durationTypeForEngine]);

  // 2. Data State from Replaceable Adapter
  const [availabilities, setAvailabilities] = useState<SeatAvailability[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // 3. Selection & Inspector State
  const [selectedSeat, setSelectedSeat] = useState<Seat | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);

  // Authentication gate state
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  // 4. Request / Hold Submission State (No hardcoded names, dynamic from session)
  const [isHoldDialogOpen, setIsHoldDialogOpen] = useState<boolean>(false);
  const [isSubmittingHold, setIsSubmittingHold] = useState<boolean>(false);
  const [guestName, setGuestName] = useState<string>("");
  const [guestEmail, setGuestEmail] = useState<string>("");
  const [guestPhone, setGuestPhone] = useState<string>("");
  const [guestNotes, setGuestNotes] = useState<string>("");
  const [holdFormError, setHoldFormError] = useState<string | null>(null);
  const [holdResult, setHoldResult] = useState<HoldResponse | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);

  // Detect mobile viewport & enforce strict student authentication
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);

    if (typeof window !== "undefined") {
      const regPaid = localStorage.getItem("esz_student_registration_fee_paid") === "true";
      if (regPaid) setIsReturningMember(true);
    }

    // Strict Auth Verification: Unauthenticated students are directed to login/register first
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.authenticated && d?.user) {
          setIsAuthenticated(true);
          setIsAuthChecking(false);
          setGuestName(d.user.name || "");
          setGuestEmail(d.user.email || "");
          if (d.user.phone) setGuestPhone(d.user.phone);
          if (d.user.allottedHours > 0 || d.user.usedHours > 0) {
            setIsReturningMember(true);
          }
        } else {
          // Check client cookies fallback
          const cookies = document.cookie;
          const emailMatch = cookies.match(/esz_student_email=([^;]+)/);
          const nameMatch = cookies.match(/esz_student_name=([^;]+)/);
          if (emailMatch) {
            setIsAuthenticated(true);
            setIsAuthChecking(false);
            setGuestEmail(decodeURIComponent(emailMatch[1]));
            if (nameMatch) setGuestName(decodeURIComponent(nameMatch[1]));
          } else {
            // Unauthenticated -> redirect to login with return path
            setIsAuthenticated(false);
            setIsAuthChecking(false);
            const currentPath = window.location.pathname + window.location.search;
            window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
          }
        }
      })
      .catch(() => {
        const cookies = document.cookie;
        const emailMatch = cookies.match(/esz_student_email=([^;]+)/);
        if (emailMatch) {
          setIsAuthenticated(true);
          setIsAuthChecking(false);
          setGuestEmail(decodeURIComponent(emailMatch[1]));
          const nameMatch = cookies.match(/esz_student_name=([^;]+)/);
          if (nameMatch) setGuestName(decodeURIComponent(nameMatch[1]));
        } else {
          setIsAuthenticated(false);
          setIsAuthChecking(false);
          const currentPath = window.location.pathname + window.location.search;
          window.location.href = `/login?redirect=${encodeURIComponent(currentPath)}`;
        }
      });

    // Load live FitFaat Library Catalog (Memberships, Shift Hours & Desks)
    fetch("/api/fitfaat/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    // Load custom seat/locker images and live pricing config saved by admin
    const fetchLiveSettings = () => {
      fetch("/api/admin/settings", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.settings) {
            if (d.settings.seatCustomImages) setSeatCustomImages(d.settings.seatCustomImages);
            if (d.settings.lockerCustomImages) setLockerCustomImages(d.settings.lockerCustomImages);
            if (d.settings.lockerLayoutImage) setLockerLayoutImage(d.settings.lockerLayoutImage);
            if (d.settings.workstationLayoutImage) setWorkstationLayoutImage(d.settings.workstationLayoutImage);
            if (Array.isArray(d.settings.pricingMatrix) && d.settings.pricingMatrix.length > 0) {
              setPricingMatrix(d.settings.pricingMatrix);
            }
            if (d.settings.lockerRates && typeof d.settings.lockerRates === "object") {
              setLockerRates(d.settings.lockerRates);
            }
            if (typeof d.settings.oneTimeRegistrationFee === "number") {
              setOneTimeRegFee(d.settings.oneTimeRegistrationFee);
            }
          }
        })
        .catch(() => {});
    };

    fetchLiveSettings();
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") fetchLiveSettings();
    };
    window.addEventListener("focus", fetchLiveSettings);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      window.removeEventListener("resize", checkMobile);
      window.removeEventListener("focus", fetchLiveSettings);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, []);

  // Query Replaceable Adapter whenever dates or time change, or when tab regains focus
  useEffect(() => {
    let cancelled = false;
    const loadAvailability = (showLoader: boolean) => {
      if (showLoader) setIsLoading(true);
      setError(null);

      bookingAdapter
        .checkAvailability({
          startDate,
          endDate: calculatedEndDate,
          duration: durationTypeForEngine,
          hours: dailyHours,
          startHour: activeSplitSessions.length > 0 ? activeSplitSessions[0].startHour : startHour,
          dailySlot: timeSlotLabel,
          splitSessions: activeSplitSessions.length > 0 ? activeSplitSessions : undefined,
        })
        .then((data) => {
          if (!cancelled) {
            setAvailabilities(data);
            setIsLoading(false);
            setSelectedSeat((prev) => {
              if (!prev) return null;
              const updated = data.find((d) => d.seat.id === prev.id);
              if (updated && updated.status !== "available") {
                setIsInspectorOpen(false);
                return null;
              }
              return prev;
            });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setError("Failed to query sanctuary availability. Adapter error.");
            setIsLoading(false);
          }
        });
    };

    loadAvailability(true);

    const handleFocusRefresh = () => {
      if (document.visibilityState === "visible") {
        loadAvailability(false);
      }
    };
    window.addEventListener("focus", handleFocusRefresh);
    document.addEventListener("visibilitychange", handleFocusRefresh);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleFocusRefresh);
      document.removeEventListener("visibilitychange", handleFocusRefresh);
    };
  }, [startDate, calculatedEndDate, durationTypeForEngine, startHour, dailyHours, timeSlotLabel, activeSplitKey]);

  // Handle seat selection + real-time FitFaat availability check
  const handleSelectSeat = (seat: Seat) => {
    const liveMatch = availabilities.find((a) => a.seat.id === seat.id);
    if (liveMatch && liveMatch.status !== "available") {
      return;
    }
    setSelectedSeat(seat);
    setIsInspectorOpen(true);
    setFitfaatSlotStatus(null);

    fetch("/api/fitfaat/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planText: `${tenure} ${currentShift.name}`,
        hours: dailyHours,
        seatId: seat.id,
        lockerId: withLocker ? selectedLockerId : undefined,
        startDate,
        startHour,
        dailySlot: timeSlotLabel,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.isSeatAvailable === "boolean") {
          setFitfaatSlotStatus({
            seatId: seat.id,
            available: d.isSeatAvailable,
            message: d.apiMessage || (d.isSeatAvailable ? "Slot available in FitFaat" : "Slot occupied in FitFaat"),
          });
        }
      })
      .catch(() => {});
  };

  // Quick date presets (strictly preventing past dates & enforcing same-day availability)
  const handleDatePreset = (daysFromNow: number) => {
    if (daysFromNow === 0 && !canFitAnySlotToday) {
      setStartDate(getTomorrowDateStr(istInfo.todayStr));
      return;
    }
    const [y, m, d] = istInfo.todayStr.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    target.setDate(target.getDate() + daysFromNow);
    const yr = target.getFullYear();
    const mo = String(target.getMonth() + 1).padStart(2, "0");
    const da = String(target.getDate()).padStart(2, "0");
    setStartDate(`${yr}-${mo}-${da}`);
  };

  // Merge admin-uploaded custom photos into availability records
  const enrichedAvailabilities = useMemo(() => {
    return availabilities.map((item) => {
      const customImg = seatCustomImages[item.seat.id];
      if (customImg) {
        return {
          ...item,
          seat: {
            ...item.seat,
            photoUrl: customImg,
            hasExactPhoto: true,
          },
        };
      }
      return item;
    });
  }, [availabilities, seatCustomImages]);

  // Pre-select workstation if linked from Homepage (?seat=seat-10 or ?seat=10)
  const initialSeatParam = searchParams.get("seat");
  useEffect(() => {
    if (!initialSeatParam || enrichedAvailabilities.length === 0 || selectedSeat) return;
    const match = enrichedAvailabilities.find(
      (a) =>
        a.seat.id === initialSeatParam ||
        a.seat.seatNumber === initialSeatParam.replace(/^seat-0?/, "")
    );
    if (match && match.status === "available") {
      setSelectedSeat(match.seat);
      setIsInspectorOpen(true);
    }
  }, [initialSeatParam, enrichedAvailabilities, selectedSeat]);

  // Selected seat availability details
  const selectedAvailability = useMemo(() => {
    if (!selectedSeat) return null;
    return enrichedAvailabilities.find((a) => a.seat.id === selectedSeat.id) || null;
  }, [selectedSeat, enrichedAvailabilities]);

  // Total available count
  const availableCount = useMemo(() => {
    return enrichedAvailabilities.filter((a) => a.status === "available").length;
  }, [enrichedAvailabilities]);

  // 15 Lockers list with admin uploaded custom photos
  const lockersList = useMemo(() => {
    return generateLockersList(15, lockerCustomImages);
  }, [lockerCustomImages]);

  // Selected locker item
  const selectedLocker = useMemo(() => {
    return lockersList.find((l) => l.id === selectedLockerId) || lockersList[1] || lockersList[0];
  }, [selectedLockerId, lockersList]);

  // Selected seat with admin-uploaded custom photo override
  const inspectedSeat = useMemo(() => {
    if (!selectedSeat) return null;
    const customPhoto = seatCustomImages[selectedSeat.id];
    if (customPhoto) {
      return { ...selectedSeat, photoUrl: customPhoto };
    }
    return selectedSeat;
  }, [selectedSeat, seatCustomImages]);

  // Submit Hold Simulation
  const handleConfirmHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeat) return;

    const cleanName = guestName.trim();
    const cleanEmail = guestEmail.trim();
    const cleanPhoneDigits = guestPhone.replace(/\D/g, "").slice(-10);

    if (cleanName.length < 2) {
      setHoldFormError("Please enter the student's full name.");
      return;
    }
    if (!cleanEmail.includes("@")) {
      setHoldFormError("Please enter a valid contact email address for Door QR delivery.");
      return;
    }
    if (cleanPhoneDigits.length !== 10) {
      setHoldFormError("Please enter a valid 10-digit WhatsApp mobile number (required for FitFaat & eSSL Door QR pass).");
      return;
    }
    if (canSplitBooking && bookingMode === "split" && (!splitValidation || !splitValidation.valid)) {
      setHoldFormError(splitValidation?.error || "Please complete your split session schedule before proceeding.");
      return;
    }

    setHoldFormError(null);
    setIsSubmittingHold(true);
    try {
      const res = await bookingAdapter.submitHold({
        seatId: selectedSeat.seatNumber,
        startDate,
        endDate: calculatedEndDate,
        duration: durationTypeForEngine,
        guestName: cleanName,
        guestEmail: cleanEmail,
        specialRequests: `${guestNotes} | Phone: ${cleanPhoneDigits} | Time: ${timeSlotLabel} | Locker: ${withLocker ? selectedLocker.label : "None"}`,
      });

      res.totalPrice = totalPayableAmount;
      setHoldResult(res);
      setIsSubmittingHold(false);
    } catch {
      setIsSubmittingHold(false);
      setHoldFormError("Error submitting hold request. Please try again.");
    }
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full border-4 border-forest-800 border-t-transparent animate-spin" />
        <div className="space-y-1">
          <h2 className="font-serif text-2xl font-bold text-charcoal-900">
            Checking Scholar Authentication
          </h2>
          <p className="text-xs font-mono text-charcoal-600">
            Verifying your student profile and security credentials…
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center space-y-4 max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-forest-50 border border-forest-300 flex items-center justify-center text-forest-800">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="font-serif text-2xl font-bold text-charcoal-900">
            Student Login Required
          </h2>
          <p className="text-xs text-charcoal-700 font-sans leading-relaxed">
            Please log in or register your student account first to book workstation seats and activate your time-slot QR Door Scanner access.
          </p>
        </div>
        <Link
          href={`/login?redirect=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname + window.location.search : "/book")}`}
          className="w-full py-3.5 bg-forest-800 text-white font-mono text-xs uppercase tracking-widest font-bold rounded-lg hover:bg-forest-700 transition-colors shadow-md text-center block"
        >
          Sign In / Register Now →
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-10">
      {searchParams.get("payment_error") && (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl text-rose-950 text-xs sm:text-sm font-sans flex items-center gap-2.5 shadow-sm">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>
            <strong>Payment Not Completed:</strong> Your PhonePe / gateway payment was cancelled or failed. No Door QR Pass was generated—please select your slot and try again.
          </span>
        </div>
      )}
      {/* =========================================================================
          HEADER: THE STEP FLOW
          ========================================================================= */}
      <div className="max-w-3xl space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-ivory-100 border border-ivory-300 text-[11px] font-mono uppercase tracking-widest text-amber-800 rounded-full font-bold">
          <Sparkles className="w-3.5 h-3.5 text-amber-700" />
          <span>Elite Study Zone &bull; Workstation Intake</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl text-charcoal-900 tracking-tight font-bold">
          Reserve Your Workstation Seat
        </h1>
        <p className="font-sans text-sm sm:text-base text-charcoal-700 leading-relaxed">
          Select plan → choose daily hours & preferred time → select start date → pick workstation & optional locker.
        </p>
      </div>

      {/* =========================================================================
          STEP 1: MEMBERSHIP DURATION (Strictly 4 Plans)
          Hourly Plan, Weekly Plan, Monthly Plan, Weekend Plan
          ========================================================================= */}
      <div className="p-6 sm:p-8 border border-ivory-300 bg-white rounded-2xl shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-ivory-200 gap-2">
          <div>
            <span className="text-[10px] uppercase font-mono text-amber-800 tracking-wider font-bold">
              Step 1 &bull; Plan Duration
            </span>
            <h2 className="font-serif text-xl sm:text-2xl text-charcoal-900 font-bold">
              Choose Membership Duration
            </h2>
          </div>
          <div className="text-xs font-mono text-charcoal-500">
            Center hours: 07:00 AM — 11:00 PM Daily
          </div>
        </div>

        {/* 4 Plan Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {TENURES.map((t) => {
            const isSelected = tenure === t.id;
            const price = getPlanPrice(selectedShiftId, t.id, pricingMatrix);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTenure(t.id)}
                className={`p-4 border-2 rounded-xl text-left transition-all min-h-[90px] flex flex-col justify-between ${
                  isSelected
                    ? "border-forest-800 bg-forest-50/70 ring-2 ring-forest-700 shadow-md"
                    : "border-ivory-200 bg-ivory-50/50 hover:border-ivory-400 hover:bg-ivory-100/60"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-base font-bold text-charcoal-900">
                      {t.name}
                    </span>
                    {isSelected && (
                      <span className="w-2.5 h-2.5 rounded-full bg-forest-700" />
                    )}
                  </div>
                  <div className="text-xs text-charcoal-600 font-sans mt-0.5">
                    {t.sublabel}
                  </div>
                </div>
                <div className="pt-2 text-sm font-mono font-bold text-forest-800">
                  ₹{price} <span className="text-[11px] font-normal text-charcoal-500">({currentShift.name})</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* =========================================================================
            STEP 2: ACCESS PER DAY / HOURS SELECTION
            Strictly 2 hrs, 3 hrs, 5 hrs, 10 hrs, 15 hrs (Full Day)
            ========================================================================= */}
        <div className="pt-4 border-t border-ivory-200 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs uppercase font-mono text-charcoal-800 tracking-wider font-bold">
              Step 2 &bull; Select Access Hours Per Day ({dailyHours} hrs)
            </label>
            <span className="text-xs font-mono text-forest-800 font-bold bg-forest-50 px-2.5 py-0.5 rounded border border-forest-200">
              {currentShift.name}: {currentShift.hours} Hours Access
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {SHIFTS.map((shift) => {
              const isSelected = selectedShiftId === shift.id;
              const shiftPrice = getPlanPrice(shift.id, tenure, pricingMatrix);
              return (
                <button
                  key={shift.id}
                  type="button"
                  onClick={() => {
                    setSelectedShiftId(shift.id);
                    if (startHour + shift.hours > 23) {
                      setStartHour(Math.max(7, 23 - shift.hours));
                    }
                  }}
                  className={`p-3.5 border rounded-xl text-left transition-all ${
                    isSelected
                      ? "border-forest-800 bg-forest-800 text-white shadow-md ring-2 ring-forest-600"
                      : "border-ivory-300 bg-white hover:bg-ivory-50 text-charcoal-900"
                  }`}
                >
                  <div className="font-serif font-bold text-sm">
                    {shift.name}
                  </div>
                  <div className={`text-xs font-mono font-bold mt-1 ${isSelected ? "text-amber-200" : "text-forest-700"}`}>
                    {shift.hours} hrs/day
                  </div>
                  <div className={`text-xs font-mono mt-1 ${isSelected ? "text-white" : "text-charcoal-700"}`}>
                    ₹{shiftPrice}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* =========================================================================
            STEP 3: PREFERRED START TIME & END TIME SELECTION
            Custom scroller & dropdown to select exact arrival slot
            ========================================================================= */}
        <div className="pt-4 border-t border-ivory-200 p-4 sm:p-5 bg-ivory-50/70 border border-ivory-200 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-mono uppercase font-bold text-charcoal-900 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-forest-800" />
              <span>Preferred Start & End Time Slot (07:00 AM — 11:00 PM)</span>
            </span>
            <span className="text-xs font-mono text-forest-900 font-bold bg-white px-3 py-1 rounded-md border border-ivory-300 shadow-sm">
              Selected Slot: {timeSlotLabel}
            </span>
          </div>

          {/* Booking Mode Toggle (ONLY shown when duration > 5 hours) */}
          {canSplitBooking && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
              <button
                type="button"
                onClick={() => setBookingMode("continuous")}
                className={`p-3 border-2 rounded-xl text-left transition-all ${
                  bookingMode === "continuous"
                    ? "border-forest-800 bg-white ring-2 ring-forest-600 shadow-sm"
                    : "border-ivory-300 bg-white/60 hover:bg-white"
                }`}
              >
                <div className="font-serif text-sm font-bold text-charcoal-900">Continuous Booking</div>
                <div className="text-[11px] font-sans text-charcoal-600">
                  {dailyHours} consecutive hours in one single session
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBookingMode("split");
                  setSplitSessionInputs(getDefaultSplitSessions(dailyHours));
                }}
                className={`p-3 border-2 rounded-xl text-left transition-all ${
                  bookingMode === "split"
                    ? "border-forest-800 bg-white ring-2 ring-forest-600 shadow-sm"
                    : "border-ivory-300 bg-white/60 hover:bg-white"
                }`}
              >
                <div className="font-serif text-sm font-bold text-charcoal-900">
                  Split Booking / Flexible Time Slots
                </div>
                <div className="text-[11px] font-sans text-charcoal-600">
                  Divide {dailyHours} hours across multiple sessions on the same day
                </div>
              </button>
            </div>
          )}

          {canSplitBooking && bookingMode === "split" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="font-bold text-charcoal-800">
                  Total Booking Duration: {dailyHours} Hours
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded border font-bold ${
                      splitValidation?.valid
                        ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                        : "bg-amber-50 text-amber-800 border-amber-300"
                    }`}
                  >
                    Allocated: {splitValidation?.totalAllocatedHours ?? 0}/{dailyHours} Hours
                  </span>
                  <span className="px-2.5 py-0.5 rounded border bg-white text-charcoal-700 border-ivory-300">
                    Remaining: {splitValidation?.remainingHours ?? dailyHours} Hours
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {splitSessionInputs.map((sess, idx) => {
                  const dur = Math.max(0, sess.endHour - sess.startHour);
                  return (
                    <div
                      key={idx}
                      className="p-3 bg-white border border-ivory-300 rounded-xl flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
                    >
                      <div className="font-mono text-xs font-bold text-forest-900 shrink-0">
                        Session {idx + 1}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                        <label className="flex items-center gap-1.5">
                          <span className="text-charcoal-500">Start:</span>
                          <select
                            value={sess.startHour}
                            onChange={(e) => {
                              const nextStart = Number(e.target.value);
                              setSplitSessionInputs((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        startHour: nextStart,
                                        endHour: Math.max(nextStart + 1, item.endHour),
                                      }
                                    : item
                                )
                              );
                            }}
                            className="px-2 py-1.5 border border-ivory-300 rounded-lg bg-ivory-50 text-charcoal-900 font-bold"
                          >
                            {Array.from(
                              { length: OPERATING_END_HOUR - OPERATING_START_HOUR },
                              (_, k) => OPERATING_START_HOUR + k
                            ).map((h) => (
                              <option key={h} value={h}>
                                {formatHour12Short(h)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span className="text-charcoal-500">End:</span>
                          <select
                            value={sess.endHour}
                            onChange={(e) => {
                              const nextEnd = Number(e.target.value);
                              setSplitSessionInputs((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, endHour: nextEnd } : item
                                )
                              );
                            }}
                            className="px-2 py-1.5 border border-ivory-300 rounded-lg bg-ivory-50 text-charcoal-900 font-bold"
                          >
                            {Array.from(
                              { length: OPERATING_END_HOUR - OPERATING_START_HOUR },
                              (_, k) => OPERATING_START_HOUR + k + 1
                            ).map((h) => (
                              <option key={h} value={h}>
                                {formatHour12Short(h)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <span className="px-2 py-1 bg-forest-50 border border-forest-200 rounded text-forest-900 font-bold">
                          {dur} {dur === 1 ? "hr" : "hrs"}
                        </span>
                        {splitSessionInputs.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplitSessionInputs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-rose-700 hover:underline font-bold text-[11px]"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const lastEnd = splitSessionInputs.reduce(
                      (max, s) => Math.max(max, s.endHour),
                      OPERATING_START_HOUR
                    );
                    const nextStart = Math.min(OPERATING_END_HOUR - 1, Math.max(OPERATING_START_HOUR, lastEnd + 1));
                    const rem = Math.max(1, splitValidation?.remainingHours || 1);
                    const nextEnd = Math.min(OPERATING_END_HOUR, nextStart + rem);
                    setSplitSessionInputs((prev) => [...prev, { startHour: nextStart, endHour: nextEnd }]);
                  }}
                  className="px-3 py-1.5 bg-white border border-forest-700 text-forest-800 rounded-lg text-xs font-mono font-bold hover:bg-forest-50"
                >
                  + Add Session
                </button>
                <span className="text-[11px] font-sans text-charcoal-600">
                  Gaps between sessions are free and not counted as booked hours.
                </span>
              </div>

              {splitValidation && !splitValidation.valid && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg text-xs font-sans text-rose-900 font-semibold">
                  {splitValidation.error}
                </div>
              )}
            </div>
          ) : (
            /* Start Hour Horizontal Selector with Same-Day Time Lock */
            <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-charcoal-600">
                Select Start Time:
              </span>
              {isSelectedDateToday && (
                <span className="text-[10px] font-mono text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                  ⚡ Advance Booking: Only slots starting after {formatHourLabel(istInfo.currentHour)} available today
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
              {availableHours.map(({ hour: h, isPast, exceedsClosing, canFit }) => {
                const isSelected = startHour === h;
                return (
                  <button
                    key={h}
                    type="button"
                    disabled={!canFit}
                    onClick={() => setStartHour(h)}
                    title={isPast ? "Slot has already passed today" : exceedsClosing ? "Exceeds 11:00 PM closing" : undefined}
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-lg whitespace-nowrap transition-all flex-shrink-0 flex flex-col items-center justify-center ${
                      isSelected
                        ? "bg-forest-800 text-white shadow-md ring-2 ring-forest-600 scale-105"
                        : canFit
                        ? "bg-white text-charcoal-800 border border-ivory-300 hover:bg-forest-50"
                        : "bg-slate-100 text-slate-400 border border-slate-200 opacity-40 cursor-not-allowed"
                    }`}
                  >
                    <span>{formatHourLabel(h)}</span>
                    {isPast && (
                      <span className="text-[8px] font-sans font-semibold text-rose-500 uppercase tracking-tighter">
                        Passed
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Slot Summary */}
          <div className="p-3 bg-white border border-ivory-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
            <div>
              <span className="text-charcoal-500">Calculated Daily Interval: </span>
              <strong className="text-forest-900">{timeSlotLabel}</strong>
            </div>
            <div className="text-charcoal-600">
              Real-time seat availability updates for this window
            </div>
          </div>
        </div>

        {/* =========================================================================
            START DATE & CALENDAR RULES (STRICTLY NO PAST DATES)
            ========================================================================= */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-4 border-t border-ivory-200 items-end">
          <div className="md:col-span-4 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="start-date-input" className="block text-xs uppercase font-mono text-charcoal-700 tracking-wider font-bold">
                Commencement Date
              </label>
              <span className="text-[10px] font-mono text-emerald-800 font-bold">
                Strict: Future / Today Only
              </span>
            </div>
            <input
              id="start-date-input"
              type="date"
              min={earliestBookableDate}
              value={startDate}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                if (val < earliestBookableDate) {
                  setStartDate(earliestBookableDate);
                  return;
                }
                setStartDate(val);
              }}
              className="w-full px-3.5 py-2.5 min-h-[44px] bg-white text-charcoal-900 border border-ivory-300 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-forest-800 shadow-sm"
            />
            <div className="flex items-center gap-2 text-[10px] font-mono text-charcoal-600">
              <span>Quick:</span>
              <button
                type="button"
                disabled={!canFitAnySlotToday}
                onClick={() => handleDatePreset(0)}
                className={`underline ${canFitAnySlotToday ? "hover:text-forest-900" : "text-slate-400 cursor-not-allowed line-through"}`}
                title={canFitAnySlotToday ? "Book today" : "Today's remaining hours have closed"}
              >
                {canFitAnySlotToday ? "Today" : "Today (Closed)"}
              </button>
              <span>&bull;</span>
              <button
                type="button"
                onClick={() => handleDatePreset(1)}
                className="underline hover:text-forest-900"
              >
                Tomorrow
              </button>
              <span>&bull;</span>
              <button
                type="button"
                onClick={() => handleDatePreset(7)}
                className="underline hover:text-forest-900"
              >
                +1 Week
              </button>
            </div>
          </div>

          <div className="md:col-span-8 p-4 bg-ivory-100/80 border border-ivory-300 rounded-xl text-xs font-sans space-y-1">
            <div className="flex items-center justify-between text-charcoal-700 font-mono text-[11px] uppercase">
              <span className="flex items-center gap-1.5 font-bold">
                <Calendar className="w-3.5 h-3.5 text-forest-800" />
                <span>Calculated Membership Tenure</span>
              </span>
              <span className="text-forest-800 font-bold">{tenure.toUpperCase()} PLAN</span>
            </div>
            <div className="text-sm font-serif text-charcoal-900 font-bold">
              {formatDisplayDate(startDate)} → {formatDisplayDate(calculatedEndDate)}
            </div>
            <p className="text-[11px] text-charcoal-600">
              {tenure === "one_visit" && "Valid for single focus session on chosen day."}
              {tenure === "week" && "7 consecutive days of dedicated desk access."}
              {tenure === "month" && "30 continuous calendar days with QR door scanner access."}
              {tenure === "weekend" && "8 weekend days (all Saturdays & Sundays across 4 weeks)."}
            </p>
          </div>
        </div>

        {/* =========================================================================
            REGISTRATION FEE BANNER
            ₹0 for One Visit; +₹{oneTimeRegFee} for Weekly, Monthly, Weekend (waived on renewal)
            ========================================================================= */}
        {tenure !== "one_visit" && (
          <div className="p-4 bg-emerald-50/90 border border-emerald-300 rounded-xl text-xs font-mono space-y-1.5">
            <div className="flex items-center justify-between text-emerald-950 font-bold">
              <span>One-Time Member Registration Fee:</span>
              <span>
                {isReturningMember ? (
                  <strong className="text-emerald-700">₹0 (Waived — Returning Member Renewal)</strong>
                ) : (
                  <strong className="text-emerald-900">+₹{oneTimeRegFee} INR (First-time members only)</strong>
                )}
              </span>
            </div>
            <p className="text-[11px] text-emerald-800">
              {isReturningMember
                ? "✓ Renewal verified: You are an existing member, registration fee is permanently ₹0."
                : "ℹ️ Registration fee applies once to Weekly, Monthly, and Weekend plans and is permanently waived on all future renewals."}
            </p>
          </div>
        )}

        {/* =========================================================================
            LOCKER BOOKING AND PRICING (With Locker / Without Locker)
            Display all lockers #01 to #24 with availability status
            ========================================================================= */}
        <div className="pt-4 border-t border-ivory-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase font-mono text-amber-800 tracking-wider font-bold">
                Optional Add-on &bull; Storage Locker
              </span>
              <h3 className="font-serif text-lg font-bold text-charcoal-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-forest-800" />
                <span>Dedicated Personal Storage Locker</span>
              </h3>
            </div>
            <div className="text-xs font-mono text-charcoal-600">
              Rate for {tenure.replace("_", " ")}: <strong>+₹{lockerRates[tenure]} INR</strong>
            </div>
          </div>

          {/* With / Without Locker Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setWithLocker(false)}
              className={`p-3.5 border rounded-xl text-left transition-all flex items-center justify-between ${
                !withLocker
                  ? "border-forest-800 bg-forest-50 ring-2 ring-forest-700 font-bold"
                  : "border-ivory-300 bg-white hover:bg-ivory-50"
              }`}
            >
              <div>
                <div className="font-serif text-sm text-charcoal-900">Without Locker</div>
                <div className="text-[11px] text-charcoal-500 font-sans mt-0.5">Seat booking only</div>
              </div>
              <span className="font-mono text-xs text-charcoal-700 font-bold">₹0</span>
            </button>

            <button
              type="button"
              onClick={() => setWithLocker(true)}
              className={`p-3.5 border rounded-xl text-left transition-all flex items-center justify-between ${
                withLocker
                  ? "border-forest-800 bg-forest-50 ring-2 ring-forest-700 font-bold"
                  : "border-ivory-300 bg-white hover:bg-ivory-50"
              }`}
            >
              <div>
                <div className="font-serif text-sm text-charcoal-900">With Dedicated Locker</div>
                <div className="text-[11px] text-charcoal-500 font-sans mt-0.5">Private steel locker with key</div>
              </div>
              <span className="font-mono text-xs text-forest-800 font-bold">+₹{lockerRates[tenure]} INR</span>
            </button>
          </div>

          {/* Locker Matrix & Selection when With Locker is active */}
          {withLocker && (
            <div className="p-4 sm:p-5 bg-ivory-100/70 border border-ivory-300 rounded-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                <span className="font-bold text-charcoal-900">
                  Select Locker Number (#01 — #15):
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-forest-800 font-bold">
                    Selected: {selectedLocker.label} ({selectedLocker.size})
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsLockerLayoutModalOpen(true)}
                    className="underline text-[11px] text-amber-800 hover:text-amber-900 flex items-center gap-1 font-bold"
                  >
                    <Eye className="w-3 h-3" />
                    <span>View Cabinet Layout</span>
                  </button>
                </div>
              </div>

              {/* Locker Grid (15 Lockers in 3 rows of 5) */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                {lockersList.map((locker) => {
                  const isOccupied = locker.status === "occupied";
                  const isSelected = selectedLockerId === locker.id;
                  return (
                    <button
                      key={locker.id}
                      type="button"
                      disabled={isOccupied}
                      onClick={() => setSelectedLockerId(locker.id)}
                      className={`p-2.5 border rounded-lg text-center transition-all ${
                        isOccupied
                          ? "bg-ivory-200 text-charcoal-400 border-ivory-300 cursor-not-allowed opacity-50"
                          : isSelected
                          ? "bg-forest-800 text-white border-forest-900 font-bold shadow-sm ring-2 ring-forest-600 scale-105"
                          : "bg-white text-charcoal-800 border-ivory-300 hover:border-forest-600 hover:bg-forest-50"
                      }`}
                    >
                      <div className="text-xs font-mono font-bold">{locker.number}</div>
                      <div className="text-[10px] font-sans mt-0.5">
                        {isOccupied ? "Occupied" : isSelected ? "Selected" : "Open"}
                      </div>
                      <div className="text-[9px] font-mono text-charcoal-400 mt-0.5">
                        {locker.size}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Locker Details & Live Photo Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3 bg-white border border-ivory-300 rounded-lg text-xs font-mono">
                {/* Physical Locker Photo */}
                <div className="sm:col-span-4 relative aspect-[4/3] rounded-md overflow-hidden bg-slate-100 border border-ivory-200">
                  <img
                    src={selectedLocker.photoUrl || "/workstations/seat-10.jpg"}
                    alt={selectedLocker.label}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        "https://images.unsplash.com/photo-1590402494682-cd3fb53b1f70?auto=format&fit=crop&w=600&q=80";
                    }}
                  />
                  <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/70 text-white text-[9px] font-mono rounded">
                    Locker Photo
                  </div>
                </div>

                <div className="sm:col-span-8 flex flex-col justify-between space-y-1.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-charcoal-600">Assigned Locker:</span>
                      <strong className="text-forest-900">{selectedLocker.label} &bull; Status: Available</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-charcoal-600">Compartment:</span>
                      <span className="text-charcoal-800 font-bold">{selectedLocker.size} Steel Locker with Key</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-charcoal-600">Locker Validity:</span>
                      <span>{formatDisplayDate(startDate)} to {formatDisplayDate(calculatedEndDate)}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-forest-800 font-bold pt-1.5 border-t border-ivory-200">
                    <span>Locker Add-on Fee:</span>
                    <span>₹{lockerRates[tenure]} INR (Added to Total)</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          STEP 4: WORKSTATION SELECTION & PHOTOS
          Map & Accessible List View Toggle
          ========================================================================= */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-ivory-200">
          <div>
            <span className="text-[10px] uppercase font-mono text-amber-800 tracking-wider font-bold">
              Step 4 &bull; Spatial Workstation Selection
            </span>
            <h2 className="font-serif text-2xl sm:text-3xl text-charcoal-900 font-bold">
              Inspect & Select Workstation ({availableCount} of 18 Open)
            </h2>
            <p className="text-xs text-charcoal-600 font-sans mt-0.5">
              Every workstation includes photo, ergonomic chair, power outlets, and high-speed Wi-Fi.
            </p>
          </div>

          {/* View Switcher Tabs */}
          <div className="inline-flex p-1 border border-ivory-300 bg-ivory-100 text-xs font-mono rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`px-3.5 py-1.5 flex items-center gap-1.5 min-h-[40px] rounded-md transition-colors ${
                viewMode === "map"
                  ? "bg-white text-charcoal-900 font-bold shadow-sm"
                  : "text-charcoal-600 hover:text-charcoal-900"
              }`}
            >
              <Compass className="w-4 h-4 text-forest-800" />
              <span>Floor Map (18)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-3.5 py-1.5 flex items-center gap-1.5 min-h-[40px] rounded-md transition-colors ${
                viewMode === "list"
                  ? "bg-white text-charcoal-900 font-bold shadow-sm"
                  : "text-charcoal-600 hover:text-charcoal-900"
              }`}
            >
              <ListFilter className="w-4 h-4 text-forest-800" />
              <span>Photo List</span>
            </button>
          </div>
        </div>

        {/* Real Center Video Tour Banner */}
        <WorkstationVideoBar />

        {/* Loading & Error States */}
        {isLoading && (
          <LoadingState
            variant="skeleton"
            label="Checking workstation availability across selected period…"
          />
        )}

        {error && (
          <ErrorState
            title="Availability Query Disrupted"
            message={error}
            onRetry={() => setStartDate(formatDate(new Date()))}
            retryLabel="Reset to Today"
          />
        )}

        {/* Workstation Workspace: Map + Side Panel Desktop Layout */}
        {!isLoading && !error && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className={selectedSeat && isInspectorOpen && !isMobile ? "lg:col-span-7" : "lg:col-span-12"}>
              {viewMode === "map" ? (
                <SvgRoomMap
                  availabilities={enrichedAvailabilities}
                  selectedSeatId={selectedSeat?.id || null}
                  onSelectSeat={handleSelectSeat}
                />
              ) : (
                <AccessibleSeatList
                  availabilities={enrichedAvailabilities}
                  selectedSeatId={selectedSeat?.id || null}
                  onSelectSeat={handleSelectSeat}
                />
              )}
            </div>

            {/* Desktop Side Panel Inspector */}
            {selectedSeat && isInspectorOpen && !isMobile && (
              <div className="lg:col-span-5 sticky top-28">
                <SeatInspector
                  seat={inspectedSeat}
                  status={
                    fitfaatSlotStatus?.seatId === selectedSeat.id && !fitfaatSlotStatus.available
                      ? "unavailable"
                      : selectedAvailability?.status || "available"
                  }
                  statusMessage={
                    fitfaatSlotStatus?.seatId === selectedSeat.id
                      ? `FitFaat Live: ${fitfaatSlotStatus.message}`
                      : selectedAvailability?.statusMessage
                  }
                  startDate={startDate}
                  endDate={calculatedEndDate}
                  duration={durationTypeForEngine}
                  isOpen={isInspectorOpen}
                  onClose={() => setIsInspectorOpen(false)}
                  onRequestSeat={() => setIsHoldDialogOpen(true)}
                  isMobile={false}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Bottom Sheet Inspector */}
      {selectedSeat && isMobile && (
        <SeatInspector
          seat={inspectedSeat}
          status={
            fitfaatSlotStatus?.seatId === selectedSeat.id && !fitfaatSlotStatus.available
              ? "unavailable"
              : selectedAvailability?.status || "available"
          }
          statusMessage={
            fitfaatSlotStatus?.seatId === selectedSeat.id
              ? `FitFaat Live: ${fitfaatSlotStatus.message}`
              : selectedAvailability?.statusMessage
          }
          startDate={startDate}
          endDate={calculatedEndDate}
          duration={durationTypeForEngine}
          isOpen={isInspectorOpen}
          onClose={() => setIsInspectorOpen(false)}
          onRequestSeat={() => setIsHoldDialogOpen(true)}
          isMobile={true}
        />
      )}

      {/* =========================================================================
          STEP 5: RESERVATION SUMMARY & TOTAL PAYMENT BREAKDOWN
          ========================================================================= */}
      <div className="p-6 border border-ivory-300 bg-white rounded-2xl shadow-sm text-xs font-sans">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase font-mono tracking-widest text-amber-800 font-bold">
              Step 5 &bull; Reservation Summary & Total
            </span>
            <div className="font-serif text-lg sm:text-xl text-charcoal-900 font-bold">
              {selectedSeat ? (
                <span>
                  Workstation <strong>{selectedSeat.seatNumber}</strong> ({selectedSeat.name}) &bull; {currentShift.name} ({dailyHours}h/day)
                </span>
              ) : (
                <span className="text-charcoal-500 italic">
                  Select a workstation on the map or list above to proceed
                </span>
              )}
            </div>
            <div className="text-charcoal-600 font-mono text-[11px] flex items-center gap-2 flex-wrap">
              <span>Tenure: {formatDisplayDate(startDate)} to {formatDisplayDate(calculatedEndDate)}</span>
              <span>&bull;</span>
              <span>Time: {timeSlotLabel}</span>
              {withLocker && (
                <>
                  <span>&bull;</span>
                  <span className="text-forest-800 font-bold">Locker: {selectedLocker.label}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-6 self-stretch md:self-auto justify-between md:justify-end">
            <div className="text-right font-mono">
              <div className="text-[10px] uppercase text-charcoal-500">
                Plan: ₹{basePlanPrice} {registrationFee > 0 && `+ Reg: ₹${registrationFee}`} {withLocker && `+ Locker: ₹${lockerFee}`}
              </div>
              <div className="font-serif text-2xl font-bold text-forest-900">
                ₹{totalPayableAmount}{" "}
                <span className="text-xs font-mono font-normal text-charcoal-500">INR</span>
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              disabled={!selectedSeat || selectedAvailability?.status === "unavailable"}
              onClick={() => setIsHoldDialogOpen(true)}
              className="bg-forest-800 hover:bg-forest-700 font-bold"
            >
              Review Request →
            </Button>
          </div>
        </div>
      </div>

      {/* =========================================================================
          REVIEW REQUEST & SUBMIT HOLD MODAL DIALOG
          ========================================================================= */}
      <Dialog
        isOpen={isHoldDialogOpen}
        onClose={() => {
          setIsHoldDialogOpen(false);
          setHoldResult(null);
        }}
        title="Review Workstation Reservation"
        description="Verify reservation details before securing your workstation and QR door scanner pass."
        footer={
          !holdResult && (
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsHoldDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                isLoading={isSubmittingHold}
                onClick={handleConfirmHold}
                className="bg-forest-800 hover:bg-forest-700"
              >
                Confirm Hold & Proceed
              </Button>
            </div>
          )
        }
      >
        {holdResult ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4 text-center py-4"
          >
            <CheckCircle2 className="w-12 h-12 text-forest-800 mx-auto" />
            <h3 className="font-serif text-2xl text-charcoal-900 font-bold">
              Workstation Held for Confirmation
            </h3>
            <p className="text-xs text-charcoal-700 leading-relaxed max-w-md mx-auto font-sans">
              {holdResult.message}
            </p>

            <div className="p-4 bg-emerald-50 border border-emerald-300 font-mono text-xs space-y-1.5 text-emerald-950 rounded-xl text-left">
              <div>Hold Ref: <strong>{holdResult.holdRef}</strong></div>
              <div>Station: <strong>{selectedSeat?.seatNumber} ({selectedSeat?.name})</strong></div>
              <div>Duration: <strong>{tenure.toUpperCase()} ({currentShift.name})</strong></div>
              <div>Time Slot: <strong>{timeSlotLabel}</strong></div>
              {withLocker && <div>Locker: <strong>{selectedLocker.label}</strong></div>}
              <div className="pt-1 border-t border-emerald-200 text-sm font-bold text-forest-900">
                Total Payable: ₹{holdResult.totalPrice} INR
              </div>
            </div>

            <p className="text-[11px] font-mono text-emerald-800 font-bold">
              ✓ Time-slot QR activation: Your QR Door Scanner unlocks for your booked time period once payment is verified.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                variant="primary"
                onClick={() => setIsCheckoutOpen(true)}
                leftIcon={<CreditCard className="w-4 h-4" />}
                className="w-full sm:w-auto font-bold bg-emerald-700 hover:bg-emerald-600 shadow-md"
              >
                Pay ₹{holdResult.totalPrice} INR (UPI / QR / Cards) →
              </Button>
            </div>
          </motion.div>
        ) : (
          <form onSubmit={handleConfirmHold} className="space-y-4 text-left">
            {/* Workstation Summary & Transparent Fee Breakdown */}
            <div className="p-3.5 bg-ivory-50 border border-ivory-200 rounded-xl text-xs font-mono space-y-1.5">
              <div className="flex items-center justify-between">
                <span>Station:</span>
                <strong>{selectedSeat?.seatNumber} ({selectedSeat?.name})</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Plan & Shift:</span>
                <strong>{tenure.toUpperCase()} Plan &bull; {currentShift.name} ({dailyHours} hrs/day)</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Interval:</span>
                <span>{formatDisplayDate(startDate)} → {formatDisplayDate(calculatedEndDate)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Daily Slot:</span>
                <span>{timeSlotLabel}</span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-ivory-200 text-charcoal-700">
                <span>Base Plan Price:</span>
                <span>₹{basePlanPrice} INR</span>
              </div>
              {registrationFee > 0 ? (
                <div className="flex items-center justify-between text-amber-900 font-bold">
                  <span>One-Time Reg Fee:</span>
                  <span>+₹{registrationFee} INR (First-time member)</span>
                </div>
              ) : tenure !== "one_visit" ? (
                <div className="flex items-center justify-between text-emerald-800 font-semibold text-[11px]">
                  <span>Registration Fee:</span>
                  <span>₹0 (Waived — Member Renewal)</span>
                </div>
              ) : null}
              {withLocker && (
                <div className="flex items-center justify-between text-forest-800 font-bold">
                  <span>Storage Locker ({selectedLocker.label}):</span>
                  <span>+₹{lockerFee} INR</span>
                </div>
              )}
              <div className="pt-2 border-t border-ivory-300 flex items-center justify-between text-sm font-extrabold text-forest-950">
                <span>Total Payable Amount:</span>
                <span className="text-base text-forest-900">₹{totalPayableAmount} INR</span>
              </div>
            </div>

            <Input
              label="Student Name"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Enter your full name"
              required
            />

            <Input
              label="Contact Email"
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="Enter your email address"
              required
            />

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1 flex items-center justify-between">
                <span>WhatsApp Mobile Number *</span>
                <span className="text-[10px] text-emerald-700 font-mono font-bold">Instant PIN Delivery</span>
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-charcoal-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-forest-600 font-sans"
              />
            </div>

            <Textarea
              label="Special Accommodations / Requests"
              placeholder="e.g. Left-handed orientation, prefers low foot traffic zone."
              rows={2}
              value={guestNotes}
              onChange={(e) => setGuestNotes(e.target.value)}
              optional
            />

            <div className="p-3 border border-emerald-300 bg-emerald-50 text-[11px] font-sans text-emerald-900 rounded-lg">
              ✨ Instant checkout via Google Pay, PhonePe, Paytm, or UPI QR code. Your QR Code Door Scanner access activates strictly for your booked time slot upon verification. To exit, press the interior exit button.
            </div>

            {holdFormError && (
              <div className="p-3 bg-rose-50 border border-rose-300 text-rose-900 rounded-lg text-xs font-sans font-semibold">
                {holdFormError}
              </div>
            )}
          </form>
        )}
      </Dialog>

      {/* Razorpay Checkout Modal */}
      <RazorpayCheckoutModal
        bookingRequestId={holdResult?.holdRef || "REQ-PENDING"}
        seatLabel={selectedSeat ? `${selectedSeat.seatNumber} (${selectedSeat.name})` : "Desk"}
        durationLabel={`${tenure.toUpperCase()} • ${currentShift.name}`}
        amountPaise={(holdResult?.totalPrice || totalPayableAmount) * 100}
        bookingMeta={{
          seatId: selectedSeat?.id || "desk-04",
          lockerLabel: withLocker ? selectedLocker.label : "None",
          tierName: `${tenure.toUpperCase()} Plan (${currentShift.name})`,
          hours: dailyHours,
          startHour,
          dailySlot: timeSlotLabel,
          startDate,
          endDate: calculatedEndDate,
          name: guestName,
          email: guestEmail,
          phone: guestPhone,
        }}
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        onSuccess={async (paymentId, passCode) => {
          setIsHoldDialogOpen(false);
          setIsCheckoutOpen(false);

          if (tenure !== "one_visit") {
            try {
              localStorage.setItem("esz_student_registration_fee_paid", "true");
              setIsReturningMember(true);
            } catch {}
          }

          try {
            const isInstantGateway = Boolean(paymentId && !paymentId.startsWith("upi_utr_"));
            const cleanUtr = paymentId ? paymentId.replace("upi_utr_", "") : "";
            const newBooking = {
              id: holdResult?.holdRef || `BK-${Date.now()}`,
              bookingRef: holdResult?.holdRef || `ESZ-${Date.now()}`,
              seatId: selectedSeat?.id || "desk-04",
              seatLabel: selectedSeat ? `Workstation ${selectedSeat.seatNumber} (${selectedSeat.name})` : "Dedicated Workstation",
              roomName: selectedSeat?.zone || "Main Study Sanctuary",
              tierName: `${tenure.toUpperCase()} Plan (${currentShift.name})`,
              hours: dailyHours,
              startDate: startDate,
              endDate: calculatedEndDate,
              startHour: activeSplitSessions.length > 0 ? activeSplitSessions[0].startHour : startHour,
              dailySlot: timeSlotLabel,
              bookingMode: activeSplitSessions.length > 0 ? "split" : "continuous",
              splitSessions: activeSplitSessions.length > 0 ? activeSplitSessions : undefined,
              requestStatus: isInstantGateway ? "approved" : "pending_approval",
              paymentStatus: isInstantGateway ? "paid" : "awaiting_verification",
              utrNumber: isInstantGateway ? "" : cleanUtr,
              totalPricePaise: (holdResult?.totalPrice || totalPayableAmount) * 100,
              totalPriceRupees: `${holdResult?.totalPrice || totalPayableAmount}.00`,
              passCode: isInstantGateway ? (passCode || holdResult?.holdRef || "CONFIRMED") : "Pending Admin Approval",
              doorPin: isInstantGateway ? (passCode || holdResult?.holdRef || "CONFIRMED") : "Pending Admin Approval",
              name: guestName,
              email: guestEmail,
              phone: guestPhone,
              lockerLabel: withLocker ? selectedLocker.label : "None",
            };

            const saveRes = await fetch("/api/member/bookings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(newBooking),
            }).catch(() => null);

            if (!saveRes || !saveRes.ok) {
              const errData = saveRes ? await saveRes.json().catch(() => ({})) : {};
              setError(
                errData.message ||
                  errData.error ||
                  "Unable to reach the server to save your booking. Please check your internet connection and submit again — your booking is NOT confirmed yet."
              );
              if (saveRes?.status === 409) {
                setSelectedSeat(null);
              }
              return;
            }

            const existing = JSON.parse(localStorage.getItem("esz_student_bookings") || "[]");
            const updated = [newBooking, ...existing];
            localStorage.setItem("esz_student_bookings", JSON.stringify(updated));
          } catch (e) {
            console.error("Failed to save booking:", e);
          }

          window.location.href = paymentId && !paymentId.startsWith("upi_utr_")
            ? "/dashboard?tab=profile"
            : "/dashboard?tab=residencies";
        }}
      />

      {/* 15-Locker Cabinet Layout Modal */}
      {isLockerLayoutModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setIsLockerLayoutModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl p-5 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
              <div>
                <h3 className="font-serif text-lg font-bold text-charcoal-900">
                  15 Storage Lockers Cabinet Layout (#01 to #15)
                </h3>
                <p className="text-xs text-charcoal-600">
                  High-security private steel locker unit located adjacent to the Main Sanctuary entrance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLockerLayoutModalOpen(false)}
                className="p-1 hover:bg-ivory-100 rounded text-charcoal-500 font-mono text-sm"
              >
                ✕ Close
              </button>
            </div>
            <div className="relative aspect-[16/10] w-full bg-slate-900 rounded-lg overflow-hidden border border-ivory-300">
              <img
                src={lockerLayoutImage || "/workstations/seat-10.jpg"}
                alt="15 Lockers Cabinet Layout"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono text-charcoal-600">
              <span>Selected: <strong>{selectedLocker.label}</strong> ({selectedLocker.size})</span>
              <button
                type="button"
                onClick={() => setIsLockerLayoutModalOpen(false)}
                className="px-4 py-1.5 bg-forest-900 text-white rounded-lg font-bold"
              >
                Select & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="p-16 text-center font-serif text-charcoal-700">Loading workstation intake engine…</div>}>
      <BookContent />
    </Suspense>
  );
}

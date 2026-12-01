"use client";

import React, { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { Seat, SeatStatus } from "@/lib/bookingAdapter";
import { DurationType, DURATION_RULES, formatDisplayDate } from "@/lib/dateUtils";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Check, X, Calendar, Info, Maximize2, Camera } from "lucide-react";

interface SeatInspectorProps {
  seat: Seat | null;
  status: SeatStatus;
  statusMessage?: string;
  startDate: string;
  endDate: string;
  duration: DurationType;
  isOpen: boolean;
  onClose: () => void;
  onRequestSeat: (seat: Seat) => void;
  isMobile: boolean;
  className?: string;
}

export const SeatInspector: React.FC<SeatInspectorProps> = ({
  seat,
  status,
  statusMessage,
  startDate,
  endDate,
  duration,
  isOpen,
  onClose,
  onRequestSeat,
  isMobile,
  className,
}) => {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  if (!seat || !isOpen) return null;

  const currentRule = DURATION_RULES.find((r) => r.id === duration) || DURATION_RULES[2];
  const isAvailable = status === "available" || status === "selected";
  const hasPhoto = Boolean(seat.photoUrl);

  const content = (
    <div className="space-y-6 text-left">
      {/* Header Strip */}
      <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
        <div>
          <span className="text-[10px] uppercase font-mono tracking-widest text-amber-800">
            Workstation Spec Sheet
          </span>
          <h3 className="font-serif text-2xl text-charcoal-900 leading-tight">
            {seat.name}
          </h3>
          <div className="text-xs text-charcoal-600 font-sans mt-0.5">
            Station {seat.seatNumber} • {seat.zone}
          </div>
        </div>
        <StatusBadge
          status={status === "available" ? "verified" : status === "temporarily_held" ? "pending_review" : "cancelled"}
          label={status === "available" ? "Open for Period" : status === "temporarily_held" ? "Temporary Hold" : "Unavailable"}
        />
      </div>

      {/* Workstation Photo */}
      {hasPhoto && seat.photoUrl ? (
        <div
          className="group relative aspect-[4/5] max-h-[360px] w-full overflow-hidden border border-slate-300 bg-slate-100 rounded-xl shadow-sm cursor-pointer"
          onClick={() => setIsLightboxOpen(true)}
        >
          <Image
            src={seat.photoUrl}
            alt={`${seat.name} — Chair #${seat.seatNumber}`}
            fill
            unoptimized={seat.photoUrl.startsWith("/uploads/")}
            sizes="(max-width: 768px) 100vw, 420px"
            className="object-cover object-[50%_56%] transition-transform duration-500 group-hover:scale-[1.03]"
          />
          <div className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-[#0B2545]/90 backdrop-blur-sm text-[10px] font-mono text-white font-bold uppercase rounded-full flex items-center gap-1.5 shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Actual Photo &bull; Chair #{seat.seatNumber.padStart(2, "0")}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsLightboxOpen(true);
            }}
            className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 bg-slate-950/80 hover:bg-slate-950 text-white text-[10px] font-mono uppercase rounded-lg flex items-center gap-1.5 shadow transition-all"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Full View</span>
          </button>
        </div>
      ) : (
        <div className="relative aspect-[16/10] w-full overflow-hidden border border-slate-200 bg-gradient-to-br from-slate-50 via-sky-50/60 to-slate-100 rounded-xl flex flex-col items-center justify-center p-5 text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-[#0B2545] text-white font-mono font-black text-xl flex items-center justify-center shadow-md">
            #{seat.seatNumber.padStart(2, "0")}
          </div>
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-900">
              {seat.name} &bull; {seat.zone}
            </div>
            <div className="text-[11px] font-sans text-slate-600 flex items-center justify-center gap-1">
              <Camera className="w-3.5 h-3.5 text-sky-700" />
              <span>Real chair photo updating soon &bull; Identical white desk &amp; overhead shelf</span>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox for Exact Chair Photo */}
      {isLightboxOpen && seat.photoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${seat.name} full photo`}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div
            className="relative max-w-md w-full bg-slate-900 rounded-2xl overflow-hidden border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 text-white">
              <div>
                <span className="text-[10px] font-mono uppercase text-sky-300 block">
                  {seat.zone}
                </span>
                <h4 className="font-serif text-base font-bold">
                  {seat.name} (Chair #{seat.seatNumber.padStart(2, "0")})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Close photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative aspect-[9/16] max-h-[75vh] w-full bg-black mx-auto">
              <Image
                src={seat.photoUrl}
                alt={`${seat.name} full view`}
                fill
                unoptimized={seat.photoUrl.startsWith("/uploads/")}
                className="object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* View & Orientation */}
      <div className="p-3 bg-ivory-100/60 border border-ivory-200 text-xs font-sans text-charcoal-800">
        <span className="font-semibold text-charcoal-900 block mb-0.5">Aperture & Sightline:</span>
        <p className="text-charcoal-600 leading-relaxed">{seat.viewDescription}</p>
      </div>

      {/* Verified Architectural Features */}
      <div className="space-y-2 text-xs font-sans text-charcoal-800">
        <span className="text-[10px] uppercase font-mono text-charcoal-500 tracking-wider block">
          Verified Workstation Inclusions
        </span>
        <div className="space-y-1.5">
          {seat.verifiedFeatures.map((feat, i) => (
            <div key={i} className="flex items-start gap-2">
              <Check className="w-3.5 h-3.5 text-forest-800 flex-shrink-0 mt-0.5" />
              <span>{feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Membership Period Dates */}
      <div className="p-4 border border-ivory-300 bg-ivory-50 space-y-2 text-xs font-sans">
        <div className="flex items-center justify-between text-charcoal-500 font-mono text-[10px] uppercase">
          <span>Selected Tenure</span>
          <span className="text-forest-900 font-bold">{currentRule.label}</span>
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal-900 font-mono">
          <Calendar className="w-4 h-4 text-forest-800 flex-shrink-0" />
          <span>{formatDisplayDate(startDate)} → {formatDisplayDate(endDate)}</span>
        </div>
      </div>

      {/* Price & Demo Assumption Notice */}
      <div className="p-4 border border-forest-900/20 bg-forest-50/40 space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs uppercase font-mono text-charcoal-600">Calculated Fee</span>
          <div className="text-right">
            <span className="font-serif text-3xl font-bold text-charcoal-900">
              ₹{currentRule.basePrice}
            </span>
            <span className="text-xs font-mono text-charcoal-500 ml-1">INR</span>
          </div>
        </div>

        <div className="flex items-start gap-1.5 pt-2 border-t border-forest-200 text-[10px] font-mono text-amber-800 leading-tight">
          <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-amber-700" />
          <span>Demo pricing assumption. No payment collected. Subject to final curatorial confirmation.</span>
        </div>
      </div>

      {/* Request Workstation Action */}
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={!isAvailable}
        onClick={() => onRequestSeat(seat)}
      >
        {isAvailable ? "Request Workstation Hold" : "Station Unavailable for Dates"}
      </Button>

      {statusMessage && (
        <p className="text-[11px] font-mono text-charcoal-500 text-center">
          {statusMessage}
        </p>
      )}
    </div>
  );

  // Mobile Bottom Sheet
  if (isMobile) {
    return (
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        title={`Workstation ${seat.seatNumber}`}
        subtitle={`${seat.zone} • ${currentRule.label}`}
      >
        {content}
      </BottomSheet>
    );
  }

  // Desktop Side Panel (Docked or sliding)
  return (
    <div
      className={clsx(
        "p-6 border border-forest-900/30 bg-ivory-50 shadow-editorial-lg relative transition-all animate-in fade-in duration-200",
        className
      )}
      role="complementary"
      aria-label="Workstation Detail Inspector"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close workstation inspector"
        className="absolute top-4 right-4 p-2 text-charcoal-500 hover:text-charcoal-900 min-h-[44px] min-w-[44px] flex items-center justify-center"
      >
        <X className="w-5 h-5" />
      </button>

      {content}
    </div>
  );
};

"use client";

import React, { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { Seat, SeatAvailability } from "@/lib/bookingAdapter";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/Button";
import { Check } from "lucide-react";

interface AccessibleSeatListProps {
  availabilities: SeatAvailability[];
  selectedSeatId: string | null;
  onSelectSeat: (seat: Seat) => void;
  className?: string;
}

export const AccessibleSeatList: React.FC<AccessibleSeatListProps> = ({
  availabilities,
  selectedSeatId,
  onSelectSeat,
  className,
}) => {
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);

  const filtered = availabilities.filter(({ seat, status }) => {
    if (onlyAvailable && status !== "available") return false;
    if (zoneFilter === "all") return true;
    return seat.zone === zoneFilter;
  });

  const zones = [
    { id: "all", label: "All Workstations (18)" },
    { id: "Left Wing (Desks 1-9)", label: "Left Wing (9)" },
    { id: "Head Wall (Desk 10)", label: "Head Wall (1)" },
    { id: "Right Wing (Desks 11-18)", label: "Right Wing (8)" },
  ];

  return (
    <div className={clsx("w-full space-y-6", className)} role="region" aria-label="Accessible seat list">
      {/* Filters Bar */}
      <div className="p-4 border border-ivory-300 bg-ivory-100/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        {/* Zone Filter Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => setZoneFilter(z.id)}
              className={clsx(
                "px-3 py-1.5 text-xs font-mono uppercase tracking-wider border transition-colors min-h-[44px] flex items-center",
                zoneFilter === z.id
                  ? "bg-forest-900 text-ivory-50 border-forest-900 font-semibold"
                  : "bg-ivory-50 text-charcoal-700 border-ivory-300 hover:bg-ivory-200"
              )}
            >
              {z.label}
            </button>
          ))}
        </div>

        {/* Toggle Only Available */}
        <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-sans text-charcoal-800 select-none min-h-[44px]">
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="w-4 h-4 text-forest-900 rounded-none border-ivory-300 focus:ring-forest-900"
          />
          <span>Show available only</span>
        </label>
      </div>

      {/* Seat Cards List */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-ivory-300 bg-ivory-50">
          <p className="font-serif text-lg text-charcoal-700 italic">
            No workstations match the selected zone filter for these dates.
          </p>
          <button
            type="button"
            onClick={() => {
              setZoneFilter("all");
              setOnlyAvailable(false);
            }}
            className="mt-3 text-xs uppercase font-mono tracking-wider text-forest-900 underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const { seat, status, statusMessage } = item;
            const isSelected = selectedSeatId === seat.id;
            const isUnavailable = status === "unavailable";
            const isHeld = status === "temporarily_held";
            const isFrozen = isUnavailable || isHeld;

            return (
              <div
                key={seat.id}
                className={clsx(
                  "p-5 border transition-all flex flex-col justify-between space-y-4 text-left",
                  isSelected
                    ? "border-forest-900 bg-forest-50/50 shadow-editorial ring-1 ring-forest-900"
                    : isUnavailable
                    ? "border-slate-300 bg-slate-100/90 opacity-65 select-none"
                    : isHeld
                    ? "border-amber-300 bg-amber-50/60 opacity-75 select-none"
                    : "border-ivory-300 bg-ivory-50 hover:border-charcoal-400"
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-charcoal-900 px-2 py-0.5 bg-ivory-200 border border-ivory-300">
                      {seat.seatNumber}
                    </span>
                    <StatusBadge
                      status={
                        isSelected
                          ? "confirmed"
                          : isUnavailable
                          ? "cancelled"
                          : isHeld
                          ? "pending_review"
                          : "verified"
                      }
                      label={
                        isSelected
                          ? "Selected Station"
                          : isUnavailable
                          ? "Taken / Frozen"
                          : isHeld
                          ? "Hold / Review"
                          : "Available"
                      }
                      size="sm"
                    />
                  </div>

                  <div>
                    <h4 className="font-serif text-xl text-charcoal-900 leading-snug">
                      {seat.name}
                    </h4>
                    <p className="text-xs text-charcoal-600 font-sans mt-0.5">
                      {seat.zone} • {seat.viewDescription}
                    </p>
                  </div>

                  {/* Workstation Photo */}
                  {seat.photoUrl ? (
                    <div className="relative aspect-[4/5] max-h-[290px] w-full overflow-hidden rounded-lg border border-ivory-300 bg-slate-100">
                      <Image
                        src={seat.photoUrl}
                        alt={`${seat.name} — Chair #${seat.seatNumber}`}
                        fill
                        unoptimized={seat.photoUrl.startsWith("/uploads/")}
                        sizes="(max-width: 768px) 100vw, 350px"
                        className="object-cover object-[50%_56%] transition-transform duration-300 hover:scale-105"
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 bg-[#0B2545]/90 text-[10px] font-mono text-white font-bold uppercase rounded-full flex items-center gap-1 shadow-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Actual Photo &bull; Chair #{seat.seatNumber.padStart(2, "0")}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-slate-50 via-sky-50/70 to-slate-100 flex flex-col items-center justify-center p-4 text-center space-y-1.5">
                      <span className="w-11 h-11 rounded-xl bg-[#0B2545] text-white font-mono font-black text-lg flex items-center justify-center shadow-sm">
                        #{seat.seatNumber.padStart(2, "0")}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-700">
                        {seat.zone}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        Chair photo updating soon
                      </span>
                    </div>
                  )}

                  {statusMessage && (
                    <div className="text-[11px] font-mono text-amber-800">
                      {statusMessage}
                    </div>
                  )}

                  {/* Highlights */}
                  <div className="space-y-1.5 pt-2 border-t border-ivory-200 text-xs text-charcoal-700 font-sans">
                    {seat.verifiedFeatures.slice(0, 3).map((feat, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-forest-800 flex-shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-ivory-200 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-charcoal-500">
                    Solid White Oak Desk
                  </span>

                  <Button
                    variant={isSelected ? "primary" : isFrozen ? "outline" : "secondary"}
                    size="sm"
                    disabled={isFrozen}
                    onClick={() => {
                      if (!isFrozen) onSelectSeat(seat);
                    }}
                  >
                    {isSelected
                      ? "Station Selected"
                      : isUnavailable
                      ? "Taken / Frozen"
                      : isHeld
                      ? "Hold / Pending"
                      : "Inspect & Select"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

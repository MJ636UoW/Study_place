"use client";

import React, { useState, useEffect, useRef } from "react";
import { QrCode, Camera, Lock, CheckCircle2, AlertTriangle, X, ShieldCheck, Clock } from "lucide-react";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { Button } from "@/components/ui/Button";
import type { BookingTimeWindowStatus } from "@/lib/dateUtils";

interface ApprovedBookingInfo {
  id: string;
  bookingRef: string;
  seatId: string;
  seatLabel: string;
  tierName: string;
  startDate: string;
  endDate: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
}

interface QrDoorScannerProps {
  hasPendingReservation: boolean;
  approvedReservation?: ApprovedBookingInfo;
  windowStatus: BookingTimeWindowStatus | null;
  customerName?: string;
  autoOpen?: boolean;
  onScanSuccess?: () => void;
}

export function QrDoorScanner({
  hasPendingReservation,
  approvedReservation,
  windowStatus,
  customerName,
  autoOpen = false,
  onScanSuccess,
}: QrDoorScannerProps) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showPassQr, setShowPassQr] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [scanResult, setScanResult] = useState<{ ok: boolean; message: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isLockedRef = useRef(false);
  const hasAutoOpenedRef = useRef(false);

  const stopCamera = () => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (autoOpen && windowStatus?.isActiveNow && !hasAutoOpenedRef.current) {
      hasAutoOpenedRef.current = true;
      startCameraScanner();
    }
  }, [autoOpen, windowStatus?.isActiveNow]);

  const submitScannedQr = async (qrText: string) => {
    if (!qrText.trim() || isLockedRef.current) return;
    isLockedRef.current = true;
    setSubmitting(true);
    setScanResult(null);

    try {
      const res = await fetch("/api/door/qr-unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scannedQr: qrText.trim(),
          bookingRef: approvedReservation?.bookingRef,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        stopCamera();
        setScanResult({ ok: true, message: data.message });
        onScanSuccess?.();
      } else {
        setScanResult({
          ok: false,
          message: data.message || "QR verification failed. Please check your active slot and try again.",
        });
      }
    } catch {
      setScanResult({
        ok: false,
        message: "Network error while verifying door QR code.",
      });
    } finally {
      setSubmitting(false);
      isLockedRef.current = false;
    }
  };

  const startCameraScanner = async () => {
    setCameraError(null);
    setScanResult(null);
    setScannerOpen(true);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera API unavailable on this browser. Enter the door QR machine ID below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      const DetectorCtor = (window as any).BarcodeDetector;
      if (DetectorCtor) {
        const detector = new DetectorCtor({ formats: ["qr_code"] });
        scanTimerRef.current = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2 || isLockedRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0]?.rawValue) {
              await submitScannedQr(barcodes[0].rawValue);
            }
          } catch {
            // Frame not ready; continue polling
          }
        }, 400);
      } else {
        setCameraError(
          "Live auto-detection isn't supported in this browser (e.g. iOS Safari). Point camera & type the Machine QR Code printed under the door QR poster below."
        );
      }
    } catch {
      setCameraError(
        "Camera permission denied or unavailable. Please allow camera access or enter the Machine QR Code below."
      );
    }
  };

  const closeScanner = () => {
    stopCamera();
    setScannerOpen(false);
  };

  if (hasPendingReservation) {
    return (
      <div className="space-y-1.5">
        <span className="text-[10px] uppercase font-mono tracking-widest text-forest-800 font-semibold">
          QR Code Smart Door Access
        </span>
        <div className="font-mono text-lg sm:text-xl text-amber-800 font-bold flex items-center gap-2 flex-wrap">
          <Lock className="w-5 h-5" />
          <span>Verification Pending</span>
          <span className="text-[10px] font-sans font-bold uppercase px-2 py-0.5 bg-amber-100 text-amber-900 rounded border border-amber-300">
            Awaiting Admin Approval
          </span>
        </div>
        <p className="text-xs text-charcoal-600 font-sans">
          Your payment reference is under review. QR Door Scanner access will unlock automatically once approved by admin.
        </p>
      </div>
    );
  }

  if (!approvedReservation) {
    return (
      <div className="space-y-1.5">
        <span className="text-[10px] uppercase font-mono tracking-widest text-forest-800 font-semibold">
          QR Code Smart Door Access
        </span>
        <div className="font-mono text-lg text-charcoal-700 font-bold flex items-center gap-2">
          <Lock className="w-5 h-5 text-charcoal-500" />
          <span>No Active QR Pass</span>
        </div>
        <p className="text-xs text-charcoal-600 font-sans">
          Book a workstation and complete payment to unlock the time-slot QR Door Scanner.
        </p>
      </div>
    );
  }

  const isActiveNow = Boolean(windowStatus?.isActiveNow);
  const studentPassPayload = `ESZ-PASS|${approvedReservation.bookingRef}|${approvedReservation.seatId}|${windowStatus?.windowLabel || approvedReservation.startDate}`;

  return (
    <div className="space-y-2.5">
      <span className="text-[10px] uppercase font-mono tracking-widest text-forest-800 font-semibold flex items-center gap-1.5">
        <QrCode className="w-3.5 h-3.5" />
        <span>QR Code Door Scanner • Exit via Push Button</span>
      </span>

      <div className="flex flex-wrap items-center gap-2">
        {isActiveNow ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-mono font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            QR Scanner Unlocked (Active Slot)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-100 text-amber-900 border border-amber-300 text-xs font-mono font-bold">
            <Clock className="w-4 h-4 text-amber-700" />
            Scanner Locked Outside Slot
          </span>
        )}
      </div>

      <p className="text-xs text-charcoal-700 font-sans">
        {windowStatus?.reason || "Active during your booked study window."}
      </p>

      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={!isActiveNow}
          onClick={startCameraScanner}
          className={
            isActiveNow
              ? "bg-emerald-700 hover:bg-emerald-600 text-white font-bold flex items-center gap-1.5"
              : "opacity-50 cursor-not-allowed flex items-center gap-1.5"
          }
        >
          <Camera className="w-4 h-4" />
          <span>{isActiveNow ? "Scan Door Machine QR" : "Scanner Disabled"}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!isActiveNow}
          onClick={() => setShowPassQr((v) => !v)}
          className="flex items-center gap-1.5"
        >
          <QrCode className="w-4 h-4" />
          <span>{showPassQr ? "Hide My QR Pass" : "Show My QR Pass"}</span>
        </Button>
      </div>

      {showPassQr && isActiveNow && (
        <div className="mt-3 p-4 bg-white border border-forest-300 rounded-lg inline-flex flex-col items-center gap-2 shadow-sm">
          <QrCodeSvg value={studentPassPayload} size={148} />
          <div className="text-[10px] font-mono text-charcoal-600 text-center">
            {customerName && <div className="font-bold text-charcoal-900">{customerName}</div>}
            <div className="font-bold text-forest-900">{approvedReservation.bookingRef}</div>
            <div>{windowStatus?.windowLabel}</div>
          </div>
        </div>
      )}

      {scanResult && (
        <div
          className={`p-3 rounded-lg border text-xs font-sans flex items-start gap-2 ${
            scanResult.ok
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          {scanResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          )}
          <span>{scanResult.message}</span>
        </div>
      )}

      {scannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl border border-ivory-300">
            <div className="flex items-center justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-lg text-charcoal-900 font-bold flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-emerald-700" />
                  <span>Scan Entrance Door QR</span>
                </h3>
                <p className="text-[11px] font-mono text-charcoal-500">
                  Slot Window: {windowStatus?.windowLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={closeScanner}
                className="p-1.5 rounded hover:bg-ivory-200 text-charcoal-600"
                aria-label="Close scanner"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative bg-slate-950 rounded-lg overflow-hidden aspect-square max-h-64 w-full flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-8 border-2 border-emerald-400/80 rounded-lg pointer-events-none" />
            </div>

            {cameraError && (
              <>
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 font-sans">
                  {cameraError}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitScannedQr(manualCode);
                  }}
                  className="space-y-2 pt-2 border-t border-ivory-200"
                >
                  <label className="text-[11px] font-mono uppercase tracking-wider text-charcoal-600 block">
                    Fallback Terminal Verification:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="Machine QR identifier"
                      className="flex-1 px-3 py-2 text-xs font-mono border border-charcoal-300 rounded bg-white text-charcoal-900"
                    />
                    <Button type="submit" variant="primary" size="sm" isLoading={submitting}>
                      Verify
                    </Button>
                  </div>
                </form>
              </>
            )}

            {scanResult && (
              <div
                className={`p-3 rounded border text-xs font-sans flex items-start gap-2 ${
                  scanResult.ok
                    ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                    : "bg-rose-50 border-rose-300 text-rose-900"
                }`}
              >
                {scanResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                )}
                <span>{scanResult.message}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

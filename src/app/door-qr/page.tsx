"use client";

import React, { useEffect, useState } from "react";
import { QrCodeSvg } from "@/components/QrCodeSvg";
import { ShieldCheck, QrCode } from "lucide-react";

/**
 * Full-screen Entrance Machine QR Display Page (/door-qr)
 * Rendered on the kiosk/tablet at the entrance door or printed for door mounting.
 */
export default function DoorMachineQrDisplayPage() {
  const [doorQrCode, setDoorQrCode] = useState("ESZ-DOOR-SDE7261100184");

  useEffect(() => {
    fetch("/api/door/qr-unlock?display=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.doorQrCode) setDoorQrCode(d.doorQrCode);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-6 bg-slate-950 text-white">
      <div className="max-w-md w-full bg-white text-charcoal-900 rounded-2xl p-8 shadow-2xl border-4 border-emerald-500 flex flex-col items-center text-center space-y-5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-mono font-bold uppercase">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Elite Study Zone • Entrance QR</span>
        </div>

        <div>
          <h1 className="font-serif text-2xl font-bold text-charcoal-900">
            Scan to Unlock Door
          </h1>
          <p className="text-xs text-charcoal-600 font-sans mt-1">
            Paid members: log in at <strong>elitestudyzone.in/dashboard</strong> and point your QR Door Scanner at this code during your booked slot.
          </p>
        </div>

        <div className="p-4 bg-white border-2 border-charcoal-200 rounded-xl shadow-inner">
          <QrCodeSvg value={doorQrCode} size={240} />
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-charcoal-500">
          <QrCode className="w-4 h-4 text-emerald-700" />
          <span>Entrance Terminal QR Active</span>
        </div>
      </div>
    </div>
  );
}

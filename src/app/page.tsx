import React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Table,
  Sparkles,
  Compass,
  Shield,
  KeyRound,
  Wifi,
  Lock,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { SanctuaryTourShowcase } from "@/components/media/SanctuaryTourShowcase";
import { SEATS_FIXTURE_18 } from "@/lib/bookingAdapter";

export const metadata = {
  title: "Elite Study Zone • Premium Study Hall & Workstations in Ghatkopar West",
  description:
    "Book your workstation seat at Elite Study Zone in Ghatkopar West, Mumbai. Flexible hourly, weekly, monthly and weekend plans with 24/7 smart keypad access and silent study environment.",
};

export default function HomePage() {
  // Real numbered workstation gallery (mapped 1:1 from actual study hall photos #09-#18)
  const numberedSeats = SEATS_FIXTURE_18.filter((s) => Boolean(s.photoUrl));

  return (
    <div className="w-full bg-white text-charcoal-900">
      {/* =========================================================================
          TOP STRIP: Center Details
          ========================================================================= */}
      <div className="bg-forest-950 text-forest-200 text-xs py-2 px-4 text-center font-mono border-b border-forest-800 flex items-center justify-center gap-2 flex-wrap">
        <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>
          📍 Amrut Nagar, Ghatkopar West, Mumbai &bull; Center Hours: 07:00 AM — 11:00 PM &bull; Smart Keypad Access
        </span>
      </div>

      {/* =========================================================================
          HEADER & HERO SECTION
          Editorial Introduction + Live Studio Preview
          ========================================================================= */}
      <section className="py-12 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-ivory-200 bg-gradient-to-b from-ivory-50/90 via-white to-white">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Hero Copy */}
          <div className="lg:col-span-7 text-center lg:text-left space-y-6">
            <div className="flex items-center justify-center lg:justify-start">
              <BrandLogo size="lg" />
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 bg-sky-50 border border-sky-200 rounded-full text-[11px] font-mono uppercase tracking-widest text-[#0B2545] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>18 Numbered Ergonomic Workstations &bull; 15 Private Lockers</span>
            </div>

            <h1 className="font-sans font-extrabold text-3xl sm:text-5xl text-charcoal-900 tracking-tight leading-[1.16]">
              Your Space for Focus, Productivity &amp; Success.
            </h1>

            <p className="text-base sm:text-lg text-charcoal-700 font-sans max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              A peaceful, fully air-conditioned, distraction-free study sanctuary designed for serious aspirants, students, and professionals in{" "}
              <strong>Ghatkopar West, Mumbai</strong>. Inspect your exact chair number, reserve online, and unlock the entrance with your personal smart keypad PIN.
            </p>

            {/* Primary CTAs */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 max-w-lg mx-auto lg:mx-0">
              <Link
                href="/book"
                className="w-full sm:w-auto px-8 py-4 bg-forest-800 text-white text-sm uppercase tracking-widest font-extrabold hover:bg-forest-700 active:bg-forest-900 rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2.5 min-h-[52px] border border-forest-900"
              >
                <span>Book Workstation</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="/plans"
                className="w-full sm:w-auto px-8 py-4 bg-white text-charcoal-900 text-sm uppercase tracking-wider font-extrabold hover:bg-forest-50 border-2 border-forest-800 rounded-xl shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 min-h-[52px]"
              >
                <Table className="w-4 h-4 text-forest-800" />
                <span>View All Plans Chart</span>
              </Link>
            </div>

            {/* Key Quick Specs Strip */}
            <div className="pt-3 grid grid-cols-3 gap-3 max-w-lg mx-auto lg:mx-0 text-left">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#0B2545] font-bold">
                  <KeyRound className="w-3.5 h-3.5 text-sky-600" />
                  <span>Door Access</span>
                </div>
                <div className="text-xs font-semibold text-charcoal-900 mt-1">
                  24/7 Smart PIN
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#0B2545] font-bold">
                  <Wifi className="w-3.5 h-3.5 text-sky-600" />
                  <span>Internet</span>
                </div>
                <div className="text-xs font-semibold text-charcoal-900 mt-1">
                  High-Speed 5G
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#0B2545] font-bold">
                  <Lock className="w-3.5 h-3.5 text-sky-600" />
                  <span>Storage</span>
                </div>
                <div className="text-xs font-semibold text-charcoal-900 mt-1">
                  15 Steel Lockers
                </div>
              </div>
            </div>
          </div>

          {/* Right Hero Visual Bento: Entrance Preview + Flagship Workstation + Floor Blueprint */}
          <div className="lg:col-span-5 grid grid-cols-12 gap-3.5 max-w-xl mx-auto w-full">
            {/* Tall Entrance Photo Card */}
            <div className="col-span-7 relative aspect-[3/4] rounded-2xl overflow-hidden border-2 border-[#0B2545]/15 shadow-xl bg-slate-900 group">
              <Image
                src="/videos/center-entrance-poster.jpg"
                alt="Elite Study Zone Amrut Nagar frosted glass smart keypad entrance"
                fill
                priority
                sizes="(max-width: 1024px) 60vw, 320px"
                className="object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 p-3.5 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent text-white">
                <span className="text-[9px] font-mono uppercase tracking-widest text-sky-300 font-bold block">
                  Ghatkopar West
                </span>
                <span className="text-xs font-bold block leading-snug">
                  Frosted Glass Entry &amp; Smart Keypad
                </span>
              </div>
            </div>

            {/* Right Stack: Prime Seat #10 + Floor Blueprint */}
            <div className="col-span-5 flex flex-col gap-3.5">
              <Link
                href="/book?seat=seat-10"
                className="relative flex-1 min-h-[170px] rounded-2xl overflow-hidden border border-slate-200 shadow-lg bg-slate-100 group block"
              >
                <Image
                  src="/workstations/seat-10.jpg"
                  alt="Head Wall Executive Desk #10"
                  fill
                  priority
                  sizes="(max-width: 1024px) 40vw, 220px"
                  className="object-cover object-[50%_58%] transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute top-2 left-2 px-2 py-0.5 bg-[#0B2545]/90 text-white text-[9px] font-mono font-bold rounded-full">
                  Chair #10
                </div>
                <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-slate-950/85 to-transparent text-white">
                  <span className="text-[10px] font-bold block">Head Wall Pod</span>
                </div>
              </Link>

              <Link
                href="/book"
                className="p-3 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-sky-50/70 transition-colors shadow-sm flex flex-col items-center justify-center text-center gap-1.5"
              >
                <div className="relative w-full aspect-[4/3] rounded-lg overflow-hidden bg-white border border-slate-200">
                  <Image
                    src="/room-layout.png"
                    alt="18 Workstation Architectural Floorplan"
                    fill
                    sizes="200px"
                    className="object-contain p-1"
                  />
                </div>
                <span className="text-[10px] font-mono font-bold text-[#0B2545] uppercase tracking-wider flex items-center gap-1">
                  <Compass className="w-3 h-3 text-sky-600" />
                  <span>18-Desk Layout →</span>
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          ARCHITECTURAL CENTER VIDEO TOUR (BOTH REAL CENTER VIDEOS)
          ========================================================================= */}
      <SanctuaryTourShowcase />

      {/* =========================================================================
          ACTUAL NUMBERED WORKSTATION PHOTOS (#09 – #18)
          1:1 exact mapping matching the physical chair labels and room layout
          ========================================================================= */}
      <section className="py-16 sm:py-22 px-4 sm:px-6 lg:px-8 border-b border-ivory-200 bg-white">
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="space-y-2 text-left">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-sky-50 border border-sky-200 text-[11px] font-mono uppercase tracking-widest text-[#0B2545] rounded-full font-bold">
                <span>Actual Study Hall Stations</span>
              </div>
              <h2 className="font-serif text-3xl sm:text-4xl text-charcoal-900 font-bold">
                Workstations Matched Exactly to Chair Numbers
              </h2>
              <p className="text-sm text-charcoal-600 max-w-2xl font-sans">
                Browse real photos of our numbered study pods across the Left Wing (#09), Head Wall (#10), and Right Wing (#11–#18). Click any desk photo to inspect specs and book that exact chair.
              </p>
            </div>

            <Link
              href="/book"
              className="inline-flex items-center gap-2 px-5 py-3 bg-[#0B2545] hover:bg-forest-800 text-white text-xs font-mono uppercase tracking-wider font-bold rounded-xl shadow-sm transition-all flex-shrink-0"
            >
              <Compass className="w-4 h-4" />
              <span>Open Interactive Floorplan</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-5">
            {numberedSeats.map((seat) => (
              <Link
                key={seat.id}
                href={`/book?seat=${seat.id}`}
                className="group border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/60 shadow-sm hover:shadow-xl hover:border-[#0B2545]/40 transition-all duration-300 flex flex-col"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-200">
                  <Image
                    src={seat.photoUrl!}
                    alt={`${seat.name} — Chair #${seat.seatNumber}`}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 240px"
                    className="object-cover object-[50%_56%] transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-1 bg-[#0B2545]/90 backdrop-blur-sm text-white text-[10px] font-mono font-extrabold rounded-full shadow flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Chair #{seat.seatNumber.padStart(2, "0")}</span>
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2 text-left bg-white">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-sky-700 font-bold block">
                      {seat.zone}
                    </span>
                    <h3 className="font-serif font-bold text-sm text-charcoal-900 mt-0.5">
                      {seat.name}
                    </h3>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono font-bold text-[#0B2545] group-hover:text-sky-700">
                    <span>Book Seat #{seat.seatNumber}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          VISION & MISSION
          Clean, simple, professional representation
          ========================================================================= */}
      <section className="py-14 sm:py-20 px-4 sm:px-6 lg:px-8 bg-ivory-50/60">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <h2 className="font-serif text-3xl sm:text-4xl text-charcoal-900 font-bold">
              Vision &amp; Mission
            </h2>
            <p className="text-sm text-charcoal-600 max-w-md mx-auto font-sans">
              Our guiding principles at Elite Study Zone.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Vision Card */}
            <div className="p-8 bg-white border border-ivory-300 rounded-2xl shadow-sm space-y-4">
              <div className="w-10 h-10 rounded-lg bg-forest-50 border border-forest-200 text-forest-800 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-2xl font-bold text-charcoal-900">
                Our Vision
              </h3>
              <p className="text-sm text-charcoal-700 leading-relaxed font-sans">
                To empower every student, competitive exam aspirant, and professional by providing an exceptional, distraction-free environment that inspires discipline, consistency, and academic excellence.
              </p>
            </div>

            {/* Mission Card */}
            <div className="p-8 bg-white border border-ivory-300 rounded-2xl shadow-sm space-y-4">
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-2xl font-bold text-charcoal-900">
                Our Mission
              </h3>
              <p className="text-sm text-charcoal-700 leading-relaxed font-sans">
                To deliver accessible, premium study infrastructure with ergonomic workstations, flexible daily and monthly plans, seamless smart keypad security, and reliable amenities that make deep focus effortless.
              </p>
            </div>
          </div>

          {/* Direct CTA at bottom */}
          <div className="pt-6 text-center">
            <Link
              href="/book"
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-forest-800 text-white text-xs uppercase tracking-widest font-bold hover:bg-forest-700 rounded-lg shadow-md transition-all"
            >
              <span>Reserve Your Workstation Seat Today →</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

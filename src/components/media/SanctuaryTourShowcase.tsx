"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  Maximize2,
  X,
  MapPin,
  Sparkles,
  ArrowRight,
  KeyRound,
  Droplets,
  QrCode,
  Video,
  ChevronRight,
  Volume2,
  VolumeX,
} from "lucide-react";

interface VideoCardItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  videoSrc: string;
  posterSrc: string;
  highlights: string[];
}

const CENTER_VIDEOS: VideoCardItem[] = [
  {
    id: "main-tour",
    badge: "Reel 01 • Full HD Walkthrough",
    title: "Inside Elite Study Zone (HD Film)",
    subtitle:
      "Smooth full-HD sanctuary tour showcasing quiet study cabins, AC comfort, lighting, and dedicated desks.",
    videoSrc: "/videos/Elite_Study_Zone_video.mp4",
    posterSrc: "/videos/center-entrance-poster.jpg",
    highlights: ["1080p HD Video", "Click for Sound", "Live Center Tour"],
  },
  {
    id: "entrance",
    badge: "Reel 02 • Smart Entrance",
    title: "24/7 Digital Keypad & Glass Entrance",
    subtitle:
      "Frosted acoustic glass entry door, exterior digital keypad reader, scan-to-book standee, and drinking water station.",
    videoSrc: "/videos/center-entrance.mp4",
    posterSrc: "/videos/center-entrance-poster.jpg",
    highlights: ["eSSL Digital Keypad Access", "Instant QR Desk Booking", "Chilled Drinking Water"],
  },
  {
    id: "signage",
    badge: "Reel 03 • Storefront & Identity",
    title: "Amrut Nagar Sanctuary Facade",
    subtitle:
      "Bright illuminated bilingual marquee at Amrut Nagar, Ghatkopar West — easy to locate day or late evening.",
    videoSrc: "/videos/center-signage.mp4",
    posterSrc: "/videos/center-signage-poster.jpg",
    highlights: ["Near Shreyas Cinema, LBS Marg", "Open 07:00 AM — 11:00 PM", "Safe Well-Lit Frontage"],
  },
];

function ReelFrame({
  item,
  onExpand,
}: {
  item: VideoCardItem;
  onExpand: (item: VideoCardItem) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const toggleSoundInPlace = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    if (!nextMuted) vid.volume = 1;
    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlaying(true);
    }
    setIsMuted(nextMuted);
  };

  return (
    <div className="group relative flex flex-col bg-white/5 border border-white/15 rounded-2xl overflow-hidden shadow-2xl backdrop-blur-sm transition-all duration-300 hover:border-sky-400/50 hover:-translate-y-1">
      {/* Top Frame Label */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 bg-white/[0.03]">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-sky-300 font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {item.badge}
        </span>
        <button
          type="button"
          onClick={() => onExpand(item)}
          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/90 transition-colors"
          aria-label={`Expand ${item.title}`}
          title="Watch Larger"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* True 9:16 Portrait Video Container — autoplays silently, sound on click */}
      <div
        className="relative aspect-[9/16] w-full bg-slate-950 overflow-hidden cursor-pointer"
        onClick={toggleSoundInPlace}
      >
        <video
          ref={videoRef}
          src={item.videoSrc}
          poster={item.posterSrc}
          autoPlay
          loop
          muted
          playsInline
          preload={item.id === "main-tour" ? "auto" : "metadata"}
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
        />

        {/* Subtle Bottom Gradient Overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />

        {/* Sound Status Pill (Top Left) */}
        <div
          className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 backdrop-blur-md border transition-all ${
            isMuted
              ? "bg-slate-950/75 text-white/95 border-white/20"
              : "bg-emerald-600/95 text-white border-emerald-300/60"
          }`}
        >
          {isMuted ? (
            <>
              <VolumeX className="w-3 h-3 text-amber-300" />
              <span>Tap for Sound</span>
            </>
          ) : (
            <>
              <Volume2 className="w-3 h-3 text-white" />
              <span>Sound On</span>
            </>
          )}
        </div>

        {/* Play / Pause Corner Pill */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? "Pause video" : "Play video"}
          className="absolute top-3 right-3 px-2.5 py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-white text-[10px] font-mono flex items-center gap-1.5 backdrop-blur-md transition-all"
        >
          {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{isPlaying ? "Live" : "Paused"}</span>
        </button>

        {/* Bottom Caption Inside Reel */}
        <div className="absolute inset-x-0 bottom-0 p-4 space-y-1.5">
          <h3 className="font-serif text-base sm:text-lg font-bold text-white leading-snug">
            {item.title}
          </h3>
          <p className="text-[11px] text-slate-200/90 font-sans leading-relaxed line-clamp-2">
            {item.subtitle}
          </p>
        </div>
      </div>

      {/* Bottom Highlights Strip */}
      <div className="px-4 py-3 bg-slate-950/70 flex flex-wrap gap-1.5">
        {item.highlights.map((tag) => (
          <span
            key={tag}
            className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-200 border border-white/10"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Full Architectural Video Walkthrough Section for Homepage
 */
export function SanctuaryTourShowcase() {
  const [expandedVideo, setExpandedVideo] = useState<VideoCardItem | null>(null);

  return (
    <section className="relative py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-br from-[#071631] via-[#0B2545] to-[#0F2E5A] text-white overflow-hidden border-y border-white/10">
      {/* Subtle architectural background grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left Editorial Narrative & Features (5 Cols) */}
        <div className="lg:col-span-5 space-y-6 text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-sky-500/15 border border-sky-400/30 rounded-full text-[11px] font-mono uppercase tracking-widest text-sky-200 font-bold">
            <Video className="w-3.5 h-3.5 text-sky-300" />
            <span>Real Center Walkthrough • Ghatkopar West</span>
          </div>

          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.15] text-white">
            Step Inside the Real Sanctuary Before You Book.
          </h2>

          <p className="text-sm sm:text-base text-slate-300 font-sans leading-relaxed">
            No stock renders — take a real look at our <strong className="text-white">Amrut Nagar</strong> study space exterior, frosted acoustic glass door, 24/7 digital keypad terminal, and instant on-site QR reservation point.
          </p>

          <div className="space-y-3 pt-1">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center flex-shrink-0 text-sky-300">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-white">
                  eSSL Smart Keypad Entry
                </h3>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Receive your personal 6-digit door access PIN after payment confirmation and walk right in at your slot.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center flex-shrink-0 text-emerald-300">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-white">
                  Exact Numbered Chairs (#01 – #18)
                </h3>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Inspect real photos matching every chair number on our interactive floorplan and choose the exact desk you want.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center flex-shrink-0 text-amber-300">
                <Droplets className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-white">
                  Purified Water & Climate Comfort
                </h3>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Chilled drinking water dispenser at the threshold, dedicated locker storage, and cool AC quietness inside.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <Link
              href="/book"
              className="px-7 py-3.5 bg-white text-[#0B2545] hover:bg-sky-50 rounded-xl font-sans font-extrabold text-xs uppercase tracking-widest shadow-lg transition-all inline-flex items-center gap-2"
            >
              <span>Explore Floorplan & Select Seat</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <div className="flex items-center gap-1.5 text-xs font-mono text-sky-200">
              <MapPin className="w-3.5 h-3.5" />
              <span>Amrut Nagar, Ghatkopar West</span>
            </div>
          </div>
        </div>

        {/* Right Portrait Video Reels Showcase (7 Cols) */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto lg:max-w-none w-full">
          {CENTER_VIDEOS.map((item) => (
            <ReelFrame key={item.id} item={item} onExpand={setExpandedVideo} />
          ))}
        </div>
      </div>

      {/* Expanded Fullscreen Lightbox Video Modal */}
      {expandedVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={expandedVideo.title}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setExpandedVideo(null)}
        >
          <div
            className="relative max-w-sm w-full bg-slate-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div>
                <span className="text-[10px] font-mono uppercase text-sky-300 block">
                  {expandedVideo.badge}
                </span>
                <h4 className="font-serif text-sm font-bold text-white">
                  {expandedVideo.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExpandedVideo(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Close video preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-[9/16] w-full bg-black">
              <video
                src={expandedVideo.videoSrc}
                poster={expandedVideo.posterSrc}
                autoPlay
                loop
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Compact Video Tour Strip for /book Workstation Selection Page
 */
export function WorkstationVideoBar() {
  const [expandedVideo, setExpandedVideo] = useState<VideoCardItem | null>(null);

  return (
    <>
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#0B2545] to-[#12335B] text-white border border-[#1E4473] shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-sky-300 font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Real Center Video Tour</span>
            </div>
            <h3 className="font-serif text-lg font-bold text-white">
              Preview the Entrance, Digital Keypad & Center Storefront
            </h3>
            <p className="text-xs text-slate-300 font-sans">
              Watch how access works at Amrut Nagar before picking your numbered workstation desk below.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
            {CENTER_VIDEOS.map((vid) => (
              <button
                key={vid.id}
                type="button"
                onClick={() => setExpandedVideo(vid)}
                className="group flex items-center gap-3 p-2 pr-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition-all text-left min-w-[200px]"
              >
                <div className="relative w-10 h-14 rounded-lg overflow-hidden bg-black flex-shrink-0 border border-white/20">
                  <video
                    src={vid.videoSrc}
                    poster={vid.posterSrc}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 text-white fill-white/80" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[9px] font-mono uppercase text-sky-300 block truncate">
                    {vid.id === "entrance" ? "Smart Door" : "Center Facade"}
                  </span>
                  <span className="text-xs font-bold text-white block truncate group-hover:text-sky-200">
                    {vid.id === "entrance" ? "Watch Keypad Tour" : "Watch Signage"}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {expandedVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={expandedVideo.title}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setExpandedVideo(null)}
        >
          <div
            className="relative max-w-sm w-full bg-slate-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div>
                <span className="text-[10px] font-mono uppercase text-sky-300 block">
                  {expandedVideo.badge}
                </span>
                <h4 className="font-serif text-sm font-bold text-white">
                  {expandedVideo.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExpandedVideo(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Close video preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-[9/16] w-full bg-black">
              <video
                src={expandedVideo.videoSrc}
                poster={expandedVideo.posterSrc}
                autoPlay
                loop
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

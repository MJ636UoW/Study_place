"use client";

import React, { useRef, useState } from "react";
import { Volume2, VolumeX, Maximize2, X, Sparkles } from "lucide-react";

/**
 * Interactive 1080x1920 Full-HD Hero Feature Video for Elite Study Zone.
 * - Auto-plays smoothly muted right in position on page load.
 * - Sound turns ON immediately upon clicking the video (keeps playing smoothly in place).
 */
export function HeroFeatureVideo() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);

  const handleToggleSoundInPlace = () => {
    const vid = videoRef.current;
    if (!vid) return;

    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    if (!nextMuted) {
      vid.volume = 1;
    }
    if (vid.paused) {
      vid.play().catch(() => {});
    }
    setIsMuted(nextMuted);
  };

  const handleOpenFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (vid) {
      vid.muted = true;
      setIsMuted(true);
    }
    setIsExpanded(true);
  };

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={handleToggleSoundInPlace}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleToggleSoundInPlace();
          }
        }}
        aria-label={isMuted ? "Click video to turn sound on" : "Click video to mute sound"}
        className="col-span-7 relative aspect-[9/16] rounded-2xl overflow-hidden border-2 border-[#0B2545]/20 shadow-2xl bg-slate-950 group cursor-pointer ring-1 ring-emerald-500/20 hover:ring-emerald-400/60 transition-all duration-300"
      >
        <video
          ref={videoRef}
          src="/videos/Elite_Study_Zone_video.mp4"
          poster="/videos/center-entrance-poster.jpg"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="w-full h-full object-cover"
        />

        {/* Subtle Top & Bottom Cinematic Gradients */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-slate-950/75 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent" />

        {/* Top Bar: HD Film Badge + Fullscreen Button */}
        <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-[9px] font-mono uppercase tracking-wider text-emerald-300 font-bold">
            <Sparkles className="w-2.5 h-2.5 text-emerald-400 animate-pulse" />
            <span>HD Tour</span>
          </span>

          <button
            type="button"
            onClick={handleOpenFullscreen}
            aria-label="Open fullscreen video"
            title="Fullscreen HD View"
            className="p-1.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-white backdrop-blur-md transition-transform hover:scale-105"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Bottom Caption & Interactive Sound Pill */}
        <div className="absolute inset-x-0 bottom-0 p-3.5 space-y-2">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-mono font-bold backdrop-blur-md border transition-all shadow-lg ${
              isMuted
                ? "bg-white/95 text-[#0B2545] border-white animate-pulse"
                : "bg-emerald-600/95 text-white border-emerald-300/60"
            }`}
          >
            {isMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Click Video for Sound</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-white shrink-0" />
                <span>Sound On • Tap to Mute</span>
              </>
            )}
          </div>

          <div>
            <span className="text-[9px] font-mono uppercase tracking-widest text-sky-300 font-bold block">
              Elite Study Zone • Ghatkopar West
            </span>
            <span className="text-xs font-bold text-white block leading-snug">
              Inside Our Quiet Study Sanctuary
            </span>
          </div>
        </div>
      </div>

      {/* Expanded HD Lightbox (Sound Enabled Automatically When Opened by Click) */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Elite Study Zone HD Video"
          className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setIsExpanded(false)}
        >
          <div
            className="relative max-w-sm w-full bg-slate-900 border border-white/20 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-300 font-bold block">
                  Full HD Tour • Audio Enabled
                </span>
                <h4 className="font-serif text-sm font-bold text-white">
                  Elite Study Zone Sanctuary
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Close HD video"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-[9/16] w-full bg-black">
              <video
                ref={modalVideoRef}
                src="/videos/Elite_Study_Zone_video.mp4"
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

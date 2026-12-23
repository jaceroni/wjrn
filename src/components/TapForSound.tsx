import { useEffect, useRef, useState } from "react";
import { usePlayer } from "../context/PlayerContext";

// The Twitch embed has to autoplay muted, and its own unmute control is tiny. This covers the whole
// screen until the sound is on: one click anywhere starts the video with sound.
// public/live-stream/index.html has the same thing in vanilla JS — keep the two in step.
export default function TapForSound({ embedRef, compact = false }: { embedRef: { current: any }; compact?: boolean }) {
  const { stopPlayback } = usePlayer();
  const [show, setShow] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const tappedAtRef = useRef(0);

  useEffect(() => {
    if (soundOn) return;
    const id = setInterval(() => {
      const player = embedRef.current?.getPlayer?.();
      if (!player) return;
      const paused = player.isPaused();
      if (!paused && !player.getMuted()) return setSoundOn(true);
      const tapped = tappedAtRef.current;
      // Give a tap time to take. If the browser left the video paused, stay out of the way so
      // Twitch's own play button can be reached; if it is playing but still muted, come back.
      if (tapped) setShow(Date.now() - tapped > 2500 && !paused);
    }, 500);
    return () => clearInterval(id);
  }, [embedRef, soundOn]);

  if (soundOn || !show) return null;

  const turnOn = () => {
    const player = embedRef.current?.getPlayer?.();
    if (!player) return;
    stopPlayback(); // the radio and the broadcast would otherwise play over each other
    player.setMuted(false);
    player.setVolume(1);
    player.play();
    tappedAtRef.current = Date.now();
    setShow(false);
  };

  return (
    <button
      type="button"
      onClick={turnOn}
      className="group/sound absolute inset-0 z-[1] w-full h-full flex items-center justify-center bg-black/30 pointer-events-auto"
    >
      <span
        className={`flex items-center gap-2 rounded-full bg-[#d7b158] text-[#120e0b] font-mono font-extrabold uppercase tracking-wider whitespace-nowrap shadow-[0_8px_28px_rgba(0,0,0,0.55)] transition-transform group-hover/sound:scale-105 ${
          compact ? "px-4 py-2.5 text-xs" : "px-5 py-3 text-sm md:px-8 md:py-5 md:text-2xl"
        }`}
      >
        <svg viewBox="0 0 24 24" className="w-[1.6em] h-[1.6em]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 5a10 10 0 0 1 0 14" />
        </svg>
        Tap for sound
      </span>
    </button>
  );
}

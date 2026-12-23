import { useEffect, useRef, useState } from "react";
import { navigate } from "../navigate";
import { usePlayer } from "../context/PlayerContext";

const DESKTOP = "(min-width: 768px)";

// The room is the standalone /live-stream/ page shown in a frame, with no site header (like /player/): the
// "jacewon" logo on the TV is the way home. Framing it means coming and going never reloads the site, so
// audio keeps playing. Phones get just the TV: the room would crop it.
export default function Live() {
  const { isMiniPlayerVisible, audioState, togglePlayback, stopPlayback } = usePlayer();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const tapeInRef = useRef(false);
  const pausedByTapeRef = useRef(false);
  const playerRef = useRef({ audioState, togglePlayback, stopPlayback });
  playerRef.current = { audioState, togglePlayback, stopPlayback };
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP).matches);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP);
    const sync = () => setIsDesktop(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.source !== "wjrn-live") return;
      if (e.data.type === "home") navigate("/");
      if (e.data.type === "sound") playerRef.current.stopPlayback();
      if (e.data.type !== "tape") return;
      // The VCR tapes have their own sound: pause the radio while one is in, and bring it back on eject.
      const { audioState: state, togglePlayback: toggle } = playerRef.current;
      tapeInRef.current = e.data.playing;
      if (e.data.playing) {
        if (state === "playing") { pausedByTapeRef.current = true; toggle(); }
      } else {
        if (e.data.resume && pausedByTapeRef.current && state !== "playing") toggle();
        pausedByTapeRef.current = false;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Radio started while a tape is in (from the bar at the bottom): take the tape out.
  useEffect(() => {
    if (audioState !== "playing" || !tapeInRef.current) return;
    tapeInRef.current = false;
    pausedByTapeRef.current = false;
    frameRef.current?.contentWindow?.postMessage({ source: "wjrn-app", type: "eject" }, window.location.origin);
  }, [audioState]);

  // Leaving the page with a tape in: the tape goes with it, so give the radio back.
  useEffect(() => () => {
    if (pausedByTapeRef.current) playerRef.current.togglePlayback();
  }, []);

  return (
    <main
      id="live_layout"
      className={`h-[100dvh] w-full overflow-hidden transition-[padding] duration-300 ${isDesktop ? "" : "flex items-center"}`}
      style={{ background: "#120e0b", paddingBottom: isMiniPlayerVisible ? 83 : 0 }}
    >
      <iframe
        ref={frameRef}
        key={isDesktop ? "room" : "tv"}
        src={`/live-stream/?embed=true${isDesktop ? "" : "&popout=true"}`}
        title="WJRN live stream"
        allow="autoplay; fullscreen; encrypted-media"
        allowFullScreen
        className={`block w-full border-0 ${isDesktop ? "h-full" : "aspect-[1280/825]"}`}
      />
    </main>
  );
}

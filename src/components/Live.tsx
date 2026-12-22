import { useEffect, useState } from "react";
import { navigate } from "../navigate";
import { usePlayer } from "../context/PlayerContext";

const DESKTOP = "(min-width: 768px)";

// The room is the standalone /live-stream/ page shown in a frame, with no site header (like /player/): the
// "jacewon" logo on the TV is the way home. Framing it means coming and going never reloads the site, so
// audio keeps playing. Phones get just the TV: the room would crop it.
export default function Live() {
  const { isMiniPlayerVisible } = usePlayer();
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP).matches);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP);
    const sync = () => setIsDesktop(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.source === "wjrn-live" && e.data.type === "home") navigate("/");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <main
      id="live_layout"
      className={`h-[100dvh] w-full overflow-hidden transition-[padding] duration-300 ${isDesktop ? "" : "flex items-center"}`}
      style={{ background: "#120e0b", paddingBottom: isMiniPlayerVisible ? 83 : 0 }}
    >
      <iframe
        key={isDesktop ? "room" : "tv"}
        src={`/live-stream/?embed=true${isDesktop ? "" : "&popout=true"}`}
        title="WJRN live stream"
        allow="autoplay; fullscreen"
        allowFullScreen
        className={`block w-full border-0 ${isDesktop ? "h-full" : "aspect-[1280/825]"}`}
      />
    </main>
  );
}

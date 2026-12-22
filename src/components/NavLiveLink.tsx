import React from "react";
import { navigate } from "../navigate";
import { usePlayer } from "../context/PlayerContext";
import { useLiveStatus } from "../context/LiveStatusContext";

interface Props {
  className: string;            // how the link looks off air (each header has its own)
  onNavigate?: () => void;      // the mobile menu closes itself here
}

// The "Live" menu item. While a show is on it lights up like a studio ON AIR sign. Either signal counts:
// the Twitch embed, or the server's audio relay. Preview it with ?fakelive=1 (?fakelive=0 to clear).
export default function NavLiveLink({ className, onNavigate }: Props) {
  const { metadata } = usePlayer();
  const { isChannelLive } = useLiveStatus();
  const onAir = isChannelLive || !!metadata.wjrn_live?.isOnline;

  return (
    <a
      href="/live"
      onClick={(e: React.MouseEvent) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
        e.preventDefault();
        onNavigate?.();
        navigate("/live");
      }}
      aria-label={onAir ? "Live: a show is on the air now" : undefined}
      className={onAir ? `on-air-sign ${className.includes("text-2xl") ? "text-2xl px-6 py-2" : "px-3 py-1.5 -my-1.5"}` : className}
    >
      Live
    </a>
  );
}

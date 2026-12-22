import React, { useEffect, useState } from "react";
import { Antenna, Menu } from "lucide-react";
import { Station } from "../types";
import { navigate } from "../navigate";
import { usePlayer } from "../context/PlayerContext";
import wjrnLogoLight from "../assets/images/wjrn-logo-light.svg";

const NAV_HOVER_COLOR: { [key: string]: string } = {
  rock_garden: "hover:text-emerald-400",
  bridge_city: "hover:text-pink-400",
  golden_boombox: "hover:text-yellow-400",
};
const STATION_SLUGS: { [key: string]: string } = {
  rock_garden: "the-rock-garden",
  bridge_city: "bridge-city-hang-suite",
  golden_boombox: "the-golden-boombox",
};
const DESKTOP = "(min-width: 768px)";

// The room is the standalone /live-stream/ page shown in a frame, so there is one copy of it and coming here
// never reloads the site (audio keeps playing). Phones get just the TV: the room would crop it.
export default function Live({ STATIONS }: { STATIONS: Station[] }) {
  const { isMiniPlayerVisible, totalListeners } = usePlayer();
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia(DESKTOP).matches);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP);
    const sync = () => setIsDesktop(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const go = (path: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    navigate(path);
  };

  return (
    <div
      id="live_layout"
      className="relative h-[100dvh] w-full text-[#f3ede2] flex flex-col overflow-hidden font-sans select-none transition-[padding] duration-300"
      style={{ background: "#120e0b", paddingBottom: isMiniPlayerVisible ? 83 : 0 }}
    >
      <div className="shrink-0 pt-[19px] md:pt-6 lg:pt-8 px-6 md:px-10 lg:px-14 relative z-30">
      <div className="relative z-30">
      <header className="w-full flex items-center justify-between pb-[22px] max-w-7xl mx-auto gap-4">
        {/* Antenna — mobile-only live indicator, no text/listener count */}
        <div className="md:hidden flex items-center shrink-0">
          <Antenna className="w-5 h-5 text-red-500 animate-pulse" />
        </div>

        <a href="/" onClick={go("/")} className="flex items-center gap-3 cursor-pointer select-none shrink-0">
          <img src={wjrnLogoLight} alt="WJRN" className="h-5 md:h-6 w-auto object-contain" />
          <span className="hidden sm:flex items-center gap-3">
            <span className="w-px h-3.5 bg-white/20" />
            <span className="text-[10px] md:text-[11px] font-mono uppercase tracking-[0.2em] text-[#d7b158]">
              Online Radio Network
            </span>
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-5 text-[11px] font-mono uppercase tracking-[0.2em]">
          <a href="/" onClick={go("/")} className="text-[#f3ede2]/80 hover:text-[#d7b158] transition-colors">
            Home
          </a>
          <span className="text-[#d7b158] text-[30px] leading-none">&middot;</span>

          <div className="relative group py-2">
            <span className="text-[#f3ede2]/80 group-hover:text-[#d7b158] transition-colors cursor-pointer">
              Stations
            </span>
            <div className="absolute left-1/2 -translate-x-1/2 top-full opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pt-2">
              <div className="flex flex-col rounded-lg border border-white/10 bg-[#0c0908]/95 backdrop-blur-md shadow-2xl overflow-hidden">
                {STATIONS.filter((s) => s.id !== "wjrn").map((station) => (
                  <a
                    key={station.id}
                    href={`/${STATION_SLUGS[station.id]}`}
                    onClick={go(`/${STATION_SLUGS[station.id]}`)}
                    className={`px-6 py-2.5 text-[10px] tracking-[0.15em] text-[#f3ede2]/70 hover:bg-white/5 transition-colors whitespace-nowrap text-center ${NAV_HOVER_COLOR[station.id] ?? "hover:text-[#f3ede2]"}`}
                  >
                    {station.name}
                  </a>
                ))}
              </div>
            </div>
          </div>

          <span className="text-[#d7b158] text-[30px] leading-none">&middot;</span>
          <a href="/library" onClick={go("/library")} className="text-[#f3ede2]/80 hover:text-[#d7b158] transition-colors">
            Library
          </a>
          <span className="text-[#d7b158] text-[30px] leading-none">&middot;</span>
          <span className="text-[#d7b158]">Live</span>
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[10px] md:text-[11px] font-mono uppercase tracking-[0.2em] text-[#f3ede2]/80">
            Broadcasting
            <Antenna className="w-3 h-3 text-red-500 animate-pulse shrink-0 ml-[3px] mr-[3px]" />
            {`${totalListeners.toLocaleString()} Listeners`}
          </span>
        </div>

        {/* Hamburger — mobile-only menu trigger, same height as the mobile logo */}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("wjrn:open-mobile-nav"))}
          aria-label="Open menu"
          className="md:hidden flex items-center shrink-0 text-[#f3ede2]"
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>
      <div className="w-full h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-20 max-w-7xl mx-auto" />
      </div>
      </div>

      <main className={`flex-1 min-h-0 ${isDesktop ? "" : "flex items-center"}`}>
        <iframe
          key={isDesktop ? "room" : "tv"}
          src={`/live-stream/?embed=true${isDesktop ? "" : "&popout=true"}`}
          title="WJRN live stream"
          allow="autoplay; fullscreen"
          allowFullScreen
          className={`block w-full border-0 ${isDesktop ? "h-full" : "aspect-[1280/825]"}`}
        />
      </main>
    </div>
  );
}

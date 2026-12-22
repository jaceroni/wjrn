import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Antenna, Menu, Phone, RefreshCw, Search, X } from "lucide-react";
import { Station } from "../types";
import { navigate } from "../navigate";
import { usePlayer } from "../context/PlayerContext";
import wjrnLogoLight from "../assets/images/wjrn-logo-light.svg";
import wjrnTileBg from "../assets/images/wjrn-tile-bg-1a.png";

// Written every 10 minutes (only when CrateView changes) by library/feed.py on the server.
const DATA_URL = import.meta.env.DEV
  ? "https://radio.jacewonmusic.com/library/data/library.json"
  : "/library/data/library.json";
const HOTLINE_DISPLAY = "(213) 579-3748";
const HOTLINE_TEL = "+12135793748";
const PAGE_SIZE = 70;

// [release_id, artist, title, year, shelf index, cover url, track titles joined by newlines]
type Row = [number, string, string, number, number, string, string];
interface LibraryData { shelves: string[]; albums: Row[]; }
interface Album { id: number; artist: string; title: string; year: number; shelf: number; cover: string; tracks: string[]; haystack: string; trackText: string; }

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/['’.]/g, "");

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

export default function Library({ STATIONS }: { STATIONS: Station[] }) {
  const { isMiniPlayerVisible, totalListeners } = usePlayer();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [shelves, setShelves] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [shelf, setShelf] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [requested, setRequested] = useState<Album | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState("");
  const moreRef = useRef<HTMLDivElement>(null);
  const deferredQuery = useDeferredValue(query);

  // "no-cache" = always ask the server whether the file changed; an unchanged one is not downloaded again.
  const load = useCallback(async () => {
    const r = await fetch(DATA_URL, { cache: "no-cache" });
    if (!r.ok) throw new Error(String(r.status));
    const data: LibraryData = await r.json();
    setShelves(data.shelves);
    setAlbums(data.albums.map(([id, artist, title, year, shelfIdx, cover, tracks]) => ({
      id, artist, title, year, shelf: shelfIdx, cover,
      tracks: tracks ? tracks.split("\n") : [],
      haystack: normalize(`${artist} ${title}`),
      trackText: normalize(tracks),
    })));
    return data.albums.length;
  }, []);

  useEffect(() => { load().catch(() => setFailed(true)); }, [load]);

  const syncLibrary = async () => {
    setSyncing(true);
    setSyncNote("");
    const before = albums?.length ?? 0;
    try {
      const r = await fetch("/library/sync", { method: "POST" });
      if (!r.ok || !(await r.json()).ok) throw new Error("sync failed");
      const added = (await load()) - before;
      setFailed(false);
      setSyncNote(added > 0 ? `Updated: ${added.toLocaleString()} new ${added === 1 ? "record" : "records"}` : "Library is up to date");
    } catch {
      setSyncNote("Couldn't check right now. Try again shortly.");
    } finally {
      setSyncing(false);
    }
  };

  const shelfCounts = useMemo(() => {
    const counts: number[] = [];
    albums?.forEach((a) => { counts[a.shelf] = (counts[a.shelf] || 0) + 1; });
    return counts;
  }, [albums]);

  // Artist/title matches need every word; otherwise the whole phrase must appear in one track title.
  const results = useMemo(() => {
    if (!albums) return [];
    const q = normalize(deferredQuery).trim();
    const words = q.split(/\s+/).filter(Boolean);
    const out: { album: Album; track?: string }[] = [];
    for (const album of albums) {
      if (shelf !== null && album.shelf !== shelf) continue;
      if (words.every((w) => album.haystack.includes(w))) out.push({ album });
      else if (q.length >= 3 && album.trackText.includes(q)) {
        out.push({ album, track: album.tracks.find((t) => normalize(t).includes(q)) });
      }
    }
    return out;
  }, [albums, deferredQuery, shelf]);

  useEffect(() => { setLimit(PAGE_SIZE); }, [deferredQuery, shelf]);

  useEffect(() => {
    const el = moreRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setLimit((n) => n + PAGE_SIZE); },
      { rootMargin: "600px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [results, limit]);

  useEffect(() => {
    if (!requested) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setRequested(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requested]);

  const go = (path: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    navigate(path);
  };

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full border text-[10px] font-mono uppercase tracking-[0.15em] whitespace-nowrap transition-colors ${
      active ? "bg-[#d7b158] border-[#d7b158] text-[#120e0b]" : "border-[#d7b158]/25 text-[#f3ede2]/70 hover:text-[#d7b158]"
    }`;

  return (
    <div
      id="library_layout"
      className="relative min-h-screen w-full text-[#f3ede2] flex flex-col gap-[70px] font-sans pt-[19px] md:pt-6 lg:pt-8 pb-6 md:pb-10 lg:pb-14 px-6 md:px-10 lg:px-14"
      style={{ background: "#120e0b" }}
    >
      {/* Nebula Cosmic Fire Background */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        {/* Tiled damask background — SVG <pattern> with a symmetric 1px overdraw on
            each tile so no seam shows between repeats (see NebulaHomepage.tsx). */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" xmlns="http://www.w3.org/2000/svg">
          <pattern id="wjrnTilePatternLibrary" x="0" y="0" width="618" height="618" patternUnits="userSpaceOnUse" overflow="visible" style={{ overflow: "visible" }}>
            <image href={wjrnTileBg} x="-1" y="-1" width="620" height="620" style={{ imageRendering: "pixelated" }} />
          </pattern>
          <rect width="100%" height="100%" fill="url(#wjrnTilePatternLibrary)" />
        </svg>

        <svg className="absolute inset-0 w-full h-full opacity-[0.025] pointer-events-none z-10" xmlns="http://www.w3.org/2000/svg">
          <filter id="libraryNoiseFilter">
            <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#libraryNoiseFilter)" />
        </svg>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:32px_32px] opacity-45" />
      </div>

      {/* Header — Logo / Nav / Live Indicator */}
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
              Our Stations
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
          <span className="text-[#d7b158]">Library</span>
          <span className="text-[#d7b158] text-[30px] leading-none">&middot;</span>
          <a href="/about" onClick={go("/about")} className="text-[#f3ede2]/80 hover:text-[#d7b158] transition-colors">
            About
          </a>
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

      {/* Hero */}
      <section className="relative z-10 w-full max-w-5xl mx-auto text-center flex flex-col items-center -mt-[31px] md:mt-0">
        <span className="text-[10px] uppercase font-mono tracking-[0.25em] text-[#d7b158] mb-3">The Studio Collection</span>
        <h1 className="text-[36px] sm:text-5xl md:text-6xl font-extrabold leading-[0.95] uppercase font-display">
          The Library
        </h1>
        <p className="text-xs md:text-sm lg:text-base text-neutral-400 leading-relaxed font-light mt-6 max-w-2xl">
          Every record on the studio shelves. Search by artist, album or song, and if you find something you want
          to hear, call the hotline and ask for it.
        </p>
      </section>

      <section className="relative z-10 w-full max-w-7xl mx-auto -mt-[30px]">
        <p className="text-center text-lg md:text-2xl font-extrabold font-display uppercase mb-4">
          Looking for a song?
        </p>
        <label className="flex items-center gap-3 w-full max-w-2xl mx-auto rounded-full border border-[#d7b158]/30 bg-[#0a0706] px-5 py-3">
          <Search className="w-4 h-4 text-[#d7b158] shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a song, artist or album"
            aria-label="Search the library"
            className="w-full bg-transparent outline-none text-base text-[#f3ede2] placeholder:text-[#f3ede2]/40"
          />
        </label>
        <p className="text-center text-sm text-neutral-400 leading-relaxed mt-3 max-w-xl mx-auto">
          The covers below are albums. Type a song title to see which ones it's on. Try{" "}
          <button onClick={() => setQuery("Love Hurts")} className="text-[#d7b158] underline underline-offset-4 hover:text-[#f3ede2]">
            Love Hurts
          </button>
          .
        </p>

        {albums && (
          <>
            <div className="flex flex-wrap justify-center gap-2 mt-5">
              <button onClick={() => setShelf(null)} className={chip(shelf === null)}>All {albums.length.toLocaleString()}</button>
              {shelves.map((name, i) => shelfCounts[i] ? (
                <button key={name} onClick={() => setShelf(i)} className={chip(shelf === i)}>{name} {shelfCounts[i].toLocaleString()}</button>
              ) : null)}
            </div>
            <p aria-live="polite" className="text-center text-[10px] font-mono uppercase tracking-[0.2em] text-[#f3ede2]/60 mt-6">
              {results.length === 0 ? "No albums match that search" : `${results.length.toLocaleString()} ${results.length === 1 ? "album" : "albums"}`}
            </p>
            <div className="flex flex-col items-center gap-2 mt-3">
              <button
                onClick={syncLibrary}
                disabled={syncing}
                className="flex items-center gap-2 rounded-full border border-[#d7b158]/30 px-4 py-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-[#d7b158] hover:bg-[#d7b158] hover:text-[#120e0b] transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Checking…" : "Sync library"}
              </button>
              <p aria-live="polite" className="min-h-4 text-[10px] font-mono uppercase tracking-[0.18em] text-[#f3ede2]/50">{syncNote}</p>
            </div>
          </>
        )}
        {!albums && (
          <p className="text-center text-[11px] font-mono uppercase tracking-[0.2em] text-[#f3ede2]/60 mt-10">
            {failed ? "The library couldn't load. Please try again shortly." : "Pulling the crates…"}
          </p>
        )}

        <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-x-4 gap-y-8 mt-6">
          {results.slice(0, limit).map(({ album, track }) => (
            <li key={album.id} className="flex flex-col min-w-0">
              <div className="aspect-square rounded-lg overflow-hidden bg-[#0a0706] shadow-[0_20px_40px_rgba(0,0,0,0.45)]">
                {album.cover && (
                  <img src={album.cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                )}
              </div>
              <h2 className="mt-3 text-[13px] font-semibold leading-snug line-clamp-2">{album.artist}</h2>
              <p className="text-xs text-neutral-400 leading-snug line-clamp-2">{album.title}</p>
              {track && <p className="text-xs text-[#d7b158] leading-snug line-clamp-2 mt-1 capitalize">♪ {track}</p>}
              <p className="mt-1 text-[9px] font-mono uppercase tracking-[0.15em] text-[#f3ede2]/50">
                {[album.year || null, shelves[album.shelf]].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-auto pt-2">
                <button
                  onClick={() => setRequested(album)}
                  aria-label={`Request ${album.title} by ${album.artist}`}
                  className="w-full rounded-full border border-[#d7b158]/30 py-1.5 text-[9px] font-mono uppercase tracking-[0.18em] text-[#d7b158] hover:bg-[#d7b158] hover:text-[#120e0b] transition-colors"
                >
                  Request this
                </button>
              </div>
            </li>
          ))}
        </ul>
        {limit < results.length && <div ref={moreRef} className="h-10" />}
      </section>

      {requested && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 px-6" onClick={() => setRequested(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Request this record"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm rounded-2xl border border-[#d7b158]/25 bg-[#0c0908] p-8 text-center flex flex-col items-center gap-4"
          >
            <button onClick={() => setRequested(null)} aria-label="Close" className="absolute right-4 top-4 text-[#f3ede2]/60 hover:text-[#f3ede2]">
              <X className="w-5 h-5" />
            </button>
            <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-[#d7b158]">Call the hotline</span>
            <a href={`tel:${HOTLINE_TEL}`} className="flex items-center gap-2 text-2xl font-extrabold font-display hover:text-[#d7b158]">
              <Phone className="w-5 h-5" /> {HOTLINE_DISPLAY}
            </a>
            <p className="text-sm text-neutral-400 leading-relaxed">Leave a message and ask for:</p>
            <p className="text-sm leading-relaxed select-text">
              <strong>{requested.artist}</strong>
              <br />
              {requested.title}
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <div>
        <footer className="relative z-10 w-full max-w-7xl mx-auto border-t border-white/5 pt-5 flex flex-col md:flex-row items-center justify-between text-[10px] font-mono text-[#f3ede2]/60 uppercase tracking-widest gap-4">
          <div className="flex flex-col items-center md:items-start gap-1 text-center md:text-left">
            <span>For Promotional Use Only</span>
            <span>All Music Is The Property Of Its Respective Owners</span>
          </div>
          <div className="flex flex-col items-center md:items-end gap-1 text-center md:text-right">
            <span className="flex items-center gap-1.5">
              Designed with <span className="animate-pulse text-[20px] leading-none mb-1">❤</span> in California
            </span>
            <span>Copyright &copy; JWBC 2026 &middot; All Rights Reserved</span>
          </div>
        </footer>

        {/* Reserves space below the footer so the fixed mini-player bar never covers it —
            collapses back to 0 the instant the bar is dismissed/hidden. */}
        <div
          aria-hidden="true"
          className="transition-[height] duration-300 ease-in-out"
          style={{ height: isMiniPlayerVisible ? "83px" : "0px" }}
        />
      </div>
    </div>
  );
}

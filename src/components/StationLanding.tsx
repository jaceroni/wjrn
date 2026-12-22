import React, { useState, useEffect } from "react";
import { Play, Pause, Volume2, VolumeX, Antenna, RotateCcw, X, Menu } from "lucide-react";
import { navigate } from "../navigate";
import { formatTime } from "../context/PlayerContext";
import { NowPlaying } from "../types";
import { usePlayer } from "../context/PlayerContext";
import wjrnLogoLight from "../assets/images/wjrn-logo-light.svg";
import defaultArt from "../assets/images/jacewon-thumbnail.jpg";
import logoRockGarden from "../assets/images/miniplayer-logo-trg.svg";
import logoBridgeCity from "../assets/images/miniplayer-logo-bchs.svg";
import logoGoldenBoombox from "../assets/images/miniplayer-logo-gbs.svg";
import djBoothBg from "../assets/images/wjrn-thumbnail.jpg";
import tileBgRockGarden from "../assets/images/wjrn-tile-bg-trg-1a.png";
import tileBgBridgeCity from "../assets/images/wjrn-tile-bg-bchs-1a.png";
import tileBgGoldenBoombox from "../assets/images/wjrn-tile-bg-gbs-1a.png";
import stationPagePlayerBg from "../assets/images/station-page-player-bg.png";
import listenButtonBgTrg from "../assets/images/wjrn-station-page-player-button-trg.png";
import listenButtonBgBchs from "../assets/images/wjrn-station-page-player-button-bchs.png";
import listenButtonBgGbs from "../assets/images/wjrn-station-page-player-button-gbs.png";
import StationLiveTV from "./StationLiveTV";
import { useLiveStatus } from "../context/LiveStatusContext";

// Wood-frame / brushed-aluminum player panel — content sits inset from the plate edge
// by this percentage on all sides, clearing the gold corner bolts (measured via pixel
// sampling on the source PNG: bolts sit ~5.5-6.5% in from each edge). Percentage padding
// resolves against the container's width on every side (a CSS quirk), which is fine here
// since the panel is stretched via object-fill to match content height and is never far
// off-square, so the same clearance works on both axes.
const PLAYER_PANEL_PADDING = "10%";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface StationLandingProps {
  stationId: string;
}

// Nav dropdown — kept as a small local lookup (matches the pattern already
// used on the homepage/About pages) rather than threading the full STATIONS
// array down as a prop.
const NAV_STATIONS = [
  { id: "rock_garden", name: "THE ROCK GARDEN", slug: "the-rock-garden" },
  { id: "bridge_city", name: "BRIDGE CITY HANG SUITE", slug: "bridge-city-hang-suite" },
  { id: "golden_boombox", name: "THE GOLDEN BOOMBOX", slug: "the-golden-boombox" },
];

// Nav dropdown hover colors — matches each station's brand accent
const NAV_HOVER_COLOR: { [key: string]: string } = {
  rock_garden: "hover:text-emerald-400",
  bridge_city: "hover:text-pink-400",
  golden_boombox: "hover:text-yellow-400",
};

interface OnDemandEpisode {
  title: string;
  subtitle: string;
  runtime: string;
  date: string;
}

interface StationConfig {
  name: string;
  genres: string[];
  description: string;
  sensory: {
    soundsLike: string;
    smellsLike: string;
    tastesLike: string;
    feelsLike: string;
  };
  meshGradient: string;
  tileBg: string;
  primaryColor: string;
  glowColorA: string;
  glowColorB: string;
  logoFilter: string;
  logoSrc: string;
  textColorClass: string;
  buttonClass: string;
  listenButtonBg: string;
  borderClass: string;
  pulseClass: string;
  streamUrl: string;
  shortcode: string;
  demandLabel: string;
  onDemand: OnDemandEpisode[];
}

// ---------------------------------------------------------------------------
// Station configs
// ---------------------------------------------------------------------------

const STATION_CONFIGS: { [key: string]: StationConfig } = {
  rock_garden: {
    name: "THE ROCK GARDEN",
    genres: ["CLASSIC ROCK", "FUNK", "BLUES", "JAZZ"],
    description:
      "Somewhere past the city limits, a wolf is howling into a microphone and the needle just dropped on a record that crackles before it swings. That's the room you're in — the songs that raised you sitting right beside the ones that slipped past you, every one of them pulled from a crate and played loud enough to feel in your chest. You'll come for the nostalgia and leave with a list of records to hunt for. 💚 Live every Tuesday at 7 PM Pacific.",
    sensory: {
      soundsLike: "Dusty Wax",
      smellsLike: "Leather & Tobacco",
      tastesLike: "Whiskey & Cheap Beer",
      feelsLike: "The Open Road",
    },
    meshGradient: "radial-gradient(circle at 80% 20% in oklab, #222b15 0%, #121809 100%)",
    tileBg: tileBgRockGarden,
    primaryColor: "#74b338",
    glowColorA: "rgba(116,179,56,0.36)",
    glowColorB: "rgba(116,179,56,0.12)",
    logoFilter:
      "brightness(0) sepia(1) hue-rotate(88deg) saturate(12) brightness(0.28)",
    logoSrc: logoRockGarden,
    textColorClass: "text-emerald-400",
    buttonClass: "bg-emerald-500 hover:bg-emerald-400",
    listenButtonBg: listenButtonBgTrg,
    borderClass: "border-emerald-500/15 hover:border-emerald-500/55",
    pulseClass: "bg-emerald-500",
    streamUrl:
      "https://radio.jacewonmusic.com/listen/the_rock_garden/radio.mp3",
    shortcode: "the_rock_garden",
    demandLabel: "LISTEN TO PAST LIVE BROADCASTS ON DEMAND",
    onDemand: [
      {
        title: "Groove Architects Vol. 12",
        subtitle: "An all-vinyl deep dive into the Motown vault",
        runtime: "1h 47m",
        date: "MAY 27, 2025",
      },
      {
        title: "Tuesday Night Wax Session",
        subtitle: "B-sides, bootlegs & buried funk gems",
        runtime: "2h 03m",
        date: "MAY 20, 2025",
      },
      {
        title: "The Blues Don't Lie",
        subtitle: "Chicago electric blues from first press vinyl",
        runtime: "1h 55m",
        date: "MAY 13, 2025",
      },
      {
        title: "Crate Diggers Anonymous",
        subtitle: "Jazz, soul, and the records your dad lost",
        runtime: "1h 38m",
        date: "MAY 6, 2025",
      },
    ],
  },

  bridge_city: {
    name: "BRIDGE CITY HANG SUITE",
    genres: ["GROWNFOLK R&B", "SOUL", "ELECTRONICA"],
    description:
      "The city is wet, the neon is pink, and somebody just poured you something dark. This is the hour when the grown folks take over — slow burns that smolder, steppers that move hips, songs that say the things people only say after midnight. The chat flirts, the lights stay low, and nobody here is in a hurry to go home. Don't forget to bring your towels. 🩷 Live every Wednesday at 7 PM Pacific.",
    sensory: {
      soundsLike: "A Panther in Heat",
      smellsLike: "Nag Champa & Cognac",
      tastesLike: "Cherries Dipped in Chocolate",
      feelsLike: "Silk Sheets & Regret",
    },
    meshGradient: "radial-gradient(circle at 80% 20% in oklab, #3a1725 0%, #13050b 100%)",
    tileBg: tileBgBridgeCity,
    primaryColor: "#ff0066",
    glowColorA: "rgba(255,0,102,0.34)",
    glowColorB: "rgba(255,0,102,0.1)",
    logoFilter:
      "brightness(0) sepia(1) hue-rotate(278deg) saturate(14) brightness(0.22)",
    logoSrc: logoBridgeCity,
    textColorClass: "text-pink-400",
    buttonClass: "bg-pink-500 hover:bg-pink-400",
    listenButtonBg: listenButtonBgBchs,
    borderClass: "border-pink-500/15 hover:border-pink-500/55",
    pulseClass: "bg-pink-500",
    streamUrl:
      "https://radio.jacewonmusic.com/listen/bridge_city_hang_suite/radio.mp3",
    shortcode: "bridge_city_hang_suite",
    demandLabel: "LISTEN TO PAST LIVE BROADCASTS ON DEMAND",
    onDemand: [
      {
        title: "After Hours With The Hang Suite",
        subtitle: "Late night slow jams and atmospheric soul",
        runtime: "2h 11m",
        date: "MAY 28, 2025",
      },
      {
        title: "Velvet Frequencies",
        subtitle: "Neo-soul meets electronica in a dark room",
        runtime: "1h 58m",
        date: "MAY 21, 2025",
      },
      {
        title: "Grown Folks Only",
        subtitle: "R&B for the thirty-somethings who stayed up",
        runtime: "2h 04m",
        date: "MAY 14, 2025",
      },
      {
        title: "The Wednesday Wind-Down",
        subtitle: "Electric soul and whispered basslines",
        runtime: "1h 44m",
        date: "MAY 7, 2025",
      },
    ],
  },

  golden_boombox: {
    name: "THE GOLDEN BOOMBOX",
    genres: ["GOLDEN ERA HIP-HOP", "FUTURE CLASSICS"],
    description:
      "Picture the park after dark: a boombox on the bench, cardboard on the concrete, and a circle forming because the break just dropped. That's the energy — raw rhymes over dusty drums, B-boys and B-girls trading moves, and a strict door policy against anything that sold out. If you were there, it'll feel like home. If you weren't, school is now in session 💛 Live every Thursday at 7 PM Pacific.",
    sensory: {
      soundsLike: "College Radio",
      smellsLike: "Blacktop & Cardboard",
      tastesLike: "Malt Liquor",
      feelsLike: "1993",
    },
    meshGradient: "radial-gradient(circle at 80% 20% in oklab, #372e16 0%, #161205 100%)",
    tileBg: tileBgGoldenBoombox,
    primaryColor: "#e2ac00",
    glowColorA: "rgba(226,172,0,0.32)",
    glowColorB: "rgba(226,172,0,0.1)",
    logoFilter:
      "brightness(0) sepia(1) hue-rotate(8deg) saturate(5) brightness(0.24)",
    logoSrc: logoGoldenBoombox,
    textColorClass: "text-yellow-400",
    buttonClass: "bg-yellow-500 hover:bg-yellow-400",
    listenButtonBg: listenButtonBgGbs,
    borderClass: "border-yellow-500/15 hover:border-yellow-500/55",
    pulseClass: "bg-yellow-500",
    streamUrl:
      "https://radio.jacewonmusic.com/listen/golden_boombox_sessions/radio.mp3",
    shortcode: "golden_boombox_sessions",
    demandLabel: "LISTEN TO PAST LIVE BROADCASTS ON DEMAND",
    onDemand: [
      {
        title: "The Golden Era Codex",
        subtitle: "Boom bap from '88 to '98, no skips",
        runtime: "2h 22m",
        date: "MAY 30, 2025",
      },
      {
        title: "Friday Night Cyphers",
        subtitle: "West Coast classics and East Coast essentials",
        runtime: "1h 51m",
        date: "MAY 23, 2025",
      },
      {
        title: "Dust & Diamonds",
        subtitle: "Underrated gems from the golden age vaults",
        runtime: "2h 07m",
        date: "MAY 16, 2025",
      },
      {
        title: "No Features Required",
        subtitle: "Solo runs from the greats — no collabs, no fillers",
        runtime: "1h 39m",
        date: "MAY 9, 2025",
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Podcast / on-demand types
// ---------------------------------------------------------------------------

interface PodcastEpisode {
  id: string;
  title: string;
  description: string;
  art: string;
  created_at: number;
  duration: string;
  streamUrl: string;
}

// Public RSS podcast feeds — no auth required
const STATION_PODCAST_RSS: Record<string, string> = {
  rock_garden:   "https://radio.jacewonmusic.com/public/2/podcast/1f163acc-8bf3-6530-930d-97733b708762/feed",
  bridge_city:   "https://radio.jacewonmusic.com/public/4/podcast/1f163af9-33ea-6eb0-a61f-152390e696af/feed",
  golden_boombox:"https://radio.jacewonmusic.com/public/3/podcast/1f163b5a-9eb7-6bc4-b5cd-43d7c7b481e2/feed",
};

const EPISODES_PER_PAGE = 6;

function formatDate(ts: number): string {
  if (!ts) return "";
  return new Date(ts * 1000)
    .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    .toUpperCase();
}

// ---------------------------------------------------------------------------
// Default NowPlaying
// ---------------------------------------------------------------------------

const DEFAULT_META: NowPlaying = {
  trackTitle: "OFFLINE",
  trackArtist: "WJRN Broadcast Network",
  album: "Offline",
  artUrl: defaultArt,
  listeners: 0,
  isOnline: false,
  isPlayingLive: false,
  nextTrack: null,
};


// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function StationLanding({ stationId }: StationLandingProps) {
  const config = STATION_CONFIGS[stationId] ?? STATION_CONFIGS["rock_garden"];

  // Consume global audio state from PlayerContext
  const {
    activeStationId,
    audioState,
    volume,
    setVolume,
    isMuted,
    setIsMuted,
    metadata,
    toggleStation,
    isOnDemand,
    onDemandItem,
    playEpisode,
    togglePlayback,
    seekBackward,
    seekForward,
    seekToStart,
    onDemandCurrentTime,
    onDemandDuration,
    isMiniPlayerVisible,
    totalListeners,
  } = usePlayer();

  // Derive per-page state from context
  // audioState only reflects this station's play state when it's the active one
  const isThisStationActive = activeStationId === stationId;
  const pageAudioState = isThisStationActive ? audioState : "idle";

  // Use context metadata for this station (kept fresh by global polling)
  const contextMeta = metadata[stationId] ?? DEFAULT_META;

  // --- Podcast episodes ---
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(true);
  const [episodesError, setEpisodesError] = useState(false);
  const [visibleCount, setVisibleCount] = useState(EPISODES_PER_PAGE);

  useEffect(() => {
    const feedUrl = STATION_PODCAST_RSS[stationId];
    if (!feedUrl) { setEpisodesLoading(false); return; }

    setEpisodesLoading(true);
    setEpisodesError(false);
    setVisibleCount(EPISODES_PER_PAGE);

    (async () => {
      try {
        const res = await fetch(feedUrl);
        if (!res.ok) throw new Error("RSS fetch failed");
        const xml = await res.text();

        const doc = new DOMParser().parseFromString(xml, "text/xml");
        const ITUNES = "http://www.itunes.com/dtds/podcast-1.0.dtd";

        // Channel-level artwork as fallback for episodes without their own art
        const channel = doc.querySelector("channel");
        const channelArt =
          channel?.getElementsByTagNameNS(ITUNES, "image")[0]?.getAttribute("href") ??
          channel?.querySelector("image > url")?.textContent ??
          djBoothBg;

        const items = Array.from(doc.querySelectorAll("channel > item"));

        const parsed: PodcastEpisode[] = items.map((item) => {
          const title = item.querySelector("title")?.textContent ?? "Untitled";
          const description = item.querySelector("description")?.textContent ?? "";
          const pubDateStr = item.querySelector("pubDate")?.textContent ?? "";
          const guid = item.querySelector("guid")?.textContent ?? crypto.randomUUID();
          const art =
            item.getElementsByTagNameNS(ITUNES, "image")[0]?.getAttribute("href") ??
            channelArt; // fall back to podcast-level art before using placeholder
          const created_at = pubDateStr
            ? Math.floor(new Date(pubDateStr).getTime() / 1000)
            : 0;

          const streamUrl = item.querySelector("enclosure")?.getAttribute("url") ?? "";
          return { id: guid, title, description, art, created_at, duration: "", streamUrl };
        });

        // newest first
        parsed.sort((a, b) => b.created_at - a.created_at);
        setEpisodes(parsed);
      } catch {
        setEpisodesError(true);
      } finally {
        setEpisodesLoading(false);
      }
    })();
  }, [stationId]);

  const isLive = contextMeta.isOnline;
  // While THIS station's show is live on Twitch, the TV moves from the bottom of the page to the
  // very top (just under the header) and drops back down when the stream ends. Done with CSS
  // `order` on the flex-column root, not by moving the JSX, so the Twitch embed is never remounted.
  const { liveStationId } = useLiveStatus();
  const tvOnTop = liveStationId === stationId;
  const isThisStationOnDemand = isOnDemand && activeStationId === stationId;
  const pageAudioStateFull = isThisStationOnDemand ? audioState : pageAudioState;

  return (
    <div
      className="relative min-h-screen w-full text-[#f3ede2] flex flex-col overflow-hidden font-mono pt-[19px] md:pt-6 lg:pt-8 pb-6 md:pb-10 lg:pb-14 px-6 md:px-10 lg:px-14"
      style={{ background: config.meshGradient }}
    >
      {/* Shared lava lamp keyframes + logo hover CSS live in index.css */}

      {/* ------------------------------------------------------------------ */}
      {/* Background blobs                                                   */}
      {/* ------------------------------------------------------------------ */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        {/* Tiled damask background, tinted per-station — SVG <pattern> with a symmetric
            1px overdraw on each tile so no seam shows between repeats (see NebulaHomepage.tsx). */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" xmlns="http://www.w3.org/2000/svg">
          <pattern id="wjrnTilePatternStation" x="0" y="0" width="618" height="618" patternUnits="userSpaceOnUse" overflow="visible" style={{ overflow: "visible" }}>
            <image href={config.tileBg} x="-1" y="-1" width="620" height="620" style={{ imageRendering: "pixelated" }} />
          </pattern>
          <rect width="100%" height="100%" fill="url(#wjrnTilePatternStation)" />
        </svg>

        {/* Noise overlay */}
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.025] pointer-events-none z-10"
          xmlns="http://www.w3.org/2000/svg"
        >
          <filter id="sl-noise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.75"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#sl-noise)" />
        </svg>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Header — Logo / Nav / Live Indicator                               */}
      {/* ------------------------------------------------------------------ */}
      <div className="relative z-30 order-1">
      <header
        className="w-full flex items-center justify-between pb-[22px] max-w-7xl mx-auto gap-4"
        style={{ "--nav-accent": config.primaryColor } as React.CSSProperties}
      >
        {/* Antenna — mobile-only live indicator, no text/listener count */}
        <div className="md:hidden flex items-center shrink-0">
          <Antenna className="w-5 h-5 text-red-500 animate-pulse" />
        </div>

        <a
          href="/"
          onClick={(e: React.MouseEvent) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
            e.preventDefault();
            navigate("/");
          }}
          className="flex items-center gap-3 cursor-pointer select-none shrink-0"
        >
          <img src={wjrnLogoLight} alt="WJRN" className="h-5 md:h-6 w-auto object-contain" />
          <span className="hidden sm:flex items-center gap-3">
            <span className="w-px h-3.5 bg-white/20" />
            <span className="text-[10px] md:text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--nav-accent)]">
              Online Radio Network
            </span>
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-5 text-[11px] font-mono uppercase tracking-[0.2em]">
          <a
            href="/"
            onClick={(e: React.MouseEvent) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
              e.preventDefault();
              navigate("/");
            }}
            className="text-[#f3ede2]/80 hover:text-[var(--nav-accent)] transition-colors"
          >
            Home
          </a>
          <span className="text-[var(--nav-accent)] text-[30px] leading-none">&middot;</span>

          <div className="relative group py-2">
            <span className="text-[#f3ede2]/80 group-hover:text-[var(--nav-accent)] transition-colors cursor-pointer">
              Stations
            </span>
            <div className="absolute left-1/2 -translate-x-1/2 top-full opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pt-2">
              <div className="flex flex-col rounded-lg border border-white/10 bg-[#0c0908]/95 backdrop-blur-md shadow-2xl overflow-hidden">
                {NAV_STATIONS.map((station) => (
                  <a
                    key={station.id}
                    href={`/${station.slug}`}
                    onClick={(e: React.MouseEvent) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
                      e.preventDefault();
                      navigate(`/${station.slug}`);
                    }}
                    className={`px-6 py-2.5 text-[10px] tracking-[0.15em] transition-colors whitespace-nowrap text-center hover:bg-white/5 ${
                      station.id === stationId
                        ? config.textColorClass
                        : `text-[#f3ede2]/70 ${NAV_HOVER_COLOR[station.id] ?? "hover:text-[#f3ede2]"}`
                    }`}
                  >
                    {station.name}
                  </a>
                ))}
              </div>
            </div>
          </div>

          <span className="text-[var(--nav-accent)] text-[30px] leading-none">&middot;</span>
          <a
            href="/library"
            onClick={(e: React.MouseEvent) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
              e.preventDefault();
              navigate("/library");
            }}
            className="text-[#f3ede2]/80 hover:text-[var(--nav-accent)] transition-colors"
          >
            Library
          </a>
          <span className="text-[var(--nav-accent)] text-[30px] leading-none">&middot;</span>
          <a
            href="/live"
            onClick={(e: React.MouseEvent) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
              e.preventDefault();
              navigate("/live");
            }}
            className="text-[#f3ede2]/80 hover:text-[var(--nav-accent)] transition-colors"
          >
            Live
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

      {/* 3. Main Centerpiece Grid Layout */}
      <section className="relative z-10 w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start order-3 mt-[39px] md:mt-15">
        
        {/* Left Column: Eyebrow, Station Name, Description, and Sensory Cards */}
        <div className="lg:col-span-7 flex flex-col gap-6 lg:gap-8">
          
          {/* Eyebrow & Station Title */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-center lg:justify-start">
              <span className={`text-[10px] uppercase font-mono tracking-[0.25em] font-bold ${config.textColorClass}`}>
                {config.genres.join(" • ")}
              </span>
            </div>
            <h2
              className="text-[48px] sm:text-5xl md:text-6xl lg:text-[72px] font-extrabold leading-[1] tracking-normal text-[#f3ede2] uppercase select-none font-display text-center lg:text-left">
              {config.name}
            </h2>
          </div>

          {/* Description Paragraph */}
          <p className="text-sm lg:text-base text-neutral-400 font-light font-sans leading-relaxed max-w-2xl pl-6 border-l border-white/20">
            {config.description}
          </p>

          {/* Sensory Info Cards */}
          <div className="grid grid-cols-2 gap-4 mt-[10px]">
            {(
              [
                { label: "SOUNDS LIKE", value: config.sensory.soundsLike },
                { label: "SMELLS LIKE", value: config.sensory.smellsLike },
                { label: "TASTES LIKE", value: config.sensory.tastesLike },
                { label: "FEELS LIKE",  value: config.sensory.feelsLike  },
              ] as const
            ).map(({ label, value }) => (
               <div
                key={label}
                className="bg-white/[0.03] border border-white/5 rounded-xl p-4 flex flex-col gap-2"
              >
                <span
                  className={`text-[10px] font-mono uppercase tracking-[0.22em] font-bold ${config.textColorClass}`}
                >
                  {label}
                </span>
                <span className="text-xs text-[#f3ede2]/80 font-mono leading-tight">
                  {value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Player Panel — wood-framed brushed-aluminum hardware panel.
            The frame PNG is the card's visual shape (rounded corners, wood rails, gold
            bolts); it's stretched via object-fill to match whatever height the content
            below establishes, since that content varies (on-demand adds seek controls). */}
        <div className="lg:col-span-5 flex flex-col">
          <div className="relative rounded-2xl overflow-hidden shadow-[0_20px_40px_rgba(0,0,0,0.45)]">
            <img
              src={stationPagePlayerBg}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill select-none pointer-events-none"
            />
            {/* Content — sits directly on the brushed-aluminum plate, inset clear of the corner bolts */}
            <div className="relative z-10 flex flex-col gap-6" style={{ padding: PLAYER_PANEL_PADDING }}>

              {/* Card top row: ON THE AIR badge + listener count */}
              <div className="flex items-center justify-between">
                {isLive ? (
                  <span className="flex items-center gap-2 text-[9px] font-mono uppercase tracking-[0.2em] font-bold text-[#f3ede2]/80">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full ${config.pulseClass} opacity-75`}
                      />
                      <span
                        className={`relative inline-flex rounded-full h-2 w-2 ${config.pulseClass}`}
                      />
                    </span>
                    ON THE AIR
                  </span>
                ) : (
                  <span className="flex items-center gap-2 text-[9px] font-mono uppercase tracking-[0.2em] font-bold text-neutral-500">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-neutral-600" />
                    OFFLINE
                  </span>
                )}
                <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#f3ede2]/40">
                  <span className="text-[#f3ede2]/70 font-bold">
                    {contextMeta.listeners.toLocaleString()}
                  </span>{" "}
                  LISTENERS
                </span>
              </div>

              {/* Album art — bezeled like a physical window set into the panel */}
              <div className="flex justify-center">
                <div className="w-48 h-48 sm:w-52 sm:h-52 rounded-xl overflow-hidden border-2 border-black/60 ring-1 ring-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.6)]">
                  <img
                    src={isThisStationOnDemand ? (onDemandItem?.art || defaultArt) : (contextMeta.artUrl || defaultArt)}
                    alt="Now playing art"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              {/* NOW PLAYING label + track info */}
              <div className="flex flex-col gap-2">
                <span className={`text-[8px] font-mono uppercase tracking-[0.28em] font-bold ${config.textColorClass}`}>
                  {isThisStationOnDemand ? "ON DEMAND" : "NOW PLAYING"}
                </span>
                {(() => {
                  const title = isThisStationOnDemand
                    ? (onDemandItem?.title ?? "")
                    : contextMeta.trackTitle;
                  return title.length > 22 ? (
                    <div className="overflow-hidden mask-marquee w-full">
                      <p className="animate-marquee font-bold text-base sm:text-lg leading-tight uppercase tracking-wide whitespace-nowrap" style={{ animationDuration: "18s" }}>
                        {title}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{title}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[#f3ede2] font-bold text-base sm:text-lg leading-tight uppercase tracking-wide">
                      {title}
                    </p>
                  );
                })()}
                {!isThisStationOnDemand && (
                  <p className="text-neutral-400 text-xs font-mono uppercase tracking-widest truncate">
                    {contextMeta.trackArtist}
                  </p>
                )}
              </div>

              {/* On-demand playback controls — only active during episode playback */}
              {isThisStationOnDemand && (
                <>
                <div className="flex items-center justify-center gap-3 py-1 border-t border-b border-white/5">
                  <button onClick={seekToStart} title="Start from beginning" className={`w-9 h-9 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-all ${config.textColorClass}`}>
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={seekBackward} title="Back 15 seconds" className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-all text-[#f3ede2]/70 hover:text-[#f3ede2] text-[10px] font-mono font-black">
                    -15
                  </button>
                  <button
                    onClick={togglePlayback}
                    className={`w-11 h-11 rounded-full flex items-center justify-center ${config.buttonClass} text-black shadow-lg transition-all active:scale-95`}
                  >
                    {pageAudioStateFull === "connecting" ? (
                      <span className="w-3.5 h-3.5 border-2 border-black/40 border-t-black rounded-full animate-spin" />
                    ) : pageAudioStateFull === "playing" ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current translate-x-0.5" />
                    )}
                  </button>
                  <button onClick={seekForward} title="Forward 15 seconds" className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-all text-[#f3ede2]/70 hover:text-[#f3ede2] text-[10px] font-mono font-black">
                    +15
                  </button>
                  <button onClick={() => toggleStation(stationId)} title="Stop on-demand" className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-all text-[#f3ede2]/40 hover:text-[#f3ede2]">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Playback position readout */}
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono text-[#f3ede2]/40 tracking-widest">
                  <span>{formatTime(onDemandCurrentTime)}</span>
                  <span>/</span>
                  <span>{formatTime(onDemandDuration)}</span>
                </div>
                </>
              )}

              {/* Volume slider — recessed slot cut into the panel */}
              <div className="flex items-center gap-3 bg-black/30 border border-black/50 shadow-inner rounded-full px-4 py-2.5">
                <button onClick={() => setIsMuted(!isMuted)} className="text-[#f3ede2]/60 hover:text-[#f3ede2] transition-colors cursor-pointer shrink-0" aria-label={isMuted ? "Unmute" : "Mute"}>
                  {isMuted ? <VolumeX className={`w-4 h-4 ${config.textColorClass}`} /> : <Volume2 className={`w-4 h-4 ${config.textColorClass}`} />}
                </button>
                <input type="range" min="0" max="1" step="0.01" value={isMuted ? 0 : volume}
                  onChange={(e) => { setVolume(parseFloat(e.target.value)); if (isMuted) setIsMuted(false); }}
                  className="flex-1 h-[2px] bg-white/10 rounded-full appearance-none cursor-pointer"
                  style={{ accentColor: config.primaryColor }}
                />
              </div>

              {/* Listen live button — hidden during on-demand playback */}
              {!isThisStationOnDemand && (
                <button
                  onClick={() => toggleStation(stationId)}
                  className="group w-full pt-[21px] pb-[21px] text-[10px] font-mono font-extrabold uppercase tracking-[0.25em] text-black active:scale-[0.98] flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundImage: `url(${config.listenButtonBg})`,
                    backgroundSize: "100% 100%",
                    backgroundRepeat: "no-repeat",
                  }}
                >
                  {pageAudioState === "connecting" ? (
                    <span className="inline-flex items-center gap-3 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover:scale-[1.0375]">
                      <span className="w-3 h-3 border-2 border-black/40 border-t-black rounded-full animate-spin" />CONNECTING...
                    </span>
                  ) : pageAudioState === "playing" ? (
                    <span className="inline-flex items-center gap-3 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover:scale-[1.0375]">
                      <Pause className="w-4 h-4 fill-current" />PAUSE STREAM
                    </span>
                  ) : pageAudioState === "error" ? (
                    <span className="inline-flex items-center gap-3 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover:scale-[1.0375]">
                      CONNECTION ERROR — RETRY
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-3 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover:scale-[1.0375]">
                      <Play className="w-4 h-4 fill-current translate-x-0.5" />LISTEN TO THIS STATION NOW
                    </span>
                  )}
                </button>
              )}

            </div>{/* end content z-10 */}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* On-demand section                                                   */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative z-10 w-full max-w-7xl mx-auto order-4 pt-16 md:pt-24 pb-20">

        {/* Section header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="flex flex-col gap-2">
            <span className={`text-[9px] font-mono uppercase tracking-[0.28em] font-bold ${config.textColorClass}`}>
              ON DEMAND
            </span>
            <h2 className="text-[26px] leading-tight sm:text-2xl sm:leading-snug font-extrabold uppercase text-[#f3ede2] tracking-tight font-display">
              {config.demandLabel}
            </h2>
          </div>
          {!episodesLoading && !episodesError && (
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#f3ede2]/30">
              {episodes.length} {episodes.length === 1 ? "EPISODE" : "EPISODES"} AVAILABLE
            </span>
          )}
        </div>

        {/* Loading state */}
        {episodesLoading && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="rounded-xl bg-white/[0.02] border border-white/5 p-4 h-[112px] animate-pulse" />
            ))}
          </div>
        )}

        {/* Error state */}
        {episodesError && !episodesLoading && (
          <p className="text-[#f3ede2]/30 text-[11px] font-mono uppercase tracking-widest py-8 text-center">
            Could not load episodes — check back soon.
          </p>
        )}

        {/* Empty state */}
        {!episodesLoading && !episodesError && episodes.length === 0 && (
          <p className="text-[#f3ede2]/30 text-[11px] font-mono uppercase tracking-widest py-8 text-center">
            No episodes available yet.
          </p>
        )}

        {/* Episode grid */}
        {!episodesLoading && !episodesError && episodes.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {episodes.slice(0, visibleCount).map((ep) => (
                <div
                  key={ep.id}
                  onClick={() => playEpisode({ id: ep.id, title: ep.title, art: ep.art, streamUrl: ep.streamUrl, stationId })}
                  className={`relative overflow-hidden group bg-gradient-to-b from-[#0a0706] to-[#040303] border ${config.borderClass} rounded-xl transition-all duration-500 cursor-pointer hover:shadow-2xl hover:-translate-y-0.5`}
                >
                  <div className={`absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-transparent via-current to-transparent ${config.textColorClass} opacity-0 group-hover:opacity-60 transition-opacity duration-500`} />
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.012)_1.5px,transparent_1.5px)] bg-[size:24px_24px] pointer-events-none opacity-40 group-hover:opacity-100 transition-opacity duration-700" />
                  <div className="relative z-10 p-4 flex items-start gap-4">
                    <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 border border-white/10">
                      <img
                        src={ep.art || djBoothBg}
                        alt={ep.title}
                        className="w-full h-full object-cover opacity-70 group-hover:opacity-90 transition-opacity duration-300"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <p className="text-[#f3ede2] text-sm font-bold uppercase tracking-wide leading-tight line-clamp-2 font-display">
                        {ep.title}
                      </p>
                      {ep.description && (
                        <p className="text-neutral-500 text-[10px] font-mono leading-snug line-clamp-2">
                          {ep.description}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-auto pt-1">
                        {ep.duration && (
                          <span className={`text-[8px] font-mono uppercase tracking-[0.18em] font-bold ${config.textColorClass}`}>
                            {ep.duration}
                          </span>
                        )}
                        {ep.created_at > 0 && (
                          <span className="text-[8px] font-mono uppercase tracking-[0.18em] text-[#f3ede2]/25">
                            {formatDate(ep.created_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Load More — only when there are more than 2 rows worth (>6) */}
            {episodes.length > visibleCount && (
              <div className="flex justify-center mt-6">
                <button
                  onClick={() => setVisibleCount(v => v + EPISODES_PER_PAGE)}
                  className={`px-8 py-3 rounded-xl border text-[9px] font-mono font-extrabold uppercase tracking-[0.2em] transition-all duration-300 ${config.textColorClass} border-current opacity-50 hover:opacity-100 hover:bg-white/5`}
                >
                  Load More Episodes
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Live broadcast TV — countdown until this station's show, Twitch embed while it's on air */}
      {/* Live: order-2 = right under the header, with the same clear space above it the hero has
          (the hero's own top margin then supplies the gap below). Off air: order-5 = bottom. */}
      <section
        className={`relative z-10 w-full max-w-7xl mx-auto ${
          tvOnTop ? "order-2 mt-[39px] md:mt-15" : "order-5 pb-20"
        }`}
      >
        <StationLiveTV stationId={stationId} />
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Footer                                                              */}
      {/* ------------------------------------------------------------------ */}
      <footer className="relative z-10 w-full max-w-7xl mx-auto border-t border-white/5 pt-5 mt-8 order-6 flex flex-col md:flex-row items-center justify-between text-[10px] font-mono text-[#f3ede2]/60 uppercase tracking-widest gap-4">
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
        className="order-7 transition-[height] duration-300 ease-in-out"
        style={{ height: isMiniPlayerVisible ? "83px" : "0px" }}
      />
    </div>
  );
}

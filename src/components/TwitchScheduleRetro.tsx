import { useState, useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import TapForSound from "./TapForSound";
import { Tv, Calendar, ArrowRight } from "lucide-react";
import twitchCardBg from "../assets/images/twitch-card-bg.png";
import twitchCardBgKo from "../assets/images/twitch-card-bg-ko.png";
import twitchCardBgMobile from "../assets/images/twitch-card-bg-mobile.png";
import twitchCardBgKoMobile from "../assets/images/twitch-card-bg-ko-mobile.png";
import twitchJoinButtonBg from "../assets/images/wjrn-home-player-button-twitch.png";
import { navigate } from "../navigate";

declare global {
  interface Window {
    Twitch?: any;
  }
}

// Measured against the native twitch-card-bg(-ko).png canvas (923x388).
// The KO variant has a transparent cutout at this exact spot so the live video shows through
// its glass "window" — same faceplate-with-knockout technique as the vintage player.
// True opening of the KO PNG (x416-848, y51-296 of 923x388) — where alpha first reaches opaque,
// not the fully-clear core, which sits inside a ~20px partial-alpha vignette and left black gaps.
const SCREEN_WINDOW = { left: "45.070%", top: "13.144%", width: "46.804%", height: "63.144%" };
const LEFT_PANEL = { left: "4%", right: "59%", top: "13%", bottom: "6%" };
// The blank cabinet space below the screen (screen bottom is at 19.588+50.258=69.846%),
// still inside the wood frame — the join button sits here, not below the whole card.
const JOIN_BUTTON_ZONE = { left: "47.887%", width: "41.170%", top: "75%", bottom: "0%" };

// Measured against the native twitch-card-bg(-ko)-mobile.png canvas (582x657) — screen on top,
// schedule content below, used below the "md" breakpoint where the wide layout has no room.
// True opening of the mobile KO PNG (x75-507, y51-296 of 582x657).
const MOBILE_SCREEN_WINDOW = { left: "12.887%", top: "7.763%", width: "74.227%", height: "37.290%" };
const MOBILE_CONTENT_ZONE = { left: "7%", right: "7%", top: "48%", bottom: "5%" };
const DESKTOP_BREAKPOINT_QUERY = "(min-width: 768px)";

interface BroadcastEvent {
  day: string;
  time: string;
  title: string;
  description: string;
  /** That show's station landing page — the schedule card links here. */
  path: string;
}

const BROADCAST_EVENTS: BroadcastEvent[] = [
  {
    day: "Tuesday",
    time: "7:00 PM - 9:00 PM PST",
    title: "The Rock Garden",
    description: "All Vinyl Classic Rock, Funk, Blues, & Jazz.",
    path: "/the-rock-garden"
  },
  {
    day: "Wednesday",
    time: "7:00 PM - 9:30 PM PST",
    title: "Bridge City Hang Suite",
    description: "Grownfolk R&B, Soul, & Electronica.",
    path: "/bridge-city-hang-suite"
  },
  {
    day: "Thursday",
    time: "7:00 PM - 11:00 PM PST",
    title: "The Golden Boombox",
    description: "Golden Era & Future Classic Hip-Hop.",
    path: "/the-golden-boombox"
  }
];

// SPA navigation for the schedule cards (never a bare reload — it would stop the audio).
// Modifier/middle clicks fall through to the browser so "open in new tab" still works.
const goToShow = (e: ReactMouseEvent, path: string) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
  e.preventDefault();
  navigate(path);
};

interface TwitchScheduleProps {
  twitchChannel: string;
  scheduledDaysText: string;
}

export default function TwitchSchedule({ twitchChannel, scheduledDaysText }: TwitchScheduleProps) {
  const [countdownText, setCountdownText] = useState("");
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [parentDomain, setParentDomain] = useState("radio.jacewonmusic.com");
  const [isDesktopLayout, setIsDesktopLayout] = useState(true);
  const embedContainerRef = useRef<HTMLDivElement>(null);
  const embedRef = useRef<any>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setParentDomain(window.location.hostname);
    }
  }, []);

  // Below this breakpoint the wide cabinet graphic has no room for the schedule list, so we
  // swap to the mobile graphic (screen on top, content below) instead of shrinking text forever.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
    setIsDesktopLayout(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktopLayout(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Mount the official Twitch Embed SDK so we get real ONLINE/OFFLINE events
  // instead of guessing live status from the broadcast schedule.
  useEffect(() => {
    if (typeof window === "undefined" || !embedContainerRef.current) return;

    console.log("[Twitch debug] effect running", { twitchChannel, parentDomain, isDesktopLayout, hostname: window.location.hostname });

    let cancelled = false;

    // TEMPORARY diagnostic logging (2026-07-26) — keeping a few log lines
    // through one more live check to confirm the fix below actually works;
    // strip all `log(...)` calls out once confirmed.
    const log = (...args: any[]) => console.log("[Twitch debug]", ...args);

    function createEmbed() {
      if (cancelled || !embedContainerRef.current || !window.Twitch) return;
      embedContainerRef.current.innerHTML = "";
      const embed = new window.Twitch.Embed(embedContainerRef.current, {
        width: "100%",
        height: "100%",
        channel: twitchChannel,
        parent: [parentDomain],
        layout: "video",
        autoplay: true,
        muted: true,
      });
      embedRef.current = embed;
      // ONLINE/OFFLINE must be registered on the embed itself, not on
      // embed.getPlayer() — the object getPlayer() returns is a playback-control
      // proxy (play/pause/seek/setMuted/etc.) with no addEventListener at all
      // (confirmed 2026-07-26 by logging its actual prototype method list —
      // this was the real bug behind isLiveActive never updating, not a
      // getPlayer() timing/readiness issue as first assumed).
      embed.addEventListener(window.Twitch.Player.ONLINE, () => { log("ONLINE event fired"); setIsLiveActive(true); });
      embed.addEventListener(window.Twitch.Player.OFFLINE, () => { log("OFFLINE event fired"); setIsLiveActive(false); });
      embed.addEventListener(window.Twitch.Embed.VIDEO_READY, () => log("VIDEO_READY fired"));
    }

    function loadSdkAndCreate() {
      log("loadSdkAndCreate() called", { alreadyHasTwitchGlobal: !!window.Twitch });
      if (window.Twitch) {
        createEmbed();
        return;
      }
      const existingScript = document.getElementById("twitch-embed-sdk");
      if (existingScript) {
        existingScript.addEventListener("load", createEmbed);
      } else {
        const script = document.createElement("script");
        script.id = "twitch-embed-sdk";
        script.src = "https://embed.twitch.tv/embed/v1.js";
        script.async = true;
        script.onload = createEmbed;
        script.onerror = () => log("Twitch SDK script FAILED to load");
        document.body.appendChild(script);
      }
    }

    // Twitch's autoplay requires the player to actually be visible in the
    // viewport at the moment it's created, not just correctly sized (the
    // aspectRatio fix above only covers size) — this card sits near the
    // bottom of the homepage, well below the fold on load, so creating the
    // embed immediately on mount reliably failed Twitch's "style visibility"
    // autoplay check even though the channel was genuinely live (fixed
    // 2026-07-25). Defer creation until the container actually scrolls into
    // view; IntersectionObserver fires immediately with the current state on
    // `observe()`, so this is a no-op delay if it's already on-screen.
    const observer = new IntersectionObserver((entries) => {
      log("IntersectionObserver fired", { isIntersecting: entries[0]?.isIntersecting, ratio: entries[0]?.intersectionRatio });
      if (entries[0]?.isIntersecting) {
        observer.disconnect();
        loadSdkAndCreate();
      }
    }, { threshold: 0.1 });
    observer.observe(embedContainerRef.current);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
    // isDesktopLayout is included so the embed remounts into whichever container
    // (desktop or mobile) is actually in the DOM after a breakpoint switch.
  }, [twitchChannel, parentDomain, isDesktopLayout]);

  useEffect(() => {
    function calculateCountdown() {
      const now = new Date();
      
      // Target days: 2 (Tuesday), 3 (Wednesday), 4 (Thursday)
      const targetDays = [2, 3, 4];
      const targetHour = 19; // 7:00 PM Pacific (19:00)
      const targetMinute = 0;

      // Convert target time from PST/PDT (approx. UTC-7 or UTC-8)
      // Let's assume absolute Pacific Time.
      // To calculate accurately: Pacific is UTC-7 (PDT, June is Summer Time!)
      // If PDT is UTC-7, then 7 PM PDT is 19:00 + 7 = 02:00 UTC (the next day, e.g., Wednesday morning instead of Tuesday evening UTC)
      // Instead of complex timezones, let's write a robust, reliable offset-based countdown:
      // Pacific timezone offset is roughly -7 hours during daylight savings (March to Nov).
      const pacificOffset = -7 * 60; // in minutes
      const localOffset = now.getTimezoneOffset(); // in minutes
      const diffMinutes = localOffset - pacificOffset; // offset difference to add to local time to get Pacific
      
      // Find the next occurrence
      let minDiffMs = Infinity;

      // Check all target days
      targetDays.forEach((targetDay) => {
        for (let weekOffset = 0; weekOffset <= 1; weekOffset++) {
          const targetDate = new Date(now);
          // Set target hour/minute in Pacific Time
          // To do this, calculate UTC equivalent of target Pacific time:
          // 7 PM Pacific -> 19:00 Pacific -> +7 hours = 02:00 UTC next calendar day (Tues 7PM Pac -> Wed 2AM UTC)
          let targetUTCHour = targetHour + 7; // Assuming 7 hours offset
          let targetUTCDay = targetDay;
          if (targetUTCHour >= 24) {
            targetUTCHour -= 24;
            targetUTCDay = (targetDay + 1) % 7;
          }

          // Adjust date to the target weekday
          const currentDay = targetDate.getUTCDay();
          let dayDiff = targetUTCDay - currentDay;
          if (dayDiff < 0 || (dayDiff === 0 && (now.getUTCHours() > targetUTCHour || (now.getUTCHours() === targetUTCHour && now.getUTCMinutes() > targetMinute)))) {
            dayDiff += 7;
          }
          dayDiff += weekOffset * 7;

          targetDate.setUTCDate(targetDate.getUTCDate() + dayDiff);
          targetDate.setUTCHours(targetUTCHour, targetMinute, 0, 0);

          const diffMs = targetDate.getTime() - now.getTime();

          if (diffMs > 0 && diffMs < minDiffMs) {
            minDiffMs = diffMs;
          }
        }
      });

      if (minDiffMs === Infinity) {
        setCountdownText("Searching next show...");
        return;
      }

      // Convert ms to Days, Hours, Minutes, Seconds
      const days = Math.floor(minDiffMs / (24 * 60 * 60 * 1000));
      const hours = Math.floor((minDiffMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
      const minutes = Math.floor((minDiffMs % (60 * 60 * 1000)) / (60 * 1000));
      const seconds = Math.floor((minDiffMs % (60 * 1000)) / 1000);

      const parts = [];
      if (days > 0) parts.push(`${days}d`);
      if (hours > 0 || days > 0) parts.push(`${hours}h`);
      parts.push(`${minutes}m`);
      parts.push(`${seconds}s`);

      setCountdownText(parts.join(" "));
    }

    calculateCountdown();
    const interval = setInterval(calculateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  if (!isDesktopLayout) {
    return (
      <div className="flex flex-col gap-4">
        <div id="twitch_schedule_module" className="rounded-2xl relative overflow-hidden animate-fade-in group shadow-[0_20px_40px_rgba(0,0,0,0.45)]" style={{ aspectRatio: "582 / 657" }}>

          {/* Live stream video — sits under the cabinet graphic; only visible through the KO cutout */}
          <div
            className="absolute z-0 overflow-hidden rounded-2xl bg-[#080605]"
            style={{ left: MOBILE_SCREEN_WINDOW.left, top: MOBILE_SCREEN_WINDOW.top, width: MOBILE_SCREEN_WINDOW.width, height: MOBILE_SCREEN_WINDOW.height }}
          >
            <div id="twitch-live-embed" ref={embedContainerRef} className="w-full h-full" />
          </div>

          {/* Vintage TV cabinet graphic (mobile proportions) — normal glass when idle, knockout window once live */}
          <img
            src={isLiveActive ? twitchCardBgKoMobile : twitchCardBgMobile}
            alt=""
            draggable={false}
            className="relative z-[1] w-full h-auto block select-none pointer-events-none"
          />

          {/* Screen contents overlay — countdown when idle, LIVE badge once live */}
          <div
            className="absolute z-[2] pointer-events-none"
            style={{ left: MOBILE_SCREEN_WINDOW.left, top: MOBILE_SCREEN_WINDOW.top, width: MOBILE_SCREEN_WINDOW.width, height: MOBILE_SCREEN_WINDOW.height }}
          >
            {isLiveActive && <TapForSound embedRef={embedRef} compact />}
            {!isLiveActive && (
              <div className="w-full h-full flex flex-col items-center justify-center text-center px-2">
                <p className="text-[8px] font-mono text-neutral-400 mb-1 uppercase tracking-wider">
                  THE NEXT LIVE STREAM IS IN:
                </p>
                <div className="font-mono text-base font-bold tracking-tight select-all">
                  <span className="font-mono tabular-nums" style={{ color: "#d7b158" }}>{countdownText}</span>
                </div>
              </div>
            )}
            {isLiveActive && (
              <div className="absolute top-1.5 right-1.5 flex items-center gap-1 px-2 py-0.5 bg-red-600/90 backdrop-blur-sm text-[#f3ede2] font-mono text-[8px] font-bold tracking-wider uppercase rounded-full shadow-lg select-none pointer-events-auto">
                <span className="h-1 w-1 rounded-full bg-white animate-ping"></span>
                <span className="h-1 w-1 rounded-full bg-white absolute"></span>
                <span>LIVE NOW</span>
              </div>
            )}
          </div>

          {/* Content — title, description & weekly schedule timeline, below the screen */}
          <div
            className="absolute z-[2]"
            style={{ left: MOBILE_CONTENT_ZONE.left, right: MOBILE_CONTENT_ZONE.right, top: MOBILE_CONTENT_ZONE.top, bottom: MOBILE_CONTENT_ZONE.bottom }}
          >
            <div className="flex items-end gap-2 mb-1.5">
              <Tv className="w-5 h-5 text-purple-500 animate-pulse shrink-0 mb-0.5" />
              <h3 className="font-display font-bold text-sm text-[#f3ede2] uppercase tracking-normal leading-tight">
                WATCH, LISTEN, & CHAT LIVE!
              </h3>
            </div>
            <p className="text-[10px] text-neutral-400 leading-snug mb-2 font-light line-clamp-2">
              Tune in LIVE for our on-camera shows three times a week on Twitch.tv! Experience interactive chats, unique visuals, redemptions, and live camera views of the WJRN broadcast studio.
            </p>

            <div className="space-y-1">
              {BROADCAST_EVENTS.map((evt, idx) => {
                let showColor = "#d7b158"; // Default theme gold
                if (evt.title.includes("Rock Garden")) showColor = "#74b338"; // rock green
                if (evt.title.includes("Bridge City")) showColor = "#ff0066"; // bridge pink
                if (evt.title.includes("Golden Boombox")) showColor = "#e2ac00"; // golden yellow

                return (
                  <a
                    key={idx}
                    href={evt.path}
                    onClick={(e) => goToShow(e, evt.path)}
                    className="flex items-start gap-2 p-1 rounded-lg bg-[#090605]/80 border border-white/5 active:bg-[#0b0807]/90 cursor-pointer"
                  >
                    <div className="w-14 shrink-0">
                      <div className="text-[9px] font-mono font-bold uppercase" style={{ color: showColor }}>{evt.day}</div>
                      <div className="text-[8px] font-mono text-neutral-500 tracking-tighter truncate">{evt.time.split(" ")[0]} {evt.time.split(" ")[1]}</div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-[10px] font-semibold text-[#f3ede2] truncate">
                        {evt.title}
                      </h4>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* JOIN THE LIVE CHAT — full width, matching the content zone below */}
        <div className="flex" style={{ paddingLeft: MOBILE_CONTENT_ZONE.left, paddingRight: MOBILE_CONTENT_ZONE.right }}>
          <a
            href="https://www.twitch.tv/jacewonmusic"
            target="_blank"
            rel="noopener noreferrer"
            className="group/chat w-full pt-[18px] pb-[18px] px-4 text-[#f3ede2] text-[11px] font-mono font-extrabold uppercase tracking-[0.2em] flex items-center justify-center cursor-pointer transition-[text-shadow] duration-300 group-hover/chat:[text-shadow:0_0_8px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.9)]"
            style={{
              backgroundImage: `url(${twitchJoinButtonBg})`,
              backgroundSize: "100% 100%",
              backgroundRepeat: "no-repeat",
            }}
          >
            <span className="inline-flex items-center gap-2 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover/chat:scale-[1.0375]">
              JOIN THE LIVE CHAT <span className="hidden sm:inline">ON TWITCH.TV</span> <ArrowRight className="w-3 h-3" />
            </span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div id="twitch_schedule_module" className="rounded-2xl relative overflow-hidden animate-fade-in group shadow-[0_20px_40px_rgba(0,0,0,0.45)]" style={{ aspectRatio: "923 / 388" }}>

        {/* Live stream video — sits under the cabinet graphic; only visible through the KO cutout */}
        <div
          className="absolute z-0 overflow-hidden rounded-2xl bg-[#080605]"
          style={{ left: SCREEN_WINDOW.left, top: SCREEN_WINDOW.top, width: SCREEN_WINDOW.width, height: SCREEN_WINDOW.height }}
        >
          <div id="twitch-live-embed" ref={embedContainerRef} className="w-full h-full" />
        </div>

        {/* Vintage TV cabinet graphic — normal glass when idle, knockout window once live */}
        <img
          src={isLiveActive ? twitchCardBgKo : twitchCardBg}
          alt=""
          draggable={false}
          className="relative z-[1] w-full h-auto block select-none pointer-events-none"
        />

        {/* Screen contents overlay — countdown when idle, LIVE badge once live */}
        <div
          className="absolute z-[2] pointer-events-none"
          style={{ left: SCREEN_WINDOW.left, top: SCREEN_WINDOW.top, width: SCREEN_WINDOW.width, height: SCREEN_WINDOW.height }}
        >
          {isLiveActive && <TapForSound embedRef={embedRef} />}
          {!isLiveActive && (
            <div className="w-full h-full flex flex-col items-center justify-center text-center px-3">
              <p className="text-[10px] sm:text-xs font-mono text-neutral-400 mb-2 uppercase tracking-wider">
                THE NEXT LIVE STREAM IS IN:
              </p>
              <div className="font-mono text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight select-all">
                <span className="font-mono tabular-nums" style={{ color: "#d7b158" }}>{countdownText}</span>
              </div>
            </div>
          )}
          {isLiveActive && (
            <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2.5 py-1 bg-red-600/90 hover:bg-red-600 backdrop-blur-sm text-[#f3ede2] font-mono text-[10px] font-bold tracking-wider uppercase rounded-full shadow-lg transition-colors cursor-pointer select-none pointer-events-auto">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping"></span>
              <span className="h-1.5 w-1.5 rounded-full bg-white absolute"></span>
              <span>LIVE NOW</span>
            </div>
          )}
        </div>

        {/* Left panel content — description & weekly schedule timeline */}
        <div
          className="absolute z-[2]"
          style={{ left: LEFT_PANEL.left, right: LEFT_PANEL.right, top: LEFT_PANEL.top, bottom: LEFT_PANEL.bottom }}
        >
          <div>
            <div className="flex items-end gap-2 xl:gap-3 mb-1.5 xl:mb-3">
              <Tv className="w-5 h-5 xl:w-8 xl:h-8 text-purple-500 animate-pulse shrink-0 mb-0.5" />
              <h3 className="font-display font-bold text-sm xl:text-2xl text-[#f3ede2] uppercase tracking-normal leading-tight xl:leading-none">
                WATCH, LISTEN, & CHAT LIVE!
              </h3>
            </div>
            <p className="text-[11px] xl:text-sm text-neutral-400 leading-snug xl:leading-relaxed mb-2 xl:mb-6 font-light line-clamp-3 xl:line-clamp-none">
              Tune in LIVE for our on-camera shows three times a week on Twitch.tv! Experience interactive chats, unique visuals, redemptions, and live camera views of the WJRN broadcast studio. For continuous music and replays of past tributes, tune into our 24/7 audio-only stations above!
            </p>

            <div className="flex items-center gap-2 mb-1 xl:mb-3.5">
              <Calendar className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-purple-500" />
              <span className="text-[10px] xl:text-xs font-mono uppercase text-[#f3ede2] tracking-widest font-semibold">WEEKLY LIVE BROADCAST SCHEDULE</span>
            </div>

            <div className="space-y-1 xl:space-y-3">
              {BROADCAST_EVENTS.map((evt, idx) => {
                let showColor = "#d7b158"; // Default theme gold
                if (evt.title.includes("Rock Garden")) showColor = "#74b338"; // rock green
                if (evt.title.includes("Bridge City")) showColor = "#ff0066"; // bridge pink
                if (evt.title.includes("Golden Boombox")) showColor = "#e2ac00"; // golden yellow

                return (
                  <a
                    key={idx}
                    href={evt.path}
                    onClick={(e) => goToShow(e, evt.path)}
                    className="group/item flex items-start gap-2 xl:gap-3.5 p-1 xl:p-3 rounded-xl bg-[#090605]/80 border border-white/5 hover:bg-[#0b0807]/90 hover:border-white/10 transition-all duration-200 cursor-pointer"
                  >
                    <div className="w-16 xl:w-20 shrink-0">
                      <div className="text-[10px] xl:text-xs font-mono font-bold uppercase" style={{ color: showColor }}>{evt.day}</div>
                      <div className="text-[9px] xl:text-[10px] font-mono text-neutral-500 tracking-tighter truncate">{evt.time.split(" ")[0]} {evt.time.split(" ")[1]}</div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-[11px] xl:text-xs font-semibold text-[#f3ede2] group-hover/item:brightness-125 transition-all">
                        {evt.title}
                      </h4>
                      <p className="hidden xl:block text-[11px] text-neutral-400 leading-normal line-clamp-1 mt-0.5">
                        {evt.description}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* JOIN THE LIVE CHAT — in the blank cabinet space just below the screen, still inside the frame */}
        <div
          className="absolute z-[2] flex items-center"
          style={{ left: JOIN_BUTTON_ZONE.left, width: JOIN_BUTTON_ZONE.width, top: JOIN_BUTTON_ZONE.top, bottom: JOIN_BUTTON_ZONE.bottom }}
        >
          <a
            href="https://www.twitch.tv/jacewonmusic"
            target="_blank"
            rel="noopener noreferrer"
            className="group/chat w-full pt-[18px] pb-[18px] px-4 text-[#f3ede2] text-[11px] font-mono font-extrabold uppercase tracking-[0.2em] flex items-center justify-center cursor-pointer transition-[text-shadow] duration-300 group-hover/chat:[text-shadow:0_0_8px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.9)]"
            style={{
              backgroundImage: `url(${twitchJoinButtonBg})`,
              backgroundSize: "100% 100%",
              backgroundRepeat: "no-repeat",
            }}
          >
            <span className="inline-flex items-center gap-2 transition-transform duration-300 will-change-transform [backface-visibility:hidden] [transform:translateZ(0)] group-hover/chat:scale-[1.0375]">
              JOIN THE LIVE CHAT <span className="hidden sm:inline">ON TWITCH.TV</span> <ArrowRight className="w-3 h-3" />
            </span>
          </a>
        </div>
      </div>
    </div>
  );
}

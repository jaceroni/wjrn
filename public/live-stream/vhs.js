// Copied from Jace's Skywave page (assets/conditions/ui/vhs.js). One change for WJRN: glassSize() measures layout size,
// because this room is scaled with CSS transforms. WJRN's wiring (live shows, the site's radio) is in index.html.
/*
 * The VCR and its tapes. The VCR in the room picture is a switch: a click puts the first tape in, which TAKES OVER THE GLASS (a YouTube
 * player filling the glass, under the app's scan lines and RGB split) and stops the Skywave music completely. Every further click on the VCR feeds
 * in the NEXT tape; a tape that finishes rolls into the next one by itself; the click after the last tape (or the last tape finishing) ejects it, the
 * glass goes back to the app and the music returns if it was playing. A refresh gets you out too, since nothing is saved.
 *
 * Every change (inserting, the next tape, ejecting) is covered by a burst of TV static with a hiss. The new tape starts underneath it AT ONCE (so its sound is
 * immediate); the snow is held until the tape is really playing and then MIXES OUT over the picture (no black while YouTube loads); on an eject the static
 * cuts to the app.
 *
 * The first click is the user's gesture, so the player may start at once with its sound on; later tapes (a click, or a tape rolling on) come
 * after that gesture too, so they start at once as well. A new player is made for each tape, so there is never a half-loaded one to wait for.
 *
 * THE PICTURE'S SHAPE. Old uploads are 4:3 and YouTube's player would show them with black bars at the sides. A page cannot see inside the player, so the
 * bars cannot be detected live; each tape's real shape is measured ahead of time and listed in the config (`aspects`). The player is then made exactly
 * that shape (so the picture fills it, no bars), and the whole picture is scaled, non-uniformly, to fill the glass: a picture on an old set.
 *
 * YouTube's own UI (title bar, hover icons, logo) is hidden without touching the picture: the player is `bar` pixels taller than the picture at both
 * ends and the box it sits in clips the extra (see .cond-vhs-box in the CSS); once a tape plays, the player stops getting the mouse.
 *
 * Each tape may have its own start and end time (`times` in the config): the player is asked to start and stop there, and the tape rolls on at its end
 * (the player's ended signal, or, as a safety net, its own clock reaching the end time).
 *
 * Clicking the glass while a tape plays pauses it, and clicking again resumes it (only the tape layer listens: the Skywave screen is never touched).
 *
 * Each change also flashes a fake channel number in the corner (CH 01, CH 02...: `osd` in the config), like an old set's on-screen display.
 *
 * opts: { doc, win, hit (the button over the VCR), layer, frame, statics (the static canvas), osd (the channel-number element), osdConfig: { ms, label, channels }, tapes: [youtube ids], aspects: { id: w/h }, times: { id: { start, end } },
 *         screen: { w, h } (the glass, for a fallback size), width (the player's own width, px), bar (px), noise: { ms, midAt, sound },
 *         audioContext() (for the hiss), stopMusic(), resumeMusic(), rgbWanted(), onChange(playing) }
 */

// The embed address: YouTube's privacy-friendly domain, started at once (autoplay), no controls (the VCR is the control), no captions or annotations,
// only this channel's related videos at the end, and the player API on so we can hear when the tape ends and turn the volume up.
// "90", 90, "1:30" or "1:02:03" -> whole seconds (YouTube's start and end are whole seconds); anything else -> null
export function parseTime(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) && v >= 0 ? Math.floor(v) : null;
  var parts = String(v).trim().split(':');
  if (parts.length > 3 || !parts.every(function (p) { return /^\d+(\.\d+)?$/.test(p); })) return null;
  var secs = 0;
  parts.forEach(function (p) { secs = secs * 60 + parseFloat(p); });
  return Math.floor(secs);
}

// times: { start, end } for this tape (any form parseTime takes). The player starts at `start` and stops at `end`.
export function embedUrl(id, origin, times) {
  var q = ['autoplay=1', 'mute=0', 'controls=0', 'rel=0', 'modestbranding=1', 'playsinline=1', 'iv_load_policy=3', 'cc_load_policy=0', 'fs=0', 'disablekb=1', 'enablejsapi=1'];
  if (origin) q.push('origin=' + encodeURIComponent(origin));
  var a = times ? parseTime(times.start) : null, b = times ? parseTime(times.end) : null;
  if (a != null && a > 0) q.push('start=' + a);
  if (b != null && b > (a || 0)) q.push('end=' + b);   // an end at or before the start is ignored
  return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?' + q.join('&');
}

// Where the player sits and how it is scaled. The player is `width` px wide and exactly the picture's shape tall (so the picture fills it, no bars);
// scale (sx, sy) takes that to the glass's size, stretching the shape to fit. `glass` is the glass's size in px.
export function tapeGeometry(aspect, glass, width) {
  var a = aspect > 0 ? aspect : 16 / 9;
  var h = width / a;
  return { w: width, h: h, sx: glass.w / width, sy: glass.h / h };
}

// A short burst of white noise, like the hiss between channels: a quick rise, a hold, a fade. `gain` 0 = silent.
export function staticHiss(ctx, ms, gain) {
  if (!ctx || !(gain > 0) || !(ms > 0)) return;
  try {
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    var secs = ms / 1000;
    var len = Math.max(8, Math.floor(ctx.sampleRate * secs));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    var g = ctx.createGain();
    var t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.setValueAtTime(gain, t0 + secs * 0.55);
    g.gain.linearRampToValueAtTime(0.0001, t0 + secs);
    src.connect(hp); hp.connect(g); g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + secs + 0.05);
  } catch (e) { /* no audio: the picture still works */ }
}

// The same hiss, but held for as long as a tape takes to load: it rises, sustains (looping a long noise buffer), and is released over `sec` seconds when the
// picture is ready. Returns { release(sec) } (call it once), or null when there is no sound to make.
export function staticHold(ctx, gain) {
  if (!ctx || !(gain > 0)) return null;
  try {
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    var secs = 4;
    var len = Math.max(8, Math.floor(ctx.sampleRate * secs));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    var g = ctx.createGain();
    var t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    src.connect(hp); hp.connect(g); g.connect(ctx.destination);
    src.start(t0);
    var done = false;
    return {
      release: function (sec) {
        if (done) return;
        done = true;
        try {
          var t = ctx.currentTime, r = Math.max(0.03, sec || 0);
          g.gain.setValueAtTime(gain, t);
          g.gain.linearRampToValueAtTime(0.0001, t + r);
          src.stop(t + r + 0.05);
        } catch (e) { /* already gone */ }
      },
    };
  } catch (e) { return null; }
}

export function initVhs(opts) {
  var doc = opts.doc, win = opts.win || doc.defaultView;
  var layer = opts.layer, frame = opts.frame, hit = opts.hit, statics = opts.statics || null;
  var tapes = opts.tapes || [];
  var width = opts.width || 960;
  var bar = opts.bar == null ? 80 : opts.bar;
  var index = -1;            // which tape is in; -1 = none (the app shows)
  var iframe = null;
  var endAt = null;          // this tape's end time in seconds, if it has one
  var endHandled = false;    // so a tape that reaches its end moves on once, not on every clock message
  var paused = false;        // the tape is paused (by a click on the glass)

  function playing() { return index >= 0; }

  function post(cmd, args) {
    try {
      if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: cmd, args: args || '' }), '*');
    } catch (e) { /* the player is not ready: harmless */ }
  }
  function listen() {
    try {
      if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    } catch (e) { /* ditto */ }
  }
  function loud() { post('unMute'); post('setVolume', [100]); }
  // No YouTube overlays, captions included: the address asks for none (cc_load_policy=0, iv_load_policy=3, no controls, the UI strips clipped away), and
  // the player is also told, through its API, to unload its captions module and clear any track: a viewer's own YouTube settings can switch captions on, and
  // the module loads a moment after the video starts, so it is told again a little later too.
  var timers = [];
  function quiet() {
    post('unloadModule', ['captions']);
    post('unloadModule', ['cc']);
    post('setOption', ['captions', 'track', {}]);
  }
  function quietSoon() {
    quiet();
    [400, 1500, 4000].forEach(function (ms) { timers.push(win.setTimeout(quiet, ms)); });
  }

  // ---- the picture's shape and size
  function aspectOf(i) { var a = opts.aspects && opts.aspects[tapes[i]]; return a > 0 ? a : 16 / 9; }
  function glassSize() {
    return {
      w: layer.offsetWidth || width,
      h: layer.offsetHeight || (opts.screen ? width * opts.screen.h / opts.screen.w : width * 9 / 16),
    };
  }
  function layout() {
    if (index < 0) return;
    var g = tapeGeometry(aspectOf(index), glassSize(), width);
    layer.style.setProperty('--cond-vhs-w', g.w + 'px');
    layer.style.setProperty('--cond-vhs-h', g.h.toFixed(2) + 'px');
    layer.style.setProperty('--cond-vhs-sx', g.sx.toFixed(5));
    layer.style.setProperty('--cond-vhs-sy', g.sy.toFixed(5));
    layer.style.setProperty('--cond-vhs-bar', bar + 'px');
  }
  win.addEventListener('resize', layout);

  // ---- the static
  var burstTimers = [], burstRaf = null, burstLast = 0;
  var NOISE_W = 192, NOISE_H = 120;   // a coarse grid, scaled up crisp: big grains, like a real tube
  if (statics) { statics.width = NOISE_W; statics.height = NOISE_H; }
  function drawNoise() {
    var g = null;
    try { g = statics && statics.getContext ? statics.getContext('2d') : null; } catch (e) { g = null; }
    if (!g) return;
    var img = g.createImageData(NOISE_W, NOISE_H), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var v = (Math.random() * 255) | 0; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    // a couple of bright tracking bands that wander, the way a tape does between its stops
    g.fillStyle = 'rgba(255,255,255,0.28)';
    for (var k = 0; k < 2; k++) g.fillRect(0, (Math.random() * (NOISE_H - 8)) | 0, NOISE_W, 3 + ((Math.random() * 5) | 0));
  }
  function noiseLoop(now) {
    if (!win.requestAnimationFrame) return;
    if (!burstLast || now - burstLast >= 33) { drawNoise(); burstLast = now || 0; }   // ~30 frames a second
    burstRaf = win.requestAnimationFrame(noiseLoop);
  }
  var wait = null;    // a tape is loading under the static: { minDone, playing, fading, fadeMs }
  var hold = null;    // the held hiss that goes with it
  function cancelBurst() {
    burstTimers.forEach(function (t) { win.clearTimeout(t); });
    burstTimers = [];
    if (burstRaf != null && win.cancelAnimationFrame) win.cancelAnimationFrame(burstRaf);
    burstRaf = null;
    if (hold) { hold.release(0.05); hold = null; }
    wait = null;
    if (statics) { statics.classList.remove('is-on', 'is-fading'); }
  }
  // The snow MIXES INTO the tape: it is held at full until the new tape is really playing (YouTube takes a second or two to start, and under a fixed timer
  // that wait showed as black), and then fades off over the picture, the hiss easing out with it. A minimum hold (`ms`) so it is always seen, and a
  // maximum (`maxMs`) so a player that never reports back still gets its picture.
  function startFade() {
    if (!wait || wait.fading) return;
    wait.fading = true;
    var w = wait;
    statics.classList.add('is-fading');
    if (hold) { hold.release(w.fadeMs / 1000); hold = null; }
    burstTimers.push(win.setTimeout(function () { cancelBurst(); }, w.fadeMs));
  }
  function maybeFade() { if (wait && wait.minDone && wait.playing) startFade(); }
  // o.fade: a tape is loading underneath: hold the snow until it plays, then mix it out; o.hideAtEnd: cut to the app at the end (eject)
  function burst(o) {
    var cfg = opts.noise || {};
    var reduced = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var ms = reduced ? Math.min(cfg.ms || 0, 160) : (cfg.ms || 0);
    cancelBurst();
    if (!statics || !(ms > 0)) { if (o.hideAtEnd) layer.hidden = true; return; }   // no static configured: the plain cut
    var fadeMs = reduced ? 0 : (cfg.fadeMs == null ? 600 : cfg.fadeMs);
    layer.style.setProperty('--cond-vhs-fade', fadeMs + 'ms');
    statics.classList.add('is-on');
    burstLast = 0;
    drawNoise();
    if (!reduced) burstRaf = win.requestAnimationFrame ? win.requestAnimationFrame(noiseLoop) : null;
    if (o.fade) {
      wait = { minDone: false, playing: false, fading: false, fadeMs: fadeMs };
      if (opts.audioContext) hold = staticHold(opts.audioContext(), cfg.sound);
      burstTimers.push(win.setTimeout(function () { if (wait) { wait.minDone = true; maybeFade(); } }, ms));
      burstTimers.push(win.setTimeout(startFade, cfg.maxMs || 7000));
    } else {
      if (opts.audioContext) staticHiss(opts.audioContext(), ms, cfg.sound);
      burstTimers.push(win.setTimeout(function () {
        cancelBurst();
        if (o.hideAtEnd && index < 0) layer.hidden = true;
      }, ms));
    }
  }

  // ---- the on-screen channel number
  var osdTimer = null;
  function channelFor(i) {
    var list = opts.osdConfig && opts.osdConfig.channels;
    var ch = list && list[i] != null ? String(list[i]) : String(i + 1);
    return ch.length < 2 ? '0' + ch : ch;   // two digits, like a set's display: CH 01
  }
  function hideOsd() {
    if (osdTimer != null) win.clearTimeout(osdTimer);
    osdTimer = null;
    if (opts.osd) opts.osd.classList.remove('is-on');
  }
  function flashChannel(i) {
    var el = opts.osd, cfg = opts.osdConfig || {};
    hideOsd();
    if (!el || !(cfg.ms > 0)) return;
    el.textContent = (cfg.label == null ? 'CH' : cfg.label) + ' ' + channelFor(i);
    el.classList.add('is-on');
    osdTimer = win.setTimeout(hideOsd, cfg.ms);
  }

  function paint(keepLayer) {
    var on = playing();
    layer.hidden = !on && !keepLayer;
    layer.classList.toggle('has-rgb-split', (on || !!keepLayer) && !!(opts.rgbWanted && opts.rgbWanted()));
    hit.setAttribute('aria-pressed', on ? 'true' : 'false');
    var last = index === tapes.length - 1;
    var label = !on ? 'Put the tape in the VCR' : last ? 'Eject the tape' : 'Next tape (' + (index + 1) + ' of ' + tapes.length + ')';
    hit.setAttribute('aria-label', label);
    hit.setAttribute('title', label);
  }

  function clear() {
    if (iframe) {
      try { iframe.src = 'about:blank'; } catch (e) { /* gone already */ }
      var box = iframe.parentNode;
      if (box && box.parentNode) box.parentNode.removeChild(box);
      iframe = null;
    }
    layer.classList.remove('is-playing');
    timers.forEach(function (t) { win.clearTimeout(t); });
    timers = [];
  }

  function start(i) {
    clear();
    index = i;
    paint();          // the layer is shown first, so its real size can be measured
    layout();
    iframe = doc.createElement('iframe');
    iframe.setAttribute('title', 'The tape');
    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('scrolling', 'no');
    var t = opts.times && opts.times[tapes[i]];
    var s0 = t ? parseTime(t.start) : null, e0 = t ? parseTime(t.end) : null;
    endAt = e0 != null && e0 > (s0 || 0) ? e0 : null;
    endHandled = false;
    paused = false;
    iframe.src = embedUrl(tapes[i], win && win.location && win.location.origin !== 'null' ? win.location.origin : '', t);
    iframe.addEventListener('load', function () { listen(); loud(); quietSoon(); });
    var box = doc.createElement('div');   // the clipping box, exactly the picture's shape, scaled to the glass
    box.className = 'cond-vhs-box';
    box.appendChild(iframe);
    frame.appendChild(box);
  }

  function insert() {
    if (!tapes.length) return;
    if (opts.stopMusic) opts.stopMusic();    // the music stops COMPLETELY, then the tape rolls
    start(0);
    burst({ fade: true });                   // the tape is already playing underneath: the static fades off it
    flashChannel(0);
    if (opts.onChange) opts.onChange(true);
  }

  function next() {
    if (index + 1 < tapes.length) { start(index + 1); burst({ fade: true }); flashChannel(index); }
    else eject();
  }

  function eject() {
    hideOsd();
    clear();
    index = -1;
    paint(true);                             // the glass stays up for the static, then cuts to the app
    burst({ hideAtEnd: true });
    if (opts.resumeMusic) opts.resumeMusic();
    if (opts.onChange) opts.onChange(false);
  }

  hit.addEventListener('click', function () { if (playing()) next(); else insert(); });

  // Click the glass to pause the tape, again to resume. Once a tape plays, the player stops getting the mouse (no hover UI), so the click lands on this layer.
  // Only while a tape is actually playing: not while it loads, not during the static after an eject, and nothing outside the tape layer is affected.
  layer.addEventListener('click', function () {
    if (!playing() || !iframe || !layer.classList.contains('is-playing')) return;
    paused = !paused;
    post(paused ? 'pauseVideo' : 'playVideo');
  });

  // the player talks back: once it is playing make sure the sound is up; when a tape ends, roll the next one (or eject after the last)
  win.addEventListener('message', function (e) {
    if (!iframe || e.source !== iframe.contentWindow) return;
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    if (!d) return;
    // the safety net for an end time: the player reports its clock as it plays; once it reaches the tape's end, roll on
    if (endAt != null && !endHandled && d.event === 'infoDelivery' && d.info && typeof d.info.currentTime === 'number' && d.info.currentTime >= endAt - 0.25) {
      endHandled = true;
      next();
      return;
    }
    var state = d.event === 'onStateChange' ? d.info : (d.event === 'infoDelivery' && d.info && typeof d.info.playerState === 'number' ? d.info.playerState : null);
    if (state === 1) { paused = false; loud(); quietSoon(); layer.classList.add('is-playing'); if (wait) { wait.playing = true; maybeFade(); } }   // playing: sound up, every time, and the player stops getting the mouse (no hover UI)
    else if (state === 2) paused = true;                                         // paused (by our click)
    else if (state === 0) { if (!endHandled) { endHandled = true; next(); } }     // ended: the next tape, or eject after the last (once)
  });

  paint();
  return {
    playing: playing, index: function () { return index; }, insert: insert, next: next, eject: eject,
  };
}

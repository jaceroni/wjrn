// Copied unchanged from Jace's Skywave page (assets/conditions/ui/lamp.js). WJRN only uses the click-to-toggle part.
// The lamp on the TV scene. The place's own daytime sets it (weather is_day); a click on the lamp flips it by hand,
// and the hand-set state holds until a different place is chosen (then the place decides again).
// Pure state + DOM class; the fade is CSS (the "lamp" block of conditions.css). The click is synthesized (no audio file).

// scene: the .cond-scene element (gets .is-lamp-off); button: the invisible lamp button
// opts.cfg: LAMP from the config; opts.audioContext(): an AudioContext to play the click on (created lazily on first click)
// opts.tv + opts.size + opts.doc: a click anywhere on the room OUTSIDE the TV (opts.tv, in the picture's own pixels; opts.size is the
// picture's { width, height }) also flips the lamp, not just the lamp itself
export function initLamp(scene, button, opts) {
  opts = opts || {};
  var cfg = opts.cfg || {};
  var auto = true;        // the place's day/night, until the hand decides
  var manual = null;      // null = follow the place; true/false = lamp on/off by hand
  var dayNow = true;

  function isOn() { return manual === null ? dayNow : manual; }

  function paint() {
    var on = isOn();
    scene.classList.toggle('is-lamp-off', !on);
    if (button) {
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.setAttribute('aria-label', on ? 'Lamp: turn the light off' : 'Lamp: turn the light on');
    }
  }

  if (cfg.fadeOffMs) scene.style.setProperty('--cond-lamp-off-ms', cfg.fadeOffMs + 'ms');
  if (cfg.fadeOnMs) scene.style.setProperty('--cond-lamp-on-ms', cfg.fadeOnMs + 'ms');

  function click() {
    try {
      var ctx = opts.audioContext && opts.audioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      var c = cfg.click || {};
      var t0 = ctx.currentTime;
      tick(ctx, t0, c.gain, c);
      tick(ctx, t0 + (c.settleDelayMs || 55) / 1000, (c.gain || 0.18) * (c.settleGain || 0.45), c);
    } catch (e) { /* no audio: the lamp still works */ }
  }

  function toggle() {
    manual = !isOn();
    paint();
    click();
    return isOn();
  }

  if (button) button.addEventListener('click', toggle);

  // Anywhere on the room outside the TV. The click's position is mapped through the scene's own on-screen box onto the
  // picture, so it holds however the window crops the room. Things that already own a click (buttons, sliders, the menus,
  // the tune-in card) are left alone, and so is the click that merely closes an open menu or info box.
  var doc = opts.doc, tv = opts.tv, size = opts.size;
  if (doc && tv && size) {
    var closing = false;
    var OWN = 'button, a, input, select, textarea, label, [role="slider"], [role="switch"], [role="option"], [role="dialog"], [data-cond-tunein], .cond-menu, .cond-info-pop';
    doc.addEventListener('pointerdown', function () {
      closing = !!doc.querySelector('.cond-menu:not([hidden]), .cond-info-pop:not([hidden]), [data-cond-tunein]:not([hidden])');
    }, true);
    doc.addEventListener('click', function (e) {
      var wasClosing = closing;
      closing = false;
      if (wasClosing || e.defaultPrevented) return;
      var t = e.target;
      if (t && t.closest && t.closest(OWN)) return;
      var r = scene.getBoundingClientRect();
      if (!r.width || !r.height) return;   // no scene on screen (a phone, the popup): nothing to click
      var px = (e.clientX - r.left) / r.width * size.width;
      var py = (e.clientY - r.top) / r.height * size.height;
      if (px >= tv.x && px <= tv.x + tv.w && py >= tv.y && py <= tv.y + tv.h) return;   // on the TV itself
      toggle();
    });
  }
  paint();

  return {
    isOn: isOn,
    toggle: toggle,
    // snapshot-driven: isDay of the place now shown. A new place (newPlace) drops the hand-set state; a refresh of the same place keeps it.
    setDaytime: function (isDay, newPlace) {
      dayNow = isDay !== false;
      if (newPlace) manual = null;
      paint();
    },
  };
}

// One switch click: no tone at all (a tone reads as a drum). Two layers of shaped noise, like a real toggle or push switch:
// a sharp, bright "snap" (a few ms of high-passed noise with a fast decay) and a small hollow "body" of the plastic housing
// (a slightly longer burst through a narrow band-pass). Each click varies a little so it never sounds machine-identical.
function burst(ctx, when, ms, decayPower, gain, filterType, hz, q) {
  var len = Math.max(8, Math.floor(ctx.sampleRate * ms / 1000));
  var buf = ctx.createBuffer(1, len, ctx.sampleRate);
  var d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decayPower);
  var src = ctx.createBufferSource();
  src.buffer = buf;
  var f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = hz;
  f.Q.value = q;
  var g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(ctx.destination);
  src.start(when);
}

function tick(ctx, when, gain, c) {
  var vary = 0.92 + Math.random() * 0.16;
  burst(ctx, when, c.snapMs || 5, 5, gain * 2.2, 'highpass', (c.snapHz || 2600) * vary, 0.7);
  burst(ctx, when, c.bodyMs || 28, 3, gain * (c.bodyGain || 0.9), 'bandpass', (c.bodyHz || 1100) * vary, 5);
}

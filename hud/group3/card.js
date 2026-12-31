(() => {
  "use strict";

  const card = document.querySelector(".card");
  const find = (selector) => card.querySelector(selector);
  const weapons = {
    awp: "imgSelectedItems3.svg", ak47: "weapon-ak47.svg", m4a1_silencer: "weapon-m4a1_silencer.svg",
    ssg08: "weapon-ssg08.svg", deagle: "weapon-deagle.svg", glock: "weapon-glock.svg", knife: "weapon-knife.svg",
    m4a1: "weapon-m4a1.svg",
    aug: "weapon-aug.svg",
    sg556: "weapon-sg556.svg",
    famas: "weapon-famas.svg",
    galilar: "weapon-galilar.svg",
    scar20: "weapon-scar20.svg",
    g3sg1: "weapon-g3sg1.svg",
    usp_silencer: "weapon-usp_silencer.svg",
    hkp2000: "weapon-hkp2000.svg",
    p250: "weapon-p250.svg",
    fiveseven: "weapon-fiveseven.svg",
    tec9: "weapon-tec9.svg",
    cz75a: "weapon-cz75a.svg",
    elite: "weapon-elite.svg",
    revolver: "weapon-revolver.svg",
    mac10: "weapon-mac10.svg",
    mp9: "weapon-mp9.svg",
    mp7: "weapon-mp7.svg",
    mp5sd: "weapon-mp5sd.svg",
    ump45: "weapon-ump45.svg",
    p90: "weapon-p90.svg",
    bizon: "weapon-bizon.svg",
    nova: "weapon-nova.svg",
    xm1014: "weapon-xm1014.svg",
    mag7: "weapon-mag7.svg",
    sawedoff: "weapon-sawedoff.svg",
    negev: "weapon-negev.svg",
    m249: "weapon-m249.svg",
    taser: "weapon-taser.svg",
  };
  // Visible artwork centers in each image box, excluding SVG padding.
  const imagePivots = {
    "weapon-ak47.svg": 23.60959,
    "weapon-aug.svg": 23.55566,
    "weapon-bizon.svg": 23.40769,
    "weapon-cz75a.svg": 23.50394,
    "weapon-deagle.svg": 23.52297,
    "weapon-elite.svg": 23.50919,
    "weapon-famas.svg": 23.43012,
    "weapon-fiveseven.svg": 23.42037,
    "weapon-g3sg1.svg": 23.58677,
    "weapon-galilar.svg": 23.4129,
    "weapon-glock.svg": 23.47419,
    "weapon-hkp2000.svg": 23.48528,
    "weapon-knife.svg": 23.44006,
    "weapon-m249.svg": 23.49923,
    "weapon-m4a1.svg": 23.49978,
    "weapon-m4a1_silencer.svg": 23.49497,
    "weapon-mac10.svg": 23.61003,
    "weapon-mag7.svg": 23.48556,
    "weapon-mp5sd.svg": 23.40187,
    "weapon-mp7.svg": 23.53697,
    "weapon-mp9.svg": 23.52822,
    "weapon-negev.svg": 23.50022,
    "weapon-nova.svg": 23.53697,
    "weapon-p250.svg": 23.48709,
    "weapon-p90.svg": 23.51925,
    "weapon-revolver.svg": 23.52624,
    "weapon-sawedoff.svg": 23.61506,
    "weapon-scar20.svg": 23.36547,
    "weapon-sg556.svg": 23.39522,
    "weapon-ssg08.svg": 23.45756,
    "weapon-taser.svg": 23.52612,
    "weapon-tec9.svg": 23.507,
    "weapon-ump45.svg": 23.43062,
    "weapon-usp_silencer.svg": 23.47587,
    "weapon-xm1014.svg": 23.43963,
    "imgSelectedItems3.svg": 23.51285,
    "img10DefusePliers1.svg": 10.05114,
    "09-c4.svg": 7.1111,
    "img03Money1.svg": 6.0
  };
  const utility = { incendiary: "imgIncendiaryGrenadeVector1.svg", molotov: "06-molotov.svg", decoy: "13-decoy-grenade.svg" };
  const gear = { kit: "img10DefusePliers1.svg", c4: "09-c4.svg" };
  const armor = { helmet: "imgVector1.svg", vest: "11-armor.svg" };
  const curves = {
    smooth: "cubic-bezier(.22, 1, .36, 1)",
    snappy: "cubic-bezier(.16, 1, .3, 1)",
    spring: "cubic-bezier(.2, 1.45, .38, 1)"
  };
  const options = new URLSearchParams(location.search);
  const glassModes = ["off", "dark"];
  const initialGlass = options.get("glass");
  const defaults = Object.freeze({
    flashActive: false, name: "LOCKasahi", hp: 100, kills: 0, deaths: 0, money: 16000, roundKills: 5,
    armor: "helmet", weapon: "awp", held: "weapon", flash: 1, smoke: true, frag: true,
    utility: "incendiary", utility2: "none", palette: null, gear: "kit", portrait: true, portraitImage: "",
    team: "ct", ctAccent: window.hudTeamTheme.defaults.ct, tAccent: window.hudTeamTheme.defaults.t, accent: window.hudTeamTheme.defaults.ct, texture: 100, blind: false, flashed: null, smoked: false, burning: false, duration: 1000, curve: "smooth",
    glass: glassModes.includes(initialGlass) ? initialGlass : "off",
    isRight: options.get("side") === "right",
    scale: Number(options.get("scale")) || 3
  });
  const limits = { hp: 100, kills: 99, deaths: 99, money: 99999, roundKills: 5, flash: 2, texture: 100, duration: 1600 };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const layers = {
    name: find(".name"), portrait: find(".portrait"), weapon: find(".weapon"),
    armor: find(".armor"), mark: find(".kill-mark"), pattern: find(".pattern"),
    healthFill: find(".health-fill"), flash: find('[data-slot="flash"]'), smoke: find('[data-slot="smoke"]'),
    frag: find('[data-slot="frag"]'), utility: find('[data-slot="utility"]'), utility2: find('[data-slot="utility2"]'), gear: find('[data-slot="gear"]')
  };
  const portraitEffects = window.hudPortraitFx.mount(layers.portrait, "assets/portrait-fire.gif");
  const equipment = [...card.querySelectorAll("[data-slot]")];
  const heldSlots = ["none", ...equipment.map(item => item.dataset.slot)];
  const numbers = Object.fromEntries([...card.querySelectorAll("[data-number]")].map(el => [el.dataset.number, el]));
  const active = new WeakMap();
  let state = { ...defaults, scale: defaults.scale > 0 ? defaults.scale : 3 };
  let shownHealth = state.hp;
  let healthAnimation;
  let healthTrailMotion = [];
  let healthFrame;
  // The SVG path bounds exclude the transparent padding in each Figma frame.
  const grenadeLayout = [
    { key: "utility", anchor: 164.777779, left: 3.83111, right: 10.9378 },
    { key: "frag", anchor: 151.444443, left: 4.16667, right: 12.350234584659248 },
    { key: "smoke", anchor: 141.666672, left: 4.22222, right: 10 },
    { key: "flash", anchor: 131, left: 2.888889, right: 2.888889 + 8.77778 }
  ];
  const artworkGaps = grenadeLayout.slice(1).map((item, i) => {
    const previous = grenadeLayout[i];
    return previous.anchor + previous.left - (item.anchor + item.right);
  });
  const utilityBounds = {
    molotov: { left: 59.25 * 14.2222 / 256, right: 204 * 14.2222 / 256 },
    decoy: { left: 45.57 * 14.2222 / 256, right: 211.07 * 14.2222 / 256 }
  };

  grenadeLayout.splice(1, 0, { ...grenadeLayout[0], key: "utility2" });

  function applySide() {
    document.documentElement.dataset.cardSide = state.isRight ? "right" : "left";
  }

  function setArtworkPivot(image) {
    const file = image.getAttribute("src")?.split("/").at(-1);
    if (Object.hasOwn(imagePivots, file)) image.style.setProperty("--art-pivot", `${imagePivots[file]}px`);
  }

  applySide();
  card.dataset.glass = state.glass;
  renderGrenades();
  for (const image of [layers.weapon.firstElementChild, layers.gear.firstElementChild, find(".money-icon")]) {
    setArtworkPivot(image);
  }
  window.hudTeamTheme.apply(state.accent);
  window.killFan.show(layers.mark, state.roundKills, state.roundKills, 0);

  function animate(el, keyframes, fraction = 1) {
    return el.animate(keyframes, { duration: Math.round(state.duration * fraction), easing: curves[state.curve], fill: "both" });
  }

  const digitMotion = {
    kills: { duration: .55, easing: "cubic-bezier(.25,.74,.27,1)", direction: 1, stagger: 0 },
    deaths: { duration: .66, easing: "cubic-bezier(.32,.67,.28,1)", direction: -1, stagger: 0 },
    money: { duration: .68, easing: "cubic-bezier(.25,.68,.25,1)", direction: 1, stagger: .04 }
  };

  const imageMotion = {
    weapon: {
      duration: .62, easing: "cubic-bezier(.24,.75,.28,1)",
      enter: [{ clipPath: "inset(0 0 0 100%)", transform: "translateX(3px)" },
              { clipPath: "inset(0)", transform: "none" }],
      exit: [{ clipPath: "inset(0)", opacity: 1 }, { clipPath: "inset(0 100% 0 0)", opacity: 0 }]
    },
    armor: {
      duration: .42, easing: "ease-in-out",
      enter: [{ opacity: 0 }, { opacity: 1 }],
      exit: [{ opacity: 1 }, { opacity: 0 }]
    },
    gear: {
      duration: .52, easing: "cubic-bezier(.3,.72,.27,1)",
      enter: [{ opacity: 0, transform: "translateY(-2.4px)" }, { opacity: 1, transform: "none" }],
      exit: [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(2.4px)" }]
    },
    portrait: {
      duration: .9, easing: "ease-in-out",
      enter: [{ opacity: 0 }, { opacity: 1 }],
      exit: [{ opacity: 1 }, { opacity: 0 }]
    }
  };
  const rolling = new WeakMap();
  const pendingImage = new WeakMap();
  let nameAnimation;
  // Close frontal flash timing from CS:GO measurements, used as the offline preset.
  const flashHoldMs = 1880;
  const flashDurationMs = 4870;
  let flashAnimation;

  function renderFlashLevel(immediate) {
    flashAnimation?.cancel();
    flashAnimation = null;
    const alpha = state.hp <= 0 ? 0 : state.blind ? 1 : window.hudPortraitFx.flashOpacity(state.flashed, state.flashActive);
    window.hudPortraitFx.applyFlash(layers.portrait, alpha, immediate || state.hp <= 0);
  }

  function playFlash() {
    state = { ...state, blind: false, flashed: null };
    renderFlashLevel(true);
    const animation = layers.portrait.animate([
      { "--flash-alpha": "1" },
      { "--flash-alpha": "1", offset: flashHoldMs / flashDurationMs, easing: "cubic-bezier(.24,.63,.46,1)" },
      { "--flash-alpha": "0" }
    ], { duration: flashDurationMs, fill: "both" });
    flashAnimation = animation;
    animation.onfinish = () => {
      if (flashAnimation !== animation) return;
      flashAnimation = null;
      animation.cancel();
    };
  }

  function localCurve(easing) {
    return state.curve === "smooth" ? easing : curves[state.curve];
  }

  function roll(key, previous, next, enabled) {
    const el = numbers[key];
    rolling.get(el)?.forEach(animation => animation.cancel());
    rolling.delete(el);
    const oldText = String(previous);
    const newText = String(next);
    el.setAttribute("aria-label", newText);
    if (!enabled) {
      el.textContent = newText;
      return;
    }

    const profile = digitMotion[key];
    const direction = (next > previous ? 1 : -1) * profile.direction;
    const count = Math.max(oldText.length, newText.length);
    const oldDigits = oldText.padStart(count, " ");
    const newDigits = newText.padStart(count, " ");
    const animations = [];
    el.replaceChildren();
    for (let i = 0; i < count; i++) {
      if (oldDigits[i] === newDigits[i]) {
        el.append(newDigits[i]);
        continue;
      }
      const viewport = document.createElement("span");
      viewport.className = "rolling-digit";
      viewport.setAttribute("aria-hidden", "true");
      const incoming = document.createElement("span");
      const outgoing = document.createElement("span");
      incoming.textContent = newDigits[i].trim() || "\u00a0";
      outgoing.textContent = oldDigits[i].trim() || "\u00a0";
      viewport.append(incoming, outgoing);
      el.append(viewport);
      const timing = {
        duration: state.duration * profile.duration,
        delay: state.duration * profile.stagger * (count - 1 - i),
        easing: localCurve(profile.easing),
        fill: "both"
      };
      animations.push(incoming.animate([
        { transform: `translateY(${direction * 100}%)` }, { transform: "translateY(0)" }
      ], timing), outgoing.animate([
        { transform: "translateY(0)" }, { transform: `translateY(${-direction * 100}%)` }
      ], timing));
      if (newDigits[i] === " " || oldDigits[i] === " ") {
        const digit = newDigits[i] === " " ? oldDigits[i] : newDigits[i];
        const measure = document.createElement("span");
        measure.className = "digit-measure";
        measure.textContent = digit;
        viewport.append(measure);
        const width = measure.getBoundingClientRect().width / state.scale;
        const widths = newDigits[i] === " " ? [width, 0] : [0, width];
        animations.push(viewport.animate(widths.map(value => ({ width: `${value}px` })), timing));
      }
    }
    rolling.set(el, animations);
    Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (rolling.get(el) !== animations) return;
      rolling.delete(el);
      el.textContent = newText;
    });
  }

  function replaceImage(kind, source, alt, enabled, custom = false) {
    const slot = layers[kind];
    const revision = {};
    pendingImage.set(slot, revision);
    const image = source ? new Image() : null;
    let incoming = image;
    if (image) {
      image.alt = alt;
      image.classList.toggle("custom", custom);
      image.src = source;
      if (kind === "weapon" || kind === "gear") setArtworkPivot(image);
      if (kind === "portrait") {
        incoming = document.createElement("div");
        incoming.className = "portrait-photo";
        const silhouette = image.cloneNode();
        silhouette.classList.add("portrait-flash");
        silhouette.alt = "";
        silhouette.setAttribute("aria-hidden", "true");
        incoming.append(image, silhouette);
      }
    }
    if (!enabled) {
      slot.replaceChildren(...(incoming ? [incoming] : []));
      return;
    }
    const profile = imageMotion[kind];
    const timing = { duration: state.duration * profile.duration, easing: localCurve(profile.easing), fill: "both" };
    function commit() {
      if (pendingImage.get(slot) !== revision) return;
      const outgoing = slot.querySelector(":scope > :not([data-leaving])");
      for (const stale of slot.querySelectorAll(":scope > [data-leaving]")) stale.remove();
      if (outgoing) {
        const opacity = getComputedStyle(outgoing).opacity;
        active.get(outgoing)?.cancel();
        active.delete(outgoing);
        outgoing.setAttribute("data-leaving", "");
        outgoing.setAttribute("aria-hidden", "true");
        const exit = [{ ...profile.exit[0], opacity }, profile.exit[1]];
        const fade = outgoing.animate(exit, timing);
        fade.onfinish = () => outgoing.remove();
      }
      if (incoming) {
        slot.append(incoming);
        const entrance = incoming.animate(profile.enter, timing);
        active.set(incoming, entrance);
        entrance.onfinish = () => {
          active.delete(incoming);
          entrance.cancel();
        };
      }
    }
    if (image) image.decode().then(commit, commit);
    else commit();
  }

const hudNameMeasure = document.createElement('canvas').getContext('2d');
function fitHudName(node, text, max, width, min, caps=false) {
  const key = text+'|'+max;
  if (node.dataset.fit === key) return;
  node.dataset.fit = key;
  node._refitHud=()=>{
    delete node.dataset.fit;
    fitHudName(node,text,max,width,min,caps);
  };
  node.textContent = text;
  function fit() {
    if (node.dataset.fit !== key) return;
    hudNameMeasure.font = '700 100px '+(window.MewType?.family('name')||'MewFredoka, MewHan, "Microsoft YaHei", sans-serif');
    const length = hudNameMeasure.measureText(caps ? text.toUpperCase() : text).width;
    const size = Math.max(min,Math.min(max, Math.floor(200*width/Math.max(1,length))/2));
    node.style.fontSize = (window.MewType?.family('name')?Math.min(size,100*width/Math.max(1,length)):size)+'px';
  }
  fit();
  const fonts = '700 16px MewFredoka, MewHan';
  if (!document.fonts.check(fonts,text)) document.fonts.load(fonts,text).then(fit,()=>{});
}

  function renderName(enabled) {
    nameAnimation?.cancel();
    fitHudName(layers.name,state.name,12.5,70,9,true);
    card.setAttribute("aria-label", `CS2 player card for ${state.name}`);
    if (!enabled) return;
    nameAnimation = layers.name.animate([
      { opacity: .5, clipPath: state.isRight ? "inset(0 0 0 18%)" : "inset(0 18% 0 0)" },
      { opacity: 1, clipPath: "inset(0)" }
    ], { duration: state.duration * .4, easing: localCurve("ease-out") });
  }

  const healthTrail = find(".health-trail");
  const healthTrailFill = healthTrail.firstElementChild;

  function renderHealth(next, enabled, previous = next) {
    const number = numbers.hp;
    const fill = layers.healthFill;
    const start = shownHealth;
    // A new hit starts from the current bar edge, even while the linear readout lags behind.
    const barStart = healthAnimation
      ? fill.getBoundingClientRect().width / fill.parentElement.getBoundingClientRect().width * 100
      : start;
    const headerWidth = fill.parentElement.getBoundingClientRect().width;
    const trailStart = headerWidth > 0 ? healthTrailFill.getBoundingClientRect().width / headerWidth * 100 : previous;
    for (const motion of healthTrailMotion) motion.cancel();
    healthTrailMotion = [];
    const trailClip = offset => state.isRight ? `inset(0 ${offset} 0 0)` : `inset(0 0 0 ${offset})`;
    healthTrail.style.clipPath = trailClip(`${next}%`);
    healthTrailFill.style.width = `${next}%`;
    cancelAnimationFrame(healthFrame);
    healthAnimation?.cancel();
    fill.style.width = `${next}%`;
    number.setAttribute("aria-label", `Health: ${next}`);

    function display(value) {
      shownHealth = value;
      const text = String(next < start ? Math.ceil(value) : Math.floor(value));
      if (number.textContent !== text) number.textContent = text;
      const digits = String(text.length);
      if (card.dataset.hpDigits !== digits) card.dataset.hpDigits = digits;
    }

    if (!enabled || (start === next && barStart === next)) {
      healthAnimation = null;
      display(next);
      return;
    }

    const animation = animate(fill, [{ width: `${barStart}%` }, { width: `${next}%` }]);
    healthAnimation = animation;
    if (next < previous) {
      const clip = animate(healthTrail, [
        { clipPath: trailClip(`max(0px, calc(${barStart}% - 6px))`) },
        { clipPath: trailClip(`max(0px, calc(${next}% - 6px))`) }
      ]);
      const trail = healthTrailFill.animate([
        { width: `${Math.max(barStart, trailStart)}%` },
        { width: `${next}%` }
      ], { ...animation.effect.getTiming(), delay: 990 });
      healthTrailMotion = [clip, trail];
      trail.onfinish = () => {
        if (healthTrailMotion[1] !== trail) return;
        const fade = healthTrailFill.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 160, easing: "ease-out", fill: "forwards"
        });
        healthTrailMotion.push(fade);
        fade.onfinish = () => {
          if (healthTrailMotion[2] !== fade) return;
          for (const motion of healthTrailMotion) motion.cancel();
          healthTrailMotion = [];
        };
      };
    }
    const duration = animation.effect.getTiming().duration;
    function tick() {
      const progress = (animation.currentTime ?? 0) / duration;
      const bounded = Math.min(1, Math.max(0, progress));
      display(start + (next - start) * bounded);
      if (animation.playState !== "finished") healthFrame = requestAnimationFrame(tick);
    }
    healthFrame = requestAnimationFrame(tick);
    animation.onfinish = () => {
      if (healthAnimation !== animation) return;
      cancelAnimationFrame(healthFrame);
      display(next);
      animation.cancel();
      healthAnimation = null;
    };
  }

  function renderGrenades() {
    const visible = { flash: state.flash > 0, smoke: state.smoke, frag: state.frag, utility: state.utility !== "none", utility2: state.utility2 !== "none" };
    find(".flash-count").hidden = state.flash < 2;
    for (const key of ["utility", "utility2"]) {
      if (!visible[key]) continue;
      const source = `assets/${utility[state[key]]}`;
      if (layers[key].getAttribute("src") !== source) layers[key].src = source;
    }
    const first = grenadeLayout[0];
    const centerFrag = visible.utility && visible.frag && (visible.smoke || visible.flash);
    // Preserve the combined spacing and center the frag between its neighbors.
    const fragGap = (artworkGaps[0] + artworkGaps[1]) / 2;
    let rightEdge = first.anchor + first.right;
    let gapIndex = 0;
    for (const slot of grenadeLayout) {
      const item = layers[slot.key];
      item.hidden = !visible[slot.key];
      if (item.hidden) continue;
      const bounds = utilityBounds[state[slot.key]] ?? slot;
      const left = rightEdge - bounds.right;
      item.style.setProperty("--card-x", `${left}px`);
      if (slot.key !== "flash") item.style.setProperty("--art-pivot", `${(bounds.left + bounds.right)/2}px`);
      const gap = visible.utility2 || (centerFrag && gapIndex < 2) ? fragGap : artworkGaps[gapIndex] ?? 0;
      rightEdge = left + bounds.left - gap;
      gapIndex++;
    }
  }

  function normalise(patch) {
    const next = { ...state };
    for (const key of Object.keys(defaults)) {
      if (!Object.hasOwn(patch, key)) continue;
      const value = patch[key];
      if (Object.hasOwn(limits, key)) {
        if (value !== "" && Number.isFinite(Number(value))) next[key] = Math.min(limits[key], Math.max(0, Math.round(value)));
      } else if (typeof defaults[key] === "boolean") {
        if (typeof value === "boolean") next[key] = value;
      } else if (key === "flashed") {
        if (value === null || Number.isFinite(value)) next.flashed = value === null ? null : Math.max(0, Math.min(255, value));
      } else if (key === "name" && typeof value === "string") next.name = value.slice(0, 32);
      else if (["accent", "ctAccent", "tAccent"].includes(key) && typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) next[key] = value.toLowerCase();
      else if (key === "team" && (value === "ct" || value === "t")) next.team = value;
      else if (key === "glass" && glassModes.includes(value)) next.glass = value;
      else if (key === "held" && heldSlots.includes(value)) next.held = value;
      else if (key === "scale" && Number.isFinite(Number(value)) && Number(value) > 0) next.scale = Math.min(20, Number(value));
      else if (key === "curve" && Object.hasOwn(curves, value)) next.curve = value;
      else if (key === "weapon" && (value === "none" || Object.hasOwn(weapons, value))) next.weapon = value;
      else if (key === "armor" && (value === "none" || Object.hasOwn(armor, value))) next.armor = value;
      else if (["utility", "utility2"].includes(key) && (value === "none" || Object.hasOwn(utility, value))) next[key] = value;
      else if (key === "gear" && (value === "none" || Object.hasOwn(gear, value))) next.gear = value;
      else if (key === "palette" && (value === null || ["primary", "soft", "bright", "bg", "shadow", "trail"].every(
        role => /^#[\da-f]{6}$/i.test(value?.[role])))) next.palette = value;
      else if (key === "portraitImage" && typeof value === "string" && (value === "" || /^(?:https?:\/\/|data:image\/(?:png|jpe?g|webp|gif|avif|svg\+xml)[;,])/i.test(value))) next.portraitImage = value;
    }
    const seed = next.team === "ct" ? "ctAccent" : "tAccent";
    if (typeof patch.accent === "string" && /^#[\da-f]{6}$/i.test(patch.accent)) next[seed] = next.accent;
    next.accent = next[seed];
    const selected = next[next.held];
    if (next.held !== "none" && (!selected || selected === "none")) {
      next.held = next.weapon === "none" ? "none" : "weapon";
    }
    return next;
  }

  const deathMark = window.hudDeathEmblem.mount(find(".death-emblem"));
  function setState(patch = {}, { immediate = false } = {}) {
    const previous = state;
    state = normalise(patch);
    const changed = (key) => state[key] !== previous[key];
    const enabled = !immediate && state.duration > 0 && !reduced.matches;
    if ((changed("hp") && state.hp === 0) || changed("isRight") || changed("scale") ||
        (Object.hasOwn(patch, "roundKills") && (immediate || state.roundKills < 5))) {
      window.hudAceCard.stop();
    }
    document.body.style.setProperty("--motion-duration", enabled ? `${state.duration}ms` : "0ms");
    document.body.style.setProperty("--motion-curve", curves[state.curve]);
    if (changed("glass")) card.dataset.glass = state.glass;
    if (changed("isRight")) applySide();
    if (changed("scale")) document.documentElement.style.setProperty("--card-scale", state.scale);
    if (changed("accent") || changed("palette")) window.hudTeamTheme.apply(state.accent, state.palette);
    if (changed("held")) {
      for (const item of equipment) item.toggleAttribute("data-held", item.dataset.slot === state.held);
    }
    if (changed("texture")) layers.pattern.style.opacity = state.texture / 100;
    if (changed("name")) renderName(enabled);
    for (const key of ["kills", "deaths", "money"]) if (changed(key)) roll(key, previous[key], state[key], enabled);
    if (immediate || changed("hp") || changed("name")) {
      deathMark.clear();
      card.removeAttribute("data-fall");
      if ((immediate || changed("name")) && state.hp === 0) {
        window.hudEquipmentDrop.clear();
      }
    }
    if (changed("hp")) {
      const falling = enabled && state.hp === 0 && previous.hp > 0 && !changed("name");
      card.toggleAttribute("data-fall",falling);
      if (state.hp === 0) {
        if (falling) window.hudEquipmentDrop.launch(card, [
          layers.weapon, layers.gear, ...grenadeLayout.map(({ key }) => layers[key])
        ]);
      } else if (previous.hp === 0) window.hudEquipmentDrop.clear();
      renderHealth(state.hp, enabled, previous.hp);
      card.toggleAttribute("data-dead", state.hp === 0);
      if (falling) deathMark.play(464, Math.min(695,state.duration));
    }
    if (immediate && !changed("hp")) renderHealth(state.hp, false);
    if (Object.hasOwn(patch, "blind") || Object.hasOwn(patch, "flashed") ||
        Object.hasOwn(patch, "flashActive") || (changed("hp") && state.hp === 0)) {
      renderFlashLevel(!enabled);
    }
    if (changed("roundKills")) window.killFan.show(layers.mark, state.roundKills, previous.roundKills, enabled ? state.duration : 0, curves[state.curve]);
    if (changed("weapon")) replaceImage("weapon", weapons[state.weapon] && `assets/${weapons[state.weapon]}`, state.weapon, enabled);
    if (changed("armor")) replaceImage("armor", armor[state.armor] && `assets/${armor[state.armor]}`, state.armor === "vest" ? "Armor" : "Armor and helmet", enabled);
    if (grenadeLayout.some(({ key }) => changed(key))) renderGrenades();
    if (changed("gear")) replaceImage("gear", gear[state.gear] && `assets/${gear[state.gear]}`, state.gear === "c4" ? "C4" : "Defuse kit", enabled);
    if (changed("portrait") || (state.portrait && changed("portraitImage"))) {
      const source = state.portrait ? state.portraitImage || "assets/imgLock2.png" : null;
      replaceImage("portrait", source, state.name, enabled, !!state.portraitImage);
      window.hudAceCard.setPortrait(state);
    }
    for (const effect of ["smoked", "burning"]) {
      const wasVisible = previous[effect] && previous.portrait && previous.hp > 0;
      const visible = state[effect] && state.portrait && state.hp > 0;
      if (immediate || wasVisible !== visible) portraitEffects(effect, visible, !enabled);
    }
    if (!immediate && changed("roundKills") && state.roundKills === 5 && state.hp > 0) {
      window.hudAceCard.play(state, enabled ? state.duration : 0);
    }
    return { ...state };
  }

  window.hudCard = { setState, flash: playFlash, getState: () => ({ ...state }), hasWeapon: (name) => Object.hasOwn(weapons, name), defaults };
  if (parent !== window) {
    const sendState = () => parent.postMessage({
      type: "hud:state", state, defaults, flashDurationMs,
      aceDurationMs: window.hudAceCard.durationFor(reduced.matches ? 0 : state.duration)
    }, "*");
    addEventListener("message", (event) => {
      if (event.source !== parent || !event.data) return;
      if (event.data.type === "hud:get") sendState();
      if (event.data.type === "hud:backdrop" && typeof event.data.backdrop === "string" &&
          document.documentElement.hasAttribute("data-preview-backdrop")) {
        document.documentElement.dataset.previewBackdrop = event.data.backdrop;
      }
      if (event.data.type === "hud:set" && event.data.patch && typeof event.data.patch === "object") {
        setState(event.data.patch, { immediate: event.data.immediate });
        sendState();
      }
      if (event.data.type === "hud:flash") {
        playFlash();
        sendState();
      }
      if (event.data.type === "hud:ace" && state.hp > 0) {
        if (state.roundKills === 5) window.hudAceCard.play(state, reduced.matches ? 0 : state.duration);
        else setState({ roundKills: 5 });
        sendState();
      }
    });
    sendState();
  }
})();

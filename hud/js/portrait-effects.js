(() => {
  "use strict";

  let nextGradientId = 0;

  function smokeArtwork() {
    return `
      <g class="mist-far">
        <path d="M-15 118V80Q-12 57 16 59C14 33 44 24 58 46C74 34 93 44 94 62Q116 60 126 84Q139 65 153 69C155 48 171 40 188 50C202 32 230 45 228 64Q250 62 258 84V118Z"/>
      </g>
      <g class="mist-curl mist-a">
        <path d="M-24 112V84Q-9 60 20 71C19 52 34 43 50 49C60 28 91 32 94 57C109 55 123 67 122 82Q156 78 157 112Z"/>
        <path class="mist-rim" d="M54 49C62 33 85 37 89 54C83 45 70 41 54 49Z"/>
        <circle class="mist-bubble" cx="48" cy="30" r="6"/>
      </g>
      <g class="mist-curl mist-b">
        <path d="M89 114Q91 91 116 90C120 71 137 65 152 73C150 50 178 40 192 55C205 48 219 58 219 72Q245 62 258 86V114Z"/>
        <path class="mist-rim" d="M158 63C161 51 177 46 188 57C176 53 167 56 158 63Z"/>
        <circle class="mist-bubble" cx="200" cy="36" r="5"/>
      </g>
      <path class="mist-front" d="M-24 115V96Q-3 76 29 87C37 67 59 67 71 76C83 63 103 68 110 84C124 79 137 85 142 94C153 79 168 74 181 80C196 63 222 74 224 88Q251 82 262 101V115Z"/>
    `;
  }


  const flame = "M26 117C21 98 37 89 41 76C46 62 35 53 41 40C43 49 54 53 60 48C68 42 63 32 69 21C74 11 84 9 83 1C98 18 83 28 89 43C94 55 108 55 106 73C119 69 119 59 118 53C135 68 128 86 122 95C116 105 116 110 121 117Z";

  function fireArtwork(id) {
    return [
      '<defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="117">',
      '  <stop class="portrait-fire-tip"/><stop class="portrait-fire-mid" offset=".52"/><stop class="portrait-fire-base" offset="1"/>',
      '</linearGradient></defs>',
      '<g fill="url(#' + id + ')">',
      '  <g transform="translate(239 16) scale(-.92 .88)"><path class="portrait-fire-tongue portrait-fire-tongue-right" d="' + flame + '"/></g>',
      '  <path class="portrait-fire-tongue" d="' + flame + '"/>',
      '</g>',
      '<path class="portrait-fire-fold" d="M46 114C43 100 56 92 58 80C59 74 58 69 54 65C67 69 72 78 69 89C80 83 83 73 80 64C96 77 92 90 88 98C102 94 110 101 110 114Z"/>',
      '<path class="portrait-fire-fold portrait-fire-fold-right" d="M134 114C139 103 135 94 140 85C148 73 160 72 158 61C169 71 170 81 165 90C176 89 182 81 180 76C193 86 187 100 196 114Z"/>',
      '<path class="portrait-fire-ember" d="M39 69Q39 63 44 59Q45 65 39 69Z"/>',
      '<path class="portrait-fire-ember portrait-fire-ember-right" d="M196 66Q191 61 194 55Q199 59 196 66Z"/>'
    ].join("");
  }

  function mount(portrait, fireImage) {
    const effects = {};
    for (const status of ["burning", "smoked"]) {
      const animatedImage = status === "burning" && fireImage;
      const layer = animatedImage
        ? document.createElement("img")
        : document.createElementNS("http://www.w3.org/2000/svg", "svg");
      if (animatedImage) {
        layer.alt = "";
        layer.src = fireImage;
        layer.classList.add("portrait-fx-fire-gif");
      } else {
        layer.setAttribute("viewBox", "0 0 240 112");
        layer.setAttribute("preserveAspectRatio", "none");
        layer.innerHTML = status === "burning" ? fireArtwork("portrait-fire-" + nextGradientId++) : smokeArtwork();
      }
      layer.setAttribute("aria-hidden", "true");
      layer.classList.add("portrait-fx", status === "smoked" ? "portrait-fx-smoke" : "portrait-fx-fire");
      portrait.before(layer);
      effects[status] = layer;
    }
    return (status, active, immediate = false) => {
      const layer = effects[status];
      if (!immediate && active === layer.hasAttribute("data-active")) return;
      clearTimeout(layer.exitTimer);
      layer.toggleAttribute("data-immediate", immediate);
      layer.toggleAttribute("data-active", active);
      if (active || immediate) {
        layer.toggleAttribute("data-motion", active);
      } else {
        layer.exitTimer = setTimeout(() => layer.removeAttribute("data-motion"), status === "smoked" ? 560 : 500);
      }
    };
  }

  // Side cards report whether a player is blinded. Some feeds supply a
  // boolean or a tiny positive value even for a very visible hit.
  function flashOpacity(value, active) {
    return active === true || (Number.isFinite(Number(value)) && Number(value) > 0) ? 1 : 0;
  }

  // A hit and its clear can arrive before the same animation frame. Sample
  // before batching, keyed by player rather than card or observer slot.
  function flashTracker(invalidate) {
    const held = new Map();
    function clear(id) {
      clearTimeout(held.get(id)?.timer);
      held.delete(id);
    }
    function reset() {
      for (const id of held.keys()) clear(id);
    }
    let roundKey;
    function sample(state) {
      const round = [state.map?.name, state.map?.currentRound ?? state.map?.round].join('/');
      if (round !== roundKey) { reset(); roundKey = round; }
      const now = performance.now();
      const list = state.players || [];
      for (const player of list) {
        const id = player?.steamid;
        if (!id) continue;
        if (player.isAlive === false || player.hp <= 0 || state.round?.phase === 'freezetime') {
          clear(id);
          continue;
        }
        const prev = held.get(id);
        if (flashOpacity(player.flashDuration ?? player.flashed, player.isFlashed)) {
          if (!prev || prev.timer != null) {
            clear(id);
            held.set(id, { until: now + 150, timer: null });
          }
        } else if (prev && prev.timer == null) {
          if (prev.until <= now) clear(id);
          else prev.timer = setTimeout(() => {
            if (held.get(id) !== prev) return;
            held.delete(id);
            invalidate();
          }, prev.until - now);
        }
      }
      for (const id of held.keys()) if (!list.some(p => p?.steamid === id)) clear(id);
    }
    return { sample, reset, active: p => held.has(p.steamid) };
  }

  function applyFlash(element, alpha, immediate = false) {
    const style = element.style;
    if (!immediate && Number(style.getPropertyValue("--flash-alpha")) === alpha) return;
    style.setProperty("--flash-transition", immediate || alpha ? "none" : "opacity 360ms cubic-bezier(.38,0,.34,1)");
    style.setProperty("--flash-alpha", alpha);
  }

  window.hudPortraitFx = { mount, flashOpacity, applyFlash, flashTracker };
})();

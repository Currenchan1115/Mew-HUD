(() => {
  "use strict";

  // A separate timeline per player, shared by all three card layouts.
  const artwork = `<svg viewBox="0 0 156 120" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <g class="emblem-strokes" fill="none" stroke-width="17" stroke-linecap="round">
        <path class="emblem-stroke emblem-stroke-a" pathLength="1" d="M57 39L99 81"/>
        <path class="emblem-stroke emblem-stroke-b" pathLength="1" d="M99 39L57 81"/>
      </g>
      <g class="emblem-strike" fill="none" stroke-width="3" stroke-linecap="round">
        <path d="M26 29L36 39M116 82L126 92"/>
        <path d="M118 31L111 38M40 84L33 91" opacity=".63"/>
      </g>
    </svg>`;

  function mount(mark) {
    mark.innerHTML = artwork;
    const first = mark.querySelector(".emblem-stroke-a");
    const second = mark.querySelector(".emblem-stroke-b");
    const strokes = mark.querySelector(".emblem-strokes");
    const strike = mark.querySelector(".emblem-strike");
    const cut = "cubic-bezier(.24,.71,.28,1)";

    function clear() {
      mark.getAnimations({subtree:true}).forEach(animation => animation.cancel());
      mark.hidden = true;
    }

    function play(start, duration) {
      clear();
      mark.hidden = false;
      const draw = [{ strokeDashoffset: "1px", opacity: 0 },
        { strokeDashoffset: ".66px", opacity: 1, offset: .24 },
        { strokeDashoffset: "0px", opacity: 1 }];
      first.animate(draw, { delay: start + duration * .09, duration: duration * .29, easing: cut, fill: "backwards" });
      second.animate(draw, { delay: start + duration * .22, duration: duration * .31, easing: cut, fill: "backwards" });
      strokes.animate([
        { transform: "rotate(-9deg) scale(.86)" },
        { transform: "rotate(2deg) scale(1.04)", offset: .65 },
        { transform: "none" }
      ], { delay: start + duration * .08, duration: duration * .48, easing: cut, fill: "backwards" });
      strike.animate([
        { opacity: 0, transform: "scale(.64)" },
        { opacity: .88, transform: "scale(.88)", offset: .24 },
        { opacity: 0, transform: "scale(1.25)" }
      ], { delay: start + duration * .32, duration: duration * .29, easing: "ease-out", fill: "backwards" });
      // Hold after the last accent, then withdraw without changing the dead card.
      const fade = mark.animate([{opacity:1,scale:1},{opacity:0,scale:.84}], {
        delay: start + duration * .61 + 210, duration:145, easing:"ease-in-out", fill:"forwards"
      });
      fade.onfinish = clear;
    }

    return {play, clear};
  }

  window.hudDeathEmblem = {mount};
})();

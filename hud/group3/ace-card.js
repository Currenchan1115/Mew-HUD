(() => {
  "use strict";

  const scene = document.querySelector(".ace-scene");
  const frost = document.querySelector(".surface-frost");
  const turn = scene.querySelector(".ace-turn");
  const front = scene.querySelector(".ace-front");
  const back = scene.querySelector(".ace-back");
  const photo = back.querySelector(".ace-back-photo img");
  const settle = "cubic-bezier(.22,.8,.22,1)";
  const flip = "cubic-bezier(.55,.06,.28,.99)";
  const hold = 2100;
  const pose = (yaw, pitch = 0) => `perspective(420px) rotateY(${yaw}deg) rotateX(${pitch}deg)`;
  let motions = [];

  function stop() {
    for (const motion of motions) motion.cancel();
    motions = [];
    scene.removeAttribute("data-ace");
    back.setAttribute("aria-hidden", "true");
  }

  function setPortrait(state) {
    const source = state.portraitImage || "assets/imgLock2.png";
    if (photo.getAttribute("src") !== source) photo.src = source;
    photo.hidden = !state.portrait;
    photo.classList.toggle("custom", !!state.portraitImage);
  }

  function durationFor(duration) {
    return duration ? Math.max(240, duration) * 1.81 + hold : hold;
  }

  // The reference maps the pointer in percent to a glare position and tilt.
  // An automated pointer path gives the HUD the same response during playback.
  function foilLight(x, y, strength) {
    return {
      "--pointer-x": `${x}%`,
      "--pointer-y": `${y}%`,
      "--pointer-from-left": x / 100,
      "--pointer-from-top": y / 100,
      "--pointer-from-center": Math.min(1, Math.hypot(x - 50, y - 50) / 50),
      "--card-opacity": strength
    };
  }

  function play(state, duration) {
    stop();
    setPortrait(state);
    scene.setAttribute("data-ace", "");
    back.setAttribute("aria-hidden", "false");

    function cue(selector, keyframes, delay, length, easing = settle) {
      const node = typeof selector === "string" ? scene.querySelector(selector) : selector;
      const motion = node.animate(keyframes, { delay, duration: length, easing, fill: "both" });
      motions.push(motion);
      return motion;
    }

    // Use the same motion on both layers while keeping the backdrop filter
    // outside the 3D scene, where it can sample the background.
    function rotate(keyframes, length) {
      cue(frost, keyframes, 0, length, "linear");
      cue(turn, keyframes, 0, length, "linear").onfinish = stop;
    }

    if (!duration) {
      const face = { transform: pose(180) };
      rotate([face, face], hold);
      const light = foilLight(68, 36, .56);
      cue(back, [light, light], 0, hold);
      return;
    }

    const speed = Math.max(240, duration);
    const gleam = speed * .65;
    const face = speed * 1.22;
    const total = durationFor(duration);
    const turnOut = face + hold;
    const sign = state.isRight ? 1 : -1;
    const lightPath = [
      { x: 50, y: 50, strength: 0, time: 0 },
      { x: 12, y: 76, strength: .84, time: .22 },
      { x: 37, y: 18, strength: 1, time: .51 },
      { x: 76, y: 26, strength: 1, time: .78 },
      { x: 91, y: 65, strength: .94, time: 1 }
    ].map(({ x, ...point }) => ({ ...point, x: state.isRight ? 100 - x : x }));
    const firstTurn = lightPath.map(({ x, y, time }, index) => ({
      transform: pose((50 - x) / 3.5, (y - 50) / 3.5),
      offset: gleam * time / total,
      easing: index === lightPath.length - 1 ? flip : "cubic-bezier(.33,0,.67,1)"
    }));
    rotate([
      ...firstTurn,
      { transform: pose(sign * 180), offset: face / total },
      { transform: pose(sign * 180), offset: turnOut / total, easing: flip },
      { transform: pose(sign * 360), offset: 1 }
    ], total);

    const farSide = state.isRight ? 0 : 100;
    cue(front, [
      ...lightPath.map(({ x, y, strength, time }) => ({
        ...foilLight(x, y, strength),
        offset: gleam * time / face,
        easing: "cubic-bezier(.33,0,.67,1)"
      })),
      { ...foilLight(farSide, 78, 0), offset: 1 }
    ], 0, face, "linear");

    const reveal = gleam + (face - gleam) * .52;
    cue(back, [
      foilLight(91, 71, .31),
      { ...foilLight(66, 27, .9), offset: .22 },
      { ...foilLight(34, 37, .73), offset: .55 },
      foilLight(16, 59, .51)
    ], reveal, turnOut - reveal, "ease-in-out");
    cue(".ace-back-photo", [
      { opacity: 0, transform: `translateX(${sign * 7}px)` },
      { opacity: 1, transform: "translateX(0)" }
    ], reveal, speed * .48);
    scene.querySelectorAll(".ace-letter").forEach((letter, i) => {
      cue(letter, [
        { opacity: 0, transform: "translate(10px,18px) skewX(-13deg) scale(.78)" },
        { opacity: 1, transform: "translate(-2px,-2px) skewX(2deg) scale(1.035)", offset: .72 },
        { opacity: 1, transform: "none" }
      ], reveal + speed * (.08 + i * .095), speed * .49);
    });
    cue(".ace-word-sweep", [
      { opacity: 0, transform: "translateX(0)" },
      { opacity: .95, offset: .38 },
      { opacity: 0, transform: "translateX(290px)" }
    ], face + speed * .20, speed * .63, "ease-in-out");
    cue(".ace-back-stars", [
      { opacity: 0, transform: "scale(.74)" },
      { opacity: .9, transform: "scale(1.04)", offset: .55 },
      { opacity: .68, transform: "none" }
    ], reveal + speed * .23, speed * .58);
  }

  window.hudAceCard = { play, stop, setPortrait, durationFor };
})();

(() => {
  "use strict";
  const svgNS = "http://www.w3.org/2000/svg";
  let shineId = 0;

  function svgNode(type, attributes) {
    const node = document.createElementNS(svgNS, type);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function aceShine(svg, center, path, viewBox, duration) {
    const [, , width, height] = viewBox.split(" ").map(Number);
    const id = `ace-shine-${++shineId}`;
    const defs = svgNode("defs", {});
    const clip = svgNode("clipPath", { id });
    clip.append(svgNode("path", { d: path.d, "clip-rule": path["clip-rule"] || path["fill-rule"] || "nonzero" }));
    const gradient = svgNode("linearGradient", { id: `${id}-light` });
    for (const [offset, opacity] of [[0, 0], [.48, .85], [1, 0]]) {
      gradient.append(svgNode("stop", { offset, "stop-color": "#e3f6ff", "stop-opacity": opacity }));
    }
    defs.append(clip, gradient);
    svg.prepend(defs);

    const sheen = svgNode("g", { "clip-path": `url(#${id})` });
    const streak = svgNode("rect", {
      x: width * .3, y: 0, width: width * .18, height, fill: `url(#${id}-light)`
    });
    sheen.append(streak);
    center.append(sheen);
    const sweep = streak.animate([
      { transform: "translateX(-9px) skewX(-19deg)", opacity: 0 },
      { transform: "translateX(-2px) skewX(-19deg)", opacity: 1, offset: .28 },
      { transform: "translateX(17px) skewX(-19deg)", opacity: 0 }
    ], { duration: duration * .78, delay: duration * .35, easing: "cubic-bezier(.2,.65,.25,1)", fill: "both" });
    sweep.onfinish = () => { sheen.remove(); defs.remove(); };
  }

  function show(layer, count, previous, duration, easing) {
    const old = layer.lastElementChild;
    for (const stale of [...layer.children]) if (stale !== old) stale.remove();
    layer.setAttribute("aria-label", count === 5 ? "ACE" : `Round kills: ${count}`);
    if (old) {
      if (!duration) old.remove();
      else {
        const fade = old.animate([
          { opacity: getComputedStyle(old).opacity, transform: "none" },
          { opacity: 0, transform: `translateY(${count < previous ? 5 : -4}px) scale(.84)` }
        ], { duration: duration * .45, easing, fill: "both" });
        fade.onfinish = () => old.remove();
      }
    }
    if (!count) return;

    const art = window.killFanArt[count - 1];
    const svg = svgNode("svg", { viewBox: art.viewBox, "aria-hidden": "true" });
    const centerIndex = Math.floor(count / 2);
    const isAce = count === 5;
    svg.style.setProperty("--art-pivot", `${art.pivot}px`);
    const cards = art.paths.map((path) => {
      const group = svgNode("g", { class: "fan-card" });
      group.append(svgNode("path", path));
      svg.append(group);
      return group;
    });
    layer.append(svg);
    if (!duration) return;

    const beat = duration * (isAce ? 1.35 : 1.05);
    const unitsPerPixel = Number(art.viewBox.split(" ")[2]) / 34;
    const direction = count < previous ? -1 : 1;
    for (const [i, piece] of cards.entries()) {
      const side = i - centerIndex;
      const depth = Math.abs(side);
      piece.animate([
        { opacity: 0, transform: `translate(${-side * 3 * unitsPerPixel}px, ${direction * 8 * unitsPerPixel}px) rotate(${-side * 16 - 7}deg) scale(.23,.72)` },
        { opacity: .9, transform: `translate(${side * 1.2 * unitsPerPixel}px,${-direction * 2 * unitsPerPixel}px) rotate(${side * 8 + 4}deg) scale(1.13,1.07)`, offset: .62, easing },
        { opacity: 1, transform: "none" }
      ], { duration: beat, delay: depth * Math.min(55, duration * .13), easing: "cubic-bezier(.14,.8,.2,1)", fill: "backwards" });
    }
    if (isAce) {
      svg.animate([
        { filter: "none", transform: "none" },
        { filter: "drop-shadow(0 0 2.1px #80cfff)", transform: "scale(1.10)", offset: .48 },
        { filter: "none", transform: "none" }
      ], { duration: beat * 1.28, easing: "cubic-bezier(.2,.65,.25,1)" });
      aceShine(svg, cards[centerIndex], art.paths[centerIndex], art.viewBox, beat);
    }
  }

  window.killFan = { show };
})();

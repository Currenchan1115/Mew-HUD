(() => {
  "use strict";

  const field = document.querySelector(".drop-field");
  const gravity = 310; // Card-space pixels per second squared.
  const trailSeconds = .15;
  const svgNS = "http://www.w3.org/2000/svg";
  let frame = 0;

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    field.replaceChildren();
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function snapshot(source) {
    const clone = source.cloneNode(true);
    clone.style.opacity = getComputedStyle(source).opacity;
    const originals = source.querySelectorAll("img");
    const copies = clone.querySelectorAll("img");
    for (const [index, image] of originals.entries()) {
      const style = getComputedStyle(image);
      Object.assign(copies[index].style, {
        opacity: style.opacity, transform: style.transform, clipPath: style.clipPath
      });
    }
    return clone;
  }

  function svgNode(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function makeTrails(bodies) {
    const svg = svgNode("svg", { class: "drop-trails", "aria-hidden": "true" });
    const definitions = svgNode("defs");
    const color = getComputedStyle(field).getPropertyValue("--team-trail").trim();
    svg.append(definitions);
    for (const [index, body] of bodies.entries()) {
      const id = `drop-trail-${index}`;
      const gradient = svgNode("linearGradient", { id, gradientUnits: "userSpaceOnUse" });
      gradient.append(
        svgNode("stop", { offset: 0, "stop-color": color, "stop-opacity": 0 }),
        svgNode("stop", { offset: .48, "stop-color": color, "stop-opacity": .18 }),
        svgNode("stop", { offset: 1, "stop-color": color, "stop-opacity": .72 })
      );
      const path = svgNode("path", {
        fill: "none", stroke: `url(#${id})`, "stroke-width": body.radius > 15 ? 1.35 : .9,
        "stroke-linecap": "round"
      });
      definitions.append(gradient);
      svg.append(path);
      body.trail = { path, gradient };
    }
    field.prepend(svg);
    return svg;
  }

  function drawTrail(body, seconds, headX, headY) {
    const tailTime = Math.max(0, seconds - trailSeconds);
    const duration = seconds - tailTime;
    const tailX = body.centerX + body.vx * tailTime;
    const tailY = body.centerY + body.vy * tailTime + gravity * tailTime ** 2 / 2;
    // The quadratic's starting tangent is the body's velocity at the tail.
    const controlX = tailX + body.vx * duration / 2;
    const controlY = tailY + (body.vy + gravity * tailTime) * duration / 2;
    const { path, gradient } = body.trail;
    gradient.setAttribute("x1", tailX);
    gradient.setAttribute("y1", tailY);
    gradient.setAttribute("x2", headX);
    gradient.setAttribute("y2", headY);
    path.setAttribute("d", `M${tailX} ${tailY} Q${controlX} ${controlY} ${headX} ${headY}`);
    path.setAttribute("opacity", Math.min(1, Math.hypot(headX - tailX, headY - tailY) / 6));
  }

  function launch(card, sources) {
    clear();
    const origin = card.getBoundingClientRect();
    const scale = origin.width / card.offsetWidth;
    const mirrored = document.documentElement.dataset.cardSide === "right";
    const bodies = [];
    for (const source of sources) {
      if (source.hidden || (source.tagName !== "IMG" && !source.querySelector("img"))) continue;
      const box = source.getBoundingClientRect();
      const width = box.width / scale;
      const height = box.height / scale;
      let x = (mirrored ? origin.right - box.right : box.left - origin.left) / scale;
      const y = (box.top - origin.top) / scale;
      if (mirrored && source.tagName === "IMG") {
        const pivot = parseFloat(source.style.getPropertyValue("--art-pivot"));
        // The clone applies the same upright-art transform in the mirrored drop field.
        if (Number.isFinite(pivot)) x += width - 2 * pivot;
      }
      if (!width || !height) continue;

      const sprite = document.createElement("div");
      sprite.className = "drop-piece";
      Object.assign(sprite.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
      sprite.append(snapshot(source));
      field.append(sprite);

      // A randomized off-center impulse gives each body translation and torque.
      const mass = width * height;
      const impulseX = mass * randomBetween(-29, 20);
      const impulseY = mass * randomBetween(-37, -6);
      const offsetX = randomBetween(-.44, .44) * width;
      const offsetY = randomBetween(-.44, .44) * height;
      const inertia = mass * (width ** 2 + height ** 2) / 12;
      bodies.push({
        sprite, centerX: x + width / 2, centerY: y + height / 2, radius: Math.hypot(width, height) / 2,
        vx: impulseX / mass, vy: impulseY / mass,
        spin: (offsetX * impulseY - offsetY * impulseX) / inertia
      });
    }
    if (!bodies.length) return;

    const trails = makeTrails(bodies);
    const edge = field.clientHeight;
    const start = performance.now();
    function fall(now) {
      const seconds = Math.max(0, now - start) / 1000;
      let active = false;
      for (const body of bodies) {
        if (!body.sprite.isConnected) continue;
        const dx = body.vx * seconds;
        const dy = body.vy * seconds + gravity * seconds ** 2 / 2;
        const angle = body.spin * seconds;
        const top = body.centerY + dy - body.radius;
        if (top >= edge) {
          body.sprite.remove();
          body.trail.path.remove();
          continue;
        }
        body.sprite.style.transform = `translate(${dx}px, ${dy}px) rotate(${angle}rad)`;
        drawTrail(body, seconds, body.centerX + dx, body.centerY + dy);
        active = true;
      }
      if (!active) trails.remove();
      frame = active ? requestAnimationFrame(fall) : 0;
    }
    frame = requestAnimationFrame(fall);
  }

  window.hudEquipmentDrop = { launch, clear };
})();

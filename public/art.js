/**
 * GLADIATOR STREAM - Character and arena art
 *
 * Everything is drawn in code; there are no image files. Characters are cut-out
 * puppets: each limb is painted once into its own small canvas with cel shading,
 * then moved and rotated every frame. Painting is lazy, so a boss or class that
 * never appears costs nothing.
 *
 * Coordinates: the origin is between the character's feet, y goes up as it gets
 * more negative, and characters face right.
 */
(function initGladiatorArt(root) {
  'use strict';

  const SCALE = 2; // paint at double size so characters stay crisp when enlarged
  const INK = '#1a1020';
  const LIGHT = '#fff0c8';

  // --- COLOR ---
  function toRgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    const n = parseInt(match ? match[1] : '888888', 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  function mix(a, b, amount) {
    const x = toRgb(a);
    const y = toRgb(b);
    return `#${x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, '0')).join('')}`;
  }
  const alpha = (hex, a) => `rgba(${toRgb(hex).join(',')},${a})`;

  // --- PAINT HELPERS (used while baking a part) ---
  /** SVG path for an ellipse. */
  const oval = (x, y, rx, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
  const shifted = (path, x, y) => {
    const moved = new Path2D();
    moved.addPath(path, new DOMMatrix([1, 0, 0, 1, x, y]));
    return moved;
  };

  /** Fill a shape with a lit edge (top left), a shadow edge (bottom right) and an ink line. */
  function cel(g, d, color, { shade = 5, rim = 2, line = 2.5, dark = 0.42, bright = 0.32 } = {}) {
    const path = new Path2D(d);
    g.save();
    g.clip(path);
    g.fillStyle = mix(color, INK, dark);
    g.fill(path);
    const lit = shifted(path, -shade, -shade * 0.7);
    g.fillStyle = mix(color, LIGHT, bright);
    g.fill(lit);
    g.clip(lit);
    g.fillStyle = color;
    g.fill(shifted(path, rim, rim));
    g.restore();
    if (line) {
      g.lineWidth = line;
      g.lineJoin = 'round';
      g.strokeStyle = mix(color, INK, 0.86);
      g.stroke(path);
    }
  }
  function flat(g, d, color) {
    g.fillStyle = color;
    g.fill(new Path2D(d));
  }
  function line(g, d, color, width = 2) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke(new Path2D(d));
  }
  function glow(g, x, y, radius, color, strength = 1) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, alpha(color, 0.85 * strength));
    light.addColorStop(0.35, alpha(color, 0.35 * strength));
    light.addColorStop(1, alpha(color, 0));
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = light;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    g.restore();
  }
  function eye(g, x, y, size = 1) {
    flat(g, oval(x, y, 2.7 * size, 4 * size), INK);
    flat(g, oval(x + 0.9 * size, y - 1.6 * size, 1 * size), '#ffffff');
  }
  function glowEye(g, d, color) {
    flat(g, d, mix(color, '#ffffff', 0.55));
    const box = d.match(/-?[\d.]+/g).map(Number);
    glow(g, box[0], box[1], 17, color, 0.9);
  }
  /** Repeatable pseudo-random numbers, so painted textures never flicker between bakes. */
  function dice(seed) {
    let n = seed;
    return () => (n = (n * 16807) % 2147483647) / 2147483647;
  }

  // --- BAKING ---
  const parts = new Map();
  const MAX_PARTS = 420; // room for 60 fighters in 60 colors; older colors are dropped

  function canvasOf(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);
    return canvas;
  }

  /** Paint one limb into its own canvas. `box` is [left, top, right, bottom] around its joint. */
  function bake(key, box, paint) {
    let part = parts.get(key);
    if (part) return part;
    if (parts.size >= MAX_PARTS) parts.delete(parts.keys().next().value);
    const [x, y, right, bottom] = box;
    const w = right - x;
    const h = bottom - y;
    const image = canvasOf(w * SCALE, h * SCALE);
    const g = image.getContext('2d');
    g.scale(SCALE, SCALE);
    g.translate(-x, -y);
    paint(g);
    // Everything gets a little darker toward the ground, which ties the parts together.
    const fade = g.createLinearGradient(0, y, 0, bottom);
    fade.addColorStop(0.35, alpha(INK, 0));
    fade.addColorStop(1, alpha(INK, 0.24));
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = fade;
    g.fillRect(x, y, w, h);

    const white = canvasOf(w * SCALE, h * SCALE);
    const f = white.getContext('2d');
    f.drawImage(image, 0, 0);
    f.globalCompositeOperation = 'source-in';
    f.fillStyle = '#fff6e4';
    f.fillRect(0, 0, white.width, white.height);

    part = { image, white, x, y, w, h };
    parts.set(key, part);
    return part;
  }

  /** Draw a baked limb at its joint. `flash` (0-1) whitens it when it is hit. */
  function put(ctx, part, x, y, angle = 0, flash = 0, sx = 1, sy = 1) {
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.drawImage(part.image, part.x, part.y, part.w, part.h);
    if (flash > 0.05) {
      ctx.globalAlpha *= Math.min(0.85, flash);
      ctx.drawImage(part.white, part.x, part.y, part.w, part.h);
    }
    ctx.restore();
  }

  // --- MATERIALS ---
  const STEEL = '#aab4c6';
  const IRON = '#5d6274';
  const GOLD = '#e9b44c';
  const LEATHER = '#8a5636';
  const SKIN = '#f0b78c';
  const WOOD = '#8a5a3a';

  // ==========================================================================
  // FIGHTERS (~110px tall). `c` is the viewer's own chat color, worn as cloth.
  // ==========================================================================
  const paintLeg = (cloth, boot) => (g) => {
    cel(g, 'M-6 -4L7 -4L6 15L-5 15Z', cloth, { shade: 3, rim: 1 });
    cel(g, 'M-7 11L7 11L7 18Q15 19 15 26L-8 26Z', boot, { shade: 3, rim: 1.5 });
    line(g, 'M-7 15L7 15', mix(boot, LIGHT, 0.35), 1.5);
  };
  const paintCape = (c) => (g) => {
    cel(g, 'M-8 0L9 0Q8 22 4 41L-4 36L-11 43L-18 36L-29 38Q-14 18 -8 0Z', mix(c, INK, 0.25), { shade: 6 });
    line(g, 'M-3 8Q-6 22 -10 34', mix(c, INK, 0.6), 1.6);
  };
  const paintFist = (g, x, y, color) => cel(g, oval(x, y, 6, 5.5), color, { shade: 2.5, rim: 1, line: 2.2 });

  const FIGHTERS = {
    warrior: {
      cape: { at: [-5, -57], box: [-34, -4, 14, 48], paint: paintCape },
      leg: { box: [-11, -7, 18, 29], paint: () => paintLeg('#4b4a5e', IRON) },
      torso: {
        box: [-28, -44, 28, 16],
        paint: (c) => (g) => {
          cel(g, 'M-16 -8L16 -8L20 9L9 6L1 12L-8 6L-19 9Z', c);
          cel(g, 'M-17 -4Q-24 -26 -13 -35L13 -35Q24 -26 17 -4Q0 2 -17 -4Z', STEEL);
          cel(g, 'M-7 -35L10 -35L9 -2L-5 -2Z', c, { shade: 3, rim: 1.5, line: 2 });
          cel(g, 'M-19 -10L19 -10L19 -3L-19 -3Z', LEATHER, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-4 -12L7 -12L7 -1L-4 -1Z', GOLD, { shade: 2, rim: 1, line: 2 });
        }
      },
      head: {
        at: [1, -58],
        box: [-44, -58, 32, 10],
        paint: (c) => (g) => {
          cel(g, 'M-1 -41Q-8 -57 -25 -53Q-39 -48 -38 -29Q-30 -39 -21 -34Q-10 -31 5 -40Z', mix(c, '#ff5040', 0.35), { shade: 5 });
          cel(g, oval(4, -17, 18), SKIN, { shade: 5 });
          eye(g, 8, -13);
          eye(g, 17, -13);
          line(g, 'M10 -5Q14 -3 18 -6', '#8c4a34', 1.8);
          flat(g, 'M4 -8a4 2.4 0 1 0 .1 0Z', alpha('#e8604c', 0.5));
          cel(g, 'M-19 -10Q-23 -42 4 -43Q27 -42 25 -21L18 -22L0 -21L-2 1Q-15 2 -19 -10Z', STEEL, { shade: 6, rim: 3 });
          cel(g, 'M-20 -21L25 -26L25 -20L-19 -14Z', GOLD, { shade: 2, rim: 1, line: 2 });
        }
      },
      // Shield arm rests in front of the body; sword arm swings.
      off: {
        at: [-13, -39],
        box: [-24, -26, 24, 26],
        paint: (c) => (g) => {
          cel(g, oval(0, 0, 19, 21), STEEL, { shade: 5, rim: 3 });
          cel(g, oval(0, 0, 14, 16), c, { shade: 4, rim: 2, line: 2 });
          line(g, 'M0 -15L0 15M-13 0L13 0', mix(c, LIGHT, 0.45), 3);
          cel(g, oval(0, 0, 5.5), GOLD, { shade: 2, rim: 1, line: 2 });
        }
      },
      arm: {
        at: [16, -49],
        box: [-14, -52, 36, 34],
        paint: () => (g) => {
          cel(g, 'M9 13L9 -34L15 -47L21 -34L21 13Z', '#d6deec', { shade: 5, rim: 2 });
          line(g, 'M15 -32L15 8', '#8d98b2', 2);
          cel(g, 'M2 9L28 9L28 15L2 15Z', GOLD, { shade: 2, rim: 1, line: 2.2 });
          cel(g, 'M12 15L18 15L18 26L12 26Z', LEATHER, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-6 -3L6 -6L18 14L9 22Z', STEEL, { shade: 4 });
          cel(g, oval(0, -1, 8.5, 7.5), STEEL, { shade: 4 });
          paintFist(g, 14, 19, LEATHER);
        }
      }
    },

    archer: {
      cape: { at: [-5, -56], box: [-34, -4, 14, 48], paint: paintCape },
      leg: { box: [-11, -7, 18, 29], paint: () => paintLeg('#5a4a3c', LEATHER) },
      torso: {
        box: [-36, -48, 28, 14],
        paint: (c) => (g) => {
          // Quiver over the back shoulder
          line(g, 'M-20 -30L-29 -45M-16 -31L-23 -47', '#f3ead8', 2.5);
          cel(g, 'M-31 -46L-26 -47L-25 -39L-30 -38ZM-25 -48L-20 -49L-20 -41L-24 -40Z', '#e2574c', { shade: 1, rim: 1, line: 1.8 });
          cel(g, 'M-26 -34L-15 -37L-6 -10L-15 -6Z', LEATHER, { shade: 3 });
          cel(g, 'M-14 -34L12 -34Q19 -18 15 -4L19 10L8 6L0 11L-9 6L-18 10L-14 -4Q-19 -20 -14 -34Z', c);
          cel(g, 'M-14 -31L-6 -34L16 -8L14 -2Z', LEATHER, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-16 -7L16 -7L16 0L-16 0Z', LEATHER, { shade: 2, rim: 1, line: 2 });
        }
      },
      head: {
        at: [1, -57],
        box: [-32, -58, 34, 12],
        paint: (c) => (g) => {
          cel(g, 'M-20 3Q-28 -28 -10 -42Q-8 -48 -22 -55Q8 -56 22 -35Q29 -22 23 -8L14 4Z', c, { shade: 7, rim: 3 });
          cel(g, 'M0 -31Q22 -34 23 -16Q22 0 10 1Q-3 -1 -4 -16Z', SKIN, { shade: 4 });
          flat(g, 'M-1 -30Q22 -34 22 -17L15 -22L10 -17L6 -23L-3 -13Z', '#7a4526');
          eye(g, 9, -12);
          eye(g, 18, -12);
          line(g, 'M12 -4L17 -4.5', '#8c4a34', 1.8);
          line(g, 'M-2 -33Q18 -38 24 -20', mix(c, LIGHT, 0.35), 2.5);
        }
      },
      off: null,
      arm: {
        at: [13, -50],
        box: [-14, -44, 42, 48],
        paint: () => (g) => {
          line(g, 'M16 -37L16 41', '#efe6d2', 1.5);
          cel(g, 'M15 -40Q22 -40 24 -34Q34 -18 27 2Q34 22 24 38Q22 44 15 44Q22 34 22 24Q21 10 21 2Q21 -8 22 -20Q22 -30 15 -40Z', '#b5713f', { shade: 3, rim: 1.5 });
          cel(g, 'M21 -5L29 -5L29 9L21 9Z', LEATHER, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-7 -3L2 -9L22 -1L21 8L4 8Z', LEATHER, { shade: 4 });
          paintFist(g, 24, 2, SKIN);
        }
      }
    },

    mage: {
      cape: null,
      leg: null, // the robe reaches the floor
      torso: {
        box: [-34, -40, 34, 32],
        paint: (c) => (g) => {
          cel(g, 'M-12 -35L12 -35Q20 -8 28 22Q14 30 0 26Q-14 30 -28 22Q-20 -8 -12 -35Z', c, { shade: 8, rim: 3 });
          line(g, 'M-12 -4Q-16 10 -18 24M10 0Q14 12 16 24', mix(c, INK, 0.5), 2);
          cel(g, 'M-28 17Q-14 25 0 21Q14 25 27 17L28 23Q14 31 0 27Q-14 31 -29 23Z', GOLD, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-15 -14L16 -14L17 -7L-16 -7Z', '#4a3a66', { shade: 2, rim: 1, line: 2 });
          cel(g, 'M4 -9L11 -9L12 8L7 12L3 8Z', '#4a3a66', { shade: 2, rim: 1, line: 2 });
        }
      },
      head: {
        at: [1, -58],
        box: [-46, -67, 44, 14],
        paint: (c) => (g) => {
          cel(g, 'M-17 -4Q2 12 21 -4L18 -14L-15 -14Z', '#4a3a66', { shade: 4 });
          cel(g, oval(4, -15, 17, 16), '#2b1f3a', { shade: 4, bright: 0.12 });
          glowEye(g, oval(10, -13, 3.2, 5), '#ffc83a');
          glowEye(g, oval(19, -13, 2.8, 5), '#ffc83a');
          cel(g, 'M-19 -27Q-14 -40 -20 -49Q-27 -57 -41 -50Q-33 -63 -13 -61Q12 -57 24 -28Q2 -20 -19 -27Z', c, { shade: 7, rim: 3 });
          cel(g, 'M-38 -21Q-20 -34 4 -31Q30 -31 40 -23Q26 -14 2 -17Q-22 -13 -38 -21Z', c, { shade: 4, rim: 2 });
          cel(g, 'M-20 -32Q2 -26 22 -34L24 -28Q2 -21 -20 -26Z', GOLD, { shade: 2, rim: 1, line: 2 });
        }
      },
      off: null,
      arm: {
        at: [13, -50],
        box: [-14, -62, 48, 54],
        paint: (c) => (g) => {
          cel(g, 'M17 -28L22 -28L22 50L17 50Z', WOOD, { shade: 2, rim: 1 });
          cel(g, 'M18 -20Q4 -26 9 -42Q12 -31 19 -30ZM21 -20Q36 -26 31 -42Q27 -31 20 -30Z', WOOD, { shade: 2, rim: 1 });
          glow(g, 20, -35, 24, '#6fd8ff', 1);
          cel(g, 'M20 -48L27 -37L20 -25L13 -37Z', '#7fe0ff', { shade: 4, rim: 3, bright: 0.8 });
          cel(g, 'M-7 -4L5 -8L25 4L19 20L6 14Z', c, { shade: 5 });
          paintFist(g, 20, 9, '#2b1f3a');
        }
      }
    },

    rogue: {
      cape: {
        at: [-4, -56],
        box: [-52, -10, 10, 26],
        paint: (c) => (g) => {
          cel(g, 'M4 -6Q-14 -8 -28 0Q-38 4 -48 -2Q-42 10 -46 20Q-32 12 -22 12Q-8 10 4 6Z', mix(c, '#ff4d5e', 0.3), { shade: 5 });
        }
      },
      leg: { box: [-11, -7, 18, 29], paint: () => paintLeg('#38324a', '#4d3b52') },
      torso: {
        box: [-26, -42, 26, 14],
        paint: (c) => (g) => {
          cel(g, 'M-13 -34L12 -34Q18 -18 13 -4L17 9L6 4L-5 9L-16 6L-12 -4Q-18 -20 -13 -34Z', '#3a3350', { shade: 6 });
          cel(g, 'M-13 -33L-4 -34L14 -6L13 0L6 0Z', c, { shade: 3, rim: 1.5, line: 2 });
          cel(g, 'M-14 -7L14 -7L14 -1L-14 -1Z', LEATHER, { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-10 -8L-5 -8L-5 3L-10 3ZM3 -8L8 -8L8 3L3 3Z', '#c9ccd8', { shade: 1, rim: 1, line: 1.8 });
        }
      },
      head: {
        at: [2, -56],
        box: [-30, -52, 34, 14],
        paint: (c) => (g) => {
          cel(g, 'M-19 2Q-27 -26 -10 -41Q6 -50 20 -37Q29 -26 24 -8L16 4Z', '#3a3350', { shade: 7, rim: 3 });
          cel(g, 'M-3 -25Q12 -33 25 -24L24 -12Q10 -8 -3 -12Z', SKIN, { shade: 3 });
          flat(g, 'M5 -21L13 -18L12 -13L6 -14ZM17 -18L24 -21L23 -14L18 -13Z', INK);
          flat(g, oval(9.5, -16, 1.3), '#ffffff');
          flat(g, oval(20.5, -16, 1.3), '#ffffff');
          cel(g, 'M-6 -13Q10 -8 25 -14L22 1Q10 9 -6 3Z', c, { shade: 4 });
          cel(g, 'M-20 0Q2 10 20 1L18 10Q0 16 -18 9Z', mix(c, '#ff4d5e', 0.3), { shade: 3 });
        }
      },
      off: {
        at: [-9, -47],
        box: [-22, -12, 22, 44],
        paint: () => (g) => {
          cel(g, 'M-7 22L-2 22L-1 40L-5 43L-9 38Z', '#d6deec', { shade: 2, rim: 1, line: 2 });
          cel(g, 'M-6 -4L6 -4L2 20L-9 19Z', '#3a3350', { shade: 4 });
          cel(g, 'M-12 20L3 20L3 24L-12 24Z', GOLD, { shade: 1, rim: 1, line: 1.8 });
          paintFist(g, -4, 19, '#4d3b52');
        }
      },
      arm: {
        at: [12, -50],
        box: [-14, -34, 48, 26],
        paint: () => (g) => {
          cel(g, 'M20 0L26 -20Q32 -30 44 -30Q36 -20 32 -2Z', '#d6deec', { shade: 4, rim: 2 });
          cel(g, 'M16 -4L34 0L33 5L15 1Z', GOLD, { shade: 1, rim: 1, line: 1.8 });
          cel(g, 'M-7 -3L4 -8L24 2L20 12L4 9Z', '#3a3350', { shade: 4 });
          paintFist(g, 22, 6, '#4d3b52');
        }
      }
    }
  };

  const ATTACK_TURN = { archer: -0.14, mage: 0.6 };

  /**
   * @param {CanvasRenderingContext2D} ctx already moved to the fighter's feet and flipped to face its way
   * @param {{ role: string, color: string, stride?: number, swing?: number, wave?: number, flash?: number }} pose
   *   stride: -1..1 step, swing: 0..1 attack, wave: radians for cloth and breathing
   */
  function drawFighter(ctx, { role, color, stride = 0, swing = 0, wave = 0, flash = 0 }) {
    const kind = FIGHTERS[role] ? role : 'warrior';
    const cloth = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#d8413a';
    const sway = Math.sin(wave);
    if (stride || swing > 0.01 || flash > 0.05) {
      drawFighterParts(ctx, kind, cloth, stride, swing, sway, flash);
      return;
    }
    // Most of a crowd is standing still, so idle fighters are drawn as one picture
    // instead of seven. That keeps a 60-viewer raid cheap.
    const step = Math.round(sway * 3);
    const key = `${kind}/${cloth}/${step}`;
    const [x, y, right, bottom] = IDLE_BOX;
    let frame = idleFrames.get(key);
    if (!frame) {
      if (idleFrames.size >= MAX_PARTS) idleFrames.delete(idleFrames.keys().next().value);
      frame = canvasOf((right - x) * IDLE_SCALE, (bottom - y) * IDLE_SCALE);
      const g = frame.getContext('2d');
      g.scale(IDLE_SCALE, IDLE_SCALE);
      g.translate(-x, -y);
      drawFighterParts(g, kind, cloth, 0, 0, step / 3, 0);
      idleFrames.set(key, frame);
    }
    ctx.drawImage(frame, x, y, right - x, bottom - y);
  }

  const idleFrames = new Map();
  const IDLE_BOX = [-60, -128, 66, 8];
  const IDLE_SCALE = 1.5;

  /** `sway` is -1..1: breathing and drifting cloth. */
  function drawFighterParts(ctx, role, cloth, stride, swing, sway, flash) {
    const def = FIGHTERS[role];
    const part = (name) => bake(`${role}/${name}/${cloth}`, def[name].box, def[name].paint(cloth));
    const lean = swing * 0.14;
    const breath = sway * 0.9;
    const back = sway * 0.09;

    if (def.cape) put(ctx, part('cape'), def.cape.at[0], def.cape.at[1] - breath, back + Math.abs(stride) * 0.35 + lean, flash);
    if (def.leg) {
      put(ctx, part('leg'), -7, -26, stride * 0.6, flash);
      put(ctx, part('leg'), 7, -26, -stride * 0.6, flash);
    }
    ctx.save();
    ctx.translate(0, -26);
    ctx.rotate(lean + (def.leg ? 0 : stride * 0.06));
    ctx.translate(0, 26);
    put(ctx, part('torso'), 0, -26, 0, flash, 1, 1 + breath * 0.012);
    put(ctx, part('head'), def.head.at[0], def.head.at[1] - breath, stride * 0.05, flash);
    if (def.off) put(ctx, part('off'), def.off.at[0], def.off.at[1] - breath, -stride * 0.25, flash);
    // Archers kick back, mages thrust the staff, everyone else swings.
    const push = role === 'archer' ? -5 : (role === 'mage' ? 8 : 4);
    put(ctx, part('arm'), def.arm.at[0] + swing * push, def.arm.at[1] - breath, 0.12 + stride * 0.12 + swing * (ATTACK_TURN[role] ?? 1.35), flash);
    ctx.restore();
  }

  // ==========================================================================
  // BOSSES (~280px tall)
  // Each has: rear (behind everything), backArm, leg, body, head, arm (with weapon).
  // ==========================================================================
  const BIG = { shade: 11, rim: 4, line: 3.5 };
  const MID = { shade: 7, rim: 3, line: 3 };
  const SMALL = { shade: 3, rim: 2, line: 2.5 };
  const rivets = (g, points, color) => points.forEach(([x, y]) => cel(g, oval(x, y, 3.6), color, { shade: 1.5, rim: 1, line: 1.8 }));

  const BOSSES = {
    brutus: {
      legs: [[-34, -70], [36, -70]],
      leg: {
        box: [-34, -16, 50, 76],
        paint: (g) => {
          cel(g, 'M-26 -12L26 -12L22 42L-20 42Z', '#5b3a34', MID);
          cel(g, 'M-23 32L23 32L25 52Q44 54 44 70L-26 70Z', '#4a3b40', MID);
          cel(g, 'M-24 38L24 38L24 47L-24 47Z', IRON, SMALL);
          cel(g, 'M24 58Q44 56 44 70L22 70Z', IRON, SMALL);
        }
      },
      backArm: {
        at: [-62, -166],
        box: [-62, -26, 34, 112],
        paint: (g) => {
          cel(g, 'M-20 -12Q-52 12 -46 62L-12 70Q0 34 24 8Z', '#c07a58', BIG);
          cel(g, 'M-49 44L-9 52L-12 74L-48 66Z', IRON, MID);
          cel(g, oval(-29, 84, 23, 21), '#c07a58', MID);
          line(g, 'M-38 88L-38 98M-29 90L-29 101M-20 89L-20 99', '#6e3b30', 3);
        }
      },
      body: {
        at: [0, -70],
        box: [-116, -156, 100, 56],
        paint: (g) => {
          cel(g, 'M-58 12Q-90 -40 -74 -92Q-54 -138 2 -140Q58 -138 78 -94Q94 -40 62 12Q0 30 -58 12Z', '#cf8a64', BIG);
          line(g, 'M-34 -104Q-6 -88 22 -102Q48 -90 66 -102M20 -102L18 -84', '#8e4c3a', 4);
          line(g, 'M48 -122L64 -104M54 -126L70 -108', '#f0b48e', 3);
          cel(g, 'M-42 -84L54 -86Q66 -30 70 36L44 28L26 48L4 32L-20 50L-40 30L-62 36Q-56 -30 -42 -84Z', '#a8503a', BIG);
          cel(g, 'M-42 -84L-62 -122L-48 -130L-24 -84ZM40 -85L56 -128L68 -118L56 -84Z', '#7a3a30', SMALL);
          flat(g, 'M20 -62q12 -10 20 2q12 4 4 14q2 14 -8 12q-4 14 -10 4q-14 0 -10 -12q-8 -12 4 -20ZM-20 6q8 -6 12 2q6 6 -2 10q-4 14 -8 2q-10 -4 -2 -14Z', '#6d1a22');
          flat(g, oval(52, -36, 4) + oval(-4, -34, 3.5) + oval(44, 6, 5), '#6d1a22');
          cel(g, 'M-68 -8L70 -12L72 8L-66 14Z', '#4a2d2a', SMALL);
          cel(g, 'M-12 -18Q6 -30 26 -20L26 4Q18 8 17 18L-2 18Q-3 9 -12 6Z', '#efe3c4', SMALL);
          flat(g, oval(0, -6, 5, 6) + oval(16, -7, 5, 6) + 'M6 4L10 4L8 -2Z', INK);
          // Spiked pauldron
          cel(g, 'M-92 -112L-114 -134L-80 -130ZM-74 -128L-78 -156L-56 -134ZM-96 -90L-116 -98L-100 -108Z', '#d9dde8', SMALL);
          cel(g, 'M-100 -80Q-106 -132 -62 -136Q-26 -134 -26 -98Q-60 -70 -100 -80Z', IRON, BIG);
          rivets(g, [[-86, -92], [-64, -92], [-44, -100]], GOLD);
        }
      },
      head: {
        at: [16, -198],
        box: [-54, -82, 64, 34],
        paint: (g) => {
          cel(g, 'M-34 24L-30 -10L38 -6L40 26Q4 34 -34 24Z', '#c07a58', MID);
          cel(g, 'M-36 6Q-50 -50 -10 -70Q36 -76 46 -30L52 -8L38 20Q14 28 -14 22Z', '#7d8398', BIG);
          cel(g, 'M-16 -74Q4 -84 18 -74L22 22L8 25L-4 -66Z', '#a7aec2', SMALL);
          flat(g, 'M-2 -40L50 -40L51 -24L0 -22Z', INK);
          glowEye(g, 'M18 -31L32 -37L32 -26L20 -26Z', '#ff7a2e');
          glowEye(g, 'M41 -31L48 -36L48 -27L42 -26Z', '#ff7a2e');
          line(g, 'M10 -10L11 16M20 -11L21 15M30 -12L31 13M40 -12L40 8', INK, 4);
          rivets(g, [[-26, -20], [-24, 4], [-20, -44]], GOLD);
        }
      },
      arm: {
        at: [60, -166],
        box: [-40, -128, 134, 104],
        paint: (g) => {
          cel(g, 'M38 96L40 4L56 4L54 96Z', '#6b4030', MID);
          cel(g, 'M24 20L28 -96Q66 -120 110 -108L120 -58L100 -46L114 -30L122 12Q72 38 24 20Z', '#aeb7ca', BIG);
          flat(g, 'M92 -112L110 -108L120 -58L106 -50ZM103 -42L114 -30L122 12Q112 20 102 22Z', '#eef3fb');
          line(g, 'M36 -84L36 8', '#6f7891', 3);
          flat(g, oval(54, -80, 9), INK);
          flat(g, 'M100 -8q-14 4 -10 18q-8 10 6 14q16 0 24 -10l-4 -18Z', '#8c1f2a');
          cel(g, 'M-24 -16Q18 -34 34 4L58 46L30 70L-8 32Z', '#cf8a64', BIG);
          cel(g, 'M22 32L48 18L62 46L34 66Z', IRON, MID);
          cel(g, oval(47, 66, 22, 20), '#cf8a64', MID);
          line(g, 'M42 58L58 56M42 67L60 66M43 76L57 76', '#8e4c3a', 3);
        }
      }
    },

    corvus: {
      legs: null,
      rear: {
        at: [0, -190],
        box: [-120, -10, 90, 196],
        paint: (g) => {
          cel(g, 'M-24 0L30 0Q56 80 74 176L46 164L24 186L-4 168L-34 190L-58 166L-92 178L-88 146L-114 138Q-60 70 -24 0Z', '#2a2444', BIG);
        }
      },
      backArm: {
        at: [-36, -158],
        box: [-70, -14, 30, 132],
        paint: (g) => {
          cel(g, 'M-14 -8L20 -4Q8 40 -8 62L-50 52Q-28 26 -14 -8Z', '#4a4272', BIG);
          cel(g, oval(-32, 60, 11), '#1f1a30', SMALL);
          line(g, 'M-32 66L-32 78', GOLD, 3);
          glow(g, -32, 98, 34, '#8dff6a', 0.9);
          cel(g, 'M-46 80L-18 80L-14 112L-50 112Z', '#b8ff8a', { ...SMALL, bright: 0.8 });
          line(g, 'M-46 80L-18 80M-50 112L-14 112M-38 80L-40 112M-26 80L-24 112', '#8a6426', 4);
          cel(g, 'M-42 80L-32 68L-22 80Z', GOLD, SMALL);
        }
      },
      body: {
        at: [0, 0],
        box: [-100, -214, 100, 14],
        paint: (g) => {
          cel(g, 'M-26 -190Q-62 -110 -80 -8L-58 4L-42 -8L-22 6L0 -6L24 6L44 -6L62 4L78 -8Q60 -110 30 -190Z', '#4a4272', BIG);
          cel(g, 'M-4 -176L-20 0L0 -6L24 4L20 -176Z', '#2f2950', MID);
          for (let i = 0; i < 6; i++) cel(g, oval(6, -118 + i * 18, 3.8), GOLD, { shade: 1.5, rim: 1, line: 1.8 });
          line(g, 'M-40 -110Q-50 -60 -56 -14M44 -110Q52 -60 54 -14', '#2f2950', 4);
          cel(g, 'M-46 -104L48 -108L52 -92L-50 -86Z', LEATHER, SMALL);
          cel(g, 'M22 -96L38 -98L40 -72Q31 -64 22 -72Z', '#8dff6a', { ...SMALL, bright: 0.8 });
          // Feather mantle, three overlapping rows
          for (let row = 0; row < 3; row++) {
            const y = -138 - row * 20;
            const reach = 66 - row * 15;
            for (let i = 0; i <= 8 - row; i++) {
              const x = -reach + (i * reach * 2) / (8 - row);
              const tip = 30 - Math.abs(x) * 0.06;
              cel(g, `M${x - 11} ${y - 14}Q${x - 12} ${y + 8} ${x + x * 0.09} ${y + tip}Q${x + 12} ${y + 8} ${x + 11} ${y - 14}Z`, ['#241f3a', '#322b52', '#453c6e'][row], { shade: 4, rim: 2, line: 2.5 });
            }
          }
        }
      },
      head: {
        at: [4, -196],
        box: [-66, -104, 108, 26],
        paint: (g) => {
          cel(g, 'M-34 16Q-42 -40 4 -50Q38 -46 36 -4L22 20Z', '#241f3a', MID);
          cel(g, 'M-6 -42Q22 -52 40 -34Q84 -28 104 12Q62 -4 36 6Q10 14 -8 0Z', '#f1e4c2', { ...MID, shade: 9 });
          line(g, 'M44 -10Q72 -12 98 8M52 -26L50 -18M62 -23L60 -15', '#9b8260', 2.5);
          cel(g, oval(20, -22, 14), GOLD, SMALL);
          flat(g, oval(20, -22, 9), '#3a0f1c');
          glowEye(g, oval(21, -23, 5), '#ff4b4b');
          cel(g, 'M-28 -46L-20 -92Q6 -102 34 -92L42 -48Z', '#2f2950', MID);
          cel(g, 'M-29 -60Q6 -50 40 -62L42 -48Q6 -36 -30 -46Z', '#a8323c', SMALL);
          cel(g, 'M-62 -44Q-30 -58 6 -54Q46 -56 70 -46Q44 -34 4 -38Q-34 -34 -62 -44Z', '#2f2950', MID);
        }
      },
      arm: {
        at: [38, -156],
        box: [-24, -128, 130, 150],
        paint: (g) => {
          cel(g, 'M44 146L46 -84L54 -84L52 146Z', '#7a5240', SMALL);
          line(g, 'M50 -82Q48 -116 74 -116Q94 -114 92 -98', '#5a3a30', 10);
          line(g, 'M50 -82Q48 -116 74 -116Q94 -114 92 -98', '#a87450', 5);
          cel(g, 'M62 -30Q70 -46 70 -66Q72 -94 92 -94Q112 -94 114 -66Q114 -46 122 -30Q92 -16 62 -30Z', GOLD, BIG);
          cel(g, 'M62 -34Q92 -20 122 -34L124 -24Q92 -8 60 -24Z', '#c98a2c', SMALL);
          cel(g, oval(92, -12, 8), '#8a6426', SMALL);
          line(g, 'M78 -70Q76 -54 72 -44', '#fff2c4', 4);
          cel(g, 'M-18 -10Q14 -26 30 -2L62 26L50 58Q10 52 -10 30Z', '#4a4272', BIG);
          cel(g, oval(50, 34, 13, 12), '#1f1a30', SMALL);
        }
      }
    },

    oakhide: {
      legs: [[-38, -62], [38, -62]],
      leg: {
        box: [-44, -18, 48, 70],
        paint: (g) => {
          cel(g, 'M-28 -14L28 -16L22 30L42 60L18 54L6 62L-8 54L-38 62L-22 30Z', '#7a5538', BIG);
          line(g, 'M-10 -4L-8 34M10 -6L8 38', '#4a3024', 3.5);
        }
      },
      backArm: {
        at: [-68, -160],
        box: [-66, -24, 32, 134],
        paint: (g) => {
          cel(g, 'M-20 -14Q-52 20 -50 70L-58 126L-42 100L-36 130L-24 100L-10 122L-14 72Q0 34 24 8Z', '#7a5538', BIG);
          line(g, 'M-28 16Q-36 44 -34 84', '#4a3024', 3.5);
          cel(g, 'M-50 30Q-28 22 -10 40L-14 56Q-34 42 -50 48Z', '#6fa03e', SMALL);
        }
      },
      body: {
        at: [0, -62],
        box: [-108, -178, 108, 40],
        paint: (g) => {
          cel(g, 'M-60 16Q-94 -40 -82 -104Q-66 -156 -8 -158Q62 -160 86 -104Q98 -40 60 16Q0 34 -60 16Z', '#8a6240', BIG);
          line(g, 'M-58 -70Q-64 -30 -44 8M-36 -84Q-44 -40 -26 14M52 -86Q62 -40 42 10M66 -70Q72 -36 58 -4M-6 -8L-2 22M18 -4L18 24', '#55382a', 4);
          cel(g, 'M-20 -78Q6 -108 36 -78Q44 -36 14 -20Q-24 -32 -20 -78Z', '#3a2420', { ...MID, bright: 0.1 });
          glow(g, 9, -58, 46, '#a6ff4a', 1);
          cel(g, 'M9 -80Q22 -66 20 -52Q16 -40 8 -36Q-4 -44 -4 -56Q-2 -70 9 -80Z', '#c8ff70', { ...SMALL, bright: 0.8 });
          cel(g, 'M-90 -92Q-92 -166 -10 -170Q76 -172 96 -98L80 -84L70 -106L52 -84L34 -108L10 -88L-12 -112L-34 -86L-52 -108L-70 -80Z', '#6fa03e', BIG);
          flat(g, oval(-56, -136, 5) + oval(-30, -150, 4) + oval(40, -146, 5) + oval(66, -122, 4) + oval(6, -154, 4), '#b4d95e');
          cel(g, 'M-76 -136L-68 -136L-67 -120L-78 -120Z', '#f3e6cc', SMALL);
          cel(g, 'M-92 -134Q-88 -158 -70 -158Q-52 -156 -52 -134Q-72 -126 -92 -134Z', '#dd4b3e', MID);
          flat(g, oval(-80, -143, 3.6) + oval(-66, -149, 3.2) + oval(-62, -139, 2.6), '#fff0d8');
        }
      },
      head: {
        at: [26, -192],
        box: [-78, -100, 92, 36],
        paint: (g) => {
          // Antlers first so the face overlaps them
          const antler = 'M-14 -36L-26 -58L-54 -66M-26 -58L-28 -88M-40 -62L-58 -84M24 -38L38 -62L68 -66M38 -62L36 -92M52 -64L72 -86';
          line(g, antler, '#3f271f', 14);
          line(g, antler, '#b08a5c', 8);
          [[-58, -68], [-28, -90], [-60, -86], [70, -66], [36, -93], [74, -88]].forEach(([x, y]) => {
            cel(g, `M${x - 11} ${y + 3}Q${x - 6} ${y - 11} ${x + 9} ${y - 7}Q${x + 7} ${y + 9} ${x - 11} ${y + 3}Z`, '#8cc04a', { shade: 3, rim: 2, line: 2.2 });
          });
          cel(g, 'M-36 6Q-46 -42 6 -54Q58 -52 56 -8L46 28L32 14L22 32L8 16L-6 30L-14 12Z', '#9a7048', BIG);
          line(g, 'M-22 -28Q-24 -10 -16 4M2 -48L4 -36', '#55382a', 3.5);
          flat(g, 'M4 -22L26 -14L22 -4L6 -8ZM54 -22L36 -14L38 -4L50 -8Z', '#2a1a18');
          glowEye(g, 'M12 -14L22 -12L20 -7L12 -9Z', '#b6ff4a');
          glowEye(g, 'M48 -14L40 -12L41 -7L47 -9Z', '#b6ff4a');
          flat(g, 'M10 8L20 4L28 9L38 4L46 9L42 16L32 11L24 18L16 13Z', '#2a1a18');
        }
      },
      arm: {
        at: [66, -160],
        box: [-34, -116, 122, 104],
        paint: (g) => {
          cel(g, 'M60 -104L74 -114L80 -96ZM96 -80L118 -84L104 -62ZM102 -46L120 -40L98 -28ZM16 -74L2 -86L24 -92Z', '#efe3c4', SMALL);
          cel(g, 'M36 94L32 10Q10 -40 22 -80Q58 -112 94 -84Q112 -40 70 8L58 94Z', '#6b4631', BIG);
          line(g, 'M42 -80Q34 -40 48 6M70 -84Q80 -44 58 4', '#432b22', 4);
          cel(g, 'M16 -44Q56 -30 102 -46L98 -30Q58 -14 20 -28Z', IRON, SMALL);
          rivets(g, [[36, -30], [60, -28], [82, -33]], '#c9ccd8');
          cel(g, 'M20 -74Q50 -108 90 -84Q74 -86 66 -74Q52 -84 44 -70Q32 -80 20 -74Z', '#6fa03e', SMALL);
          cel(g, 'M-22 -14Q22 -30 34 6L56 46L28 70L-8 32Z', '#8a6240', BIG);
          line(g, 'M2 -2Q18 20 30 50', '#55382a', 3.5);
          cel(g, 'M24 56Q28 42 48 44Q70 46 70 62Q66 84 44 84Q24 80 24 56Z', '#8a6240', MID);
          line(g, 'M34 60L66 58M34 70L64 70', '#55382a', 3.5);
        }
      }
    },

    veylen: {
      legs: [[-22, -88], [26, -88]],
      leg: {
        box: [-28, -16, 44, 92],
        paint: (g) => {
          cel(g, 'M-18 -12L20 -12L16 34L-14 34Z', '#6a7288', MID);
          cel(g, 'M-15 40L17 40L18 70Q36 74 38 88L-18 88Z', '#8a94ac', MID);
          cel(g, 'M-19 26Q0 14 21 26L17 48Q0 56 -15 48Z', '#b4bdd2', SMALL);
          line(g, 'M2 54L2 78', '#545c74', 3);
        }
      },
      rear: {
        at: [-4, -190],
        box: [-116, -6, 50, 194],
        paint: (g) => {
          cel(g, 'M-34 2L40 2Q40 90 28 160L10 144L-6 178L-28 150L-46 188L-62 152L-92 172L-86 132L-110 128Q-60 70 -34 2Z', '#a02c44', BIG);
          line(g, 'M-20 20Q-32 90 -44 150M4 20Q0 90 -6 150', '#5e1830', 5);
        }
      },
      backArm: {
        at: [-44, -176],
        box: [-54, -24, 34, 104],
        paint: (g) => {
          cel(g, 'M-16 10L14 8L4 50L-24 48Z', '#6a7288', MID);
          cel(g, 'M-27 40L7 44L0 80L-28 76Z', '#8a94ac', MID);
          cel(g, oval(-15, 84, 14, 13), '#545c74', SMALL);
          cel(g, 'M-40 14Q-46 -20 -8 -22Q24 -18 24 10Q-8 26 -40 14Z', '#9aa4bc', BIG);
        }
      },
      body: {
        at: [0, -88],
        box: [-66, -122, 66, 34],
        paint: (g) => {
          cel(g, 'M-34 -8L38 -8L48 26L26 16L4 28L-20 16L-42 26Z', '#6a7288', MID);
          cel(g, 'M-34 0Q-40 -30 -54 -74Q-52 -112 2 -114Q56 -112 56 -74Q44 -30 38 0Q2 12 -34 0Z', '#9aa4bc', BIG);
          line(g, 'M4 -110L6 -4M-46 -62Q4 -36 50 -64M-38 -26Q4 -8 42 -28', '#5d667f', 3.5);
          // The wound that keeps him walking
          glow(g, 24, -70, 40, '#5ad1ff', 1);
          line(g, 'M10 -96L24 -80L16 -68L34 -56L26 -40', '#12304a', 9);
          line(g, 'M10 -96L24 -80L16 -68L34 -56L26 -40', '#a6ecff', 4);
          cel(g, 'M-38 -8L42 -10L42 4L-38 6Z', '#5a3a34', SMALL);
          cel(g, 'M-6 -14L14 -14L16 8L4 14L-8 8Z', GOLD, SMALL);
        }
      },
      head: {
        at: [6, -200],
        box: [-62, -84, 62, 26],
        paint: (g) => {
          cel(g, 'M-26 -38Q-54 -46 -56 -80Q-38 -62 -14 -60Z', '#efe3c4', MID);
          cel(g, 'M22 -56L44 -62L40 -50L48 -44L30 -40Z', '#efe3c4', SMALL);
          cel(g, 'M-30 6Q-42 -46 0 -62Q42 -62 48 -24L46 -4L30 20L-4 22Z', '#b4bdd2', BIG);
          cel(g, 'M-6 -64Q8 -70 18 -62L20 -34L6 -34Z', GOLD, SMALL);
          flat(g, 'M-2 -32L48 -28L47 -14L22 -16L20 18L12 18L12 -17L-2 -18Z', INK);
          glowEye(g, 'M18 -23L30 -26L30 -18L18 -18Z', '#5ad1ff');
          glowEye(g, 'M38 -23L46 -25L45 -18L38 -18Z', '#5ad1ff');
          line(g, 'M28 -2L28 12M36 -4L35 6', INK, 3.5);
          line(g, 'M-24 -34L-12 -22L-20 -10', '#5d667f', 3);
        }
      },
      arm: {
        at: [48, -174],
        box: [-34, -138, 110, 104],
        paint: (g) => {
          glow(g, 46, -70, 60, '#5ad1ff', 0.55);
          cel(g, 'M28 24L26 -96L38 -110L44 -98L54 -128L62 -104L66 -112L68 24Z', '#c5cee2', BIG);
          line(g, 'M46 -90L46 14', '#7d88a4', 5);
          line(g, 'M36 -84L44 -62L36 -48L52 -30M58 -80L52 -66', '#12304a', 7);
          line(g, 'M36 -84L44 -62L36 -48L52 -30M58 -80L52 -66', '#a6ecff', 3);
          cel(g, 'M8 20L86 20L90 34L4 34Z', GOLD, MID);
          cel(g, 'M41 34L53 34L53 84L41 84Z', '#5a3a34', SMALL);
          cel(g, oval(47, 90, 9), GOLD, SMALL);
          cel(g, 'M-10 8L16 2L40 40L22 58L2 38Z', '#6a7288', MID);
          cel(g, 'M10 30L34 18L52 44L34 62Z', '#8a94ac', MID);
          cel(g, oval(46, 54, 15, 14), '#545c74', SMALL);
          cel(g, 'M-30 12Q-32 -24 4 -26Q34 -22 34 8Q0 28 -30 12Z', '#b4bdd2', BIG);
          cel(g, 'M-24 14Q2 26 32 10L34 20Q2 36 -24 24Z', GOLD, SMALL);
        }
      }
    },

    maren: {
      legs: [[-32, -62], [34, -62]],
      leg: {
        box: [-34, -14, 50, 68],
        paint: (g) => {
          cel(g, 'M-24 -12L24 -12L22 30L-20 30Z', '#5a4650', MID);
          cel(g, 'M-24 20L25 20L27 42Q44 46 44 62L-28 62Z', '#c4823a', BIG);
          rivets(g, [[-14, 32], [0, 33], [14, 32]], '#ffe0a0');
        }
      },
      rear: {
        at: [0, -178],
        box: [-98, -92, 40, 40],
        paint: (g) => {
          cel(g, 'M-76 30L-80 -56L-46 -56L-42 30ZM-34 20L-36 -72L-6 -72L-4 20Z', '#5d5662', BIG);
          cel(g, 'M-86 -56L-40 -56L-40 -68L-86 -68ZM-42 -72L0 -72L0 -84L-42 -84Z', '#c4823a', SMALL);
          glow(g, -63, -70, 26, '#ff7a2e', 0.9);
          glow(g, -21, -86, 26, '#ff7a2e', 0.9);
        }
      },
      backArm: {
        at: [-66, -154],
        box: [-66, -26, 34, 112],
        paint: (g) => {
          cel(g, 'M-14 -8Q-42 18 -38 48L-6 54Q4 26 22 8Z', '#e0a184', BIG);
          cel(g, 'M-50 34L-2 42L-4 76L-48 72Z', '#c4823a', BIG);
          cel(g, oval(-26, 84, 24, 20), '#7a4a34', MID);
          rivets(g, [[-38, 48], [-24, 51], [-11, 52]], '#ffe0a0');
        }
      },
      body: {
        at: [0, -62],
        box: [-100, -146, 104, 38],
        paint: (g) => {
          cel(g, 'M-62 14Q-88 -30 -80 -88Q-62 -138 2 -140Q66 -138 84 -88Q92 -30 66 14Q0 32 -62 14Z', '#d9943f', BIG);
          cel(g, 'M-78 -96Q0 -70 82 -98L84 -84Q0 -56 -80 -82Z', '#8f5a34', SMALL);
          rivets(g, [[-62, -82], [-36, -74], [44, -75], [68, -84], [-60, 0], [60, 0]], '#ffe0a0');
          // Furnace belly
          cel(g, oval(8, -34, 44), '#5d5662', BIG);
          flat(g, oval(8, -34, 33), '#4a0f12');
          glow(g, 8, -24, 60, '#ff6a1e', 1);
          flat(g, 'M-20 -14Q-22 -36 -10 -44Q-8 -34 0 -34Q-4 -54 10 -64Q10 -50 20 -42Q24 -48 24 -54Q38 -38 36 -16Q24 -2 8 -2Q-10 -2 -20 -14Z', '#ff8a2a');
          flat(g, 'M-8 -10Q-8 -24 2 -30Q4 -22 8 -22Q8 -36 16 -40Q28 -24 24 -10Q16 -3 8 -3Q-2 -3 -8 -10Z', '#ffe07a');
          line(g, 'M-10 -64L-10 -4M8 -68L8 0M26 -64L26 -4', '#2f2a36', 7);
          line(g, 'M-11 -64L-11 -4M7 -68L7 0M25 -64L25 -4', '#8b8494', 2.5);
        }
      },
      head: {
        at: [12, -194],
        box: [-72, -76, 56, 34],
        paint: (g) => {
          // Braid and bun
          cel(g, 'M-26 -10Q-56 -8 -62 14Q-70 24 -60 30Q-44 26 -40 12Q-30 8 -18 10Z', '#d0402c', MID);
          line(g, 'M-44 -2L-36 8M-56 8L-46 18', '#7a1c20', 3.5);
          cel(g, oval(-26, -52, 18, 16), '#d0402c', MID);
          cel(g, 'M-32 10Q-40 -50 6 -56Q46 -52 44 -10L32 22L-14 24Z', '#d0402c', MID);
          cel(g, 'M-14 20Q-22 -38 14 -46Q50 -44 50 -12L44 18Q18 30 -14 20Z', '#6a6474', BIG);
          cel(g, 'M0 -30L50 -30L50 -8L2 -6Z', '#2f2a36', SMALL);
          flat(g, 'M6 -25L46 -25L46 -13L7 -11Z', '#ffb03a');
          glow(g, 28, -18, 32, '#ff8a2a', 0.9);
          line(g, 'M14 6L14 16M24 7L24 18M34 6L34 16', INK, 4);
          rivets(g, [[-6, -2], [-8, -26]], '#ffe0a0');
        }
      },
      arm: {
        at: [66, -154],
        box: [-36, -144, 158, 104],
        paint: (g) => {
          cel(g, 'M42 96L44 -60L58 -60L56 96Z', '#7a4a34', MID);
          glow(g, 104, -90, 50, '#ff6a1e', 0.9);
          cel(g, 'M4 -122L88 -122L92 -58L0 -58Z', '#5d5662', BIG);
          cel(g, 'M84 -128L110 -124L114 -56L88 -52Z', '#ff8a2a', { ...MID, bright: 0.8 });
          flat(g, 'M96 -116L106 -114L108 -70L98 -66Z', '#ffe59a');
          cel(g, 'M-12 -116L10 -124L10 -56L-14 -64Z', '#8b8494', MID);
          line(g, 'M24 -110L24 -70M40 -112L40 -68', '#3a3542', 5);
          line(g, 'M84 -104L70 -96L74 -84L62 -76', '#ff8a2a', 3.5);
          cel(g, 'M-20 -14Q20 -28 32 6L50 38L24 58L-6 28Z', '#e0a184', BIG);
          cel(g, 'M14 34L48 14L68 48L36 72Z', '#c4823a', BIG);
          cel(g, oval(50, 66, 23, 20), '#7a4a34', MID);
          line(g, 'M44 60L64 58M44 70L64 70', '#4a2a22', 3.5);
        }
      }
    },

    voss: {
      legs: [[-20, -84], [26, -84]],
      leg: {
        box: [-26, -14, 44, 88],
        paint: (g) => {
          cel(g, 'M-17 -12L18 -12L13 38L11 74L-11 74L-12 36Z', '#3b3350', MID);
          line(g, 'M-12 42L12 34M-12 54L12 46M-11 66L11 58', '#efe3c4', 6);
          cel(g, 'M-14 70L13 70Q34 74 36 84L-16 84Z', GOLD, SMALL);
        }
      },
      rear: {
        at: [6, -206],
        box: [-100, -84, 100, 84],
        paint: (g) => {
          glow(g, 0, 0, 82, '#ffc040', 0.55);
          for (let i = 0; i < 16; i++) {
            g.save();
            g.rotate((i * Math.PI) / 8);
            cel(g, i % 2 ? 'M-6 -56L0 -72L6 -56Z' : 'M-8 -56L0 -82L8 -56Z', '#ffd25e', SMALL);
            g.restore();
          }
          cel(g, `${oval(0, 0, 60)}${oval(0, 0, 44)}`, GOLD, { ...MID, line: 0 });
          line(g, oval(0, 0, 60), '#6a4418', 3);
          line(g, oval(0, 0, 44), '#6a4418', 3);
        }
      },
      backArm: {
        at: [-44, -164],
        box: [-52, -20, 32, 106],
        paint: (g) => {
          cel(g, 'M-14 -10Q-36 16 -32 52L-26 84L-6 84L-4 52Q2 26 18 6Z', '#3b3350', BIG);
          cel(g, 'M-34 48L-2 50L-4 70L-31 69Z', GOLD, SMALL);
          cel(g, 'M-30 2Q-10 -6 10 6L4 18Q-14 10 -34 18Z', GOLD, SMALL);
          cel(g, oval(-16, 88, 13, 14), '#3b3350', SMALL);
        }
      },
      body: {
        at: [0, -84],
        box: [-66, -116, 68, 62],
        paint: (g) => {
          cel(g, 'M-32 4Q-34 -30 -52 -72Q-48 -106 4 -108Q54 -106 56 -72Q40 -30 36 4Z', '#3b3350', BIG);
          line(g, 'M4 -68L4 -14M-20 -44Q4 -36 28 -46M-18 -26Q4 -18 26 -28', '#231c34', 3.5);
          // Linen kilt
          cel(g, 'M-34 -6L38 -8Q50 26 56 50L36 44L16 54L-6 46L-28 54L-48 46Q-40 20 -34 -6Z', '#f1e6cc', BIG);
          line(g, 'M-20 6Q-26 28 -30 46M26 6Q32 26 36 40', '#b9a57c', 3.5);
          cel(g, 'M-8 -6L16 -7L20 44L6 58L-10 45Z', '#2f8f9a', MID);
          line(g, 'M-6 10L16 9M-7 22L17 21M-8 34L18 33', GOLD, 4);
          cel(g, 'M-36 -12L40 -14L41 2L-37 4Z', GOLD, SMALL);
          cel(g, oval(4, -4, 11), '#d8413a', SMALL);
          // Collar
          cel(g, 'M-46 -96Q4 -124 52 -96Q46 -60 4 -56Q-40 -60 -46 -96Z', GOLD, MID);
          cel(g, 'M-34 -96Q4 -114 40 -96Q36 -74 4 -70Q-28 -74 -34 -96Z', '#2f8f9a', SMALL);
          line(g, 'M-26 -92Q4 -78 34 -92', '#d8413a', 5);
        }
      },
      head: {
        at: [6, -190],
        box: [-52, -112, 94, 44],
        paint: (g) => {
          cel(g, 'M-20 -44L-26 -102L6 -54ZM8 -52L16 -108L32 -48Z', '#3b3350', MID);
          flat(g, 'M-16 -52L-21 -86L-3 -56ZM15 -56L18 -90L26 -54Z', '#d98a78');
          // Striped headdress
          cel(g, 'M-24 -50Q10 -64 34 -46L20 -20L14 36L-8 40L-42 34Q-44 -20 -24 -50Z', '#2f8f9a', BIG);
          line(g, 'M-32 -32Q-10 -38 12 -26M-37 -14Q-14 -20 10 -8M-39 4Q-16 -2 10 10M-40 22Q-16 16 8 26', GOLD, 6);
          cel(g, 'M-6 -44Q20 -58 40 -38L82 -18Q90 -10 82 -2L44 10Q22 22 0 8Q-12 -18 -6 -44Z', '#4a4066', BIG);
          flat(g, oval(83, -13, 5.5, 4.5), INK);
          line(g, 'M46 0L78 -4', INK, 3);
          flat(g, 'M12 -30L36 -26L46 -30L34 -18L16 -18Z', GOLD);
          glowEye(g, 'M22 -25L34 -25L30 -19L22 -20Z', '#ffd040');
          cel(g, 'M-10 -46Q14 -62 38 -42L34 -34Q12 -50 -8 -36Z', GOLD, SMALL);
        }
      },
      arm: {
        at: [48, -164],
        box: [-28, -128, 124, 152],
        paint: (g) => {
          cel(g, 'M40 148L42 -112L50 -112L48 148Z', '#6b3f34', SMALL);
          cel(g, 'M46 -110Q104 -118 118 -62Q124 -24 96 0Q100 -36 82 -54Q68 -66 46 -62Z', '#dbe2f0', BIG);
          line(g, 'M56 -100Q98 -102 108 -60Q112 -36 102 -18', '#ffffff', 4);
          cel(g, 'M36 -118L56 -118L58 -54L34 -54Z', GOLD, MID);
          cel(g, 'M46 -118L38 -128L54 -128Z', GOLD, SMALL);
          line(g, 'M46 -46Q36 -34 40 -20M50 -46Q58 -36 54 -22', '#d8413a', 5);
          cel(g, 'M-18 -12Q18 -26 28 2L52 26L38 50L-4 26Z', '#3b3350', BIG);
          cel(g, 'M-14 6Q6 -14 28 0L30 14Q8 2 -6 22Z', GOLD, SMALL);
          cel(g, 'M24 16L40 8L54 26L40 44Z', GOLD, SMALL);
          cel(g, oval(47, 38, 14, 13), '#3b3350', SMALL);
        }
      }
    }
  };

  /**
   * @param {{ id: string, stride?: number, weapon?: number, wave?: number, drop?: number, flash?: number }} pose
   *   weapon: arm angle in radians, drop: how far the boss sags when staggered
   */
  function drawBoss(ctx, { id, stride = 0, weapon = 0, wave = 0, drop = 0, flash = 0 }) {
    const def = BOSSES[id] || BOSSES.brutus;
    const part = (name) => bake(`${id}/${name}`, def[name].box, def[name].paint);
    const breath = Math.sin(wave) * 3;
    const place = (name, lift, angle, sy = 1) => {
      const [x, y] = def[name].at;
      put(ctx, part(name), x, y - breath * lift + drop * lift, angle, flash, 1, sy);
    };
    const lean = drop * 0.008 + Math.max(0, weapon) * 0.07 + Math.min(0, weapon) * 0.05;

    ctx.save();
    ctx.rotate(lean * 0.6);
    if (def.rear) place('rear', 0.7, Math.sin(wave * 0.7) * 0.025 + Math.abs(stride) * 0.08);
    place('backArm', 0.7, Math.sin(wave * 0.8) * 0.05 + stride * 0.18 - weapon * 0.12);
    ctx.restore();

    if (def.legs) {
      put(ctx, part('leg'), def.legs[0][0], def.legs[0][1], stride * 0.32, flash);
      put(ctx, part('leg'), def.legs[1][0], def.legs[1][1], -stride * 0.32, flash);
    }

    ctx.save();
    ctx.rotate(lean + (def.legs ? 0 : stride * 0.03));
    place('body', 0.35, 0, 1 + breath * 0.004);
    // A raised weapon goes behind the head so it never hides the face.
    const raised = weapon < -0.35;
    if (raised) place('arm', 0.8, weapon);
    place('head', 0.9, drop * 0.012 + Math.sin(wave * 0.6) * 0.03 + weapon * 0.06);
    if (!raised) place('arm', 0.8, weapon);
    ctx.restore();
  }

  // ==========================================================================
  // ARENA
  // ==========================================================================
  const W = 1920;
  const GROUND = 960;
  const THEMES = {
    sandstone: { sky: ['#2a1b45', '#a4435a', '#ff9d57'], sun: '#ffd98a', stone: '#96604a', deep: '#4a2b38', sand: '#d59a62', sandDeep: '#7c4a3c', banner: '#c8372f', far: '#6e3a4e' },
    slate: { sky: ['#0d1330', '#2c3f70', '#86a3c8'], sun: '#eef5ff', stone: '#56648a', deep: '#232a48', sand: '#7c88a6', sandDeep: '#3b4362', banner: '#7a4ab0', far: '#33406a' },
    moss: { sky: ['#0c2228', '#22604f', '#b4d46e'], sun: '#f4ffb0', stone: '#55775a', deep: '#1f382f', sand: '#8f9258', sandDeep: '#445036', banner: '#d08a2c', far: '#2f5a4a' },
    ash: { sky: ['#1b1726', '#5a3d55', '#d98a72'], sun: '#ffcfae', stone: '#75697a', deep: '#352b3c', sand: '#a08d8a', sandDeep: '#52444e', banner: '#a02c44', far: '#4c3a50' },
    ember: { sky: ['#1d0b1c', '#8a2230', '#ff7a2e'], sun: '#ffd05a', stone: '#7d4240', deep: '#371a26', sand: '#b0603f', sandDeep: '#552a2c', banner: '#e2912e', far: '#5c2434' },
    ochre: { sky: ['#27406e', '#d08e70', '#ffe09a'], sun: '#fff6d0', stone: '#b98a5a', deep: '#5f4240', sand: '#ecc684', sandDeep: '#a67a4c', banner: '#2f8f9a', far: '#9a6c60' }
  };
  const scenes = new Map(); // one painted scene per theme; only the current theme is kept

  function paintScene(name) {
    const pal = THEMES[name];
    const random = dice(4711);

    // Sky, sun, clouds, stands and the arena wall
    const back = canvasOf(W, GROUND);
    let g = back.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, 620);
    sky.addColorStop(0, pal.sky[0]);
    sky.addColorStop(0.55, pal.sky[1]);
    sky.addColorStop(1, pal.sky[2]);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, GROUND);
    glow(g, 1340, 380, 560, pal.sun, 0.7);
    flat(g, oval(1340, 380, 92), pal.sun);
    for (let i = 0; i < 16; i++) {
      const x = random() * W;
      const y = 90 + random() * 330;
      const w = 160 + random() * 340;
      flat(g, `M${x - w} ${y}Q${x - w * 0.5} ${y - 22} ${x - w * 0.2} ${y - 12}Q${x} ${y - 34} ${x + w * 0.3} ${y - 12}Q${x + w * 0.6} ${y - 18} ${x + w} ${y}Q${x} ${y + 9} ${x - w} ${y}Z`, alpha(mix(pal.sky[2], pal.sun, y / 480), 0.12 + y / 2200));
    }

    // Far rim with arches, higher at the sides so the arena curves around the fight
    const rim = (x) => 455 + Math.sin((x / W) * Math.PI) * 62;
    let top = `M0 ${GROUND}`;
    for (let x = 0; x <= W; x += 40) top += `L${x} ${rim(x)}`;
    flat(g, `${top}L${W} ${GROUND}Z`, pal.far);
    for (let x = 24; x < W; x += 60) {
      const y = rim(x + 18);
      flat(g, `M${x} ${y + 58}L${x} ${y + 30}A17 17 0 0 1 ${x + 34} ${y + 30}L${x + 34} ${y + 58}Z`, alpha(pal.sky[2], 0.42));
    }
    for (let x = 0; x < W; x += 40) line(g, `M${x} ${rim(x)}L${x + 40} ${rim(x + 40)}`, mix(pal.far, pal.sun, 0.45), 5);
    for (let x = 80; x < W; x += 220) {
      const y = rim(x);
      line(g, `M${x} ${y}L${x} ${y - 78}`, mix(pal.far, INK, 0.4), 4);
      flat(g, `M${x + 2} ${y - 78}Q${x + 26} ${y - 86} ${x + 52} ${y - 70}Q${x + 28} ${y - 66} ${x + 2} ${y - 50}Z`, pal.banner);
    }

    // Seating tiers
    const ROWS = 6;
    const rowY = (row, x) => 548 + row * 34 + Math.sin((x / W) * Math.PI) * (44 - row * 6);
    for (let row = 0; row < ROWS; row++) {
      let d = `M0 ${GROUND}`;
      for (let x = 0; x <= W; x += 40) d += `L${x} ${rowY(row, x)}`;
      flat(g, `${d}L${W} ${GROUND}Z`, mix(pal.far, pal.deep, 0.3 + row * 0.12));
      for (let x = 0; x < W; x += 40) line(g, `M${x} ${rowY(row, x)}L${x + 40} ${rowY(row, x + 40)}`, alpha(pal.sun, 0.12), 2.5);
    }

    // Podium wall the fighters stand in front of
    const wallTop = 752;
    const wall = g.createLinearGradient(0, wallTop, 0, GROUND);
    wall.addColorStop(0, pal.stone);
    wall.addColorStop(1, mix(pal.stone, pal.deep, 0.72));
    g.fillStyle = wall;
    g.fillRect(0, wallTop, W, GROUND - wallTop);
    for (let row = 0; row < 5; row++) {
      const y = wallTop + 34 + row * 35;
      line(g, `M0 ${y}L${W} ${y}`, alpha(pal.deep, 0.5), 2.5);
      for (let x = (row % 2) * 48; x < W; x += 96) {
        line(g, `M${x} ${y}L${x} ${y + 35}`, alpha(pal.deep, 0.4), 2.5);
        if (random() < 0.3) {
          g.fillStyle = alpha(random() < 0.5 ? pal.sun : INK, 0.07);
          g.fillRect(x + 2, y + 2, 92, 31);
        }
      }
    }
    cel(g, `M-10 ${wallTop - 16}L${W + 10} ${wallTop - 16}L${W + 10} ${wallTop + 14}L-10 ${wallTop + 14}Z`, mix(pal.stone, LIGHT, 0.22), { shade: 9, rim: 5, line: 3 });

    // Gates and banners alternate along the wall
    [300, 960, 1620].forEach((x) => {
      cel(g, `M${x - 92} ${GROUND + 6}L${x - 92} 850A92 84 0 0 1 ${x + 92} 850L${x + 92} ${GROUND + 6}Z`, mix(pal.stone, LIGHT, 0.14), { shade: 8, rim: 5, line: 3 });
      flat(g, `M${x - 68} ${GROUND}L${x - 68} 854A68 64 0 0 1 ${x + 68} 854L${x + 68} ${GROUND}Z`, mix(pal.deep, INK, 0.62));
      let bars = '';
      for (let i = -54; i <= 54; i += 18) bars += `M${x + i} ${854 - Math.sqrt(Math.max(0, 68 * 68 - i * i)) * 0.94}L${x + i} ${GROUND}`;
      line(g, `${bars}M${x - 66} 850L${x + 66} 850M${x - 66} 886L${x + 66} 886M${x - 66} 922L${x + 66} 922`, mix(pal.stone, INK, 0.62), 5);
    });
    [130, 470, 790, 1130, 1450, 1790].forEach((x) => {
      line(g, `M${x - 40} 772L${x + 40} 772`, '#6a4418', 8);
      cel(g, `M${x - 32} 773L${x + 32} 773L${x + 32} 900L${x} 878L${x - 32} 900Z`, pal.banner, { shade: 7, rim: 4, line: 3 });
      cel(g, `M${x - 13} 800L${x} 790L${x + 13} 800L${x + 11} 824Q${x} 838 ${x - 11} 824Z`, GOLD, { shade: 3, rim: 2, line: 2 });
      line(g, `M${x} 793L${x} 832M${x - 11} 808L${x + 11} 808`, mix(pal.banner, INK, 0.4), 3);
    });
    const haze = g.createLinearGradient(0, 520, 0, GROUND);
    haze.addColorStop(0, alpha(pal.sun, 0));
    haze.addColorStop(0.5, alpha(pal.sun, 0.1));
    haze.addColorStop(1, alpha(INK, 0.22));
    g.fillStyle = haze;
    g.fillRect(0, 520, W, GROUND - 520);

    // Two halves of the crowd, so they can bounce out of step
    const crowds = [canvasOf(W, 260), canvasOf(W, 260)];
    const pens = crowds.map((canvas) => canvas.getContext('2d'));
    const clothes = [pal.banner, pal.stone, pal.sand, mix(pal.sky[1], '#ffffff', 0.2), mix(pal.far, pal.sun, 0.3)];
    for (let row = 0; row < ROWS; row++) {
      const size = 9 + row * 1.5;
      for (let x = random() * 18; x < W; x += size * 2.3 + random() * 9) {
        if (random() < 0.1) continue;
        const pen = pens[random() < 0.5 ? 0 : 1];
        const y = rowY(row, x) - 510 + 6;
        const depth = 0.74 - row * 0.05;
        const cloth = mix(clothes[Math.floor(random() * clothes.length)], pal.deep, depth);
        const skin = mix(['#f0b78c', '#c98a62', '#8a5a44'][Math.floor(random() * 3)], pal.deep, depth);
        if (random() < 0.16) line(pen, `M${x - size} ${y - size * 0.4}L${x - size * 1.3} ${y - size * 2.6}M${x + size} ${y - size * 0.4}L${x + size * 1.3} ${y - size * 2.6}`, skin, size * 0.42);
        flat(pen, `M${x - size * 1.1} ${y + size * 1.5}Q${x - size} ${y - size * 0.8} ${x} ${y - size * 0.8}Q${x + size} ${y - size * 0.8} ${x + size * 1.1} ${y + size * 1.5}Z`, cloth);
        flat(pen, oval(x, y - size * 1.35, size * 0.72), skin);
      }
    }

    // Sand, with an uneven front edge so it does not read as a flat bar in OBS
    const floor = canvasOf(W, 134);
    g = floor.getContext('2d');
    let edge = 'M0 134L0 14';
    for (let x = 0; x <= W; x += 48) edge += `Q${x + 24} ${5 + random() * 9} ${x + 48} ${9 + random() * 6}`;
    edge += `L${W} 134Z`;
    const sand = g.createLinearGradient(0, 0, 0, 134);
    sand.addColorStop(0, pal.sand);
    sand.addColorStop(0.3, mix(pal.sand, pal.sandDeep, 0.55));
    sand.addColorStop(1, mix(pal.sandDeep, INK, 0.4));
    g.fillStyle = sand;
    g.fill(new Path2D(edge));
    g.save();
    g.clip(new Path2D(edge));
    line(g, edge, mix(pal.sand, LIGHT, 0.5), 5);
    for (let i = 0; i < 90; i++) {
      const x = random() * W;
      const y = 18 + random() * 60;
      const w = 20 + random() * 80;
      line(g, `M${x} ${y}Q${x + w / 2} ${y - 5} ${x + w} ${y}`, alpha(random() < 0.5 ? LIGHT : INK, 0.13), 2.5);
    }
    for (let i = 0; i < 46; i++) {
      const size = 2.5 + random() * 5;
      cel(g, oval(random() * W, 22 + random() * 46, size, size * 0.6), mix(pal.stone, pal.sandDeep, random()), { shade: 2, rim: 1, line: 1.5 });
    }
    g.restore();
    return { back, crowds, floor, pal };
  }

  function sceneFor(theme) {
    const name = THEMES[theme] ? theme : 'sandstone';
    if (!scenes.has(name)) {
      scenes.clear();
      scenes.set(name, paintScene(name));
    }
    return scenes.get(name);
  }

  /** @param {number} excitement 0-1: how wildly the crowd bounces */
  function drawBackdrop(ctx, theme, now, excitement = 0) {
    const { back, crowds } = sceneFor(theme);
    ctx.drawImage(back, 0, 0);
    // The podium wall must stay in front of the bouncing crowd.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 440, W, 296);
    ctx.clip();
    crowds.forEach((crowd, i) => {
      const bounce = Math.abs(Math.sin(now * (0.0022 + excitement * 0.006) + i * 1.6)) * (3 + excitement * 11);
      ctx.drawImage(crowd, 0, 510 - bounce);
    });
    ctx.restore();
  }

  function drawFloor(ctx, theme) {
    ctx.drawImage(sceneFor(theme).floor, 0, GROUND - 14);
  }

  function drawBrazier(ctx, x, y, now) {
    const stand = bake('brazier', [-46, -112, 46, 8], (g) => {
      cel(g, 'M-20 2L-12 -78L-4 -78L-9 2ZM20 2L12 -78L4 -78L9 2Z', '#8a5a34', MID);
      cel(g, 'M-15 -34L15 -34L14 -27L-14 -27Z', GOLD, SMALL);
      cel(g, 'M-36 -96L36 -96Q32 -68 0 -66Q-32 -68 -36 -96Z', '#b8763a', BIG);
      cel(g, 'M-41 -104L41 -104L39 -92L-39 -92Z', GOLD, SMALL);
    });
    glow(ctx, x, y - 120, 150 + Math.sin(now * 0.011) * 8, '#ff8a2a', 0.5);
    [['#e2432c', 30, 70, 0], ['#ff8f2e', 21, 52, 1.7], ['#ffe07a', 11, 30, 3.1]].forEach(([color, half, height, phase]) => {
      const lean = Math.sin(now * 0.009 + phase) * 7;
      const tall = height + Math.sin(now * 0.017 + phase * 2) * 7;
      flat(ctx, `M${x - half} ${y - 98}Q${x - half - 4} ${y - 98 - tall * 0.5} ${x - half * 0.35 + lean * 0.4} ${y - 98 - tall * 0.72}Q${x - 2} ${y - 98 - tall * 0.6} ${x + lean} ${y - 98 - tall}Q${x + half * 0.5} ${y - 98 - tall * 0.55} ${x + half * 0.7} ${y - 98 - tall * 0.62}Q${x + half + 5} ${y - 98 - tall * 0.3} ${x + half} ${y - 98}Z`, color);
    });
    put(ctx, stand, x, y);
  }

  root.GladiatorArt = {
    roles: Object.keys(FIGHTERS),
    bosses: Object.keys(BOSSES),
    themes: Object.keys(THEMES),
    drawFighter,
    drawBoss,
    drawBackdrop,
    drawFloor,
    drawBrazier
  };
})(typeof window !== 'undefined' ? window : globalThis);

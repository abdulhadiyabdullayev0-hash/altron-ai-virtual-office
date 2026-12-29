/* ALTRON AI — pixel-art virtual office renderer (vanilla canvas, no deps). */
window.Office = (function () {
  "use strict";

  const W = 320;
  const H = 200;
  const HEAD_Y = 77;
  const DESK_TOP = 108;

  /* ---------------- 3x5 micro pixel font ---------------- */
  const FONT = {
    A: ["010", "101", "111", "101", "101"],
    B: ["110", "101", "110", "101", "110"],
    C: ["011", "100", "100", "100", "011"],
    D: ["110", "101", "101", "101", "110"],
    E: ["111", "100", "110", "100", "111"],
    F: ["111", "100", "110", "100", "100"],
    G: ["011", "100", "101", "101", "011"],
    H: ["101", "101", "111", "101", "101"],
    I: ["111", "010", "010", "010", "111"],
    J: ["001", "001", "001", "101", "010"],
    K: ["101", "101", "110", "101", "101"],
    L: ["100", "100", "100", "100", "111"],
    M: ["101", "111", "111", "101", "101"],
    N: ["101", "111", "111", "111", "101"],
    O: ["010", "101", "101", "101", "010"],
    P: ["110", "101", "110", "100", "100"],
    Q: ["010", "101", "101", "110", "011"],
    R: ["110", "101", "110", "101", "101"],
    S: ["011", "100", "010", "001", "110"],
    T: ["111", "010", "010", "010", "010"],
    U: ["101", "101", "101", "101", "111"],
    V: ["101", "101", "101", "101", "010"],
    W: ["101", "101", "111", "111", "101"],
    X: ["101", "101", "010", "101", "101"],
    Y: ["101", "101", "010", "010", "010"],
    Z: ["111", "001", "010", "100", "111"],
    0: ["111", "101", "101", "101", "111"],
    1: ["010", "110", "010", "010", "111"],
    2: ["111", "001", "111", "100", "111"],
    3: ["111", "001", "011", "001", "111"],
    4: ["101", "101", "111", "001", "001"],
    5: ["111", "100", "111", "001", "111"],
    6: ["111", "100", "111", "101", "111"],
    7: ["111", "001", "001", "001", "001"],
    8: ["111", "101", "111", "101", "111"],
    9: ["111", "101", "111", "001", "111"],
    " ": ["000", "000", "000", "000", "000"],
    ".": ["000", "000", "000", "000", "010"],
    "!": ["010", "010", "010", "000", "010"],
    "-": ["000", "000", "111", "000", "000"],
    ":": ["000", "010", "000", "010", "000"],
    "/": ["001", "001", "010", "100", "100"],
  };

  const textWidth = (str, s) => str.length * 4 * (s || 1) - (s || 1);

  function drawText(g, str, x, y, color, s) {
    const scale = s || 1;
    g.fillStyle = color;
    let cx = x;
    for (const raw of str.toUpperCase()) {
      const glyph = FONT[raw] || FONT[" "];
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 3; c++) {
          if (glyph[r][c] === "1") g.fillRect(cx + c * scale, y + r * scale, scale, scale);
        }
      }
      cx += 4 * scale;
    }
  }

  /* ---------------- palette ---------------- */
  const C = {
    ceil: "#171226",
    wall: "#3b2f57",
    wallStripe: "#433662",
    wainPanel: "#332a4c",
    wainRail: "#5a4a78",
    base: "#1c1630",
    floorA: "#5f412d",
    floorB: "#68482f",
    floorLine: "#4a3121",
    rug: "#2c6a64",
    rugDark: "#1f4f4a",
    rugPat: "#3f8f86",
    woodTop: "#9a6a46",
    woodTopHi: "#b8825b",
    woodFront: "#7a4f34",
    woodFrontHi: "#8f5f40",
    woodDark: "#5c3a25",
    metal: "#3a3348",
    frame: "#2a2140",
    frameLight: "#6d5b92",
  };

  const AGENT_VISUALS = [
    {
      id: "manager", cx: 52,
      skin: "#f0c193", skinShade: "#d6a274", blush: "#e59a86",
      hair: "#2a2733", hairShade: "#1d1b24", hairStyle: "short",
      shirt: "#f0b64a", shirtShade: "#c9902f", accent: "#ffc857",
      mug: "#ffc857", glasses: true, phase: 0.4,
    },
    {
      id: "content", cx: 124,
      skin: "#eab98f", skinShade: "#cf9a6f", blush: "#e0867d",
      hair: "#a8452c", hairShade: "#87331f", hairStyle: "long",
      shirt: "#ef6f9c", shirtShade: "#c94d7c", accent: "#ff6b9d",
      mug: "#ff9ec0", phase: 1.9,
    },
    {
      id: "sales", cx: 196,
      skin: "#c98a5e", skinShade: "#a86e46", blush: "#b96a55",
      hair: "#1f1f28", hairShade: "#141419", hairStyle: "curly",
      shirt: "#4fa8d8", shirtShade: "#3685b4", accent: "#58b6ff",
      mug: "#9fd8ff", phase: 3.3,
    },
    {
      id: "bot", cx: 268,
      skin: "#f5cfa8", skinShade: "#d9ae85", blush: "#e6a48c",
      hair: "#6b4a2f", hairShade: "#523723", hairStyle: "bob",
      shirt: "#56c98b", shirtShade: "#39a66c", accent: "#7dffb2",
      mug: "#b6ffd4", headphones: true, phase: 4.8,
    },
  ];

  const agents = AGENT_VISUALS.map((v) => ({
    ...v, state: "idle", bubble: "", bubbleUntil: 0, sparkleUntil: 0,
  }));

  let canvas = null;
  let ctx = null;
  let rafId = 0;
  let selectHandler = null;
  let particles = [];
  let lastFrame = 0;

  const hexToRgb = (hex) => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };

  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  const pxRound = (x, y, w, h, r, color) => {
    rect(x + r, y, w - 2 * r, h, color);
    rect(x, y + r, r, h - 2 * r, color);
    rect(x + w - r, y + r, r, h - 2 * r, color);
  };

  /* ---------------- room ---------------- */
  function drawRoom() {
    rect(0, 0, W, 8, C.ceil);
    rect(0, 7, W, 1, "#241c3a");
    rect(0, 8, W, 64, C.wall);
    for (let x = 6; x < W; x += 18) rect(x, 8, 1, 64, C.wallStripe);

    rect(0, 56, W, 16, C.wainPanel);
    rect(0, 56, W, 2, C.wainRail);
    rect(0, 58, W, 1, "#3d3358");
    for (let x = 8; x < W; x += 26) rect(x, 60, 1, 10, "#2a2140");
    rect(0, 70, W, 3, C.base);

    rect(0, 73, W, H - 73, C.floorA);
    let row = 0;
    for (let y = 73; y < H; y += 11, row++) {
      rect(0, y, W, 1, C.floorLine);
      if (row % 2 === 0) rect(0, y + 1, W, 10, C.floorB);
      for (let x = row % 2 ? 14 : 0; x < W; x += 46) rect(x, y + 1, 1, 10, C.floorLine);
    }

    for (const lx of [80, 240]) {
      const g = ctx.createRadialGradient(lx, 6, 2, lx, 44, 76);
      g.addColorStop(0, "rgba(255, 214, 150, 0.18)");
      g.addColorStop(1, "rgba(255, 214, 150, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(lx - 80, 0, 160, 124);
      rect(lx - 22, 3, 44, 3, "#ffe3ac");
      rect(lx - 18, 2, 36, 1, "#fff2d2");
    }

    const rx = 8, ry = 104, rw = W - 16, rh = 78;
    pxRound(rx, ry, rw, rh, 4, C.rugDark);
    pxRound(rx + 3, ry + 3, rw - 6, rh - 6, 3, C.rug);
    rect(rx + 8, ry + 8, rw - 16, 1, C.rugPat);
    rect(rx + 8, ry + rh - 9, rw - 16, 1, C.rugPat);
    rect(rx + 8, ry + 8, 1, rh - 16, C.rugPat);
    rect(rx + rw - 9, ry + 8, 1, rh - 16, C.rugPat);
    let band = 0;
    for (let yy = ry + 16; yy < ry + rh - 12; yy += 12, band++) {
      for (let xx = rx + 16 + (band % 2 ? 8 : 0); xx < rx + rw - 14; xx += 24) {
        rect(xx + 1, yy - 2, 1, 1, C.rugPat);
        rect(xx, yy - 1, 3, 1, C.rugPat);
        rect(xx + 1, yy, 1, 1, C.rugPat);
      }
    }
  }

  function drawWindow(t) {
    const x = 14, y = 16, w = 78, h = 38;
    rect(x - 3, y - 3, w + 6, h + 6, C.frame);
    rect(x - 2, y - 2, w + 4, h + 4, C.frameLight);
    const bands = ["#1b2a55", "#22346a", "#2b4180", "#38508f"];
    for (let i = 0; i < 4; i++) rect(x, y + i * 10, w, 10, bands[i]);

    const stars = [[6, 4], [18, 9], [30, 3], [44, 7], [58, 2], [70, 10], [11, 15], [36, 12], [52, 16], [66, 19], [25, 20], [62, 6]];
    stars.forEach(([sx, sy], i) => {
      if (Math.sin(t / 600 + i * 1.7) > -0.3) rect(x + sx, y + sy, 1, 1, "#f4f1ff");
    });

    const mx = x + 58, my = y + 6;
    rect(mx + 1, my, 5, 1, "#f6f0d8");
    rect(mx, my + 1, 7, 5, "#f6f0d8");
    rect(mx + 1, my + 6, 5, 1, "#f6f0d8");
    rect(mx + 2, my + 2, 2, 2, "#e6dfc2");

    const skyline = [[0, 26, 12, 12], [13, 22, 9, 16], [23, 28, 8, 10], [32, 18, 11, 20], [44, 25, 9, 13], [54, 21, 10, 17], [65, 27, 13, 11]];
    for (const [sx, sy, sw, sh] of skyline) {
      rect(x + sx, y + sy, sw, sh, "#141d3a");
      for (let wy = y + sy + 2; wy < y + sy + sh - 1; wy += 3) {
        for (let wx = x + sx + 1; wx < x + sx + sw - 1; wx += 3) {
          if ((wx + wy) % 5 === 0) rect(wx, wy, 1, 1, "#ffd98a");
        }
      }
    }

    rect(x + w / 2 - 1, y, 2, h, C.frameLight);
    rect(x, y + h / 2 - 1, w, 2, C.frameLight);
    rect(x - 5, y + h + 2, w + 10, 3, "#7d6aa3");
    rect(x - 5, y + h + 4, w + 10, 1, "#241c3a");
  }

  function drawWhiteboard() {
    const x = 108, y = 12, w = 104, h = 38;
    rect(x - 2, y - 2, w + 4, h + 4, "#3a3157");
    rect(x - 1, y - 1, w + 2, h + 2, "#cfcbdd");
    rect(x, y, w, h, "#e9e7f2");
    rect(x, y, w, 1, "#ffffff");

    drawText(ctx, "ALT RON", x + 5, y + 4, "#3f5fbf", 1);
    drawText(ctx, "24/7 BOT", x + 5, y + 12, "#c0392b", 1);

    const bars = [6, 10, 8, 14, 18];
    bars.forEach((bh, i) => {
      rect(x + 46 + i * 5, y + h - 6 - bh, 3, bh, i === 4 ? "#2f9e6b" : "#6b7fd7");
    });
    rect(x + 44, y + h - 6, 30, 1, "#9a97ad");

    for (let i = 0; i < 3; i++) rect(x + 5, y + 21 + i * 4, 26 - i * 5, 1, "#8d8aa3");

    rect(x + 82, y + 8, 16, 14, "#ffe066");
    rect(x + 84, y + 11, 11, 1, "#b58f1f");
    rect(x + 84, y + 14, 8, 1, "#b58f1f");
  }

  function drawPoster() {
    const x = 228, y = 14, w = 58, h = 36;
    rect(x - 2, y - 2, w + 4, h + 4, "#1b1730");
    rect(x - 1, y - 1, w + 2, h + 2, "#ffc857");
    rect(x, y, w, h, "#221c3c");
    drawText(ctx, "ALTRON", x + 5, y + 5, "#ffc857", 2);
    drawText(ctx, "AI", x + 5, y + 17, "#7dffb2", 2);

    const bx = x + 40, by = y + 14;
    rect(bx, by, 12, 10, "#4a3f6b");
    rect(bx + 1, by + 1, 10, 8, "#1b1730");
    rect(bx + 2, by + 3, 2, 2, "#7dffb2");
    rect(bx + 7, by + 3, 2, 2, "#7dffb2");
    rect(bx + 4, by + 6, 4, 1, "#7dffb2");
    rect(bx + 5, by - 2, 1, 2, "#4a3f6b");
    rect(bx + 5, by - 3, 2, 1, "#ff6b9d");

    drawText(ctx, "OFFICE", x + 17, y + 27, "#9a8fc4", 1);
  }

  function drawClock() {
    const cx = 300, cy = 20;
    rect(cx - 8, cy - 8, 16, 16, "#151129");
    rect(cx - 7, cy - 7, 14, 14, "#6d5b92");
    rect(cx - 6, cy - 6, 12, 12, "#f2eefc");
    rect(cx - 6, cy - 6, 12, 1, "#d8d2e8");
    rect(cx, cy - 5, 1, 1, "#9a93b5");
    rect(cx, cy + 4, 1, 1, "#9a93b5");
    rect(cx - 5, cy, 1, 1, "#9a93b5");
    rect(cx + 4, cy, 1, 1, "#9a93b5");
    const now = new Date();
    const mins = now.getMinutes();
    const hours = now.getHours() % 12;
    const mAng = (mins / 60) * Math.PI * 2 - Math.PI / 2;
    const hAng = ((hours + mins / 60) / 12) * Math.PI * 2 - Math.PI / 2;
    for (let i = 1; i <= 4; i++) rect(cx + Math.cos(mAng) * i, cy + Math.sin(mAng) * i, 1, 1, "#2a2733");
    for (let i = 1; i <= 3; i++) rect(cx + Math.cos(hAng) * i, cy + Math.sin(hAng) * i, 1, 1, "#2a2733");
    rect(cx, cy, 1, 1, "#c0392b");
  }

  /* ---------------- character ---------------- */
  function drawHair(a, cx, hy) {
    const hair = a.hair;
    const shade = a.hairShade;
    if (a.hairStyle === "short") {
      rect(cx - 5, hy - 2, 10, 2, hair);
      rect(cx - 6, hy, 12, 2, hair);
      rect(cx - 6, hy + 1, 1, 3, hair);
      rect(cx + 5, hy + 1, 1, 3, hair);
      rect(cx - 6, hy + 2, 12, 1, shade);
      rect(cx - 5, hy + 2, 3, 1, hair);
    } else if (a.hairStyle === "long") {
      rect(cx - 6, hy - 2, 12, 3, hair);
      rect(cx - 7, hy, 2, 13, hair);
      rect(cx + 5, hy, 2, 13, hair);
      rect(cx - 7, hy, 1, 13, shade);
      rect(cx - 5, hy + 1, 4, 1, hair);
      rect(cx + 1, hy + 1, 5, 1, hair);
    } else if (a.hairStyle === "curly") {
      rect(cx - 6, hy - 3, 12, 3, hair);
      rect(cx - 7, hy - 1, 2, 5, hair);
      rect(cx + 5, hy - 1, 2, 5, hair);
      rect(cx - 4, hy - 4, 3, 2, hair);
      rect(cx + 1, hy - 4, 3, 2, hair);
      rect(cx - 7, hy - 1, 1, 4, shade);
    } else {
      rect(cx - 6, hy - 2, 12, 3, hair);
      rect(cx - 7, hy, 2, 7, hair);
      rect(cx + 5, hy, 2, 7, hair);
      rect(cx - 7, hy, 1, 6, shade);
      rect(cx - 5, hy + 1, 10, 1, hair);
    }
  }

  function drawHead(a, cx, hy, blink) {
    rect(cx - 5, hy, 10, 11, a.skin);
    rect(cx + 4, hy + 1, 1, 9, a.skinShade);
    rect(cx - 6, hy + 3, 1, 3, a.skinShade);
    rect(cx + 5, hy + 3, 1, 3, a.skinShade);
    rect(cx - 4, hy + 10, 8, 1, a.skinShade);

    if (blink) {
      rect(cx - 3, hy + 4, 2, 1, "#221f2c");
      rect(cx + 1, hy + 4, 2, 1, "#221f2c");
    } else {
      rect(cx - 3, hy + 3, 2, 2, "#221f2c");
      rect(cx + 1, hy + 3, 2, 2, "#221f2c");
      rect(cx - 3, hy + 3, 1, 1, "#5b5670");
      rect(cx + 1, hy + 3, 1, 1, "#5b5670");
    }
    rect(cx - 1, hy + 7, 2, 1, "#a4553f");
    rect(cx - 5, hy + 6, 1, 1, a.blush);
    rect(cx + 4, hy + 6, 1, 1, a.blush);

    if (a.glasses) {
      rect(cx - 4, hy + 2, 4, 1, "#d7d2e8");
      rect(cx + 1, hy + 2, 4, 1, "#d7d2e8");
      rect(cx - 4, hy + 5, 4, 1, "#d7d2e8");
      rect(cx + 1, hy + 5, 4, 1, "#d7d2e8");
      rect(cx - 5, hy + 3, 1, 2, "#d7d2e8");
      rect(cx + 5, hy + 3, 1, 2, "#d7d2e8");
      rect(cx - 1, hy + 3, 2, 1, "#d7d2e8");
    }

    drawHair(a, cx, hy);

    if (a.headphones) {
      rect(cx - 6, hy - 1, 12, 1, "#3f3b52");
      rect(cx - 7, hy + 2, 2, 5, "#565070");
      rect(cx + 5, hy + 2, 2, 5, "#565070");
      rect(cx - 7, hy + 3, 1, 3, a.accent);
      rect(cx + 6, hy + 3, 1, 3, a.accent);
    }
  }

  function drawDesk(cx) {
    const x = cx - 32;
    ctx.fillStyle = "rgba(18, 10, 6, 0.22)";
    ctx.beginPath();
    ctx.ellipse(cx, 141, 34, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    rect(x + 3, 130, 4, 12, C.metal);
    rect(x + 55, 130, 4, 12, C.metal);
    rect(x, 116, 64, 16, C.woodFront);
    rect(x, 116, 64, 2, C.woodFrontHi);
    rect(x, 129, 64, 2, C.woodDark);
    rect(x + 8, 120, 20, 8, C.woodDark);
    rect(x + 9, 121, 18, 6, "#8a5c3d");
    rect(x + 16, 123, 4, 1, "#4a2f1d");
    rect(x + 44, 120, 14, 8, "#6f4830");
    rect(x + 46, 122, 10, 1, "#8a5c3d");

    rect(x - 2, DESK_TOP, 68, 8, C.woodTop);
    rect(x - 2, DESK_TOP, 68, 2, C.woodTopHi);
    rect(x - 2, DESK_TOP + 6, 68, 2, "#835537");
    rect(x - 2, DESK_TOP, 1, 8, "#c08a63");
    rect(x + 65, DESK_TOP, 1, 8, "#7a4f34");
  }

  function drawKeyboard(cx, typing) {
    const x = cx - 9, y = 110;
    rect(x, y, 18, 4, "#221e2e");
    rect(x + 1, y + 1, 16, 2, "#2f2a3f");
    for (let i = 0; i < 7; i++) {
      const lit = typing === i % 2;
      rect(x + 2 + i * 2, y + 1, 1, 1, lit ? "#b9b2d6" : "#6e678c");
    }
    for (let i = 0; i < 7; i++) rect(x + 2 + i * 2, y + 3, 1, 1, "#4a4463");
  }

  function drawMonitor(a, cx, t) {
    const mx = cx - 30, my = 92, mw = 18, mh = 16;
    const working = a.state === "working";
    rect(mx + 6, my + mh, 6, 2, "#2a2637");
    rect(mx + 4, my + mh + 1, 10, 1, "#1e1b29");
    rect(mx, my, mw, mh, "#17141f");
    rect(mx + 1, my + 1, mw - 2, mh - 3, "#0d0c14");

    const sx = mx + 2, sy = my + 2, sw = mw - 4, sh = mh - 5;
    const flick = working ? 0.75 + Math.sin(t / 55 + a.phase) * 0.25 : 0.45;
    const rgb = hexToRgb(a.accent);
    rect(sx, sy, sw, sh, working ? "#16232e" : "#131a22");

    for (let i = 0; i < 3; i++) {
      const speed = 900 + i * 320;
      const len = 3 + Math.round((Math.sin(t / speed + i * 2 + a.phase) * 0.5 + 0.5) * (sw - 6));
      const alpha = working ? 0.55 + flick * 0.45 : 0.3;
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
      ctx.fillRect(sx + 2, sy + 1 + i * 3, len, 1);
    }
    if (Math.floor(t / 400) % 2 === 0) {
      ctx.fillStyle = `rgba(255,255,255,${working ? 0.9 : 0.4})`;
      ctx.fillRect(sx + 2, sy + sh - 2, 2, 2);
    }

    const strength = working ? 0.26 + flick * 0.16 : a.state === "done" ? 0.2 : 0.12;
    const gx = mx + mw / 2, gy = my + mh / 2;
    const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, 40);
    g.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${strength})`);
    g.addColorStop(0.55, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${strength * 0.35})`);
    g.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = g;
    ctx.fillRect(gx - 46, gy - 46, 92, 92);
    ctx.globalCompositeOperation = "source-over";
  }

  function drawAgent(a, t, now) {
    const cx = a.cx;
    const working = a.state === "working";
    const done = a.state === "done";
    const blink = (t + a.phase * 1300) % 4600 < 140;
    const breathe = Math.sin(t / 900 + a.phase) > 0.55 ? -1 : 0;
    const bob = working ? (Math.floor(t / 150) % 2 ? -1 : 0) : breathe;
    const hy = HEAD_Y + bob;
    const typing = Math.floor(t / 85) % 2;

    // chair back (peeks out around the body)
    pxRound(cx - 14, 91, 28, 24, 4, "#221d33");
    pxRound(cx - 13, 93, 26, 21, 4, "#2e2749");
    rect(cx - 13, 93, 26, 1, "#3d3563");
    rect(cx - 13, 96, 1, 14, "#3d3563");
    rect(cx + 12, 96, 1, 14, "#3d3563");
    rect(cx - 14, 109, 28, 5, "#1c1830");

    // torso
    rect(cx - 8, hy + 11, 16, 23, a.shirt);
    rect(cx - 8, hy + 11, 16, 2, a.shirtShade);
    rect(cx + 4, hy + 11, 4, 23, a.shirtShade);
    rect(cx - 3, hy + 11, 6, 2, "#f7f3ff");
    rect(cx - 1, hy + 14, 2, 5, a.accent);

    // arms
    rect(cx - 10, hy + 14, 3, 12, a.shirtShade);
    rect(cx + 7, hy + 14, 3, 12, a.shirtShade);

    drawHead(a, cx, hy, blink);

    const handBase = 102 + bob;
    const leftLift = working ? (typing ? 0 : 1) : 0;
    const rightLift = working ? (typing ? 1 : 0) : 0;
    rect(cx - 9, handBase + leftLift, 4, 3, a.skin);
    rect(cx + 5, handBase + rightLift, 4, 3, a.skin);

    drawDesk(cx);
    drawMonitor(a, cx, t);
    drawKeyboard(cx, working ? typing : -1);

    // mug + occasional coffee sip
    const sipCycle = (t + a.phase * 2100) % 12000;
    const sip = !working && !done && sipCycle < 1500;
    const mugY = sip ? Math.round(-9 * Math.sin((sipCycle / 1500) * Math.PI)) : 0;
    if (sip) rect(cx + 8, handBase - 4 + mugY, 4, 3, a.skin);
    rect(cx + 13, 104 + mugY, 6, 7, a.mug);
    rect(cx + 13, 104 + mugY, 6, 1, "#ffffff");
    rect(cx + 19, 106 + mugY, 1, 3, a.mug);
    rect(cx + 14, 106 + mugY, 4, 1, "#5c3a25");

    if (!sip) drawDeskProps(a, cx);

    if (done && now < a.sparkleUntil) {
      rect(cx - 4, hy - 4, 1, 3, a.accent);
      rect(cx + 4, hy - 2, 1, 2, a.accent);
    }
  }

  /* ---------------- props ---------------- */
  function drawCoffeeCorner(t) {
    const x = 6, y = 150, w = 38, h = 34;

    ctx.fillStyle = "rgba(18, 10, 6, 0.22)";
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h + 1, 22, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    rect(x, y, w, h, "#5a4030");
    rect(x, y, w, 2, "#75533c");
    rect(x + 2, y + 4, w - 4, h - 7, "#4a3327");
    rect(x + 4, y + 7, 14, h - 12, "#523a2b");
    rect(x + 20, y + 7, 14, h - 12, "#523a2b");
    rect(x + 10, y + 14, 2, 4, "#8a6a4d");
    rect(x + 26, y + 14, 2, 4, "#8a6a4d");

    const mx = x + 5, my = y - 20, mw = w - 10, mh = 20;
    rect(mx, my, mw, mh, "#8f8fa3");
    rect(mx + 1, my + 1, mw - 2, mh - 2, "#c9c9d8");
    rect(mx + 1, my + 1, mw - 2, 2, "#e8e8f2");
    rect(mx + 3, my + 4, mw - 6, 5, "#2a2637");
    rect(mx + 4, my + 5, 2, 1, Math.floor(t / 700) % 2 ? "#7a2f2f" : "#ff6b6b");
    rect(mx + 7, my + 5, 7, 1, "#7dffb2");
    rect(mx + 3, my + 11, mw - 6, 2, "#9a9aae");
    rect(mx + 11, my + 13, 3, 2, "#6a6a7c");
    rect(mx + 9, my + 15, 6, 4, "#e8e8f2");
    rect(mx + 10, my + 16, 4, 2, "#5c3a25");

    if (Math.random() < 0.14) {
      particles.push({
        x: mx + 10 + Math.random() * 4, y: my + 13,
        vx: (Math.random() - 0.5) * 0.06, vy: -0.1 - Math.random() * 0.05,
        life: 1, color: "#e8e8f2", size: 1,
      });
    }
  }

  function drawPlant(x, baseY, s, accent) {
    const potW = 14 * s, potH = 10 * s;
    pxRound(x - potW / 2, baseY - potH, potW, potH, 1, "#b4623c");
    rect(x - potW / 2, baseY - potH, potW, 2, "#c9744c");
    rect(x - potW / 2, baseY - 3, potW, 2, "#8f4a2c");
    rect(x - potW / 2 + 1, baseY - potH + 2, 2, potH - 4, "#a2542f");

    const top = baseY - potH;
    const leaves = [[-6, -4, 5, 6], [1, -6, 5, 8], [-3, -10, 4, 6], [4, -11, 4, 5], [-8, -8, 4, 5], [-1, -14, 4, 6], [7, -6, 3, 5]];
    for (const [lx, ly, lw, lh] of leaves) {
      rect(x + lx * s, top + ly * s, lw * s, lh * s, ly % 2 ? "#3fae6a" : "#2e8f55");
    }
    rect(x - s, top - 2 * s, 2 * s, 6 * s, "#2e8f55");
    if (accent) rect(x - 3 * s, top - 8 * s, 2 * s, 2 * s, accent);
  }

  function drawLounge() {
    // low coffee table + two poufs in the middle of the room
    const tx = 138;
    const ty = 158;
    const tw = 44;
    const th = 7;
    ctx.fillStyle = "rgba(18, 10, 6, 0.18)";
    ctx.beginPath();
    ctx.ellipse(tx + tw / 2, ty + th + 6, 28, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    rect(tx + 3, ty + th, 3, 6, C.metal);
    rect(tx + tw - 6, ty + th, 3, 6, C.metal);
    pxRound(tx, ty, tw, th, 1, "#8a5c3d");
    rect(tx, ty, tw, 2, "#a97650");
    rect(tx, ty + th - 1, tw, 1, "#6b4429");

    // laptop on the table
    rect(tx + 8, ty - 6, 14, 6, "#2b2740");
    rect(tx + 9, ty - 5, 12, 4, "#7dffb2");
    rect(tx + 8, ty - 1, 14, 1, "#1b1730");
    rect(tx + 30, ty - 3, 5, 3, "#ffc857");
    rect(tx + 31, ty - 4, 3, 1, "#ffe6ad");

    // poufs
    for (const [px, color, shade] of [[112, "#3f7d92", "#2f6072"], [190, "#a2506e", "#7f3b55"]]) {
      ctx.fillStyle = "rgba(18, 10, 6, 0.2)";
      ctx.beginPath();
      ctx.ellipse(px + 11, 176, 13, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      rect(px + 3, 157, 16, 2, shade);
      rect(px + 1, 159, 20, 14, shade);
      rect(px + 2, 159, 18, 11, color);
      rect(px + 3, 160, 16, 2, "rgba(255,255,255,0.16)");
      rect(px + 2, 169, 18, 2, shade);
      rect(px + 4, 171, 14, 3, "#221d33");
      rect(px + 5, 172, 12, 1, "#3a3358");
    }
  }

  function drawDeskProps(a, cx) {
    const base = 108;
    if (a.id === "manager") {
      rect(cx + 21, base - 4, 9, 4, "#efeaf8");
      rect(cx + 21, base - 4, 9, 1, "#ffffff");
      rect(cx + 22, base - 7, 8, 3, "#d9d2ea");
      rect(cx + 23, base - 6, 6, 1, "#b3a9c9");
    } else if (a.id === "content") {
      rect(cx + 23, base - 4, 6, 4, "#b4623c");
      rect(cx + 23, base - 4, 6, 1, "#c9744c");
      rect(cx + 24, base - 8, 4, 4, "#3fae6a");
      rect(cx + 25, base - 10, 2, 2, "#2e8f55");
    } else if (a.id === "sales") {
      rect(cx + 23, base - 9, 6, 9, "#2b2740");
      rect(cx + 24, base - 8, 4, 6, "#58b6ff");
      rect(cx + 24, base - 2, 4, 1, "#1b1730");
    } else {
      rect(cx + 23, base - 8, 7, 8, "#4a3f6b");
      rect(cx + 24, base - 7, 5, 5, "#1b1730");
      rect(cx + 25, base - 5, 1, 1, "#7dffb2");
      rect(cx + 27, base - 5, 1, 1, "#7dffb2");
      rect(cx + 24, base - 9, 5, 1, "#3f3b52");
    }
  }

  /* ---------------- bubbles ---------------- */
  function drawBubble(a, t, now) {
    if (!a.bubble || now > a.bubbleUntil) return;
    const text = a.bubble;
    const done = a.state === "done";
    const error = a.state === "error";
    const color = error ? "#ff7a7a" : done ? "#7dffb2" : a.accent;
    const bg = error ? "#2b1418" : done ? "#10241a" : "#161225";

    const icon = done ? 7 : 0;
    const tw = textWidth(text, 1);
    const w = tw + 8 + icon;
    const h = 11;
    const bx = Math.round(a.cx - w / 2);
    const float = Math.round(Math.sin(t / 320));
    const by = HEAD_Y - 9 - h + float;

    rect(bx - 1, by - 1, w + 2, h + 2, "#0b0912");
    rect(bx, by, w, h, bg);
    rect(bx, by, w, 1, color);
    rect(bx, by + h - 1, w, 1, color);
    rect(bx, by, 1, h, color);
    rect(bx + w - 1, by, 1, h, color);

    const tailX = Math.round(a.cx);
    rect(tailX - 3, by + h, 6, 1, bg);
    rect(tailX - 2, by + h + 1, 4, 1, bg);
    rect(tailX - 1, by + h + 2, 2, 1, bg);
    rect(tailX - 3, by + h, 1, 1, color);
    rect(tailX + 2, by + h, 1, 1, color);
    rect(tailX - 2, by + h + 1, 1, 1, color);
    rect(tailX + 1, by + h + 1, 1, 1, color);

    if (done) {
      rect(bx + 4, by + 5, 1, 1, color);
      rect(bx + 5, by + 6, 1, 1, color);
      rect(bx + 6, by + 4, 1, 3, color);
    }
    drawText(ctx, text, bx + 4 + icon, by + 3, color, 1);
  }

  /* ---------------- particles ---------------- */
  function updateParticles(dt) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt / 1600;
    }
    particles = particles.filter((p) => p.life > 0);
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      rect(p.x, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function spawnSparkles(a) {
    const rgb = hexToRgb(a.accent);
    for (let i = 0; i < 10; i++) {
      particles.push({
        x: a.cx + (Math.random() - 0.5) * 22,
        y: HEAD_Y + 10 + Math.random() * 20,
        vx: (Math.random() - 0.5) * 0.09,
        vy: -0.08 - Math.random() * 0.1,
        life: 1,
        color: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`,
        size: 1,
      });
    }
  }

  /* ---------------- frame ---------------- */
  function render(now) {
    ctx.clearRect(0, 0, W, H);
    drawRoom();
    drawWindow(now);
    drawWhiteboard();
    drawPoster();
    drawClock();

    for (const a of agents) drawAgent(a, now, now);
    for (const a of agents) drawBubble(a, now, now);

    drawLounge();
    drawCoffeeCorner(now);
    drawPlant(296, 182, 1.6, "#7dffb2");
    drawPlant(64, 189, 1.15, "#ff6b9d");

    drawParticles();

    const vg = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 200);
    vg.addColorStop(0, "rgba(8,6,14,0)");
    vg.addColorStop(1, "rgba(8,6,14,0.45)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function loop(now) {
    const dt = Math.min(64, now - lastFrame || 16);
    lastFrame = now;
    updateParticles(dt);
    render(now);
    rafId = requestAnimationFrame(loop);
  }

  function fit() {
    if (!canvas) return;
    const screen = canvas.parentElement;
    const frame = screen.parentElement;
    const stage = frame.parentElement;
    if (!stage) return;

    const stageStyle = getComputedStyle(stage);
    const padY = (parseFloat(stageStyle.paddingTop) || 0) + (parseFloat(stageStyle.paddingBottom) || 0);
    const gap = parseFloat(stageStyle.rowGap) || 0;
    let siblings = 0;
    let count = 0;
    for (const child of stage.children) {
      if (child === frame) continue;
      siblings += child.offsetHeight;
      count += 1;
    }
    siblings += count * gap;

    const availW = frame.clientWidth || stage.clientWidth;
    const availH = Math.max(120, stage.clientHeight - padY - siblings - 4);
    if (!availW) return;

    const s = Math.min(availW / W, availH / H);
    const cssW = Math.max(160, Math.floor(W * s));
    const cssH = Math.max(100, Math.floor(H * s));
    screen.style.width = cssW + "px";
    screen.style.height = cssH + "px";
    frame.style.height = cssH + "px";

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rs = Math.max(1, Math.min(6, (cssW * dpr) / W));
    const pw = Math.round(W * rs);
    const ph = Math.round(H * rs);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function toLogical(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
  }

  function agentAt(clientX, clientY) {
    const { x, y } = toLogical(clientX, clientY);
    for (const a of agents) {
      if (x > a.cx - 17 && x < a.cx + 17 && y > 70 && y < 144) return a.id;
    }
    return null;
  }

  /* ---------------- public API ---------------- */
  function mount(el, options) {
    canvas = el;
    ctx = canvas.getContext("2d");
    selectHandler = (options && options.onSelect) || null;

    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(canvas.parentElement.parentElement.parentElement);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", () => setTimeout(fit, 150));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit());
    setTimeout(fit, 250);

    canvas.addEventListener("pointerdown", (ev) => {
      const id = agentAt(ev.clientX, ev.clientY);
      if (id && selectHandler) selectHandler(id);
    });
    canvas.addEventListener("pointermove", (ev) => {
      canvas.style.cursor = agentAt(ev.clientX, ev.clientY) ? "pointer" : "default";
    });

    cancelAnimationFrame(rafId);
    lastFrame = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function setState(id, state) {
    const a = agents.find((x) => x.id === id);
    if (!a) return;
    a.state = state;
    const now = performance.now();
    if (state === "working") {
      a.bubble = "ISHLAYAPTI...";
      a.bubbleUntil = now + 3600 * 1000;
    } else if (state === "done") {
      a.bubble = "TAYYOR!";
      a.bubbleUntil = now + 4200;
      a.sparkleUntil = now + 2200;
      spawnSparkles(a);
    } else if (state === "error") {
      a.bubble = "XATO!";
      a.bubbleUntil = now + 3600;
    } else {
      a.bubble = "";
      a.bubbleUntil = 0;
    }
  }

  function setBubble(id, text, ms) {
    const a = agents.find((x) => x.id === id);
    if (!a) return;
    a.bubble = text;
    a.bubbleUntil = performance.now() + (ms || 3000);
  }

  function drawAvatar(target, id) {
    const a = agents.find((x) => x.id === id);
    if (!a || !target) return;
    const g = target.getContext("2d");
    const size = 40;
    const px = target.width / size;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, target.width, target.height);
    g.setTransform(px, 0, 0, px, 0, 0);
    g.imageSmoothingEnabled = false;

    const prev = ctx;
    ctx = g;
    pxRound(2, 2, 36, 36, 4, "#1b1730");
    rect(6, 30, 28, 8, a.shirt);
    rect(8, 28, 24, 4, a.shirtShade);
    rect(16, 28, 8, 2, "#f7f3ff");
    drawHead(a, 20, 9, false);
    ctx = prev;
  }

  return { mount, setState, setBubble, agentAt, drawAvatar, W, H };
})();

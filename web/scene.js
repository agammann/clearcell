(() => {
  "use strict";

  const WIDTH = 1040;
  const HEIGHT = 400;
  const MAIN = { x1: 112, y1: 156, x2: 907, y2: 156 };
  const BRANCH = { x1: 582, y1: 158, x2: 818, y2: 338 };
  const PHOTOEYE = 378;
  const DIVERT_AT = 0.62;
  const GATE = MAIN.x1 + (MAIN.x2 - MAIN.x1) * DIVERT_AT;
  const baseLayers = new WeakMap();

  function stroke(ctx, points, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function fill(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function outline(ctx, color, x, y, w, h) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }

  function fastener(ctx, x, y, radius = 2.4) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#92aabe";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = "#253948";
    ctx.fill();
  }

  function floor(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, "#102530");
    gradient.addColorStop(0.64, "#0d202b");
    gradient.addColorStop(1, "#0b1d27");
    fill(ctx, gradient, 0, 0, WIDTH, HEIGHT);

    for (const x of [42, 166, 287, 418, 560, 705, 855, 986]) {
      stroke(ctx, [[x + 0.5, 0], [x + 0.5, HEIGHT]], "#52708748");
    }
    for (const y of [92, 193, 272, 364]) {
      stroke(ctx, [[0, y + 0.5], [WIDTH, y + 0.5]], "#52708731");
    }

    const blueprint = "#6789a487";
    const walls = [
      [[0, 48], [51, 48], [51, 0]],
      [[0, 55], [57, 55], [57, 0]],
      [[0, 308], [50, 308], [50, 400]],
      [[0, 319], [39, 319], [39, 400]],
      [[138, 0], [138, 21], [251, 21], [251, 0]],
      [[147, 0], [147, 14], [243, 14], [243, 0]],
      [[710, 0], [710, 21], [958, 21]],
      [[721, 0], [721, 13], [959, 13]],
      [[970, 0], [970, 143], [1040, 143]],
      [[980, 0], [980, 132], [1040, 132]],
      [[1040, 308], [984, 308], [984, 400]],
      [[1040, 320], [995, 320], [995, 400]],
      [[984, 0], [984, 15], [1040, 15]],
    ];
    for (const points of walls) stroke(ctx, points, blueprint, 1.25);

    outline(ctx, blueprint, 130.5, 286.5, 120, 65);
    stroke(ctx, [[131, 287], [250, 351]], blueprint);
    stroke(ctx, [[250, 287], [131, 351]], blueprint);
    outline(ctx, blueprint, 268.5, 293.5, 55, 51);
    for (const y of [311.5, 328.5]) stroke(ctx, [[269, y], [323, y]], blueprint);
    for (const y of [298.5, 316.5, 334.5]) stroke(ctx, [[289, y], [302, y]], "#6789a459");
    ctx.beginPath();
    ctx.moveTo(1039.5, 180.5);
    ctx.arc(1039.5, 233.5, 53, -Math.PI / 2, -Math.PI, true);
    ctx.lineTo(1039.5, 233.5);
    ctx.closePath();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = blueprint;
    ctx.stroke();
  }

  function support(ctx, x, halfWidth) {
    fill(ctx, "#050d1590", x - 15, halfWidth + 27, 32, 9);
    fill(ctx, "#6c8598", x - 12, halfWidth + 26, 24, 7);
    fill(ctx, "#273e50", x - 11, halfWidth + 32, 21, 3);
    fill(ctx, "#415a6d", x - 6, halfWidth - 2, 12, 30);
    fill(ctx, "#688494", x - 6, halfWidth - 2, 3, 29);
    fill(ctx, "#8da7b8", x - 11, halfWidth - 3, 22, 7);
    fastener(ctx, x - 7, halfWidth + 29, 1.9);
    fastener(ctx, x + 7, halfWidth + 29, 1.9);
  }

  function conveyor(ctx, { x1, y1, x2, y2 }, width, drawSupports) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const half = width / 2;
    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(Math.atan2(y2 - y1, x2 - x1));

    const shadow = ctx.createLinearGradient(0, -half, 0, half + 19);
    shadow.addColorStop(0, "#02091485");
    shadow.addColorStop(0.8, "#02091460");
    shadow.addColorStop(1, "#02091400");
    fill(ctx, shadow, -10, -half - 4, length + 20, width + 25);
    for (const x of drawSupports) support(ctx, x, half);
    fill(ctx, "#738b9e", 0, -half, length, width);
    fill(ctx, "#1c3041", 8, 1 - half, length - 16, width - 2);
    const rollerHeight = width - 14;
    const rollerWidth = 9;
    for (let x = 10; x + rollerWidth < length - 8; x += 9.8) {
      const steel = ctx.createLinearGradient(x, 0, x + rollerWidth, 0);
      steel.addColorStop(0, "#172835");
      steel.addColorStop(0.20, "#324a5c");
      steel.addColorStop(0.45, "#536c7e");
      steel.addColorStop(0.62, "#3e5668");
      steel.addColorStop(0.9, "#273c4c");
      steel.addColorStop(1, "#111f2c");
      fill(ctx, steel, x, -half + 7, rollerWidth, rollerHeight);
    }
    fill(ctx, "#b2c5d1", 6, -half, length - 12, 3);
    fill(ctx, "#536e83", 6, -half + 3, length - 12, 3);
    fill(ctx, "#8ea7b9", 6, half - 6, length - 12, 3);
    fill(ctx, "#b3c4cf", 6, half - 3, length - 12, 2);
    fill(ctx, "#344c5f", 6, half - 1, length - 12, 4);

    for (const x of [0, length - 11]) {
      fill(ctx, "#6c879c", x, -half - 5, 11, width + 13);
      fill(ctx, "#a9bdcb", x, -half - 5, 3, width + 10);
      for (const y of [-half, -half + 18, half - 16, half + 4]) {
        fastener(ctx, x + 6, y, 1.9);
      }
    }
    const plate = ctx.createLinearGradient(0, -12, 0, 12);
    plate.addColorStop(0, "#9cb2c3");
    plate.addColorStop(0.28, "#7590a3");
    plate.addColorStop(1, "#455d70");
    for (const x of [-36, length]) fill(ctx, plate, x, -12, x < 0 ? 36 : 13, 24);
    ctx.restore();
  }

  function baseFor(canvas) {
    const cachedLayer = baseLayers.get(canvas);
    if (cachedLayer && cachedLayer.width === canvas.width && cachedLayer.height === canvas.height) {
      return cachedLayer;
    }
    const layer = canvas.ownerDocument.createElement("canvas");
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext("2d");
    ctx.scale(layer.width / WIDTH, layer.height / HEIGHT);
    floor(ctx);
    conveyor(ctx, BRANCH, 64, [90, 218]);
    conveyor(ctx, MAIN, 74, [53, 247, 428, 744]);
    baseLayers.set(canvas, layer);
    return layer;
  }

  function arrow(ctx, x1, y1, x2, y2, color, width = 2, head = 9) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const baseX = x2 - head * Math.cos(angle);
    const baseY = y2 - head * Math.sin(angle);
    const wingX = (head * 0.51) * Math.sin(angle);
    const wingY = (head * 0.51) * Math.cos(angle);
    stroke(ctx, [[x1, y1], [baseX, baseY]], color, width);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(baseX + wingX, baseY - wingY);
    ctx.lineTo(baseX - wingX, baseY + wingY);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function safetyFence(ctx, open) {
    const frame = "#f4ac39";
    ctx.save();
    ctx.lineJoin = "miter";
    ctx.setLineDash([11, 6]);
    const x1 = 96;
    const x2 = 936;
    const y1 = 36;
    const y2 = 371;
    if (open) {
      stroke(ctx, [[663, y2], [x2, y2], [x2, y1], [x1, y1], [x1, y2], [550, y2]], frame, 3);
      stroke(ctx, [[550, y2], [620, y2 - 59]], "#ff796b", 5);
      for (const x of [550, 663]) {
        fill(ctx, "#ff796b", x - 3, y2 - 8, 6, 13);
      }
    } else {
      stroke(ctx, [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]], frame, 3);
    }
    ctx.restore();

    for (const x of [x1, x2]) {
      for (const y of [y1, y2]) {
        fill(ctx, "#3e4850", x - 6, y - 6, 13, 13);
        outline(ctx, frame, x - 6.5, y - 6.5, 14, 14);
        fastener(ctx, x, y, 2);
      }
    }
  }

  function sensor(ctx, fault, active) {
    for (const y of [111, 191]) {
      fill(ctx, "#0c1820", PHOTOEYE - 12, y + 3, 24, 10);
      fill(ctx, "#7694a7", PHOTOEYE - 10, y, 20, 9);
      fill(ctx, "#aec1cb", PHOTOEYE - 10, y, 20, 2);
      fastener(ctx, PHOTOEYE + 6, y + 5, 1.5);
    }
    const color = fault ? "#f17b71" : active ? "#59ffce" : "#6ee2bf";
    ctx.save();
    if (fault) ctx.setLineDash([4, 6]);
    ctx.shadowColor = color;
    ctx.shadowBlur = fault ? 6 : active ? 15 : 8;
    stroke(ctx, [[PHOTOEYE, 121], [PHOTOEYE, 190]], color, fault ? 2 : 3.2);
    ctx.restore();
  }

  function diverter(ctx, jammed, diverted, active) {
    const x = GATE;
    fill(ctx, "#07131e88", x - 37, 131, 66, 51);
    const shell = ctx.createLinearGradient(x - 34, 120, x + 26, 174);
    shell.addColorStop(0, "#ffad57");
    shell.addColorStop(0.56, "#ee872e");
    shell.addColorStop(1, "#bf591b");
    fill(ctx, "#3b2a23", x - 35, 125, 63, 50);
    fill(ctx, shell, x - 34, 126, 60, 45);
    outline(ctx, "#ffd09a", x - 33.5, 126.5, 58, 43);
    for (const px of [x - 30, x + 21]) {
      for (const py of [131, 166]) fastener(ctx, px, py, 2.3);
    }
    const end = diverted ? [x + 40, 214] : [x + 55, 188];
    const rodColor = jammed ? "#ff796b" : "#ed842a";
    stroke(ctx, [[x - 1, 174], end], "#0a1620", 12);
    stroke(ctx, [[x - 1, 174], end], rodColor, 8);
    stroke(ctx, [[x - 2, 171], [end[0] - 1, end[1] - 3]], "#fbc98f", 2);
    fastener(ctx, x - 1, 174, 3.6);
    if (jammed) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ff796b";
      ctx.strokeRect(x - 43, 117, 78, 62);
      ctx.restore();
    } else if (active) {
      fill(ctx, "#ffe3a2", x + 15, 142, 3, 7);
    }
  }

  function parcelPosition(parcel) {
    const progress = Math.min(1, Math.max(0, parcel.progress));
    if (!parcel.divert || progress <= DIVERT_AT) {
      return { x: MAIN.x1 + (MAIN.x2 - MAIN.x1) * progress, y: MAIN.y1, angle: 0 };
    }
    const routeProgress = (progress - DIVERT_AT) / (1 - DIVERT_AT);
    return {
      x: GATE + (BRANCH.x2 - GATE) * routeProgress,
      y: MAIN.y1 + (BRANCH.y2 - MAIN.y1) * routeProgress,
      angle: Math.atan2(BRANCH.y2 - MAIN.y1, BRANCH.x2 - GATE) * Math.min(routeProgress * 7, 1),
    };
  }

  function drawParcel(ctx, parcel, { x, y, angle }) {
    const w = 46 + (parcel.id % 3) * 3;
    const h = 36 + (parcel.id % 2) * 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = "#020810aa";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 5;
    fill(ctx, "#5f462d", -w / 2, -h / 2 + 2, w + 1, h + 1);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const color = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    color.addColorStop(0, "#f7dcb2");
    color.addColorStop(0.56, "#eed19e");
    color.addColorStop(1, "#d8ae76");
    fill(ctx, color, -w / 2, -h / 2, w, h);
    fill(ctx, "#ffedcc83", -w / 2 + 1, -h / 2 + 1, w - 2, 3);
    fill(ctx, "#c29b6265", -4, -h / 2, 10, h);
    fill(ctx, "#f5e2bd", w / 2 - 25, h / 2 - 15, 19, 12);
    for (let i = 0; i < 9; i++) {
      fill(ctx, "#4a3c2e", w / 2 - 24 + (i * 1.95), h / 2 - 13, i % 3 === 0 ? 1.45 : 0.85, 9);
    }
    ctx.restore();
  }

  function labels(ctx, textSize) {
    const ink = "#f0f6fc";
    ctx.fillStyle = ink;
    ctx.font = "700 " + textSize + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    const callouts = [
      { text: "INFEED", x: 52, y: 108, points: [55, 115, 86, 154] },
      { text: "PHOTOEYE", x: 375, y: 72, points: [361, 79, PHOTOEYE, 112] },
      { text: "DIVERTER", x: 636, y: 74, points: [626, 81, GATE + 2, 123] },
      { text: "OUTFEED", x: 886, y: 295, points: [869, 302, 826, 342] },
    ];
    for (const { text, x, y, points } of callouts) {
      ctx.fillStyle = ink;
      ctx.fillText(text, x, y);
      arrow(ctx, ...points, ink, 2.2, 11);
    }
  }

  globalThis.renderClearCellScene = (canvas, model) => {
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas.width || !canvas.height) return;
    const { motorEnabled, faults, parcels } = model;
    const base = baseFor(canvas);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);

    safetyFence(ctx, faults.guard);
    const guideColor = motorEnabled ? "#f0f6fc" : "#839fb4";
    arrow(ctx, 287, 156, 338, 156, guideColor, 2.8, 12);
    arrow(ctx, 751, 289, 789, 319, guideColor, 2.8, 12);
    const diverted = parcels.some((parcel) => parcel.divert && Math.abs(parcel.progress - DIVERT_AT) < 0.11);
    for (const parcel of parcels) drawParcel(ctx, parcel, parcelPosition(parcel));
    sensor(ctx, faults.heartbeat, motorEnabled);
    diverter(ctx, faults.jam, diverted, motorEnabled);
    const textSize = canvas.clientWidth ? Math.min(28, Math.max(17, 10 * WIDTH / canvas.clientWidth)) : 17;
    labels(ctx, textSize);
    ctx.restore();
  };
})();

(() => {
  'use strict';

  const canvas = document.getElementById('bouquet-canvas');
  const titleWrap = document.getElementById('title-wrap');
  const ctx = canvas.getContext('2d', { alpha: false });

  // Finer pixel-mosaic grid (224x280) for refined, distortion-free pixel art
  const GRID_W = 224;
  const GRID_H = 280;
  const CX = 112;
  const CY = 144;
  const PINCH_Y = 52; // Relative to 3D center CY (screen y = 196)

  // Subtle ordered 2x2 Bayer dither for fine pixel-mosaic texture without harsh noise
  const BAYER_2X2 = [
    [-0.022, 0.008],
    [0.022, -0.008]
  ];

  // Rich 10-step color ramps (interpolated from curated 5-stop anchor palettes)
  const TULIP_ANCHORS = [
    // Phase 0: Soft Blush Pink (Acik Pembe)
    [
      [56, 14, 34],
      [118, 30, 68],
      [186, 58, 106],
      [238, 122, 162],
      [254, 224, 236]
    ],
    // Phase 1: Deep Coral & Rose (Derin Mercan / Gul)
    [
      [54, 12, 24],
      [124, 28, 48],
      [198, 60, 78],
      [242, 118, 118],
      [255, 220, 206]
    ],
    // Phase 2: Warm Pastel Rose (Sicak Pastel)
    [
      [56, 20, 38],
      [116, 44, 74],
      [180, 84, 116],
      [232, 142, 166],
      [253, 230, 234]
    ]
  ];

  const PAPER_ANCHORS = [
    [56, 42, 32],
    [98, 76, 58],
    [146, 116, 90],
    [194, 162, 130],
    [238, 216, 190]
  ];

  const LEAF_ANCHORS = [
    [16, 32, 22],
    [32, 58, 40],
    [52, 88, 62],
    [80, 122, 88],
    [124, 166, 126]
  ];

  const RIBBON_ANCHORS = [
    [78, 32, 46],
    [136, 60, 80],
    [192, 100, 120],
    [232, 156, 172],
    [253, 224, 230]
  ];

  // Warm dark espresso-sepia ink palette for back kraft paper inscription
  const INK_ANCHORS = [
    [22, 12, 10],
    [36, 21, 17],
    [52, 32, 26],
    [70, 46, 37],
    [90, 62, 50]
  ];

  const SHADE_STEPS = 10;
  const BG_COLOR = '#050507';
  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function buildRamp(anchors, steps) {
    const ramp = new Array(steps);
    const maxIdx = anchors.length - 1;
    for (let i = 0; i < steps; i++) {
      const pos = (i / (steps - 1)) * maxIdx;
      const i0 = Math.floor(pos);
      const i1 = Math.min(maxIdx, i0 + 1);
      const frac = pos - i0;
      ramp[i] = [
        Math.round(lerp(anchors[i0][0], anchors[i1][0], frac)),
        Math.round(lerp(anchors[i0][1], anchors[i1][1], frac)),
        Math.round(lerp(anchors[i0][2], anchors[i1][2], frac))
      ];
    }
    return ramp;
  }

  const TULIP_PALETTES = TULIP_ANCHORS.map((a) => buildRamp(a, SHADE_STEPS));
  const PAPER_PALETTE = buildRamp(PAPER_ANCHORS, SHADE_STEPS);
  const LEAF_PALETTE = buildRamp(LEAF_ANCHORS, SHADE_STEPS);
  const RIBBON_PALETTE = buildRamp(RIBBON_ANCHORS, SHADE_STEPS);
  const INK_PALETTE = buildRamp(INK_ANCHORS, SHADE_STEPS);

  function hash3(x, y, z) {
    let n = Math.imul(Math.round(x * 11), 374761393) +
      Math.imul(Math.round(y * 11), 668265263) +
      Math.imul(Math.round(z * 11), 2147483647);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  // Voxel categories
  const KIND_PAPER = 1;
  const KIND_STEM = 2;
  const KIND_LEAF = 3;
  const KIND_TULIP = 4;
  const KIND_RIBBON = 5;
  const KIND_INK = 6;

  // -------------------------------------------------------------------------
  // 3D Tulip Bouquet Generator (Natural Tulips + Strict Kraft Paper Containment)
  // -------------------------------------------------------------------------
  function build3DBouquet() {
    // High-resolution voxel map (in GRID_W=224, GRID_H=280 units)
    const CELL = 0.85;
    const voxelMap = new Map();

    // Shared kraft paper wrap geometry functions so tulips/leaves stay strictly inside
    // theta = 0 is +Z (front), theta = PI is -Z (back)
    function paperTopY(theta) {
      const frontFactor = (Math.cos(theta) + 1) * 0.5; // 1 at front (+Z), 0 at back (-Z)
      // Tall graceful folded wrap at back (-88), sweeping cleanly down in front (+8)
      const baseTop = lerp(-86, 6, Math.pow(frontFactor, 1.45));
      // Soft organic folded kraft peaks on the back & back-sides
      const backPeaks =
        -Math.pow(Math.max(0, Math.cos((theta - Math.PI) * 1.4)), 2) * 16 -
        Math.pow(Math.max(0, Math.cos((theta - 2.15) * 1.8)), 2) * 11 -
        Math.pow(Math.max(0, Math.cos((theta + 2.15) * 1.8)), 2) * 11;
      // Gentle asymmetric front overlap fold
      const frontOverlap = frontFactor * Math.sin(theta) * 8.5;
      return baseTop + backPeaks + frontOverlap;
    }

    function paperRadius(y, theta) {
      if (y >= PINCH_Y) {
        // Flared lower kraft paper skirt
        const p = clamp((y - PINCH_Y) / (104 - PINCH_Y), 0, 1);
        const pleat = Math.sin(theta * 9 + 0.4) * (0.6 + p * 1.8);
        return lerp(14.5, 35.5, p) + pleat;
      }
      // Generously flared upper kraft paper cone that cleanly cradles all tulips
      const topY = paperTopY(theta);
      const span = Math.max(18, PINCH_Y - topY);
      const p = clamp((PINCH_Y - y) / span, 0, 1);
      const maxR = lerp(63.0, 44.0, (Math.cos(theta) + 1) * 0.5);
      const crease = Math.sin(theta * 7 - p * 1.2) * (0.8 + p * 2.0);
      const seamStep = smoothstep(0.05, 0.35, Math.sin(theta)) * smoothstep(0.15, 0.85, (Math.cos(theta) + 1) * 0.5) * 2.2;
      return lerp(14.5, maxR, Math.pow(p, 0.82)) + crease + seamStep;
    }

    function addVoxel(x, y, z, nx, ny, nz, kind, baseTone, hueBucket, priority, clipToPaper = false) {
      // Strictly prevent any stem, leaf, or tulip petal from piercing through the kraft wrap
      if (clipToPaper) {
        const theta = Math.atan2(x, z);
        const topY = paperTopY(theta);
        if (y > topY + 2.5 && y < 103) {
          const maxAllowedR = paperRadius(y, theta) - 2.6;
          const curR = Math.hypot(x, z);
          if (curR > maxAllowedR) return;
        }
      }

      const ix = Math.round(x / CELL);
      const iy = Math.round(y / CELL);
      const iz = Math.round(z / CELL);
      const key = (ix + 512) | ((iy + 512) << 10) | ((iz + 512) << 20);

      const existing = voxelMap.get(key);
      if (existing && existing.priority > priority) return;

      const nLen = Math.hypot(nx, ny, nz) || 1;
      voxelMap.set(key, {
        x,
        y,
        z,
        nx: nx / nLen,
        ny: ny / nLen,
        nz: nz / nLen,
        kind,
        baseTone: clamp(baseTone, 0, 1),
        hueBucket,
        priority
      });
    }

    function orientVector(lx, ly, lz, az, tilt) {
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const tx = lx * ct - ly * st;
      const ty = lx * st + ly * ct;
      const tz = lz;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      return [
        tx * sa + tz * ca,
        ty,
        tx * ca - tz * sa
      ];
    }

    // -----------------------------------------------------------------------
    // 1. 3D Natural Tulip Arrangement (11 well-spaced blooms nestled inside wrap)
    // -----------------------------------------------------------------------
    // Coordinates scaled to 224x280 grid; positioned cleanly inside paperRadius!
    const tulips = [
      // Crown center bloom
      { x: 0, y: -74, z: 2, az: 0.15, tilt: 0.05, scale: 1.06, hue: 1 },
      // Inner ring (4 blooms framing the crown)
      { x: -19, y: -61, z: 14, az: -0.78, tilt: 0.22, scale: 1.04, hue: 2 },
      { x: 19, y: -61, z: 14, az: 0.78, tilt: 0.22, scale: 1.04, hue: 0 },
      { x: -17, y: -64, z: -15, az: -2.32, tilt: 0.20, scale: 1.00, hue: 0 },
      { x: 17, y: -64, z: -15, az: 2.32, tilt: 0.20, scale: 1.00, hue: 2 },
      // Outer ring (6 blooms gently tilted outward, cleanly inside the kraft cone)
      { x: 0, y: -34, z: 30, az: 0.0, tilt: 0.34, scale: 1.06, hue: 2 },
      { x: -29, y: -40, z: 21, az: -0.90, tilt: 0.36, scale: 1.02, hue: 1 },
      { x: 29, y: -40, z: 21, az: 0.90, tilt: 0.36, scale: 1.02, hue: 2 },
      { x: -34, y: -44, z: -3, az: -1.65, tilt: 0.32, scale: 1.00, hue: 0 },
      { x: 34, y: -44, z: -3, az: 1.65, tilt: 0.32, scale: 1.00, hue: 1 },
      { x: 0, y: -50, z: -27, az: Math.PI, tilt: 0.24, scale: 0.98, hue: 1 }
    ];

    // Sculpt each classic, natural-looking cupped 3D tulip head
    for (let i = 0; i < tulips.length; i++) {
      const t = tulips[i];
      const H = 37.5 * t.scale;
      const R = 12.6 * t.scale;

      // 6 smooth overlapping goblet petals (3 inner + 3 outer)
      for (let p = 0; p < 6; p++) {
        const isOuter = (p & 1) === 1;
        const petalAngle = (p * Math.PI) / 3 + (i * 0.52);
        const radMul = isOuter ? 1.05 : 0.90;
        const heightMul = isOuter ? 0.97 : 1.02;

        const vSteps = 34;
        for (let iv = 0; iv <= vSteps; iv++) {
          const v = iv / vSteps; // 0 = rounded calyx base, 1 = softly rounded-pointed tulip tip

          // Classic tulip chalice profile:
          // Smoothly rounded bottom, plump belly at v ~ 0.38, gracefully curving inward at the top
          const bell = Math.sin(Math.pow(v, 0.58) * Math.PI * 0.86);
          const cupR = R * radMul * (0.14 + 0.86 * bell);
          // Slight inward curl at very top rim of a natural tulip petal
          const topCurl = smoothstep(0.72, 1.0, v) * (isOuter ? 1.1 : 1.5);
          const localY = (0.48 - v * heightMul) * H;

          // Smooth rounded-oval tulip petal width (broad & lush, softly tapering to a rounded tip — never spiky!)
          const tipRound = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (v - 0.52) / 0.48), 2.2)), 0.55);
          const baseRound = smoothstep(0.0, 0.22, v);
          const halfSpan = (0.35 + 0.65 * baseRound) * tipRound * (isOuter ? 0.82 : 0.74);

          const uSteps = Math.max(4, Math.ceil(halfSpan * cupR * 1.9));
          for (let iu = 0; iu <= uSteps; iu++) {
            const u = (iu / uSteps) * 2 - 1; // -1..1 across petal
            const theta = petalAngle + u * halfSpan;

            // Gentle convex pillowing of each tulip petal
            const pillow = (1 - u * u) * (isOuter ? 1.45 : 0.95) * Math.sin(v * Math.PI);
            const pr = Math.max(1.2, cupR + pillow - topCurl);

            const lx = Math.cos(theta) * pr;
            const lz = Math.sin(theta) * pr;

            // Smooth 3D outward surface normal (rounded bottom, gentle inward curve at top)
            const slopeY = (0.38 - v) * 0.85;
            const lnx = Math.cos(theta);
            const lny = slopeY;
            const lnz = Math.sin(theta);

            const pos = orientVector(lx, localY, lz, t.az, t.tilt);
            const nrm = orientVector(lnx, lny, lnz, t.az, t.tilt);

            // Delicate natural tulip coloration:
            // Deeper rose/burgundy base cup -> velvety pink/coral mid -> luminous blush upper rim
            const vein = Math.sin(u * 5.0) * 0.024;
            const edgeCrease = smoothstep(1.0, 0.74, Math.abs(u));
            const baseShade = smoothstep(0.0, 0.36, v);
            const tipGlow = smoothstep(0.62, 0.98, v) * 0.14;
            const layerDepth = isOuter ? 0.05 : -0.05;
            const baseTone = (0.30 + 0.36 * v + tipGlow + vein + layerDepth) *
              (0.56 + 0.44 * baseShade) *
              (0.84 + 0.16 * edgeCrease);

            addVoxel(
              t.x + pos[0],
              t.y + pos[1],
              t.z + pos[2],
              nrm[0],
              nrm[1],
              nrm[2],
              KIND_TULIP,
              baseTone,
              t.hue,
              40,
              true
            );
          }
        }
      }

      // 3D Stem converging through pinch waist and emerging cleanly at bottom of kraft skirt
      const basePos = orientVector(0, 0.46 * H, 0, t.az, t.tilt);
      const sx0 = t.x + basePos[0];
      const sy0 = t.y + basePos[1];
      const sz0 = t.z + basePos[2];
      const wx = t.x * 0.14;
      const wz = t.z * 0.14;
      const ex = -t.x * 0.15;
      const ez = -t.z * 0.15;
      const ey = 114 + (i % 3) * 2.0;

      const sSteps = 84;
      for (let k = 0; k <= sSteps; k++) {
        const u = k / sSteps;
        let px, py, pz;
        if (u < 0.68) {
          const p = u / 0.68;
          const cx = lerp(sx0, wx, 0.5) * 1.02;
          const cy = lerp(sy0, PINCH_Y, 0.52);
          const cz = lerp(sz0, wz, 0.5) * 1.02;
          px = (1 - p) * (1 - p) * sx0 + 2 * (1 - p) * p * cx + p * p * wx;
          py = (1 - p) * (1 - p) * sy0 + 2 * (1 - p) * p * cy + p * p * PINCH_Y;
          pz = (1 - p) * (1 - p) * sz0 + 2 * (1 - p) * p * cz + p * p * wz;
        } else {
          const p = (u - 0.68) / 0.32;
          px = lerp(wx, ex, p);
          py = lerp(PINCH_Y, ey, p);
          pz = lerp(wz, ez, p);
        }

        const sr = u > 0.68 ? 1.85 : 2.25;
        for (let a = 0; a < 10; a++) {
          const ang = (a * Math.PI) / 5;
          const ox = Math.cos(ang) * sr;
          const oz = Math.sin(ang) * sr;
          addVoxel(px + ox, py, pz + oz, ox, 0.1, oz, KIND_STEM, 0.48, 0, 20, true);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. 3D Sword-like Tulip Leaves (cleanly contained inside kraft wrap)
    // -----------------------------------------------------------------------
    const leafCount = 12;
    for (let i = 0; i < leafCount; i++) {
      const az = (i * Math.PI * 2) / leafCount + 0.26;
      const isOuter = (i & 1) === 0;
      const rStart = 16;
      const yStart = 18;
      const rMid = isOuter ? 36 : 27;
      const yMid = isOuter ? -16 : -26;
      const rEnd = isOuter ? 43 : 34;
      const yEnd = isOuter ? -52 - (i % 3) * 5 : -66 - (i % 2) * 6;
      const maxW = isOuter ? 6.2 : 5.0;

      const ca = Math.cos(az);
      const sa = Math.sin(az);
      const tx = -sa;
      const tz = ca;

      const steps = 54;
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const r = (1 - u) * (1 - u) * rStart + 2 * (1 - u) * u * rMid + u * u * rEnd;
        const y = (1 - u) * (1 - u) * yStart + 2 * (1 - u) * u * yMid + u * u * yEnd;
        const halfW = maxW * Math.sin(Math.pow(u, 0.78) * Math.PI);
        const wSteps = Math.max(3, Math.ceil(halfW * 2.0));

        for (let iw = -wSteps; iw <= wSteps; iw++) {
          const frac = iw / wSteps;
          const cupIn = (1 - Math.abs(frac)) * 1.6;
          const px = ca * (r - cupIn) + tx * frac * halfW;
          const pz = sa * (r - cupIn) + tz * frac * halfW;
          const nx = ca + tx * frac * 0.42;
          const nz = sa + tz * frac * 0.42;
          const tone = 0.34 + u * 0.30 + (1 - Math.abs(frac)) * 0.14;
          addVoxel(px, y, pz, nx, -0.25, nz, KIND_LEAF, tone, 0, 28, true);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 3. 3D Kraft Paper Cone Wrap & Skirt (Dense, Solid 360-degree Wrap)
    // -----------------------------------------------------------------------
    const yMinPaper = -104;
    const yMaxPaper = 104;
    for (let y = yMinPaper; y <= yMaxPaper; y += 0.78) {
      const approxR = y >= PINCH_Y
        ? lerp(15, 36, (y - PINCH_Y) / (yMaxPaper - PINCH_Y))
        : lerp(15, 64, clamp((PINCH_Y - y) / 120, 0, 1));
      const thetaSteps = Math.max(72, Math.ceil((2 * Math.PI * approxR) / 0.80));

      for (let it = 0; it < thetaSteps; it++) {
        const theta = (it / thetaSteps) * Math.PI * 2;
        const topY = paperTopY(theta);
        if (y < topY) continue;

        const r = paperRadius(y, theta);
        const rNext = paperRadius(y, theta + 0.05);
        const drdt = (rNext - r) / 0.05;

        const px = Math.sin(theta) * r;
        const pz = Math.cos(theta) * r;

        const nx = Math.sin(theta) - Math.cos(theta) * (drdt / (r + 1));
        const nz = Math.cos(theta) + Math.sin(theta) * (drdt / (r + 1));
        const ny = y >= PINCH_Y ? -0.32 : 0.28;

        const waistShadow = 1 - Math.exp(-Math.pow((y - PINCH_Y) / 8.5, 2)) * 0.24;
        const isTopRim = y - topY < 2.4;
        const pleatShade = Math.sin(theta * 9) * 0.045;
        let baseTone = (0.50 + pleatShade) * waistShadow;
        if (isTopRim) baseTone += 0.18;
        if (y > 100) baseTone -= (y - 100) * 0.045;

        addVoxel(px, y, pz, nx, ny, nz, KIND_PAPER, baseTone, 0, 34, false);
      }
    }

    // -----------------------------------------------------------------------
    // 4. 3D Silk/Satin Ribbon Band (360°), Sculpted Front Bow & Flowing Tails
    // -----------------------------------------------------------------------
    for (let dy = -4.2; dy <= 4.2; dy += 0.82) {
      const bandSteps = 108;
      for (let it = 0; it < bandSteps; it++) {
        const theta = (it / bandSteps) * Math.PI * 2;
        const r = 15.8 + Math.sin(theta * 9 + 0.4) * 0.5;
        const px = Math.sin(theta) * r;
        const pz = Math.cos(theta) * r;
        const vCurve = 1 - Math.abs(dy) / 4.8;
        const tone = 0.44 + vCurve * 0.26;
        addVoxel(px, PINCH_Y + dy, pz, Math.sin(theta), dy * 0.16, Math.cos(theta), KIND_RIBBON, tone, 0, 50, false);
      }
    }

    // 3D Center Knot (+Z front)
    for (let dy = -4.8; dy <= 4.8; dy += 0.85) {
      for (let dx = -4.8; dx <= 4.8; dx += 0.85) {
        for (let dz = -3.4; dz <= 4.2; dz += 0.85) {
          const d = Math.hypot(dx / 5.0, dy / 5.0, dz / 4.0);
          if (d <= 1.0 && d >= 0.55) {
            addVoxel(dx, PINCH_Y + dy, 17.0 + dz, dx, dy, dz + 2.0, KIND_RIBBON, 0.58, 0, 55, false);
          }
        }
      }
    }

    // 3D Left & Right Sculpted Bow Loops (hollow satin loops projecting on +Z)
    for (let side = -1; side <= 1; side += 2) {
      const loopSteps = 64;
      for (let i = 0; i <= loopSteps; i++) {
        const t = (i / loopSteps) * Math.PI * 2;
        const u = (1 - Math.cos(t)) * 0.5;
        const lx = side * (3.6 + u * 27.0);
        const ly = PINCH_Y + Math.sin(t) * (2.2 + u * 7.6) + u * 2.0;
        const lz = 17.0 + Math.sin(u * Math.PI) * 6.4 + Math.cos(t) * 1.8;

        for (let w = -2.8; w <= 2.8; w += 0.82) {
          const nx = side * Math.cos(t) * 0.3;
          const ny = Math.sin(t);
          const nz = 0.85;
          const sheen = Math.exp(-Math.pow(u - 0.58, 2) * 7) * 0.22;
          const tone = 0.48 + sheen + (1 - Math.abs(w) / 3.2) * 0.14;
          addVoxel(lx, ly + w * 0.35, lz + w * 0.85, nx, ny, nz, KIND_RIBBON, tone, 0, 54, false);
        }
      }
    }

    // 3D Flowing Ribbon Tails hugging the front kraft skirt (+Z) with V-notched ends
    for (let side = -1; side <= 1; side += 2) {
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const y = lerp(PINCH_Y + 3.5, 103.0, u);
        const theta = side * lerp(0.16, 0.72, Math.pow(u, 0.92));
        const r = paperRadius(y, theta) + 2.0 + Math.sin(u * Math.PI) * 1.0;
        const halfW = lerp(3.6, 5.2, u);

        const wSteps = 9;
        for (let iw = -wSteps; iw <= wSteps; iw++) {
          const frac = iw / wSteps;
          if (u > 0.87 && Math.abs(frac) < ((u - 0.87) / 0.13) * 0.72) continue;
          const a = theta + (frac * halfW) / r;
          const px = Math.sin(a) * r;
          const pz = Math.cos(a) * r;
          const tone = 0.52 + (1 - Math.abs(frac)) * 0.18 + Math.sin(u * 5.5) * 0.08;
          addVoxel(px, y, pz, Math.sin(a), -0.15, Math.cos(a), KIND_RIBBON, tone, 0, 52, false);
        }
      }
    }

    // Pack into compact TypedArrays
    const count = voxelMap.size;
    const vx = new Float32Array(count);
    const vy = new Float32Array(count);
    const vz = new Float32Array(count);
    const vnx = new Float32Array(count);
    const vny = new Float32Array(count);
    const vnz = new Float32Array(count);
    const vKind = new Uint8Array(count);
    const vTone = new Float32Array(count);
    const vHue = new Uint8Array(count);
    const vReveal = new Float32Array(count);

    let minY = 999;
    let maxY = -999;
    for (const v of voxelMap.values()) {
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
    const spanY = Math.max(1, maxY - minY);

    let idx = 0;
    for (const v of voxelMap.values()) {
      vx[idx] = v.x;
      vy[idx] = v.y;
      vz[idx] = v.z;
      vnx[idx] = v.nx;
      vny[idx] = v.ny;
      vnz[idx] = v.nz;
      vKind[idx] = v.kind;
      vTone[idx] = v.baseTone;
      vHue[idx] = v.hueBucket;
      const yNorm = (maxY - v.y) / spanY;
      vReveal[idx] = clamp(yNorm * 0.88 + hash3(v.x, v.y, v.z) * 0.12, 0, 1);
      idx++;
    }

    return { count, vx, vy, vz, vnx, vny, vnz, vKind, vTone, vHue, vReveal, minY, maxY };
  }

  const bouquet = build3DBouquet();

  // Reusable screen-space raster buffers + offscreen ImageData for blazing-fast 60fps blitting
  const BUF_LEN = GRID_W * GRID_H;
  const zBuf = new Float32Array(BUF_LEN);
  const kindBuf = new Uint8Array(BUF_LEN);
  const shadeBuf = new Uint8Array(BUF_LEN);
  const hueBuf = new Uint8Array(BUF_LEN);
  const flashBuf = new Uint8Array(BUF_LEN);

  // Offscreen crisp pixel-grid canvas (blitted with imageSmoothingEnabled = false -> 10x faster than fillRect!)
  const offCanvas = document.createElement('canvas');
  offCanvas.width = GRID_W;
  offCanvas.height = GRID_H;
  const offCtx = offCanvas.getContext('2d');
  const imgData = offCtx.createImageData(GRID_W, GRID_H);
  const imgPixels = new Uint32Array(imgData.data.buffer);

  // Pack RGBA into little-endian Uint32 (0xAABBGGRR)
  function packRGBA(r, g, b, a = 255) {
    return (a << 24) | (b << 16) | (g << 8) | r;
  }

  // -------------------------------------------------------------------------
  // Color Palette Interpolation & Frame Lookup Tables (Uint32 packed)
  // -------------------------------------------------------------------------
  function sampleTulipPalette(phase, shadeIndex) {
    const count = TULIP_PALETTES.length;
    const wrapped = ((phase % count) + count) % count;
    const i0 = Math.floor(wrapped);
    const i1 = (i0 + 1) % count;
    const frac = wrapped - i0;
    const smooth = frac * frac * (3 - 2 * frac);

    const c0 = TULIP_PALETTES[i0][shadeIndex];
    const c1 = TULIP_PALETTES[i1][shadeIndex];
    return [
      Math.round(lerp(c0[0], c1[0], smooth)),
      Math.round(lerp(c0[1], c1[1], smooth)),
      Math.round(lerp(c0[2], c1[2], smooth))
    ];
  }

  function packShifted(rgb, warmthShift = 0, flash = 0) {
    const r = clamp(Math.round(rgb[0] + warmthShift * 8 + flash * 65), 0, 255);
    const g = clamp(Math.round(rgb[1] + warmthShift * 2 + flash * 50), 0, 255);
    const b = clamp(Math.round(rgb[2] - warmthShift * 4 + flash * 55), 0, 255);
    return packRGBA(r, g, b, 255);
  }

  const frameColors = {
    tulipBuckets: [new Uint32Array(SHADE_STEPS), new Uint32Array(SHADE_STEPS), new Uint32Array(SHADE_STEPS)],
    paper: new Uint32Array(SHADE_STEPS),
    leaf: new Uint32Array(SHADE_STEPS),
    ribbon: new Uint32Array(SHADE_STEPS),
    ink: new Uint32Array(SHADE_STEPS)
  };

  function updateFramePalettes(palettePhase, breath) {
    const shifts = [-0.26, 0, 0.26];
    for (let b = 0; b < 3; b++) {
      for (let s = 0; s < SHADE_STEPS; s++) {
        const rgb = sampleTulipPalette(palettePhase + shifts[b], s);
        frameColors.tulipBuckets[b][s] = packShifted(rgb, breath * 0.55, 0);
      }
    }
    for (let s = 0; s < SHADE_STEPS; s++) {
      frameColors.paper[s] = packShifted(PAPER_PALETTE[s], breath * 0.4, 0);
      frameColors.leaf[s] = packShifted(LEAF_PALETTE[s], breath * 0.2, 0);
      frameColors.ribbon[s] = packShifted(RIBBON_PALETTE[s], breath * 0.5, 0);
      frameColors.ink[s] = packShifted(INK_PALETTE[s], breath * 0.2, 0);
    }
  }

  // -------------------------------------------------------------------------
  // Floating Pixel Petals (3 depth layers + gentle tap wave bursts)
  // -------------------------------------------------------------------------
  const PETAL_SHAPES = [
    [
      [1, 0], [2, 0],
      [0, 1], [1, 1], [2, 1],
      [0, 2], [1, 2]
    ],
    [
      [0, 0], [1, 0],
      [1, 1], [2, 1],
      [2, 2]
    ],
    [
      [1, 0],
      [0, 1], [1, 1], [2, 1],
      [0, 2], [1, 2]
    ]
  ];

  const ambientPetals = [];
  const burstPetals = [];
  const AMBIENT_COUNT = REDUCED_MOTION ? 18 : 44;

  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let layout = { offsetX: 0, offsetY: 0, pxSize: 2, bouquetW: 0, bouquetH: 0 };

  function createAmbientPetal(randomY) {
    const depthRoll = Math.random();
    const depth = depthRoll < 0.36 ? 0 : depthRoll < 0.78 ? 1 : 2;
    const scaleByDepth = [0.55, 0.85, 1.15][depth];
    return {
      x: Math.random() * viewW,
      y: randomY ? Math.random() * viewH : -20 - Math.random() * 60,
      vx: (10 + Math.random() * 14) * (0.65 + depth * 0.25),
      vy: (12 + Math.random() * 16) * (0.6 + depth * 0.3),
      swayAmp: 12 + Math.random() * 20,
      swayFreq: 0.7 + Math.random() * 0.9,
      swayPhase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.4,
      depth,
      scale: scaleByDepth,
      shapeIdx: Math.floor(Math.random() * PETAL_SHAPES.length),
      shadeIdx: 4 + Math.floor(Math.random() * (SHADE_STEPS - 4)),
      alpha: [0.34, 0.58, 0.80][depth]
    };
  }

  function spawnPetalWave(originX, originY, count) {
    const maxBurst = 48;
    for (let i = 0; i < count; i++) {
      if (burstPetals.length >= maxBurst) burstPetals.shift();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 26 + Math.random() * 54;
      const depth = Math.random() < 0.45 ? 1 : 2;
      burstPetals.push({
        x: originX + (Math.random() - 0.5) * 16,
        y: originY + (Math.random() - 0.5) * 16,
        vx: Math.cos(angle) * speed + 12,
        vy: Math.sin(angle) * speed - 18,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 2.8,
        depth,
        scale: depth === 2 ? 1.15 : 0.85,
        shapeIdx: Math.floor(Math.random() * PETAL_SHAPES.length),
        shadeIdx: 5 + Math.floor(Math.random() * (SHADE_STEPS - 5)),
        life: 0,
        maxLife: 2.2 + Math.random() * 1.6
      });
    }
  }

  // -------------------------------------------------------------------------
  // Responsive Layout Calculation (Zero Title Overlap on Every Screen Size)
  // -------------------------------------------------------------------------
  function computeLayout() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    const headerRect = titleWrap ? titleWrap.getBoundingClientRect() : { bottom: 64 };
    const topSafe = Math.ceil(headerRect.bottom) + clamp(viewH * 0.025, 10, 28);
    const bottomSafe = clamp(viewH * 0.045, 16, 42);
    const sideSafe = clamp(viewW * 0.06, 14, 48);

    const availW = Math.max(120, viewW - sideSafe * 2);
    const availH = Math.max(160, viewH - topSafe - bottomSafe);

    const activeH = bouquet.maxY - bouquet.minY + 10;
    const activeW = 148;

    const pxSizeW = availW / activeW;
    const pxSizeH = availH / activeH;
    const pxSize = clamp(Math.min(pxSizeW, pxSizeH, 3.0), 0.9, 3.0);

    const bouquetCenterY = CY + (bouquet.minY + bouquet.maxY) * 0.5;
    const targetCenterY = topSafe + availH * 0.5;

    layout = {
      pxSize,
      offsetX: Math.round(viewW * 0.5 - CX * pxSize),
      offsetY: Math.round(targetCenterY - bouquetCenterY * pxSize),
      bouquetW: activeW * pxSize,
      bouquetH: activeH * pxSize
    };
  }

  function initPetals() {
    ambientPetals.length = 0;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      ambientPetals.push(createAmbientPetal(true));
    }
  }

  // -------------------------------------------------------------------------
  // 3D Rotation State (Continuous Gentle Auto-Spin + Touch/Mouse Drag Inertia)
  // -------------------------------------------------------------------------
  const AUTO_SPIN_SPEED = REDUCED_MOTION ? 0.10 : 0.30;
  let rotY = 0;
  let rotX = 0.04;
  let velY = AUTO_SPIN_SPEED;
  let autoSpinDir = 1;
  let isDragging = false;
  let activePointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let dragMoved = false;

  let elapsed = 0;
  let revealTime = REDUCED_MOTION ? 10 : 0;
  const REVEAL_DURATION = 2.65;
  let rafId = null;
  let lastTs = 0;
  let isPaused = false;
  let lastTapTime = 0;

  function drawPetal(p, baseBlock, palettePhase, alphaMul) {
    const shape = PETAL_SHAPES[p.shapeIdx];
    const blk = Math.max(1.4, baseBlock * p.scale * 1.05);
    const rgb = sampleTulipPalette(palettePhase + (p.depth - 1) * 0.15, p.shadeIdx);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = clamp(alphaMul, 0, 1);
    ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

    for (let i = 0; i < shape.length; i++) {
      ctx.fillRect(
        Math.round((shape[i][0] - 1) * blk),
        Math.round((shape[i][1] - 1) * blk),
        Math.ceil(blk),
        Math.ceil(blk)
      );
    }
    ctx.restore();
  }

  function updateAndDrawPetals(dt, palettePhase, minDepth, maxDepth) {
    const spinWind = clamp(velY * 22, -45, 45);
    const wind = Math.sin(elapsed * 0.42) * 8 + spinWind * 0.35;
    const motionMul = REDUCED_MOTION ? 0.35 : 1;

    for (let i = 0; i < ambientPetals.length; i++) {
      const p = ambientPetals[i];
      if (p.depth < minDepth || p.depth > maxDepth) continue;

      p.x += (p.vx + wind + Math.cos(elapsed * p.swayFreq + p.swayPhase) * p.swayAmp) * dt * motionMul;
      p.y += p.vy * dt * motionMul;
      p.rot += p.rotSpeed * dt * motionMul;

      if (p.y > viewH + 28 || p.x > viewW + 36) {
        p.x = Math.random() * (viewW + 80) - 80;
        p.y = -24 - Math.random() * 24;
      } else if (p.x < -40) {
        p.x = viewW + 24;
      }

      const edgeFade = smoothstep(-10, 45, p.y) * smoothstep(viewH + 10, viewH - 55, p.y);
      drawPetal(p, layout.pxSize, palettePhase, p.alpha * edgeFade);
    }

    for (let i = burstPetals.length - 1; i >= 0; i--) {
      const p = burstPetals[i];
      if (p.depth < minDepth || p.depth > maxDepth) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        burstPetals.splice(i, 1);
        continue;
      }

      p.vx *= Math.pow(0.55, dt);
      p.vy += 16 * dt;
      p.x += (p.vx + wind * 0.6) * dt;
      p.y += p.vy * dt;
      p.rot += p.rotSpeed * dt;

      const progress = p.life / p.maxLife;
      const alpha = (1 - progress) * (1 - progress) * 0.88;
      drawPetal(p, layout.pxSize, palettePhase, alpha);
    }
  }

  // Normalized upper-left key light direction in camera space
  const LX = -0.46;
  const LY = -0.50;
  const LZ = 0.73;

  function renderFrame(dt) {
    elapsed += dt;
    if (revealTime < REVEAL_DURATION + 0.6) {
      revealTime += dt;
    }

    const rawReveal = clamp(revealTime / REVEAL_DURATION, 0, 1);
    const revealEase = 1 - Math.pow(1 - rawReveal, 3);

    if (!isDragging) {
      // Smoothly blend flick inertia directly into continuous gentle auto-rotation
      const targetVel = autoSpinDir * AUTO_SPIN_SPEED;
      velY += (targetVel - velY) * (1 - Math.exp(-dt * 2.4));
      rotY += velY * dt;
      rotX += (0.04 - rotX) * Math.min(1, dt * 4.5);
    }

    const cycleRate = REDUCED_MOTION ? 0.04 : 0.21;
    const palettePhase = elapsed * cycleRate;
    const breath = Math.sin(elapsed * 0.9);

    updateFramePalettes(palettePhase, breath);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle warm radial ambient glow behind bouquet
    const glowCx = layout.offsetX + CX * layout.pxSize;
    const glowCy = layout.offsetY + (CY - 20) * layout.pxSize;
    const glowR = Math.max(layout.bouquetW, layout.bouquetH) * 0.68;
    const glowAlpha = (0.075 + 0.02 * breath) * revealEase;
    if (glowAlpha > 0.002) {
      const midRgb = sampleTulipPalette(palettePhase, 5);
      const grad = ctx.createRadialGradient(glowCx, glowCy, glowR * 0.08, glowCx, glowCy, glowR);
      grad.addColorStop(0, `rgba(${midRgb[0]},${midRgb[1]},${midRgb[2]},${glowAlpha.toFixed(4)})`);
      grad.addColorStop(1, 'rgba(5,5,7,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(glowCx - glowR, glowCy - glowR, glowR * 2, glowR * 2);
    }

    // Far-layer floating petals behind the bouquet
    updateAndDrawPetals(dt, palettePhase, 0, 0);

    // -----------------------------------------------------------------------
    // 3D Voxel Projection -> Watertight 2x2 Z-Buffered Offscreen Buffer
    // -----------------------------------------------------------------------
    zBuf.fill(-1e9);
    kindBuf.fill(0);
    flashBuf.fill(0);

    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX);
    const sinX = Math.sin(rotX);

    const count = bouquet.count;
    const { vx, vy, vz, vnx, vny, vnz, vKind, vTone, vHue, vReveal } = bouquet;
    const waveT = elapsed * (REDUCED_MOTION ? 0.25 : 0.75);
    const breathLight = breath * 0.028;

    for (let i = 0; i < count; i++) {
      const rev = vReveal[i];
      if (revealEase < 1 && rev > revealEase) continue;

      const x = vx[i];
      const y = vy[i];
      const z = vz[i];

      const rx = x * cosY + z * sinY;
      const rz1 = -x * sinY + z * cosY;
      const ry = y * cosX - rz1 * sinX;
      const rz = y * sinX + rz1 * cosX;

      const persp = 1 / (1 - rz * 0.0014);
      const gx = Math.floor(CX + rx * persp);
      const gy = Math.floor(CY + ry * persp);

      if (gx < 0 || gx >= GRID_W - 1 || gy < 0 || gy >= GRID_H - 1) continue;

      // Quick reject if all 4 cells of the 2x2 splat are already occluded
      const idx00 = gy * GRID_W + gx;
      const idx10 = idx00 + 1;
      const idx01 = idx00 + GRID_W;
      const idx11 = idx01 + 1;
      if (rz <= zBuf[idx00] && rz <= zBuf[idx10] && rz <= zBuf[idx01] && rz <= zBuf[idx11]) continue;

      const rnx = vnx[i] * cosY + vnz[i] * sinY;
      const rnz1 = -vnx[i] * sinY + vnz[i] * cosY;
      const rny = vny[i] * cosX - rnz1 * sinX;
      const rnz = vny[i] * sinX + rnz1 * cosX;

      const ndl = rnx * LX + rny * LY + rnz * LZ;
      const diffuse = ndl >= 0 ? ndl : -ndl * 0.36;
      const rim = Math.pow(1 - Math.min(1, Math.abs(rnz)), 2) * 0.14;

      const wave = Math.sin(waveT - gx * 0.022 - gy * 0.016) * 0.03;
      const baseShaded = vTone[i] * (0.54 + 0.62 * diffuse) + rim + wave + breathLight;

      const kind = vKind[i];
      const hue = vHue[i];
      const flash = (revealEase < 1 && revealEase - rev < 0.06)
        ? Math.round((1 - (revealEase - rev) / 0.06) * 255)
        : 0;

      // Crisp 1x1 precision for back kraft paper ink inscription; watertight 2x2 splat for all other surfaces
      if (kind === KIND_INK) {
        if (rz > zBuf[idx00]) {
          zBuf[idx00] = rz;
          kindBuf[idx00] = kind;
          hueBuf[idx00] = hue;
          flashBuf[idx00] = flash;
          shadeBuf[idx00] = Math.min(SHADE_STEPS - 1, Math.floor(clamp(baseShaded, 0, 0.999) * SHADE_STEPS));
        }
        continue;
      }

      // Watertight 2x2 Z-buffered splat (eliminates all moire & bleed-through gaps at every angle)
      if (rz > zBuf[idx00]) {
        zBuf[idx00] = rz;
        kindBuf[idx00] = kind;
        hueBuf[idx00] = hue;
        flashBuf[idx00] = flash;
        shadeBuf[idx00] = Math.min(SHADE_STEPS - 1, Math.floor(clamp(baseShaded + BAYER_2X2[gy & 1][gx & 1], 0, 0.999) * SHADE_STEPS));
      }
      if (rz > zBuf[idx10]) {
        zBuf[idx10] = rz;
        kindBuf[idx10] = kind;
        hueBuf[idx10] = hue;
        flashBuf[idx10] = flash;
        shadeBuf[idx10] = Math.min(SHADE_STEPS - 1, Math.floor(clamp(baseShaded + BAYER_2X2[gy & 1][(gx + 1) & 1], 0, 0.999) * SHADE_STEPS));
      }
      if (rz > zBuf[idx01]) {
        zBuf[idx01] = rz;
        kindBuf[idx01] = kind;
        hueBuf[idx01] = hue;
        flashBuf[idx01] = flash;
        shadeBuf[idx01] = Math.min(SHADE_STEPS - 1, Math.floor(clamp(baseShaded + BAYER_2X2[(gy + 1) & 1][gx & 1], 0, 0.999) * SHADE_STEPS));
      }
      if (rz > zBuf[idx11]) {
        zBuf[idx11] = rz;
        kindBuf[idx11] = kind;
        hueBuf[idx11] = hue;
        flashBuf[idx11] = flash;
        shadeBuf[idx11] = Math.min(SHADE_STEPS - 1, Math.floor(clamp(baseShaded + BAYER_2X2[(gy + 1) & 1][(gx + 1) & 1], 0, 0.999) * SHADE_STEPS));
      }
    }

    // Write directly into offscreen ImageData (transparent background -> crisp blit!)
    imgPixels.fill(0);
    for (let i = 0; i < BUF_LEN; i++) {
      const kind = kindBuf[i];
      if (kind === 0) continue;

      const shadeIdx = shadeBuf[i];
      const flashVal = flashBuf[i];

      if (flashVal > 0) {
        const flash = (flashVal / 255) * 0.85;
        const baseRgb =
          kind === KIND_TULIP
            ? sampleTulipPalette(palettePhase + (hueBuf[i] - 1) * 0.26, shadeIdx)
            : kind === KIND_RIBBON
              ? RIBBON_PALETTE[shadeIdx]
              : kind === KIND_INK
                ? INK_PALETTE[shadeIdx]
                : kind === KIND_LEAF || kind === KIND_STEM
                  ? LEAF_PALETTE[shadeIdx]
                  : PAPER_PALETTE[shadeIdx];
        imgPixels[i] = packShifted(baseRgb, 0, flash);
      } else if (kind === KIND_TULIP) {
        imgPixels[i] = frameColors.tulipBuckets[hueBuf[i]][shadeIdx];
      } else if (kind === KIND_PAPER) {
        imgPixels[i] = frameColors.paper[shadeIdx];
      } else if (kind === KIND_INK) {
        imgPixels[i] = frameColors.ink[shadeIdx];
      } else if (kind === KIND_STEM || kind === KIND_LEAF) {
        imgPixels[i] = frameColors.leaf[shadeIdx];
      } else {
        imgPixels[i] = frameColors.ribbon[shadeIdx];
      }
    }

    offCtx.putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      offCanvas,
      layout.offsetX,
      layout.offsetY,
      Math.round(GRID_W * layout.pxSize),
      Math.round(GRID_H * layout.pxSize)
    );

    // -----------------------------------------------------------------------
    // 3D-Projected Crisp Ink Inscription on Back Kraft Paper: "26.10.2026 - ∞"
    // -----------------------------------------------------------------------
    (function drawBackKraftInscription() {
      if (revealEase < 0.45) return;
      // Back center of kraft paper cone (theta = PI -> x = 0, z = -r)
      const backY = -20;
      const backR = 46.5;
      // Outward normal at back center is (0, 0.22, -1)
      const nrz1 = -cosY;
      const nrz = 0.22 * sinX + nrz1 * cosX;
      if (nrz <= 0.18) return; // Hidden when front or sharp side faces camera

      const fade = smoothstep(0.18, 0.48, nrz) * smoothstep(0.45, 0.85, revealEase);
      const px = layout.pxSize;
      const fontSize = Math.max(11, Math.round(11.8 * px));
      const infSize = Math.round(fontSize * 1.24);

      const chars = ['2', '6', '.', '1', '0', '.', '2', '0', '2', '6', ' ', '–', ' ', '∞'];
      const totalChars = chars.length;
      const arcSpan = 1.22; // Angular width across back kraft cone

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let c = 0; c < totalChars; c++) {
        const ch = chars[c];
        if (ch === ' ') continue;

        const frac = (c / (totalChars - 1)) * 2 - 1; // -1..1 left-to-right on back
        const theta = Math.PI + frac * (arcSpan * 0.5);

        // Local 3D position on curved back kraft paper surface
        const lx = Math.sin(theta) * backR;
        const lz = Math.cos(theta) * backR;
        const ly = backY;

        // Per-character outward normal visibility so edge letters curve away cleanly
        const cNrx = Math.sin(theta) * cosY + Math.cos(theta) * sinY;
        const cNrz1 = -Math.sin(theta) * sinY + Math.cos(theta) * cosY;
        const cNrz = 0.22 * sinX + cNrz1 * cosX;
        if (cNrz <= 0.12) continue;

        const rx = lx * cosY + lz * sinY;
        const rz1 = -lx * sinY + lz * cosY;
        const ry = ly * cosX - rz1 * sinX;
        const rz = ly * sinX + rz1 * cosX;

        const persp = 1 / (1 - rz * 0.0014);
        const sx = layout.offsetX + (CX + rx * persp) * px;
        const sy = layout.offsetY + (CY + ry * persp) * px;

        const charAlpha = fade * smoothstep(0.12, 0.42, cNrz) * 0.86;
        const isInf = ch === '∞';

        ctx.save();
        ctx.translate(sx, sy + (isInf ? 1 : 0));
        // Natural cylindrical foreshortening as each character curves around the kraft cone
        ctx.scale(Math.max(0.25, cNrz * persp), persp);
        ctx.font = isInf
          ? `500 ${infSize}px "Cormorant Garamond", Georgia, serif`
          : `600 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
        // Subtle embossed kraft ink look
        ctx.fillStyle = `rgba(38, 22, 16, ${charAlpha.toFixed(3)})`;
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    })();

    // Mid & foreground floating petals in front of the bouquet for depth
    updateAndDrawPetals(dt, palettePhase, 1, 2);
  }

  function loop(ts) {
    if (isPaused) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;

    renderFrame(dt);
    rafId = window.requestAnimationFrame(loop);
  }

  function startLoop() {
    if (rafId !== null) return;
    isPaused = false;
    lastTs = 0;
    rafId = window.requestAnimationFrame(loop);
  }

  function stopLoop() {
    isPaused = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // -------------------------------------------------------------------------
  // Pointer Events: Drag-to-Spin 360°, Flick Inertia, Tap Wave, Double-Tap Replay
  // -------------------------------------------------------------------------
  canvas.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    velY = 0;
    canvas.classList.add('is-dragging');
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      // Ignore
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;

    if (!dragMoved && Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 6) {
      dragMoved = true;
    }

    const sensitivity = Math.min(0.015, 5.2 / Math.max(320, viewW));
    const dAngle = dx * sensitivity;
    rotY += dAngle;
    velY = lerp(velY, clamp(dAngle * 55, -9, 9), 0.45);
    if (Math.abs(dAngle) > 0.002) {
      autoSpinDir = dAngle > 0 ? 1 : -1;
    }
    rotX = clamp(rotX + dy * 0.0028, -0.24, 0.28);
  });

  function endDrag(e) {
    if (!isDragging || e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    canvas.classList.remove('is-dragging');
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {
      // Ignore
    }

    if (dragMoved) {
      return;
    }

    const now = performance.now();
    const isDoubleTap = now - lastTapTime < 340;
    lastTapTime = now;

    if (isDoubleTap && !REDUCED_MOTION) {
      revealTime = 0;
      spawnPetalWave(layout.offsetX + CX * layout.pxSize, layout.offsetY + (CY - 20) * layout.pxSize, 20);
    } else {
      spawnPetalWave(e.clientX, e.clientY, 15);
    }
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  });

  let resizeTimer = null;
  function scheduleLayout() {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(computeLayout, 60);
  }
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('orientationchange', scheduleLayout);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(computeLayout);
  }

  // Boot
  computeLayout();
  initPetals();
  startLoop();
})();

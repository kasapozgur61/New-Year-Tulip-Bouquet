(() => {
  'use strict';

  const canvas = document.getElementById('bouquet-canvas');
  const titleWrap = document.getElementById('title-wrap');
  const ctx = canvas.getContext('2d', { alpha: false });

  // Virtual pixel-mosaic grid dimensions (4:5 aspect ratio)
  const GRID_W = 128;
  const GRID_H = 160;
  const CX = 64;
  const CY = 82;
  const PINCH_Y = 30; // Relative to 3D center CY (screen y = 112)

  // Ordered 2x2 Bayer dithering matrix for crisp pixel-mosaic shading
  const BAYER_2X2 = [
    [-0.046, 0.016],
    [0.046, -0.016]
  ];

  // Curated 6-step tonal palettes (shadow -> highlight)
  const TULIP_PALETTES = [
    // Phase 0: Soft Blush Pink (Acik Pembe)
    [
      [62, 16, 36],
      [116, 31, 66],
      [184, 58, 104],
      [232, 110, 152],
      [249, 165, 194],
      [254, 218, 232]
    ],
    // Phase 1: Deep Coral & Rose (Derin Mercan / Gul)
    [
      [60, 14, 26],
      [122, 28, 48],
      [196, 58, 76],
      [238, 106, 108],
      [251, 160, 148],
      [255, 214, 200]
    ],
    // Phase 2: Warm Pastel Rose (Sicak Pastel)
    [
      [62, 22, 40],
      [114, 44, 72],
      [176, 82, 114],
      [226, 132, 158],
      [246, 182, 196],
      [253, 228, 232]
    ]
  ];

  const PAPER_PALETTE = [
    [58, 43, 33],
    [94, 72, 55],
    [136, 106, 82],
    [176, 143, 113],
    [211, 180, 148],
    [236, 213, 186]
  ];

  const LEAF_PALETTE = [
    [18, 34, 24],
    [32, 56, 40],
    [50, 84, 60],
    [72, 114, 82],
    [100, 144, 106],
    [132, 172, 134]
  ];

  const RIBBON_PALETTE = [
    [82, 34, 46],
    [134, 60, 78],
    [184, 94, 114],
    [222, 138, 156],
    [243, 184, 196],
    [253, 222, 228]
  ];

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

  function hash3(x, y, z) {
    let n = Math.imul(Math.round(x * 13), 374761393) +
      Math.imul(Math.round(y * 13), 668265263) +
      Math.imul(Math.round(z * 13), 2147483647);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  // Voxel categories
  const KIND_PAPER = 1;
  const KIND_STEM = 2;
  const KIND_LEAF = 3;
  const KIND_TULIP = 4;
  const KIND_RIBBON = 5;

  // -------------------------------------------------------------------------
  // 3D Voxel Tulip Bouquet Generator (True 360-Degree Sculpted Bouquet)
  // -------------------------------------------------------------------------
  function build3DBouquet() {
    // Spatial deduplication map (quantized to 0.58 voxel resolution for solid 360-degree surfaces)
    const CELL = 0.58;
    const voxelMap = new Map();

    function addVoxel(x, y, z, nx, ny, nz, kind, baseTone, hueBucket, priority) {
      const ix = Math.round(x / CELL);
      const iy = Math.round(y / CELL);
      const iz = Math.round(z / CELL);
      const key = (ix + 256) | ((iy + 256) << 10) | ((iz + 256) << 20);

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

    // Helper: orient a local vector (lx, ly, lz) along a 3D tulip axis (tilt outward at azimuth)
    function orientVector(lx, ly, lz, az, tilt) {
      // First tilt in X-Y plane around Z axis by `tilt`
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const tx = lx * ct - ly * st;
      const ty = lx * st + ly * ct;
      const tz = lz;
      // Then rotate around Y axis by azimuth `az` (az=0 points toward +Z front)
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      return [
        tx * sa + tz * ca,
        ty,
        tx * ca - tz * sa
      ];
    }

    // -----------------------------------------------------------------------
    // 1. 3D Tulip Arrangement (12 blooms forming a full 360-degree dome)
    // -----------------------------------------------------------------------
    const tulips = [
      // Crown center tulip
      { x: 0, y: -44, z: 0, az: 0.2, tilt: 0.04, scale: 1.04, hue: 1 },
      // Inner ring (4 blooms)
      { x: -12, y: -35, z: 10, az: -0.72, tilt: 0.25, scale: 1.02, hue: 2 },
      { x: 12, y: -35, z: 10, az: 0.72, tilt: 0.25, scale: 1.02, hue: 0 },
      { x: -11, y: -36, z: -11, az: -2.38, tilt: 0.26, scale: 0.98, hue: 0 },
      { x: 11, y: -36, z: -11, az: 2.38, tilt: 0.26, scale: 0.98, hue: 2 },
      // Outer ring (7 blooms evenly distributed around 360 deg)
      { x: 0, y: -17, z: 22, az: 0.0, tilt: 0.42, scale: 1.04, hue: 2 },
      { x: -20, y: -21, z: 15, az: -0.92, tilt: 0.44, scale: 1.00, hue: 1 },
      { x: 20, y: -21, z: 15, az: 0.92, tilt: 0.44, scale: 1.00, hue: 2 },
      { x: -24, y: -23, z: -4, az: -1.72, tilt: 0.45, scale: 0.98, hue: 0 },
      { x: 24, y: -23, z: -4, az: 1.72, tilt: 0.45, scale: 0.98, hue: 1 },
      { x: -14, y: -25, z: -21, az: -2.56, tilt: 0.42, scale: 0.96, hue: 2 },
      { x: 14, y: -25, z: -21, az: 2.56, tilt: 0.42, scale: 0.96, hue: 0 }
    ];

    // Sculpt each 3D tulip head (6 overlapping cupped pointed petals)
    for (let i = 0; i < tulips.length; i++) {
      const t = tulips[i];
      const H = 24.5 * t.scale;
      const R = 7.8 * t.scale;

      // 6 petals: 3 inner (even), 3 outer (odd)
      for (let p = 0; p < 6; p++) {
        const isOuter = (p & 1) === 1;
        const petalAngle = (p * Math.PI) / 3 + (i * 0.41);
        const radMul = isOuter ? 1.06 : 0.86;
        const heightMul = isOuter ? 0.97 : 1.03;

        const vSteps = 28;
        for (let iv = 0; iv <= vSteps; iv++) {
          const v = iv / vSteps; // 0 = cup base, 1 = pointed tip
          // Slender tulip cup profile: rounded base, full belly at v=0.35, tapering softly to crown
          const cupR = R * radMul * (0.20 + 0.80 * Math.sin(Math.pow(v, 0.56) * Math.PI * 0.82));
          const localY = (0.48 - v * heightMul) * H; // base at +0.48H, tip at -0.52H

          // Pointed teardrop petal angular half-width
          const halfSpan = Math.sin(Math.pow(v, 0.72) * Math.PI) * (isOuter ? 0.86 : 0.78);
          const uSteps = Math.max(4, Math.ceil(halfSpan * cupR * 2.3));

          for (let iu = 0; iu <= uSteps; iu++) {
            const u = (iu / uSteps) * 2 - 1; // -1..1 across petal width
            const theta = petalAngle + u * halfSpan;
            // Subtle petal cupping bulge along center of each petal
            const bulge = (1 - u * u) * (isOuter ? 0.95 : 0.65) * Math.sin(v * Math.PI);
            const pr = cupR + bulge;

            const lx = Math.cos(theta) * pr;
            const lz = Math.sin(theta) * pr;

            // Outward 3D normal tilted gently upward at tip, downward at cup base
            const drdv = (0.36 - v) * 0.75;
            const lnx = Math.cos(theta);
            const lny = drdv;
            const lnz = Math.sin(theta);

            const pos = orientVector(lx, localY, lz, t.az, t.tilt);
            const nrm = orientVector(lnx, lny, lnz, t.az, t.tilt);

            // Base-to-tip shading, subtle veins, and darker edge crease between petals
            const vein = Math.sin(u * 6.0) * 0.035;
            const edgeCrease = smoothstep(1.0, 0.68, Math.abs(u));
            const baseShade = smoothstep(0.0, 0.34, v);
            const tipRim = smoothstep(0.65, 0.98, v) * 0.14;
            const innerDepth = isOuter ? 0.06 : -0.05;
            const baseTone = (0.28 + 0.36 * v + tipRim + vein + innerDepth) * (0.58 + 0.42 * baseShade) * (0.82 + 0.18 * edgeCrease);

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
              40
            );
          }
        }
      }

      // 3D Stem from tulip base through pinch point to bottom skirt
      const basePos = orientVector(0, 0.48 * H, 0, t.az, t.tilt);
      const sx0 = t.x + basePos[0];
      const sy0 = t.y + basePos[1];
      const sz0 = t.z + basePos[2];
      const wx = t.x * 0.12;
      const wz = t.z * 0.12;
      const ex = -t.x * 0.14;
      const ez = -t.z * 0.14;
      const ey = 66 + (i % 3) * 1.4;

      const sSteps = 68;
      for (let k = 0; k <= sSteps; k++) {
        const u = k / sSteps;
        let px, py, pz;
        if (u < 0.68) {
          const p = u / 0.68;
          const cx = lerp(sx0, wx, 0.5) * 1.06;
          const cy = lerp(sy0, PINCH_Y, 0.52);
          const cz = lerp(sz0, wz, 0.5) * 1.06;
          px = (1 - p) * (1 - p) * sx0 + 2 * (1 - p) * p * cx + p * p * wx;
          py = (1 - p) * (1 - p) * sy0 + 2 * (1 - p) * p * cy + p * p * PINCH_Y;
          pz = (1 - p) * (1 - p) * sz0 + 2 * (1 - p) * p * cz + p * p * wz;
        } else {
          const p = (u - 0.68) / 0.32;
          px = lerp(wx, ex, p);
          py = lerp(PINCH_Y, ey, p);
          pz = lerp(wz, ez, p);
        }

        const sr = u > 0.68 ? 1.15 : 1.45;
        for (let a = 0; a < 8; a++) {
          const ang = (a * Math.PI) / 4;
          const ox = Math.cos(ang) * sr;
          const oz = Math.sin(ang) * sr;
          addVoxel(px + ox, py, pz + oz, ox, 0.1, oz, KIND_STEM, 0.48, 0, 20);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. 3D Sword-like Tulip Leaves (14 blades fanning around 360 degrees)
    // -----------------------------------------------------------------------
    const leafCount = 14;
    for (let i = 0; i < leafCount; i++) {
      const az = (i * Math.PI * 2) / leafCount + 0.22;
      const isOuter = (i & 1) === 0;
      const rStart = 11;
      const yStart = 12;
      const rMid = isOuter ? 28 : 20;
      const yMid = isOuter ? -6 : -14;
      const rEnd = isOuter ? 35 : 26;
      const yEnd = isOuter ? -26 - (i % 3) * 4 : -38 - (i % 2) * 5;
      const maxW = isOuter ? 4.4 : 3.5;

      const ca = Math.cos(az);
      const sa = Math.sin(az);
      // Tangent perpendicular to radial direction
      const tx = -sa;
      const tz = ca;

      const steps = 44;
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const r = (1 - u) * (1 - u) * rStart + 2 * (1 - u) * u * rMid + u * u * rEnd;
        const y = (1 - u) * (1 - u) * yStart + 2 * (1 - u) * u * yMid + u * u * yEnd;
        const halfW = maxW * Math.sin(Math.pow(u, 0.78) * Math.PI);
        const wSteps = Math.max(2, Math.ceil(halfW * 2.4));

        for (let iw = -wSteps; iw <= wSteps; iw++) {
          const frac = iw / wSteps; // -1..1
          const cupIn = (1 - Math.abs(frac)) * 1.1; // subtle V-channel down leaf center
          const px = ca * (r - cupIn) + tx * frac * halfW;
          const pz = sa * (r - cupIn) + tz * frac * halfW;
          const nx = ca + tx * frac * 0.45;
          const nz = sa + tz * frac * 0.45;
          const tone = 0.32 + u * 0.30 + (1 - Math.abs(frac)) * 0.14;
          addVoxel(px, y, pz, nx, -0.25, nz, KIND_LEAF, tone, 0, 28);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 3. 3D Kraft Paper Cone Wrap & Skirt (Full 360-degree Florist Wrap)
    // -----------------------------------------------------------------------
    // Upper rim height varies around theta: tall crinkled peaks on back/sides, chic low V-dip in front (+Z, theta=0)
    function paperTopY(theta) {
      // cos(theta) = +1 at front (+Z), -1 at back (-Z)
      const frontFactor = (Math.cos(theta) + 1) * 0.5; // 1 at front, 0 at back
      const baseTop = lerp(-46, 5, Math.pow(frontFactor, 1.35));
      // Three florist-fold peaks around back & sides
      const peaks = -Math.pow(Math.max(0, Math.cos((theta - Math.PI) * 1.5)), 2) * 11 -
        Math.pow(Math.max(0, Math.cos((theta - 2.1) * 2.0)), 2) * 7 -
        Math.pow(Math.max(0, Math.cos((theta + 2.1) * 2.0)), 2) * 7;
      // Subtle asymmetric front overlap diagonal
      const frontOverlap = frontFactor * Math.sin(theta) * 5.5;
      return baseTop + peaks + frontOverlap;
    }

    function paperRadius(y, theta) {
      if (y >= PINCH_Y) {
        // Lower flared skirt
        const p = (y - PINCH_Y) / (61 - PINCH_Y);
        const pleat = Math.sin(theta * 9 + 0.5) * (0.4 + p * 1.3);
        return lerp(8.2, 20.5, p) + pleat;
      }
      // Upper cone flaring gracefully from waist to blooms
      const topY = paperTopY(theta);
      const span = Math.max(10, PINCH_Y - topY);
      const p = clamp((PINCH_Y - y) / span, 0, 1);
      const maxR = lerp(33.5, 25.5, (Math.cos(theta) + 1) * 0.5);
      const crease = Math.sin(theta * 7 - p * 1.4) * (0.6 + p * 1.5);
      // Slight radial step at front overlapping fold seam (theta ~ 0.18)
      const seamStep = smoothstep(0.05, 0.35, Math.sin(theta)) * smoothstep(0.1, 0.8, (Math.cos(theta) + 1) * 0.5) * 1.4;
      return lerp(8.2, maxR, Math.pow(p, 0.86)) + crease + seamStep;
    }

    const yMinPaper = -58;
    const yMaxPaper = 61;
    for (let y = yMinPaper; y <= yMaxPaper; y += 0.54) {
      const approxR = y >= PINCH_Y ? lerp(8.5, 21, (y - PINCH_Y) / 31) : lerp(8.5, 34, clamp((PINCH_Y - y) / 70, 0, 1));
      const thetaSteps = Math.max(48, Math.ceil((2 * Math.PI * approxR) / 0.56));

      for (let it = 0; it < thetaSteps; it++) {
        const theta = (it / thetaSteps) * Math.PI * 2;
        const topY = paperTopY(theta);
        if (y < topY) continue;

        const r = paperRadius(y, theta);
        const rNext = paperRadius(y, theta + 0.06);
        const drdt = (rNext - r) / 0.06;

        // theta=0 is +Z (front), theta=PI/2 is +X (right)
        const px = Math.sin(theta) * r;
        const pz = Math.cos(theta) * r;

        // Compute tangent-adjusted outward surface normal for crisp fold shading
        const nx = Math.sin(theta) - Math.cos(theta) * (drdt / (r + 1));
        const nz = Math.cos(theta) + Math.sin(theta) * (drdt / (r + 1));
        const ny = y >= PINCH_Y ? -0.32 : 0.28;

        // Waist pinch shadow & upper rim highlight
        const waistShadow = 1 - Math.exp(-Math.pow((y - PINCH_Y) / 5.2, 2)) * 0.25;
        const isTopRim = y - topY < 1.5;
        const pleatShade = Math.sin(theta * 9) * 0.05;
        let baseTone = (0.50 + pleatShade) * waistShadow;
        if (isTopRim) baseTone += 0.20;
        if (y > 58.5) baseTone -= (y - 58.5) * 0.07;

        addVoxel(px, y, pz, nx, ny, nz, KIND_PAPER, baseTone, 0, 34);
      }
    }

    // -----------------------------------------------------------------------
    // 4. 3D Silk/Satin Ribbon Band (360°), Sculpted Front Bow & Flowing Tails
    // -----------------------------------------------------------------------
    // 360-degree wrapped waist band
    for (let dy = -2.6; dy <= 2.6; dy += 0.65) {
      const bandSteps = 72;
      for (let it = 0; it < bandSteps; it++) {
        const theta = (it / bandSteps) * Math.PI * 2;
        const r = 9.0 + Math.sin(theta * 9 + 0.5) * 0.35;
        const px = Math.sin(theta) * r;
        const pz = Math.cos(theta) * r;
        const vCurve = 1 - Math.abs(dy) / 3.0;
        const tone = 0.44 + vCurve * 0.26;
        addVoxel(px, PINCH_Y + dy, pz, Math.sin(theta), dy * 0.2, Math.cos(theta), KIND_RIBBON, tone, 0, 50);
      }
    }

    // 3D Center Knot (on +Z front)
    for (let dy = -3.0; dy <= 3.0; dy += 0.7) {
      for (let dx = -3.0; dx <= 3.0; dx += 0.7) {
        for (let dz = -2.2; dz <= 2.6; dz += 0.7) {
          const d = Math.hypot(dx / 3.1, dy / 3.1, dz / 2.5);
          if (d <= 1.0 && d >= 0.55) {
            addVoxel(dx, PINCH_Y + dy, 9.8 + dz, dx, dy, dz + 1.2, KIND_RIBBON, 0.58, 0, 55);
          }
        }
      }
    }

    // 3D Left & Right Sculpted Bow Loops (protruding in +Z with hollow interior)
    for (let side = -1; side <= 1; side += 2) {
      const loopSteps = 44;
      for (let i = 0; i <= loopSteps; i++) {
        const t = (i / loopSteps) * Math.PI * 2; // closed 3D ribbon loop
        // Tear-drop loop in X-Y plane, arching out in +Z
        const u = (1 - Math.cos(t)) * 0.5; // 0 at knot, 1 at outer tip
        const lx = side * (2.2 + u * 16.0);
        const ly = PINCH_Y + Math.sin(t) * (1.4 + u * 4.4) + u * 1.2;
        const lz = 9.8 + Math.sin(u * Math.PI) * 3.8 + Math.cos(t) * 1.1;

        // Ribbon band thickness along Z/Y
        for (let w = -1.7; w <= 1.7; w += 0.68) {
          const nx = side * Math.cos(t) * 0.3;
          const ny = Math.sin(t);
          const nz = 0.85;
          const sheen = Math.exp(-Math.pow(u - 0.58, 2) * 7) * 0.22;
          const tone = 0.48 + sheen + (1 - Math.abs(w) / 2.0) * 0.14;
          addVoxel(lx, ly + w * 0.35, lz + w * 0.85, nx, ny, nz, KIND_RIBBON, tone, 0, 54);
        }
      }
    }

    // 3D Flowing Ribbon Tails hugging the front kraft skirt (+Z) with V-notched ends
    for (let side = -1; side <= 1; side += 2) {
      const steps = 46;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const y = lerp(PINCH_Y + 2, 60.5, u);
        const theta = side * lerp(0.16, 0.72, Math.pow(u, 0.92));
        const r = paperRadius(y, theta) + 1.35 + Math.sin(u * Math.PI) * 0.7;
        const halfW = lerp(2.2, 3.1, u);

        const wSteps = 6;
        for (let iw = -wSteps; iw <= wSteps; iw++) {
          const frac = iw / wSteps;
          // V-notch at tail end
          if (u > 0.87 && Math.abs(frac) < ((u - 0.87) / 0.13) * 0.72) continue;
          const a = theta + (frac * halfW) / r;
          const px = Math.sin(a) * r;
          const pz = Math.cos(a) * r;
          const tone = 0.52 + (1 - Math.abs(frac)) * 0.18 + Math.sin(u * 5.5) * 0.08;
          addVoxel(px, y, pz, Math.sin(a), -0.15, Math.cos(a), KIND_RIBBON, tone, 0, 52);
        }
      }
    }

    // Pack into compact TypedArrays for blazing-fast 60fps 3D rotation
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
      const yNorm = (maxY - v.y) / spanY; // 0 at bottom -> 1 at top
      vReveal[idx] = clamp(yNorm * 0.88 + hash3(v.x, v.y, v.z) * 0.12, 0, 1);
      idx++;
    }

    return { count, vx, vy, vz, vnx, vny, vnz, vKind, vTone, vHue, vReveal, minY, maxY };
  }

  const bouquet = build3DBouquet();

  // Reusable screen-space pixel raster buffers (zero per-frame allocations)
  const BUF_LEN = GRID_W * GRID_H;
  const zBuf = new Float32Array(BUF_LEN);
  const kindBuf = new Uint8Array(BUF_LEN);
  const shadeBuf = new Uint8Array(BUF_LEN);
  const hueBuf = new Uint8Array(BUF_LEN);
  const flashBuf = new Uint8Array(BUF_LEN);
  // Copy buffers for 1-pass pinhole closing
  const fillKind = new Uint8Array(BUF_LEN);
  const fillShade = new Uint8Array(BUF_LEN);
  const fillHue = new Uint8Array(BUF_LEN);

  // -------------------------------------------------------------------------
  // Color Palette Interpolation & Frame Lookup Tables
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

  function rgbToCss(rgb, warmthShift = 0, flash = 0) {
    const r = clamp(Math.round(rgb[0] + warmthShift * 8 + flash * 65), 0, 255);
    const g = clamp(Math.round(rgb[1] + warmthShift * 2 + flash * 50), 0, 255);
    const b = clamp(Math.round(rgb[2] - warmthShift * 4 + flash * 55), 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  const frameColors = {
    tulipBuckets: [[], [], []],
    paper: new Array(6),
    leaf: new Array(6),
    ribbon: new Array(6)
  };

  function updateFramePalettes(palettePhase, breath) {
    const shifts = [-0.28, 0, 0.28];
    for (let b = 0; b < 3; b++) {
      for (let s = 0; s < 6; s++) {
        const rgb = sampleTulipPalette(palettePhase + shifts[b], s);
        frameColors.tulipBuckets[b][s] = rgbToCss(rgb, breath * 0.6, 0);
      }
    }
    for (let s = 0; s < 6; s++) {
      frameColors.paper[s] = rgbToCss(PAPER_PALETTE[s], breath * 0.45, 0);
      frameColors.leaf[s] = rgbToCss(LEAF_PALETTE[s], breath * 0.2, 0);
      frameColors.ribbon[s] = rgbToCss(RIBBON_PALETTE[s], breath * 0.55, 0);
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
  const AMBIENT_COUNT = REDUCED_MOTION ? 18 : 48;

  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let layout = { offsetX: 0, offsetY: 0, pxSize: 3, bouquetW: 0, bouquetH: 0 };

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
      shadeIdx: 2 + Math.floor(Math.random() * 4),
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
        shadeIdx: 3 + Math.floor(Math.random() * 3),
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

    const activeH = bouquet.maxY - bouquet.minY + 4;
    const activeW = 86;

    const pxSizeW = availW / activeW;
    const pxSizeH = availH / activeH;
    const rawPx = Math.min(pxSizeW, pxSizeH, 5.2);
    const pxSize = Math.max(1.5, Math.floor(rawPx * 2) / 2);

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
  // 3D Rotation State (Touch/Mouse Drag-to-Spin + Smooth Inertia)
  // -------------------------------------------------------------------------
  let rotY = 0;           // Current yaw angle around vertical axis (radians)
  let rotX = 0.04;        // Subtle pitch tilt (springs back gently to upright)
  let velY = 0;           // Angular velocity for flick inertia
  let isDragging = false;
  let activePointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let dragMoved = false;
  let idlePauseTimer = 0; // Brief pause before subtle auto-turn resumes after user drag

  // Animation & Lifecycle State
  let elapsed = 0;
  let revealTime = REDUCED_MOTION ? 10 : 0;
  const REVEAL_DURATION = 2.65;
  let rafId = null;
  let lastTs = 0;
  let isPaused = false;
  let lastTapTime = 0;

  function drawPetal(p, baseBlock, palettePhase, alphaMul) {
    const shape = PETAL_SHAPES[p.shapeIdx];
    const blk = Math.max(1.5, baseBlock * p.scale * 0.72);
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
  const LX = -0.48;
  const LY = -0.52;
  const LZ = 0.707;

  function renderFrame(dt) {
    elapsed += dt;
    if (revealTime < REVEAL_DURATION + 0.6) {
      revealTime += dt;
    }

    const rawReveal = clamp(revealTime / REVEAL_DURATION, 0, 1);
    const revealEase = 1 - Math.pow(1 - rawReveal, 3);

    // Update 3D rotation physics (inertia + gentle idle turntable once revealed)
    if (!isDragging) {
      rotY += velY * dt;
      velY *= Math.pow(0.08, dt);
      if (Math.abs(velY) < 0.002) velY = 0;

      if (idlePauseTimer > 0) {
        idlePauseTimer = Math.max(0, idlePauseTimer - dt);
      } else if (!REDUCED_MOTION && revealEase > 0.85) {
        // Gentle serene turntable rotation signaling 3D interactivity
        rotY += 0.16 * dt;
      }

      // Gently spring vertical tilt back to balanced upright pose
      rotX += (0.04 - rotX) * Math.min(1, dt * 4.5);
    }

    const cycleRate = REDUCED_MOTION ? 0.04 : 0.21;
    const palettePhase = elapsed * cycleRate;
    const breath = Math.sin(elapsed * 0.9);

    updateFramePalettes(palettePhase, breath);

    // Clear canvas with pure/deep black
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle warm radial ambient glow behind bouquet
    const glowCx = layout.offsetX + CX * layout.pxSize;
    const glowCy = layout.offsetY + (CY - 12) * layout.pxSize;
    const glowR = Math.max(layout.bouquetW, layout.bouquetH) * 0.68;
    const glowAlpha = (0.075 + 0.02 * breath) * revealEase;
    if (glowAlpha > 0.002) {
      const midRgb = sampleTulipPalette(palettePhase, 3);
      const grad = ctx.createRadialGradient(glowCx, glowCy, glowR * 0.08, glowCx, glowCy, glowR);
      grad.addColorStop(0, `rgba(${midRgb[0]},${midRgb[1]},${midRgb[2]},${glowAlpha.toFixed(4)})`);
      grad.addColorStop(1, 'rgba(5,5,7,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(glowCx - glowR, glowCy - glowR, glowR * 2, glowR * 2);
    }

    // Far-layer floating petals behind the bouquet
    updateAndDrawPetals(dt, palettePhase, 0, 0);

    // -----------------------------------------------------------------------
    // 3D Voxel Projection -> Virtual Pixel Grid (Z-Buffered)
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
    const breathLight = breath * 0.032;

    for (let i = 0; i < count; i++) {
      const rev = vReveal[i];
      if (revealEase < 1 && rev > revealEase) continue;

      const x = vx[i];
      const y = vy[i];
      const z = vz[i];

      // Rotate position around Y then subtle X tilt
      const rx = x * cosY + z * sinY;
      const rz1 = -x * sinY + z * cosY;
      const ry = y * cosX - rz1 * sinX;
      const rz = y * sinX + rz1 * cosX;

      // Subtle perspective projection
      const persp = 1 / (1 - rz * 0.0024);
      const gx = Math.round(CX + rx * persp);
      const gy = Math.round(CY + ry * persp);

      if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) continue;

      const bufIdx = gy * GRID_W + gx;
      if (rz <= zBuf[bufIdx]) continue;

      zBuf[bufIdx] = rz;
      kindBuf[bufIdx] = vKind[i];
      hueBuf[bufIdx] = vHue[i];

      // Rotate surface normal for live dynamic 3D shading as the bouquet spins
      const rnx = vnx[i] * cosY + vnz[i] * sinY;
      const rnz1 = -vnx[i] * sinY + vnz[i] * cosY;
      const rny = vny[i] * cosX - rnz1 * sinX;
      const rnz = vny[i] * sinX + rnz1 * cosX;

      // Double-sided diffuse + soft rim light
      const ndl = rnx * LX + rny * LY + rnz * LZ;
      const diffuse = ndl >= 0 ? ndl : -ndl * 0.32;
      const rim = Math.pow(1 - Math.min(1, Math.abs(rnz)), 2) * 0.14;

      const dither = BAYER_2X2[gy & 1][gx & 1];
      const wave = Math.sin(waveT - gx * 0.036 - gy * 0.025) * 0.035;
      const shaded = clamp(vTone[i] * (0.48 + 0.64 * diffuse) + rim + dither + wave + breathLight, 0, 0.999);
      shadeBuf[bufIdx] = Math.min(5, Math.floor(shaded * 6));

      if (revealEase < 1 && revealEase - rev < 0.06) {
        flashBuf[bufIdx] = Math.round((1 - (revealEase - rev) / 0.06) * 255);
      }
    }

    // 1-pass pinhole closing so rotated surfaces stay 100% solid & seamless at any angle
    fillKind.set(kindBuf);
    fillShade.set(shadeBuf);
    fillHue.set(hueBuf);
    for (let gy = 1; gy < GRID_H - 1; gy++) {
      const row = gy * GRID_W;
      for (let gx = 1; gx < GRID_W - 1; gx++) {
        const idx = row + gx;
        if (kindBuf[idx] !== 0) continue;
        const l = kindBuf[idx - 1];
        const r = kindBuf[idx + 1];
        const u = kindBuf[idx - GRID_W];
        const d = kindBuf[idx + GRID_W];
        const neighbors = (l ? 1 : 0) + (r ? 1 : 0) + (u ? 1 : 0) + (d ? 1 : 0);
        if (neighbors >= 3) {
          // Pick closest front-most neighbor
          let bestIdx = idx - 1;
          let bestZ = -1e9;
          if (l && zBuf[idx - 1] > bestZ) { bestZ = zBuf[idx - 1]; bestIdx = idx - 1; }
          if (r && zBuf[idx + 1] > bestZ) { bestZ = zBuf[idx + 1]; bestIdx = idx + 1; }
          if (u && zBuf[idx - GRID_W] > bestZ) { bestZ = zBuf[idx - GRID_W]; bestIdx = idx - GRID_W; }
          if (d && zBuf[idx + GRID_W] > bestZ) { bestZ = zBuf[idx + GRID_W]; bestIdx = idx + GRID_W; }
          fillKind[idx] = kindBuf[bestIdx];
          fillShade[idx] = shadeBuf[bestIdx];
          fillHue[idx] = hueBuf[bestIdx];
        }
      }
    }

    // Draw visible mosaic pixels to the canvas (seamless integer-snapped tiles)
    const px = layout.pxSize;
    const ox = layout.offsetX;
    const oy = layout.offsetY;

    for (let gy = 0; gy < GRID_H; gy++) {
      const y0 = Math.floor(oy + gy * px);
      const y1 = Math.floor(oy + (gy + 1) * px);
      const h = y1 - y0;
      const row = gy * GRID_W;

      for (let gx = 0; gx < GRID_W; gx++) {
        const idx = row + gx;
        const kind = fillKind[idx];
        if (kind === 0) continue;

        const shadeIdx = fillShade[idx];
        const flashVal = flashBuf[idx];

        let color;
        if (flashVal > 0) {
          const flash = (flashVal / 255) * 0.85;
          const baseRgb =
            kind === KIND_TULIP
              ? sampleTulipPalette(palettePhase + (fillHue[idx] - 1) * 0.28, shadeIdx)
              : kind === KIND_RIBBON
                ? RIBBON_PALETTE[shadeIdx]
                : kind === KIND_LEAF || kind === KIND_STEM
                  ? LEAF_PALETTE[shadeIdx]
                  : PAPER_PALETTE[shadeIdx];
          color = rgbToCss(baseRgb, 0, flash);
        } else if (kind === KIND_TULIP) {
          color = frameColors.tulipBuckets[fillHue[idx]][shadeIdx];
        } else if (kind === KIND_PAPER) {
          color = frameColors.paper[shadeIdx];
        } else if (kind === KIND_STEM || kind === KIND_LEAF) {
          color = frameColors.leaf[shadeIdx];
        } else {
          color = frameColors.ribbon[shadeIdx];
        }

        const x0 = Math.floor(ox + gx * px);
        const x1 = Math.floor(ox + (gx + 1) * px);
        ctx.fillStyle = color;
        ctx.fillRect(x0, y0, x1 - x0, h);
      }
    }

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
      // Ignore capture errors on synthetic events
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

    // Horizontal drag rotates 360° around bouquet's vertical axis
    const sensitivity = Math.min(0.015, 5.2 / Math.max(320, viewW));
    const dAngle = dx * sensitivity;
    rotY += dAngle;
    // Track smooth angular velocity for natural flick inertia on release
    velY = lerp(velY, clamp(dAngle * 55, -9, 9), 0.45);

    // Subtle tactile vertical tilt while dragging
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
      // Pause subtle auto-turn briefly after manual spin
      idlePauseTimer = 2.4;
      return;
    }

    // Clean tap / double-tap interaction when not dragging
    const now = performance.now();
    const isDoubleTap = now - lastTapTime < 340;
    lastTapTime = now;

    if (isDoubleTap && !REDUCED_MOTION) {
      revealTime = 0;
      spawnPetalWave(layout.offsetX + CX * layout.pxSize, layout.offsetY + (CY - 12) * layout.pxSize, 20);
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
  window.addEventListener('resize', () => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(computeLayout, 60);
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(computeLayout);
  }

  // Boot
  computeLayout();
  initPetals();
  startLoop();
})();

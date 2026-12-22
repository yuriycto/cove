// Everything on the horizon is drawn in place, including the ink and paper texture.
// A scene is painted only on resize or a change of light.
(() => {
  'use strict';

  const lights = [
    {
      sky: ['#f5a075', '#ffbb81', '#ffe69e'],
      glow: '#fff1b0',
      sun: '#fff7c9',
      cloud: '#ffe1a1',
      shade: '#ef8b69',
      mist: '#ffce87',
      land: ['#e79673', '#c47664', '#8f6060', '#534956', '#233b46', '#102e38'],
      sea: ['#ffbf78', '#7fa096', '#337a80', '#19576a', '#0c344a', '#082639'],
      glint: '#ffdf88',
      lit: '#ffe8b0',
      red: '#cc4a33',
      shadow: '#998078',
    },
    {
      sky: ['#84c4ca', '#c4e0d7', '#ffe7b4'],
      glow: '#ffefc3',
      sun: '#fffae2',
      cloud: '#fff2d2',
      shade: '#9ac7c4',
      mist: '#ffe9cb',
      land: ['#b9c2ad', '#98b1a2', '#729191', '#486f77', '#27505b', '#153846'],
      sea: ['#ffdfad', '#80bcb7', '#36858f', '#1a676f', '#144c5a', '#0b3546'],
      glint: '#ffebbc',
      lit: '#fff5d6',
      red: '#ce5e3b',
      shadow: '#82a0a0',
    },
    {
      sky: ['#3a5283', '#8889b3', '#feb4a0'],
      glow: '#ffd4bb',
      sun: '#fff2db',
      cloud: '#f8aec3',
      shade: '#61628d',
      mist: '#f59083',
      land: ['#ae7c91', '#885f83', '#644e78', '#424370', '#27345b', '#182443'],
      sea: ['#f6a087', '#8e8bb6', '#586fa6', '#374e86', '#203369', '#15234d'],
      glint: '#ffccb8',
      lit: '#ffe3ce',
      red: '#a64c57',
      shadow: '#696e97',
    },
    {
      sky: ['#091c38', '#133354', '#47718a'],
      glow: '#8caedb',
      sun: '#fff4d0',
      cloud: '#86a0b9',
      shade: '#193a58',
      mist: '#7399ae',
      land: ['#375774', '#2a4863', '#213b5b', '#192f48', '#10253e', '#091c32'],
      sea: ['#82a0b8', '#396386', '#264e70', '#153457', '#102742', '#08182e'],
      glint: '#d6e7ff',
      lit: '#aab8c4',
      red: '#563442',
      shadow: '#30415d',
    },
  ];

  function randomSource(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Fractal interpolation gives each ridge a distinct silhouette at every zoom.
  function ridge(points, roughness, random) {
    const output = [points[0]];
    function split(a, b, depth) {
      if (!depth || b[0] - a[0] < 2) {
        output.push(b);
        return;
      }
      const mid = [
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2 + (random() - 0.5) * Math.pow(b[0] - a[0], 0.72) * roughness,
      ];
      split(a, mid, depth - 1);
      split(mid, b, depth - 1);
    }
    for (let i = 1; i < points.length; i++) split(points[i - 1], points[i], 8);
    return output;
  }

  function paint(canvas, scene, horizon) {
    const { width: w, height: height } = canvas.getBoundingClientRect();
    if (!w || !height) return;
    const ratio = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(height * ratio);
    // Prefer a software surface for this static image. Some mobile-sized
    // GPU surfaces lose their context as the canvas enters focus mode.
    const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    c.scale(ratio, ratio);
    const p = lights[scene];
    const h = horizon;
    const depth = height - h;
    const compact = w < 650;
    const s = Math.min(w / 960, h / 245);
    const night = scene > 1;
    const sunX = w * (compact ? 0.635 : 0.605);
    const sunY = h * [0.63, 0.51, 0.55, 0.44][scene];
    const radius = Math.min(w * 0.077, h * [0.253, 0.204, 0.178, 0.144][scene]);
    let rand = randomSource(1783);
    const rect = (x, y, width, size, color) => {
      c.fillStyle = color;
      c.fillRect(x, y, width, size);
    };
    function disc(x, y, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    function polygon(points, color) {
      c.beginPath();
      for (const point of points) c.lineTo(...point);
      c.closePath();
      c.fillStyle = color;
      c.fill();
    }
    function beam(x, y, r, color, opacity) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, color + '00');
      c.globalAlpha = opacity;
      rect(x - r, y - r, r * 2, r * 2, g);
      c.globalAlpha = 1;
    }
    const sky = c.createLinearGradient(0, 0, 0, h);
    p.sky.forEach((color, i) => sky.addColorStop(i * 0.5, color));
    rect(0, 0, w, h + 1, sky);
    beam(sunX, sunY, radius * 5.3, p.glow, night ? 0.36 : 0.74);
    beam(sunX, sunY, radius * 1.75, p.glow, 0.5);
    if (night) {
      for (let i = 0; i < (w * h) / (scene === 3 ? 1150 : 4100); i++) {
        const x = rand() * w,
          y = rand() * h * 0.77;
        const r = rand() ** 3 + 0.3;
        c.globalAlpha = 0.2 + rand() * 0.65;
        disc(x, y, r, p.sun);
        if (r > 1.2) {
          rect(x - 0.35, y - 3, 0.7, 6, p.sun);
          rect(x - 2.5, y - 0.35, 5, 0.7, p.sun);
        }
      }
      c.globalAlpha = 1;
    }
    disc(sunX, sunY, radius, p.sun);
    // Long, torn cloud banks with a separate shadow and light-catching edge.
    function cloud(x, y, width, thickness, alpha) {
      const top = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const f = Math.sin(t * Math.PI) * (0.44 + rand() * 0.55);
        top.push([w * (x + t * width), h * (y - f * thickness)]);
      }
      const line = ridge(top, 0.48, rand);
      c.globalAlpha = alpha;
      polygon(line, p.cloud);
      c.globalAlpha = alpha * 0.7;
      polygon(
        line.map(([a, b]) => [a, (b + h * y) / 2 + 2]),
        p.shade
      );
      for (let i = 0; i < 16; i++) {
        const len = w * width * (0.025 + rand() * 0.32);
        rect(
          (x + rand() * width) * w - len / 2,
          y * h + rand() * 9 - 3,
          len,
          rand() * 1.6,
          i % 3 ? p.cloud : p.shade
        );
      }
      c.globalAlpha = 1;
    }
    cloud(0.74, 0.25, 0.33, 0.065, 0.54);
    cloud(0.685, 0.34, 0.18, 0.023, 0.6);
    cloud(0.355, 0.32, 0.18, 0.034, 0.52);
    cloud(0.23, 0.515, 0.3, 0.062, 0.46);
    cloud(0.455, 0.58, 0.14, 0.018, 0.46);
    cloud(-0.06, 0.61, 0.4, 0.057, 0.69);
    cloud(0.614, 0.705, 0.21, 0.021, 0.65);
    cloud(0.41, 0.79, 0.15, 0.025, 0.64);
    cloud(0.53, 0.837, 0.1, 0.012, 0.47);

    const sea = c.createLinearGradient(0, h, 0, height);
    [0, 0.047, 0.145, 0.348, 0.72, 1].forEach((at, i) => sea.addColorStop(at, p.sea[i]));
    rect(0, h, w, depth, sea);
    // The ripple texture is kept low-contrast where notes will be placed.
    rand = randomSource(2850);
    for (let i = 0; i < (w * depth) / 60; i++) {
      const f = rand() ** 1.7;
      const y = h + f * depth;
      const x = rand() * w;
      const len = (3 + rand() ** 2 * 55) * (0.3 + f);
      const high = rand() > 0.52;
      c.globalAlpha = (0.055 + rand() * 0.24) * (0.19 + (1 - f) ** 4);
      polygon(
        [
          [x - len, y],
          [x + len * 0.28, y - 0.4 - rand() * 1.5],
          [x + len, y],
          [x, y + 0.35 + f],
        ],
        high ? p.mist : p.land[5]
      );
    }
    for (let i = 0; i < w * 0.87; i++) {
      const f = rand() ** 2 * 0.73;
      const x = sunX + (rand() + rand() - 1) * (radius * 1.75 + f * w * 0.17);
      const weight = (1 - f / 0.73) ** 3;
      c.globalAlpha = (0.22 + rand() * 0.72) * weight;
      rect(
        x,
        h + f * depth,
        1 + rand() * 26 * (1 - f),
        0.4 + rand() * 1.4,
        Math.abs(x - sunX) < radius * 0.44 ? p.sun : p.glint
      );
    }
    c.globalAlpha = 1;

    // A tree is a single irregular silhouette. Sparsely drawn trunks show through.
    function fir(x, y, size, color) {
      const lean = (rand() - 0.5) * size * 0.12;
      rect(x - size * 0.024, y - size * 0.6, size * 0.048, size * 0.72, color);
      const a = [],
        b = [];
      for (let i = 0; i < 17; i++) {
        const t = i / 17;
        const bx = x + lean * (1 - t);
        const by = y - size * (1 - t * 0.93);
        const r = (i % 2 ? 0.205 : 0.089) * size * t ** 0.61;
        a.push([bx - r * (0.54 + rand() * 0.89), by + rand() * size * 0.05]);
        b.push([bx + r * (0.54 + rand() * 0.89), by]);
      }
      polygon(a.concat(b.reverse()), color);
    }
    function cape(index, base, profile, treeSize = 0) {
      const color = p.land[index];
      const points = profile.map(([x, elevation]) => [w * x, h * (base - elevation)]);
      const left = points[0][0],
        right = points[points.length - 1][0];
      const shore = h * base;
      const edge = ridge(points, 0.78, rand);
      polygon([...edge, [right, shore], [left, shore]], color);
      if (index >= 2) {
        // Cut slivers of warm light into the sunward faces.
        const direction = left === 0 ? -1 : 1;
        for (const [x, y] of edge) {
          const ink = (shore - y) * rand() * 0.55;
          if (ink < 1) continue;
          c.globalAlpha = 0.045 + rand() * 0.17;
          polygon(
            [
              [x, y],
              [x + direction * ink * 0.64, y + ink],
              [x + direction * ink * 0.49, y + ink * 0.44],
            ],
            p.land[index - 1]
          );
        }
      }
      c.globalAlpha = 1;
      for (const [x, y] of edge) {
        if (treeSize && shore - y > 2 && rand() > 0.18) {
          const size = (0.32 + rand() ** 2) * treeSize * s;
          fir(x, y + 1.5, Math.min(size, (shore - y) * 1.6), color);
        }
      }
      if (base < 1) return;
      for (let i = 0; i < (right - left) * 0.69; i++) {
        const x = left + (right - left) * rand();
        const f = rand() ** 2;
        c.globalAlpha = (0.1 + rand() * 0.64) * (1 - f);
        rect(x - rand() * 12, shore + f * (13 + index * 4), rand() * 35, 0.5 + rand() * 1.6, color);
      }
      c.globalAlpha = 1;
    }
    rand = randomSource(995);
    cape(0, 1, [[0, 0.28], [0.18, 0.31], [0.3, 0.37], [0.37, 0.24], [0.4, 0.27], [0.46, 0.18], [0.52, 0.14], [0.56, 0.07], [0.604, 0]]);
    cape(0, 1, [[0.62, 0], [0.7, 0.16], [0.735, 0.12], [0.8, 0.28], [0.94, 0.49], [1, 0.39]]);
    cape(1, 1, [[0, 0.47], [0.12, 0.38], [0.22, 0.24], [0.26, 0.26], [0.32, 0.2], [0.38, 0.16], [0.4, 0.12], [0.48, 0.052], [0.53, 0]]);
    cape(1, 1, [[0.645, 0], [0.683, 0.048], [0.71, 0.113], [0.76, 0.17], [0.8, 0.13], [0.93, 0.365], [1, 0.32]]);
    cape(2, 1.003, [[0, 0.31], [0.082, 0.35], [0.156, 0.27], [0.195, 0.24], [0.24, 0.135], [0.302, 0.14], [0.36, 0.072], [0.39, 0.064], [0.43, 0]], 5);
    cape(2, 1.008, [[0.69, 0], [0.73, 0.074], [0.76, 0.075], [0.815, 0.19], [0.9, 0.15], [1, 0.49]], 6);
    cape(3, 1.022, [[0, 0.42], [0.06, 0.355], [0.12, 0.237], [0.16, 0.19], [0.19, 0.1], [0.22, 0.091], [0.28, 0.065], [0.34, 0]], 10);
    cape(3, 1.023, [[0.72, 0], [0.75, 0.045], [0.786, 0.127], [0.876, 0.176], [0.92, 0.31], [1, 0.395]], 15);
    cape(4, 1.047, [[0, 0.355], [0.048, 0.29], [0.094, 0.197], [0.124, 0.11], [0.169, 0.095], [0.18, 0.052], [0.21, 0.033], [0.224, 0]], 21);
    cape(4, 1.044, [[0.729, 0], [0.762, 0.04], [0.788, 0.076], [0.81, 0.18], [0.843, 0.223], [0.879, 0.231], [0.947, 0.169], [1, 0.293]], 9);

    function lighthouse() {
      c.save();
      c.translate(w * 0.854, h * 0.84);
      const unit = Math.min(h / 251, w / 735);
      c.scale(unit, unit);
      const dark = p.land[5];
      // Keeper's cottage and chimney.
      rect(15, -15, 40, 19, p.shadow);
      rect(41, -30, 5, 14, dark);
      polygon([[10, -14], [22, -27], [49, -27], [60, -14]], p.red);
      polygon([[10, -14], [22, -27], [34, -14], [34, 4], [10, 4]], p.lit);
      rect(20, -10, 5, 13, dark);
      for (const x of [36, 46]) rect(x, -10, 5, 7, night ? '#ffc36c' : dark);
      // Tapered tower, stripe, trim and balcony.
      polygon([[-15, 7], [-9, -65], [8, -65], [14, 7]], p.lit);
      polygon([[-11, -40], [10, -40], [12, -24], [-13, -24]], p.red);
      c.globalAlpha = 0.67;
      polygon([[0, -65], [9, -65], [15, 7], [3, 7]], p.shadow);
      c.globalAlpha = 1;
      for (const y of [-56, -20, -6]) rect(-6, y, 3.6, 7, dark);
      polygon(
        [[-13, -66], [13, -66], [9, -60], [-9, -60]],
        dark
      );
      rect(-14, -68, 28, 3, dark);
      rect(-14, -74, 28, 1.3, dark);
      for (let x = -13; x <= 13; x += 5.2) rect(x, -74, 1, 8, dark);
      rect(-8, -84, 16, 16, dark);
      rect(-6, -82, 12, 10, '#ffd16a');
      rect(2, -82, 1.8, 10, dark);
      polygon([[-11, -84], [0, -94], [11, -84]], p.red);
      rect(-11, -85, 22, 2, dark);
      rect(-0.8, -100, 1.6, 7, dark);
      disc(0, -95, 2, dark);
      if (night) {
        const light = c.createLinearGradient(-220, 0, 0, 0);
        light.addColorStop(0, '#ffe09b00');
        light.addColorStop(1, '#ffe09b51');
        polygon(
          [[-6, -77], [-220, -116], [-220, -51]],
          light
        );
        beam(-3, -77, 27, '#ffbd57', 0.61);
      }
      disc(-3, -77, 3.6, '#fff8bb');
      c.restore();
    }
    lighthouse();
    cape(5, 1.07, [[0, 0.34], [0.036, 0.234], [0.06, 0.158], [0.096, 0.09], [0.1, 0.045], [0.136, 0.035], [0.148, 0]], 38);
    cape(5, 1.074, [[0.773, 0], [0.79, 0.037], [0.815, 0.06], [0.843, 0.18], [0.887, 0.204], [0.92, 0.23], [0.945, 0.285], [1, 0.39]], 0);
    for (let i = 0; i < 72; i++) {
      const f = rand();
      fir((0.909 + f * 0.103) * w, h * (0.888 - 0.198 * f), s * (12 + rand() * (25 + f * 62)), p.land[5]);
    }
    for (const [x, y, size] of [
      [0.01, 0.739, 83],
      [0.043, 0.85, 74],
      [0.069, 0.926, 48],
      [0.94, 0.831, 60],
      [0.98, 0.75, 91],
    ]) {
      fir(x * w, y * h, size * s, p.land[5]);
    }
    // A tiny sailing dinghy for scale.
    if (scene !== 3) {
      c.save();
      c.translate(w * 0.457, h * 1.054);
      c.scale(s, s);
      polygon([[-19, -5], [18, -5], [12, 0], [-13, 0]], p.land[5]);
      rect(-1, -45, 1.4, 42, p.land[4]);
      polygon([[-3, -41], [-3, -8], [-18, -8]], p.lit);
      polygon([[1, -34], [14, -9], [1, -9]], p.sun);
      polygon([[0, -45], [0, -40], [-9, -43]], p.red);
      rect(-26, 1, 47, 1, p.glint);
      c.restore();
    }
    // Silhouettes of gulls above the headlands.
    if (scene !== 3) {
      for (const [x, y, size, turn] of [
        [0.41, 0.378, 9, -0.1],
        [0.456, 0.236, 13, 0.23],
        [0.49, 0.32, 6, 0.12],
        [0.503, 0.182, 8, -0.2],
        [0.44, 0.413, 5, 0.2],
        [0.559, 0.438, 7, -0.24],
      ]) {
        if (compact && x < 0.45) continue;
        c.save();
        c.translate(w * (compact ? x + 0.16 : x), h * y);
        c.rotate(turn);
        c.scale(size * s, size * s);
        c.beginPath();
        c.moveTo(-1, -0.38);
        c.quadraticCurveTo(-0.39, -0.45, 0, -0.06);
        c.quadraticCurveTo(0.38, -0.53, 1, -0.44);
        c.quadraticCurveTo(0.28, -0.26, 0, 0.2);
        c.quadraticCurveTo(-0.41, -0.27, -1, -0.38);
        c.fillStyle = p.land[5];
        c.fill();
        c.restore();
      }
    }
    // A tile keeps the cost of grain independent of viewport size.
    const tile = document.createElement('canvas');
    tile.width = tile.height = 184;
    const ink = tile.getContext('2d');
    const pixels = ink.createImageData(184, 184);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = rand() < 0.5 ? 255 : 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
      pixels.data[i + 3] = rand() ** 2 * 23;
    }
    ink.putImageData(pixels, 0, 0);
    c.globalCompositeOperation = 'overlay';
    rect(0, 0, w, height, c.createPattern(tile, 'repeat'));
  }
  window.CoveCoast = { paint };
})();

import { horns } from "../world/hero/ornament";

/** The pictures of light above the hearth. They show the idea of each work, not its screens. */
export const PICTURE = { width: 1280, height: 800 };

type Pen = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const ink = { plum: "#3a1430", red: "#cf2f27", gold: "#f0a92f", teal: "#0d8698", deep: "#0a4557", cream: "#fdf1da", sand: "#efd9b0" };

const box = (g: Pen, x: number, y: number, w: number, h: number, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
const disc = (g: Pen, x: number, y: number, r: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};

/** A felt border with ram's horns along the bottom and the top. */
function border(g: Pen, cloth: string, thread: string, accent: string) {
  const { width: w, height: h } = PICTURE;
  for (const y of [0, h - 84]) {
    g.fillStyle = cloth;
    g.fillRect(0, y, w, 84);
    g.fillStyle = accent;
    g.fillRect(0, y ? y - 8 : 84, w, 8);
    for (let i = 0; i < 16; i++) {
      g.save();
      g.translate((i + 0.5) * (w / 16), i % 2 ? y + 14 : y + 70);
      if (i % 2) g.scale(1, -1);
      horns(g, 60, i % 2 ? accent : thread, 0.12);
      g.restore();
    }
  }
}

/** A traveller seen from the front: a hat, a face and shoulders. */
function traveller(g: Pen, x: number, y: number, coat: string, hat: string, beard = false) {
  g.save();
  g.translate(x, y);
  g.save();
  g.beginPath();
  g.arc(0, 0, 58, 0, TAU);
  g.clip();
  g.fillStyle = ink.sand;
  g.fillRect(-60, -60, 120, 120);
  box(g, -46, 34, 92, 60, 26, coat);
  g.restore();
  disc(g, 0, 6, 33, "#e9a878");
  if (beard) {
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(-31, 10);
    g.quadraticCurveTo(-34, 56, 0, 66);
    g.quadraticCurveTo(34, 56, 31, 10);
    g.quadraticCurveTo(0, 32, -31, 10);
    g.fill();
  }
  g.fillStyle = hat;
  g.beginPath();
  g.moveTo(-35, -8);
  g.quadraticCurveTo(-32, -40, 0, -62);
  g.quadraticCurveTo(32, -40, 35, -8);
  g.closePath();
  g.fill();
  box(g, -40, -16, 80, 17, 8, "#b0522a");
  disc(g, -12, 9, 4.4, ink.plum);
  disc(g, 12, 9, 4.4, ink.plum);
  g.restore();
}

/** Small signs for the questions in the scenario. */
const signs: ((g: Pen) => void)[] = [
  (g) => {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 12, -16);
      g.lineTo(s * 28, 0);
      g.lineTo(s * 12, 16);
      g.stroke();
    }
  },
  (g) => {
    g.beginPath();
    g.roundRect(-26, -20, 52, 40, 9);
    g.moveTo(-26, -7);
    g.lineTo(26, -7);
    g.stroke();
  },
  (g) => {
    g.beginPath();
    g.arc(-14, 0, 9, 0, TAU);
    g.moveTo(-5, 0);
    g.lineTo(6, -15);
    g.moveTo(-5, 0);
    g.lineTo(6, 15);
    g.stroke();
    disc(g, 16, -16, 9, g.strokeStyle as string);
    disc(g, 16, 16, 9, g.strokeStyle as string);
  },
  (g) => {
    g.beginPath();
    g.arc(0, 3, 20, 0, TAU);
    g.moveTo(0, -9);
    g.lineTo(0, 3);
    g.lineTo(9, 8);
    g.moveTo(-7, -24);
    g.lineTo(7, -24);
    g.stroke();
  },
  (g) => {
    g.beginPath();
    g.roundRect(-27, -21, 54, 36, 14);
    g.moveTo(-8, 15);
    g.lineTo(-14, 27);
    g.moveTo(-11, -3);
    g.lineTo(11, -3);
    g.stroke();
  },
];

/** One scenario, the same for every candidate: questions across, travellers down, and marks where they meet. */
function maester(g: Pen) {
  const { width: w, height: h } = PICTURE;
  g.fillStyle = ink.cream;
  g.fillRect(0, 0, w, h);
  border(g, "#9d1f22", ink.cream, ink.gold);
  const columns = [390, 562, 734, 906, 1078];
  const rows = [328, 470, 612];
  box(g, 296, 128, 876, 96, 30, ink.deep);
  columns.forEach((x, i) => {
    g.save();
    g.translate(x, 176);
    g.strokeStyle = ink.cream;
    g.lineWidth = 7;
    g.lineCap = g.lineJoin = "round";
    signs[i](g);
    g.restore();
  });
  const marks = [
    [3, 2, 3, 3, 2],
    [2, 3, 1, 3, 3],
    [3, 3, 2, 1, 3],
  ];
  const coats: [string, string][] = [[ink.red, ink.teal], [ink.teal, ink.red], [ink.gold, "#7a2a63"]];
  rows.forEach((y, r) => {
    // The same road under every row.
    g.strokeStyle = "#e6c998";
    g.lineWidth = 16;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(252, y);
    columns.forEach((x, i) => g.quadraticCurveTo(x - 86, y + (i % 2 ? 22 : -22), x, y));
    g.stroke();
    traveller(g, 176, y, ...coats[r], false);
    columns.forEach((x, i) => {
      const mark = marks[r][i];
      disc(g, x, y, 43, "#fffaf0");
      g.strokeStyle = coats[r][0];
      g.lineWidth = 9;
      g.globalAlpha = 0.22;
      g.beginPath();
      g.arc(x, y, 38, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(x, y, 38, -Math.PI / 2, -Math.PI / 2 + (TAU * mark) / 3);
      g.stroke();
      if (mark === 3) {
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(x - 13, y + 1);
        g.lineTo(x - 3, y + 12);
        g.lineTo(x + 15, y - 11);
        g.stroke();
      } else disc(g, x, y, 6 + mark * 4, coats[r][0]);
    });
  });
}

/** Coins that grow month by month, over a month of payments. */
function finora(g: Pen, family: string) {
  const { width: w, height: h } = PICTURE;
  g.fillStyle = ink.deep;
  g.fillRect(0, 0, w, h);
  border(g, "#0d6f80", ink.cream, ink.gold);
  // Interest on interest, with a payment every month.
  const months: number[] = [];
  for (let i = 0, sum = 2.2; i < 12; i++) {
    months.push(sum);
    sum = sum * 1.06 + 0.42;
  }
  const floor = 560;
  const step = 86;
  const left = 172;
  const coin = 13;
  months.forEach((value, i) => {
    const x = left + i * step;
    const n = Math.round(value * 2.35);
    for (let k = 0; k < n; k++) {
      const y = floor - k * coin;
      const wobble = Math.sin(i * 5.1 + k * 2.3) * 2.2;
      g.fillStyle = "#b9731a";
      g.beginPath();
      g.ellipse(x + wobble, y + 6, 33, 11, 0, 0, TAU);
      g.fill();
      g.fillStyle = k % 2 ? "#f3b13a" : "#ffc85c";
      g.beginPath();
      g.ellipse(x + wobble, y, 33, 11, 0, 0, TAU);
      g.fill();
    }
    g.fillStyle = "#ffe2a0";
    g.beginPath();
    g.ellipse(x + Math.sin(i * 5.1 + (n - 1) * 2.3) * 2.2, floor - (n - 1) * coin - 1, 23, 7, 0, 0, TAU);
    g.fill();
  });
  // The biggest coin, with the sign of the tenge.
  const [cx, cy] = [312, 262];
  disc(g, cx + 6, cy + 10, 112, "#07323f");
  disc(g, cx, cy, 112, "#f3b13a");
  disc(g, cx, cy, 94, "#ffcf6b");
  g.fillStyle = "#8d4d0c";
  g.font = `800 138px ${family}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("₸", cx, cy + 8);
  // A month of days. The ones with a payment are lit.
  const paid = new Set([1, 5, 12, 15, 25, 31]);
  for (let day = 1; day <= 31; day++) {
    const x = left - 34 + ((day - 1) * (step * 11 + 68)) / 30;
    disc(g, x, 640, paid.has(day) ? 15 : 8, paid.has(day) ? "#ff7a4d" : "#4c8793");
  }
}

/** Draws the picture for a work, or a plain felt sheet if it has none of its own yet. */
export function drawPicture(id: string, family: string) {
  const canvas = document.createElement("canvas");
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const g = canvas.getContext("2d")!;
  if (id === "maester") maester(g);
  else if (id === "finora") finora(g, family);
  else {
    g.fillStyle = ink.cream;
    g.fillRect(0, 0, PICTURE.width, PICTURE.height);
    border(g, "#9d1f22", ink.cream, ink.gold);
    g.translate(PICTURE.width / 2, 600);
    horns(g, 420, ink.red, 0.09);
  }
  return canvas;
}

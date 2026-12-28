import { TAU } from "../math";

/** The call between the two fires: a friend on the far hill, and Nur in the corner. */
export const CALL = { width: 800, height: 500, rate: 12 };

type Pen = CanvasRenderingContext2D;
const { width: W, height: H } = CALL;

const night = (g: Pen, x: number, y: number, w: number, h: number, glow: string, at: number) => {
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#132a5c");
  sky.addColorStop(1, "#7a3b6e");
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);
  const light = g.createRadialGradient(x + w * at, y + h * 0.9, 0, x + w * at, y + h * 0.9, h * 1.1);
  light.addColorStop(0, glow);
  light.addColorStop(1, "rgba(255, 150, 60, 0)");
  g.fillStyle = light;
  g.fillRect(x, y, w, h);
  g.fillStyle = "#fff3d6";
  for (let i = 0; i < 26; i++) {
    const [sx, sy] = [(Math.sin(i * 91.7) * 0.5 + 0.5) * w, (Math.sin(i * 37.3) * 0.5 + 0.5) * h * 0.6];
    g.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(i * 5.1));
    g.fillRect(x + sx, y + sy, 3, 3);
  }
  g.globalAlpha = 1;
  g.fillStyle = "#2a1846";
  g.beginPath();
  g.moveTo(x, y + h);
  g.quadraticCurveTo(x + w * 0.3, y + h * 0.62, x + w * 0.62, y + h * 0.8);
  g.quadraticCurveTo(x + w * 0.85, y + h * 0.9, x + w, y + h * 0.74);
  g.lineTo(x + w, y + h);
  g.fill();
};

type Person = { coat: string; brim: string; hat: string; talking: number; blink: boolean; rock: number };

/** A peg person from the chest up, around the middle of the face. */
function person(g: Pen, x: number, y: number, size: number, { coat, brim, hat, talking, blink, rock }: Person) {
  g.save();
  g.translate(x, y + 210 * size);
  g.rotate(rock);
  g.scale(size, size);
  g.translate(0, -210);
  g.fillStyle = coat;
  g.beginPath();
  g.moveTo(-58, 92);
  g.bezierCurveTo(-126, 130, -142, 230, -146, 330);
  g.lineTo(146, 330);
  g.bezierCurveTo(142, 230, 126, 130, 58, 92);
  g.fill();
  g.strokeStyle = "#f0b64a";
  g.lineWidth = 13;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 20, 96);
    g.lineTo(s * 24, 330);
    g.stroke();
  }
  g.fillStyle = "#e6a273";
  g.beginPath();
  g.ellipse(0, 10, 112, 104, 0, 0, TAU);
  g.fill();
  g.fillStyle = "rgba(224, 90, 78, 0.55)";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 66, 36, 20, 0, TAU);
    g.fill();
  }
  g.fillStyle = "#2a1022";
  g.strokeStyle = "#2a1022";
  g.lineWidth = 7;
  g.lineCap = "round";
  for (const s of [-1, 1]) {
    g.beginPath();
    if (blink) {
      g.moveTo(s * 40 - 13, 9);
      g.quadraticCurveTo(s * 40, 17, s * 40 + 13, 9);
      g.stroke();
    } else {
      g.ellipse(s * 40, 6, 12.5, 15, 0, 0, TAU);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(s * 40 + 4, 0, 4.5, 0, TAU);
      g.fill();
      g.fillStyle = "#2a1022";
    }
  }
  g.beginPath();
  if (talking > 0.12) {
    g.ellipse(0, 47, 19 + talking * 5, 5 + talking * 19, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#d8493f";
    g.beginPath();
    g.ellipse(0, 52 + talking * 8, 12, 3 + talking * 7, 0, 0, TAU);
    g.fill();
  } else {
    g.moveTo(-23, 40);
    g.quadraticCurveTo(0, 61, 23, 40);
    g.stroke();
  }
  g.fillStyle = hat;
  g.beginPath();
  g.moveTo(-122, -42);
  g.bezierCurveTo(-104, -120, -40, -150, -8, -218);
  g.quadraticCurveTo(0, -230, 8, -218);
  g.bezierCurveTo(40, -150, 104, -120, 122, -42);
  g.fill();
  g.fillStyle = brim;
  g.beginPath();
  g.roundRect(-136, -72, 272, 50, 25);
  g.fill();
  g.restore();
}

export function drawCall(g: Pen, time: number, family: string) {
  g.save();
  night(g, 0, 0, W, H, "rgba(255, 170, 80, 0.95)", 0.5);
  // They take turns to talk.
  const turn = Math.sin(time * 0.9) > 0;
  const voice = (k: number) => Math.max(0, Math.sin(time * 11 + k) * 0.6 + Math.sin(time * 17.3 + k) * 0.4);
  const blink = (k: number) => (time + k) % 3.1 < 0.13;
  person(g, W * 0.45, 236, 1.02, { coat: "#2f6f4e", brim: "#2f4a3b", hat: "#f6ead3", talking: turn ? voice(0) : 0, blink: blink(0), rock: Math.sin(time * 3.1) * 0.075 });

  // Nur's own picture.
  const [x, y, w, h] = [W - 214, 34, 180, 214];
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 28);
  g.clip();
  night(g, x, y, w, h, "rgba(255, 190, 100, 1)", 0.2);
  person(g, x + w / 2, y + 116, 0.52, { coat: "#f3e4cb", brim: "#a4481f", hat: "#0f6f8e", talking: turn ? 0 : voice(2), blink: blink(1.4), rock: Math.sin(time * 2.3) * 0.05 });
  g.restore();
  g.strokeStyle = "#ffe2a8";
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(x, y, w, h, 28);
  g.stroke();

  // The clock and the three buttons.
  const seconds = Math.floor(time) % 3600;
  g.fillStyle = "#fff3df";
  g.font = `600 34px ${family}`;
  g.textBaseline = "middle";
  g.fillText(`${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`, 42, 58);
  const button = (bx: number, color: string, draw: () => void) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(bx, H - 62, 37, 0, TAU);
    g.fill();
    g.save();
    g.translate(bx, H - 62);
    g.strokeStyle = g.fillStyle = "#fff3df";
    g.lineWidth = 5;
    g.lineCap = g.lineJoin = "round";
    draw();
    g.restore();
  };
  button(W * 0.45 - 96, "rgba(30, 16, 58, 0.82)", () => {
    g.beginPath();
    g.roundRect(-7, -19, 14, 24, 7);
    g.fill();
    g.beginPath();
    g.arc(0, -3, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    g.moveTo(0, 11);
    g.lineTo(0, 18);
    g.stroke();
  });
  button(W * 0.45, "#d8322b", () => {
    g.lineWidth = 11;
    g.beginPath();
    g.arc(0, 19, 25, 1.24 * Math.PI, 1.76 * Math.PI);
    g.stroke();
  });
  button(W * 0.45 + 96, "rgba(30, 16, 58, 0.82)", () => {
    g.beginPath();
    g.roundRect(-20, -12, 26, 24, 6);
    g.fill();
    g.beginPath();
    g.moveTo(9, -3);
    g.lineTo(20, -11);
    g.lineTo(20, 11);
    g.lineTo(9, 3);
    g.fill();
  });
  g.restore();
}

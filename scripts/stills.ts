/**
 * Takes the pictures of the chapters in public/stills, and the one for shared links. They show while the world
 * loads, and in browsers that can't draw it. Run it again after a change to a scene:
 *
 *   npm i --no-save playwright && npx playwright install chromium
 *   npm run build && npm start &
 *   npm run stills                 all chapters
 *   npm run stills title infoland  only these
 */
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as { chromium: { launch(options: object): Promise<Browser> } };

type Page = {
  addInitScript(script: () => void): Promise<void>;
  goto(url: string): Promise<unknown>;
  waitForSelector(selector: string, options?: object): Promise<unknown>;
  addStyleTag(style: { content: string }): Promise<unknown>;
  evaluate<R, A>(run: (input: A) => R, input: A): Promise<R>;
  screenshot(options: object): Promise<Buffer>;
};
type Browser = { newPage(options: object): Promise<Page>; close(): Promise<void> };

const site = process.env.SITE ?? "http://localhost:3000";
const folder = new URL("../public/stills/", import.meta.url).pathname;
const shapes = [
  { name: "wide", viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, quality: 66 },
  { name: "tall", viewport: { width: 414, height: 896 }, deviceScaleFactor: 2, quality: 62 },
  // Only the first picture comes in these shapes too. Each is the narrowest window that shows it.
  { name: "desk", viewport: { width: 1440, height: 1280 }, deviceScaleFactor: 1, quality: 62, first: true },
  { name: "square", viewport: { width: 1160, height: 1440 }, deviceScaleFactor: 1, quality: 62, first: true },
  { name: "tablet", viewport: { width: 720, height: 1190 }, deviceScaleFactor: 1.6, quality: 62, first: true },
];
/** Seconds to wait in a chapter before the photo, where its scene needs time to unfold. */
const patience: Record<string, number> = { "prime-source": 8.5, contact: 6 };

/**
 * Runs in the page before its own code. The clock moves only when it is told to, and nothing is drawn before the
 * moment of the photo, so that a computer without a graphics chip can do it too.
 */
function studio() {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
    return get.call(this, kind as "webgl2", { ...options, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true });
  } as typeof get;
  Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
  let drawing = false;
  const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...input: unknown[]) => unknown>;
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "blitFramebuffer", "clear"]) {
    const draw = gl[name];
    gl[name] = function (...input) {
      return drawing ? draw.apply(this, input) : undefined;
    };
  }
  const shown = window.requestAnimationFrame.bind(window);
  let waiting: FrameRequestCallback[] = [];
  let now = performance.now();
  // The world measures how long a frame takes, and here it should always find that there's time for its best look.
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => waiting.push(callback);
  const step = (ms: number) => {
    now += ms;
    const callbacks = waiting;
    waiting = [];
    for (const callback of callbacks) callback(now);
  };
  Object.assign(window, {
    photo(chapter: string, seconds: number) {
      const section = document.querySelector<HTMLElement>(`[data-chapter="${chapter}"]`)!;
      const rest = Number(section.style.getPropertyValue("--rest")) * section.querySelector(".stage")!.clientHeight;
      window.scrollTo(0, section.offsetTop + rest);
      for (let i = 0; i < seconds * 20; i++) step(50);
      drawing = true;
      step(16);
      drawing = false;
      // The photo waits until the browser has put the new frame on the page.
      return new Promise<void>((done) => shown(() => shown(() => done())));
    },
  });
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function open(options: object) {
  const page = await browser.newPage(options);
  await page.addInitScript(studio);
  await page.goto(site);
  await page.waitForSelector('.site[data-mode="walk"]', { timeout: 60_000 });
  await page.addStyleTag({ content: "main, header, .road, nextjs-portal { visibility: hidden !important; }" });
  return async (chapter: string) => {
    await page.evaluate(([id, seconds]) => (window as unknown as { photo(id: string, seconds: number): Promise<void> }).photo(id as string, seconds as number), [chapter, patience[chapter] ?? 4]);
    return page.screenshot({ type: "png", timeout: 60_000 });
  };
}

await mkdir(folder, { recursive: true });
const wanted = process.argv.slice(2);
const jobs = [
  ...shapes.map(({ name, quality, first, ...options }) => async () => {
    if (first && wanted.length && !wanted.includes("title")) return;
    const take = await open(options);
    const page = await fetch(site).then((response) => response.text());
    const chapters = first ? ["title"] : [...page.matchAll(/data-chapter="([\w-]+)"/g)].map(([, id]) => id);
    for (const chapter of wanted.length ? chapters.filter((id) => wanted.includes(id)) : chapters) {
      const file = await sharp(await take(chapter)).webp({ quality, effort: 6 }).toBuffer();
      await writeFile(`${folder}${chapter}-${name}.webp`, file);
      console.log(`${chapter}-${name}.webp ${Math.round(file.length / 1024)} KB`);
    }
  }),
  async () => {
    if (wanted.length && !wanted.includes("title")) return;
    const take = await open({ viewport: { width: 1200, height: 630 } });
    await sharp(await take("title")).jpeg({ quality: 84, mozjpeg: true }).toFile(new URL("../src/app/opengraph-image.jpg", import.meta.url).pathname);
  },
];
// Two at a time, so that a small computer can keep up.
while (jobs.length) await Promise.all(jobs.splice(0, 2).map((job) => job()));
await browser.close();

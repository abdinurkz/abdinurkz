"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Sound } from "@/audio/Sound";
import type { Journey, JourneyState } from "@/stage/Journey";
import type { LaunchOptions } from "@/stage/launch";
import type { Plan } from "@/world/plan";
import type { FireStyle } from "@/world/World";
import { ElderIcon, PauseIcon, PlayIcon, SoundIcon } from "./icons";
import { Road } from "./Road";

type Props = {
  plan: Plan;
  /** The name that stands in the grass. */
  name: string;
  chapters: { id: string; name: string }[];
  fires: FireStyle[];
  works: { id: string; tint: string }[];
  stars: number;
  children: ReactNode;
};

/** The 3D world behind the words, with the controls over them. */
export function Stage({ plan, name, chapters, fires, works, stars, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const journey = useRef<Journey>(null);
  const sound = useRef<Sound>(null);
  /** Was the story asked to play before the world was ready? */
  const eager = useRef(false);
  const [state, setState] = useState<JourneyState>({ chapter: "title", playing: false, moved: false, ink: "light" });
  const [mode, setMode] = useState<"loading" | "walk" | "still">("loading");
  const [loud, setLoud] = useState(false);
  const [elder, setElder] = useState(false);

  useEffect(() => {
    const leave = new AbortController();
    const { signal } = leave;
    void begin({ canvas: canvas.current!, veil: veil.current!, road: root.current!, plan, name, fires, works, stars, onChange: setState }, signal).then((made) => {
      if (signal.aborted) return made?.dispose();
      if (!made) return setMode("still");
      journey.current = made;
      made.sound = sound.current;
      setMode("walk");
      if (eager.current) made.toggle(true);
    });
    return () => {
      leave.abort();
      journey.current?.dispose();
      journey.current = null;
      sound.current?.dispose();
      sound.current = null;
    };
  }, [plan, name, fires, works, stars]);

  // Without the world, the page only has to know which chapter is on the screen.
  useEffect(() => {
    if (mode !== "still") return;
    const middle = new IntersectionObserver((entries) => {
      const index = chapters.findIndex(({ id }) => entries.some(({ isIntersecting, target }) => isIntersecting && (target as HTMLElement).dataset.chapter === id));
      if (index < 0) return;
      const last = chapters.length - 1;
      root.current!.style.setProperty("--along", String(index / last));
      setState((state) => ({ ...state, chapter: chapters[index].id, ink: index === last ? "dark" : "light" }));
    }, { rootMargin: "-50% 0px" });
    for (const section of document.querySelectorAll("[data-chapter]")) middle.observe(section);
    return () => middle.disconnect();
  }, [mode, chapters]);

  const hear = (on: boolean) => {
    if (on) sound.current ??= new Sound(plan);
    sound.current?.set(on);
    if (journey.current) journey.current.sound = sound.current;
    setLoud(on);
  };

  /** Links to a chapter walk there, and the first button plays the story with its music. */
  const click = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLElement>("[data-walk]");
    if (link && journey.current) {
      event.preventDefault();
      journey.current.go(link.dataset.walk!);
    } else if (target.closest("[data-play]")) {
      hear(true);
      if (journey.current) journey.current.toggle(true);
      else eager.current = true;
    }
  };

  return (
    <div ref={root} className="site" data-mode={mode} data-ink={state.ink} data-moved={state.moved || undefined} onClick={click}>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={veil} className="veil" aria-hidden="true" />
      <header>
        <a className="home" href="#title" data-walk="title">{chapters[0].name}</a>
        <div className="controls">
          <button type="button" onClick={() => journey.current?.toggle()} disabled={mode !== "walk"}>
            {state.playing ? <PauseIcon /> : <PlayIcon />}
            <span>{state.playing ? "Pause" : "Play"}</span>
          </button>
          <button type="button" aria-pressed={loud} onClick={() => hear(!loud)}>
            <SoundIcon on={loud} />
            <span>Sound</span>
          </button>
          <button
            type="button"
            aria-pressed={elder}
            disabled={mode !== "walk"}
            onClick={() => {
              journey.current?.setElder(!elder);
              sound.current?.toll();
              setElder(!elder);
            }}
          >
            <ElderIcon />
            <span>Alter ego</span>
          </button>
        </div>
      </header>
      {children}
      <Road chapters={chapters} current={state.chapter} />
    </div>
  );
}

/** Starts the story, unless this browser can't draw the world or its owner asks for less motion. */
async function begin(options: LaunchOptions, signal: AbortSignal) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !canRender()) return null;
  try {
    const { launch } = await import("@/stage/launch");
    return signal.aborted ? null : await launch(options);
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** The world needs a real graphics chip. Drawing it on the processor would make the page crawl. */
function canRender() {
  const test = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  test?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(test);
}

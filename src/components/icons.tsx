import type { ReactNode } from "react";

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const PlayIcon = () => <Icon><path d="M8 5.6v12.8L18.4 12z" fill="currentColor" /></Icon>;
export const PauseIcon = () => <Icon><path d="M8.5 6v12M15.5 6v12" strokeWidth="3.2" /></Icon>;

/** A dombra, the two-stringed lute of the steppe. Its strings move while the music plays. */
export const SoundIcon = ({ on }: { on: boolean }) => (
  <Icon>
    <path d="M14.2 9.8 20 4M18.4 3.2l2.4 2.4" />
    <path d="M14.6 9.4c1.5 2.9.6 6.6-2.4 9.1-2.7 2.2-6.1 2.2-7.7.6s-1.6-5 .6-7.7c2.5-3 6.6-3.5 9.5-2z" />
    {on ? <path className="strings" d="M8 16l6-6M9.6 17.4l5.4-5.4" strokeWidth="1.2" /> : <path d="M4 4l16 16" />}
  </Icon>
);

/** A white beard under two closed eyes. */
export const ElderIcon = () => (
  <Icon>
    <path d="M7.2 8.4c.6.7 1.8.7 2.4 0M14.4 8.4c.6.7 1.8.7 2.4 0" />
    <path d="M5 11c.4 5.6 3.4 9.6 7 9.6s6.6-4 7-9.6c-1.5 1.7-3.3 2-4.7 1.2-.9-.5-1.6-.5-2.3 0-.7-.5-1.4-.5-2.3 0-1.4.8-3.2.5-4.7-1.2z" />
    <path d="M5 11V8.6C5 5 8 3 12 3s7 2 7 5.6V11" />
  </Icon>
);

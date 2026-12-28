/**
 * Everything the site says. Change the words here; the page, the 3D world and the
 * progress road all follow.
 */
import type { SightName } from "@/world/sights";

export type Link = { label: string; href: string };

export type Company = {
  /** Used in the address of the chapter, such as #kaspi. */
  id: string;
  name: string;
  role: string;
  /** For example "2022 to 2024". */
  years: string;
  text: string;
  link?: Link;
  /**
   * What stands beside the fire: "lanterns" (a crowd), "caravan" (wind-up camels), "cinema" (a film on the
   * steppe), "stones" (signed papers) or "signal" (a call between two fires). Without one, the fire stands alone.
   */
  sight?: SightName;
  /** The banner beside the fire: one to three letters, and the colours of the cloth and the ink. */
  mark: string;
  cloth: string;
  ink: string;
};

export type Work = {
  id: string;
  name: string;
  text: string;
  /** Short facts under the text. */
  facts: string[];
  links: Link[];
  /** The light that the picture throws around the hearth. */
  tint: string;
  /** Nur becomes the white-bearded elder while this work is on the screen. */
  elder?: boolean;
};

export const person = {
  /** The first name. It stands in the grass in the first scene. */
  name: "Abdinur",
  /** What search engines and shared links show. */
  title: "Abdinur Kuatbek, frontend developer",
  description: "Senior frontend developer in Almaty. Walk with Nur across the steppe from sunset to sunrise, past the places I’ve worked and the things I’ve built.",
};

export const words = {
  title: {
    line: "I’m a senior frontend developer in Almaty. Walk with me from sunset to sunrise, past the places I’ve worked and the things I’ve built.",
    play: "Play the story",
    hint: "Scroll at your own pace",
  },
  name: {
    heading: "Nur means light",
    text: "It’s the second half of my name, and a fair description of the job: take something that works in the dark and put it where people can see it.",
  },
  light: {
    heading: "I build for the web",
    text: "I studied at the International IT University in Almaty, and I’ve built interfaces for a living since 2020: the part of a product that people touch, read and decide things with. Every fire up ahead is a place I’ve worked.",
  },
  tools: {
    heading: "The stars I steer by",
    text: "On the steppe you keep your course by a few stars you know well. These are mine.",
  },
  contact: {
    heading: "There’s road left",
    text: "Got something worth building? Come and find me.",
    again: "Walk it again",
  },
};

/** One fire on the road for each company, in the order they happened. Up to seven fit. */
export const companies: Company[] = [
  {
    id: "gocrowd",
    name: "GoCrowd",
    role: "Junior frontend engineer",
    years: "2020 to 2021",
    text: "The road starts at a young start-up, where a crowd of small investors lifts one idea. I built the forms for investors and business angels, the identity check and the first steps for founders.",
    sight: "lanterns",
    mark: "GC",
    cloth: "#0b5d74",
    ink: "#f6e3c0",
  },
  {
    id: "python-rpa",
    name: "Python RPA",
    role: "Middle frontend engineer",
    years: "2021 to 2023",
    text: "Here routine work walks by itself. I helped build a platform that runs a bank’s processes step by step, from a new client to a card in their hand, with forms that assemble themselves along the way.",
    sight: "caravan",
    mark: "RPA",
    cloth: "#b8690f",
    ink: "#fdf0d2",
  },
  {
    id: "prime-source",
    name: "Prime Source",
    role: "Middle frontend engineer",
    years: "2022 to 2023",
    text: "Cinema that fits in a pocket. We rebuilt the mobile version of Kino.kz, Halyk Bank’s ticket service, from scratch. I also worked on sign-in with a one-time code, the widgets and the emails.",
    sight: "cinema",
    mark: "PS",
    cloth: "#7a2463",
    ink: "#f7dcc4",
  },
  {
    id: "infoland",
    name: "Infoland",
    role: "Middle frontend engineer",
    years: "2023 to 2024",
    text: "Papers used to be carved in stone. In Darlean I built two modules, documents and budgets: companies fill in a template, sign it in the eGov mobile app, and plan every month’s income and expenses.",
    sight: "stones",
    mark: "IN",
    cloth: "#1f4391",
    ink: "#f3e2c0",
  },
  {
    id: "freedom-bank",
    name: "Freedom Bank",
    role: "Frontend engineer",
    years: "since 2025",
    text: "The fire I tend now. I build video calls over WebRTC, the admin side of the super app, with transfers and deposits for businesses, and a CRM for corporate clients.",
    sight: "signal",
    mark: "F",
    cloth: "#256b3c",
    ink: "#f4e7c4",
  },
];

export const works: Work[] = [
  {
    id: "maester",
    name: "Maester",
    text: "My alter ego is Maester Aemon, and this is his kind of work: frontend interviews that follow one shared scenario, so every candidate walks the same road.",
    facts: [],
    links: [{ label: "Open Maester", href: "https://frontend-maester.vercel.app" }],
    tint: "#ffdca0",
    elder: true,
  },
  {
    id: "finora",
    name: "Finora",
    text: "Personal finance for Kazakhstan: a deposit calculator, bank rates and recurring payments. There is no server, so your numbers never leave your browser.",
    facts: ["Money is counted in whole tiyn, and the totals are checked across 1,000 random scenarios."],
    links: [{ label: "Read the code", href: "https://github.com/abdinurkz/finora" }],
    tint: "#9fe6e0",
  },
];

/** The names in the constellation. Up to eleven fit. The sixth and the seventh stand close together, so short names suit them. */
export const tools = ["TypeScript", "React", "Vitest", "Next.js", "Tailwind CSS", "Nx", "Vite", "WebRTC", "Vue", "single-spa", "Redux Toolkit"];

export const links: Link[] = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/abdinurkz/" },
  { label: "GitHub", href: "https://github.com/abdinurkz" },
];

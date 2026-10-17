import profile from "@/data/profile.json";
import publications from "@/data/publications.json";

/**
 * The CV Tower: every stop of the elevator ride is one chapter of the CV.
 * Text is pulled from data/*.json so the tower stays in sync with the rest of the site.
 */

export type TowerLink = { label: string; url: string };

export type TowerStop = {
  id: string;
  /** Elevator button label: G, B1, F1…F7, PH, R */
  code: string;
  kind: "lobby" | "foundation" | "floor" | "penthouse" | "roof";
  /** Shown on the elevator display; the building's height is time. */
  year: string;
  title: string;
  org?: string;
  period?: string;
  place?: string;
  color: string;
  summary?: string;
  bullets?: string[];
  stat?: { value: string; label: string };
  links?: TowerLink[];
  image?: { src: string; alt: string };
};

const exp = (company: string) => {
  const job = profile.experience.find((e) => e.company.includes(company));
  if (!job) throw new Error(`Tower: no experience entry for ${company}`);
  return job;
};
const edu = (degree: string) => {
  const e = profile.education.find((x) => x.degree.includes(degree));
  if (!e) throw new Error(`Tower: no education entry for ${degree}`);
  return e;
};
const award = (title: string) => profile.awards.find((a) => a.title.includes(title));

const vw = exp("Volkswagen");
const sonova = exp("Sonova");
const tib = exp("TIB");
const samian = exp("Samian");
const phd = edu("Ph.D.");
const msc = edu("M.Sc.");
const bsc = edu("B.Sc.");
const deansList = award("Dean");

export const towerStops: TowerStop[] = [
  {
    id: "lobby",
    code: "G",
    kind: "lobby",
    year: "Lobby",
    title: profile.name,
    color: "#93c5fd",
    summary: profile.about,
  },
  {
    id: "foundation",
    code: "B1",
    kind: "foundation",
    year: "Base",
    title: "Foundation: skills & languages",
    color: "#fb923c",
    summary: "Five load-bearing pillars carry everything above.",
  },
  {
    id: "bsc",
    code: "F1",
    kind: "floor",
    year: "2019",
    title: bsc.degree,
    org: bsc.school,
    period: bsc.period,
    place: "Mashhad, Iran",
    color: "#34d399",
    summary: bsc.description,
    stat: { value: "1.2", label: "grade, final two years (German scale)" },
    image: { src: "/images/bachelor-graduation-ceremony.jpeg", alt: "Bachelor graduation ceremony" },
  },
  {
    id: "samian",
    code: "F2",
    kind: "floor",
    year: "2022",
    title: samian.title,
    org: samian.company,
    period: samian.period,
    place: samian.location,
    color: "#a3e635",
    summary: samian.description,
    bullets: samian.highlights,
    links: [{ label: "VROOM", url: "https://github.com/vroom-project/vroom" }],
  },
  {
    id: "msc",
    code: "F3",
    kind: "floor",
    year: "2024",
    title: msc.degree,
    org: msc.school,
    period: msc.period,
    place: "Hannover, Germany",
    color: "#60a5fa",
    summary: msc.description,
    stat: { value: "1.0", label: "overall grade, top of the German scale" },
    bullets: ["Deutschlandstipendium (German national merit scholarship)", "Dean's List, Faculty of Electrical Engineering and Computer Science"],
    links: [
      ...(vw.url ? [{ label: "Thesis", url: vw.url }] : []),
      ...(deansList?.url ? [{ label: "Dean's List", url: deansList.url }] : []),
    ],
    image: { src: "/images/leibnizuniversity.png", alt: "Leibniz University Hannover" },
  },
  {
    id: "tib",
    code: "F4",
    kind: "floor",
    year: "2024",
    title: tib.title,
    org: tib.company,
    period: tib.period,
    place: tib.location,
    color: "#818cf8",
    bullets: tib.highlights,
    stat: { value: "2", label: "best paper & tool awards for team projects" },
    links: [
      { label: "TIB AIssistant", url: "https://aissistant.tib.eu/" },
      { label: "OntoAligner", url: "https://github.com/sciknoworg/OntoAligner" },
      { label: "EmpiRE-Compass", url: "https://empire-compass.tib.eu/R186491/" },
      { label: "NLP4RE", url: "https://ceur-ws.org/Vol-4208/nlp4re-short4.pdf" },
    ],
  },
  {
    id: "sonova",
    code: "F5",
    kind: "floor",
    year: "2025",
    title: sonova.title,
    org: sonova.company,
    period: sonova.period,
    place: sonova.location,
    color: "#f472b6",
    summary: sonova.description,
    bullets: sonova.highlights,
  },
  {
    id: "research",
    code: "F6",
    kind: "floor",
    year: "2025–26",
    title: "Research & recognition",
    org: "Publications · Awards · Service",
    color: "#fbbf24",
    stat: { value: String(publications.length), label: "publications, 3 as first author" },
    bullets: [
      "1st Place, Bremen Big Data Challenge 2026",
      "Best Posters & Tools Award, REFSQ 2026",
      "Best Resource Paper Award, ESWC 2025",
      "Area Chair (Meta-Reviewer), DAI 2026",
    ],
  },
  {
    id: "vw",
    code: "F7",
    kind: "floor",
    year: "2026",
    title: vw.title,
    org: vw.company,
    period: vw.period,
    place: vw.location,
    color: "#22d3ee",
    summary: vw.description,
    bullets: vw.highlights,
    stat: { value: "95.9%", label: "strict success rate of the web agent" },
    links: vw.url ? [{ label: "Thesis", url: vw.url }] : undefined,
  },
  {
    id: "phd",
    code: "PH",
    kind: "penthouse",
    year: "Dec 2026",
    title: phd.degree,
    org: phd.school,
    period: phd.period,
    place: "Hannover, Germany",
    color: "#c084fc",
    summary: phd.description,
    links: [{ label: "L3S Research Center", url: "https://www.l3s.de" }],
  },
  {
    id: "roof",
    code: "R",
    kind: "roof",
    year: "Now",
    title: "Rooftop: let's talk",
    color: "#f8fafc",
    summary: "That's the view from the top, for now. The next floors are still being planned.",
  },
];

export const towerPublications = publications;
export const towerProfile = profile;

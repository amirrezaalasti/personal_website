import profile from "@/data/profile.json";
import publications from "@/data/publications.json";

/**
 * The home-page journey: a particle portrait → zoom into the eye → a neural network trained on experience →
 * a latent space of what I know and what I enjoy working on.
 * Every cluster is a field; every node is a skill, project, paper, role or award inside it.
 * Nodes that share the exact same label in two clusters are linked across the space automatically.
 */

export type NodeKind = "skill" | "project" | "paper" | "role" | "award" | "interest";

export type LatentNode = { label: string; kind: NodeKind };

export type LatentItem = {
  title: string;
  meta?: string;
  text?: string;
  links?: { label: string; url: string }[];
};

export type LatentStop = {
  id: string;
  code: string;
  kind: "face" | "eye" | "network" | "cluster" | "frontier" | "outro";
  title: string;
  /** Short name used on the network's output neurons. */
  short?: string;
  tagline?: string;
  color: string;
  /** The exploring agent's trace shown at the top of each card. */
  trace: { thought: string; action: string; observation: string };
  nodes?: LatentNode[];
  items?: LatentItem[];
  stat?: { value: string; label: string };
};

const job = (company: string) => profile.experience.find((e) => e.company.includes(company))!;
const pub = (short: string) => publications.find((p) => p.short === short)!;

const vw = job("Volkswagen");
const sonova = job("Sonova");
const samian = job("Samian");
const i3 = job("i3center");
const phd = profile.education.find((e) => e.degree.includes("Ph.D."))!;

const clusters: LatentStop[] = [
  {
    id: "agentic",
    code: "01",
    kind: "cluster",
    title: "Agentic Systems",
    short: "Agentic Systems",
    tagline: "LLM agents that perceive, plan and act, with context engineering, memory and humans in the loop.",
    color: "#22d3ee",
    trace: {
      thought: "What has he built that can act on its own?",
      action: 'traverse("Agentic Systems")',
      observation: "1 production web agent · 1 CIKM paper · 95.9% strict success",
    },
    stat: { value: "95.9%", label: "strict success rate of the Volkswagen web agent" },
    nodes: [
      { label: "LLM web agent", kind: "project" },
      { label: "WCI · CIKM'26", kind: "paper" },
      { label: "TIB AIssistant", kind: "project" },
      { label: "Agentic AI", kind: "skill" },
      { label: "Context engineering", kind: "skill" },
      { label: "Agent memory (KG)", kind: "skill" },
      { label: "Cost-aware model routing", kind: "skill" },
      { label: "Guardrails & human-in-the-loop", kind: "skill" },
      { label: "Vision-language models", kind: "skill" },
      { label: "LangGraph", kind: "skill" },
      { label: "AutoGen", kind: "skill" },
      { label: "MCP", kind: "skill" },
      { label: "A2A · ACP", kind: "skill" },
      { label: "RAG", kind: "skill" },
      { label: "CI/CD", kind: "skill" },
      { label: "Microsoft Azure", kind: "skill" },
    ],
    items: [
      {
        title: "LLM web agent for multi-step workflows",
        meta: `${vw.company} · ${vw.period}`,
        text: vw.description,
        links: vw.url ? [{ label: "Thesis", url: vw.url }] : undefined,
      },
      {
        title: pub("CIKM'26").title,
        meta: pub("CIKM'26").venue,
        text: pub("CIKM'26").authors,
      },
      {
        title: "TIB AIssistant",
        meta: "TIB · IDaS",
        text: "LLM-based assistant that supports researchers across the entire research and writing process with source-grounded answers.",
        links: [
          { label: "AIssistant", url: "https://aissistant.tib.eu/" },
          { label: "arXiv", url: "https://arxiv.org/abs/2512.16447" },
        ],
      },
    ],
  },
  {
    id: "kg",
    code: "02",
    kind: "cluster",
    title: "Knowledge Graphs",
    short: "Knowledge Graphs",
    tagline: "Structuring scientific knowledge so that people and machines can query, reuse and reason over it.",
    color: "#a78bfa",
    trace: {
      thought: "How does he organize knowledge so machines can reason over it?",
      action: 'traverse("Knowledge Graphs")',
      observation: "4 projects · 2 papers · 2 best paper & tool awards",
    },
    stat: { value: "2", label: "awards: REFSQ 2026 Best Posters & Tools, ESWC 2025 Best Resource Paper" },
    nodes: [
      { label: "EmpiRE-Compass", kind: "project" },
      { label: "OntoAligner", kind: "project" },
      { label: "NLP4RE pipeline", kind: "project" },
      { label: "ORKG Atlas", kind: "project" },
      { label: "REFSQ'26 award", kind: "award" },
      { label: "ESWC'25 award", kind: "award" },
      { label: "TIB AIssistant", kind: "project" },
      { label: "ORKG", kind: "skill" },
      { label: "SPARQL", kind: "skill" },
      { label: "Ontologies", kind: "skill" },
      { label: "Neuro-symbolic AI", kind: "skill" },
      { label: "FAIR data", kind: "skill" },
      { label: "Agent memory (KG)", kind: "skill" },
      { label: "Scientific knowledge graphs", kind: "skill" },
      { label: "RAG", kind: "skill" },
    ],
    items: [
      {
        title: "EmpiRE-Compass",
        meta: "Technical lead of 5 students · REFSQ 2026 Best Posters & Tools Award",
        text: "Neuro-symbolic dashboard for sustainable and dynamic exploration, synthesis and reuse of research knowledge.",
        links: [
          { label: "Dashboard", url: "https://empire-compass.tib.eu/R186491/" },
          { label: "arXiv", url: "https://arxiv.org/abs/2602.22276" },
        ],
      },
      {
        title: "OntoAligner",
        meta: "ESWC 2025 Best Resource Paper Award",
        text: "Modular Python toolkit for ontology alignment; contributed to development and documentation.",
        links: [{ label: "GitHub", url: "https://github.com/sciknoworg/OntoAligner" }],
      },
      {
        title: "NLP4RE ID cards → ORKG",
        meta: pub("REFSQ'26").venue,
        text: "Pipeline that turns PDF ID cards into structured, FAIR knowledge in the Open Research Knowledge Graph.",
        links: [{ label: "Paper", url: pub("REFSQ'26").link }],
      },
      {
        title: "ORKG Atlas",
        meta: "Demo · AIKG-SD 2026 summer school",
        text: "Neuro-symbolic dashboard for exploring ORKG templates.",
        links: [{ label: "Demo", url: "https://orkg-atlas.vercel.app" }],
      },
    ],
  },
  {
    id: "ml",
    code: "03",
    kind: "cluster",
    title: "Machine & Reinforcement Learning",
    short: "ML & RL",
    tagline: "Making models learn, and learn in the right order: from curriculum RL to winning data challenges.",
    color: "#fbbf24",
    trace: {
      thought: "Can he make models learn, and learn faster?",
      action: 'traverse("Machine & Reinforcement Learning")',
      observation: "1 oral paper at DAI 2025 · 1st place BBDC 2026",
    },
    stat: { value: "1st", label: "place at the Bremen Big Data Challenge 2026" },
    nodes: [
      { label: "Blackjack · DAI'25", kind: "paper" },
      { label: "BBDC 2026", kind: "award" },
      { label: "AutoML-Agent", kind: "project" },
      { label: "Reinforcement learning", kind: "skill" },
      { label: "Curriculum learning", kind: "skill" },
      { label: "PyTorch", kind: "skill" },
      { label: "TensorFlow", kind: "skill" },
      { label: "PEFT", kind: "skill" },
      { label: "Quantization & distillation", kind: "skill" },
      { label: "Distributed training", kind: "skill" },
      { label: "Multimodal data", kind: "skill" },
      { label: "Time series", kind: "skill" },
      { label: "Python", kind: "skill" },
    ],
    items: [
      {
        title: pub("DAI'25").title,
        meta: pub("DAI'25").venue,
        text: "LLM-guided curriculum learning for multi-agent reinforcement learning.",
        links: [
          { label: "arXiv", url: pub("DAI'25").link },
          { label: "Code", url: "https://github.com/LUH-AI-devnerds/llm-guided-curriculum-rl" },
        ],
      },
      {
        title: "Bremen Big Data Challenge 2026: 1st place",
        meta: "Detection of age-related diseases",
        text: "Machine learning pipeline for disease detection from multimodal data.",
        links: [{ label: "Solution", url: "https://github.com/amirrezaalasti/BBDC2026-Detection-of-Age-Related-Diseases" }],
      },
    ],
  },
  {
    id: "speech",
    code: "04",
    kind: "cluster",
    title: "Signals & Speech",
    short: "Speech",
    tagline: "Neural audio: reconstructing speech that in-ear devices barely capture.",
    color: "#f472b6",
    trace: {
      thought: "What happens when the input is sound?",
      action: 'traverse("Signals & Speech")',
      observation: "1 industry internship · real-time neural models",
    },
    nodes: [
      { label: "Bandwidth extension", kind: "project" },
      { label: "Neural reconstruction", kind: "skill" },
      { label: "Speech dataset curation", kind: "skill" },
      { label: "Data augmentation", kind: "skill" },
      { label: "Real-time models", kind: "skill" },
      { label: "Librosa", kind: "skill" },
      { label: "SciPy", kind: "skill" },
      { label: "PyTorch", kind: "skill" },
      { label: "Time series", kind: "skill" },
      { label: "Sonova", kind: "role" },
    ],
    items: [
      {
        title: sonova.title,
        meta: `${sonova.company} · ${sonova.period} · ${sonova.location}`,
        text: sonova.description,
      },
      ...(sonova.highlights ?? []).map((h) => ({ title: h })),
    ],
  },
  {
    id: "software",
    code: "05",
    kind: "cluster",
    title: "Software Engineering",
    short: "Software",
    tagline: "Shipping it: full-stack products, pipelines and the infrastructure under the models.",
    color: "#4ade80",
    trace: {
      thought: "Can he ship it?",
      action: 'traverse("Software Engineering")',
      observation: "2+ years in industry · ERP, CRM & POS products · this website",
    },
    nodes: [
      { label: "Samian Soft", kind: "role" },
      { label: "ERP & CRM automation", kind: "project" },
      { label: "POS progressive web apps", kind: "project" },
      { label: "Route optimization (VROOM)", kind: "project" },
      { label: "React", kind: "skill" },
      { label: "Next.js", kind: "skill" },
      { label: ".NET", kind: "skill" },
      { label: "SQL & NoSQL", kind: "skill" },
      { label: "Docker", kind: "skill" },
      { label: "Git", kind: "skill" },
      { label: "Linux", kind: "skill" },
      { label: "Google Cloud", kind: "skill" },
      { label: "Microsoft Azure", kind: "skill" },
      { label: "CI/CD", kind: "skill" },
      { label: "MCP", kind: "skill" },
      { label: "Python", kind: "skill" },
    ],
    items: [
      {
        title: samian.title,
        meta: `${samian.company} · ${samian.period} · ${samian.location}`,
        text: samian.description,
      },
      ...(samian.highlights ?? []).slice(0, 2).map((h) => ({ title: h })),
    ],
  },
  {
    id: "community",
    code: "06",
    kind: "cluster",
    title: "Teaching & Community",
    short: "Community",
    tagline: "Sharing what I learn: teaching, mentoring, open science and the AI community.",
    color: "#fb923c",
    trace: {
      thought: "Who does he build with, and who does he teach?",
      action: 'traverse("Teaching & Community")',
      observation: "100+ students mentored · 6 courses as TA · area chair at DAI 2026",
    },
    stat: { value: "100+", label: "students mentored in ML, deep learning and software engineering" },
    nodes: [
      { label: "Teaching", kind: "interest" },
      { label: "Mentoring", kind: "interest" },
      { label: "Open science", kind: "interest" },
      { label: "Data challenges", kind: "interest" },
      { label: "TA · 6 courses", kind: "role" },
      { label: "i3center", kind: "role" },
      { label: "Team lead · 5 students", kind: "role" },
      { label: "EmpiRE-Compass", kind: "project" },
      { label: "BBDC 2026", kind: "award" },
      { label: "DAI 2026 Area Chair", kind: "role" },
      { label: "AI Grid", kind: "interest" },
      { label: "WeAreDevelopers 2025", kind: "interest" },
      { label: "AIKG-SD 2026", kind: "interest" },
      { label: "ICCKE 2023", kind: "interest" },
    ],
    items: [
      { title: `${i3.title} · ${i3.company}`, meta: i3.period, text: i3.description },
      {
        title: "Teaching Assistant, Ferdowsi University of Mashhad",
        text: "Six B.Sc. courses, including Artificial Intelligence, Databases and Software Engineering.",
      },
      ...profile.volunteering.slice(0, 4).map((v) => ({
        title: `${v.role} · ${v.organization}`,
        meta: v.date,
        links: "url" in v && v.url ? [{ label: "Website", url: v.url }] : undefined,
      })),
    ],
  },
  {
    id: "frontier",
    code: "07",
    kind: "frontier",
    title: "The Frontier",
    short: "Frontier",
    tagline: "Still training: agentic AI systems and representation learning with JEPA, starting December 2026.",
    color: "#c084fc",
    trace: {
      thought: "What is he exploring next?",
      action: 'traverse("The Frontier")',
      observation: "region still converging · Ph.D. at L3S from Dec 2026",
    },
    nodes: [
      { label: "SciJEPA", kind: "project" },
      { label: "JEPA", kind: "skill" },
      { label: "Representation learning", kind: "skill" },
      { label: "Training agents", kind: "skill" },
      { label: "Agentic AI", kind: "skill" },
      { label: "Reinforcement learning", kind: "skill" },
      { label: "Scientific knowledge graphs", kind: "skill" },
      { label: "L3S Research Center", kind: "role" },
      { label: "Prof. Dr. Sören Auer", kind: "role" },
    ],
    items: [
      {
        title: phd.degree,
        meta: `${phd.school} · ${phd.period}`,
        text: phd.description,
        links: [{ label: "L3S", url: "https://www.l3s.de" }],
      },
    ],
  },
];

function trajectorySteps() {
  return trajectory.filter((t) => t.input);
}

/** Career trajectory: the inputs of the network, shown on the network card. */
export const trajectory = [
  { year: "2019", input: "B.Sc. '19", label: "B.Sc. Computer Engineering, Ferdowsi University of Mashhad" },
  { year: "2022", input: "Samian '22", label: "Software Engineer & Data Science Researcher, Samian Soft" },
  { year: "2024", input: "M.Sc. '24", label: "M.Sc. Computer Engineering, Leibniz University Hannover (grade 1.0)" },
  { year: "2024", input: "TIB '24", label: "Student research assistant, TIB Data Science & Digital Libraries" },
  { year: "2025", input: "Sonova '25", label: "AI speech intern, Sonova · Deutschlandstipendium · Dean's List" },
  { year: "2026", input: "VW '26", label: "Master's thesis on LLM web agents, Volkswagen AG · 1st place BBDC" },
  { year: "Dec 2026", input: "", label: "Ph.D. Agentic AI Systems, L3S Research Center" },
];

export const latentClusters = clusters;

export const latentStops: LatentStop[] = [
  {
    id: "face",
    code: "AA",
    kind: "face",
    title: profile.name,
    tagline: "AI Engineer · Agentic Systems · LLM Agents",
    color: "#e2e8f0",
    trace: {
      thought: "Who is Amirreza Alasti?",
      action: "look_closer()",
      observation: "a portrait, reconstructed from ~40,000 points",
    },
  },
  {
    id: "eye",
    code: "👁",
    kind: "eye",
    title: "It starts with how we see",
    tagline:
      "AI Engineer focused on agentic LLM systems, from context engineering and knowledge-graph memory to guardrails and deployment. M.Sc. in Computer Engineering (grade 1.0), first author at CIKM 2026 and DAI 2025, and an incoming Ph.D. researcher at the L3S Research Center.",
    color: "#7dd3fc",
    trace: {
      thought: "What does he pay attention to?",
      action: "focus(eye) → encode(perception)",
      observation: "vision → representation → understanding",
    },
  },
  {
    id: "network",
    code: "NN",
    kind: "network",
    title: "Trained on experience",
    tagline:
      "Inputs: the places that shaped me. Hidden layers: years of learning. Outputs: the fields I work in today. Every forward pass below runs left to right.",
    color: "#93c5fd",
    trace: {
      thought: "How did he become who he is?",
      action: "forward(experience)",
      observation: `${trajectorySteps().length} inputs → 3 hidden layers → ${clusters.length} fields`,
    },
  },
  ...clusters,
  {
    id: "outro",
    code: "∞",
    kind: "outro",
    title: "Converged, for now",
    tagline: "The signal has reached every region, but the frontier keeps moving. If you'd like to explore it together, reach out.",
    color: "#f8fafc",
    trace: {
      thought: "How can I reach him?",
      action: "return(contact)",
      observation: "email · LinkedIn · GitHub · Scholar · CV (EN/DE)",
    },
  },
];

export const networkInputs = trajectory.filter((t) => t.input).map((t) => t.input);

export const latentProfile = profile;
export const latentPublications = publications;

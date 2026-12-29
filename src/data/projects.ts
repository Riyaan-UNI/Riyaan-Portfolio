export type ProjectColor = "quantum" | "harbour";

export type Project = {
  slug: string;
  number: string;
  title: string;
  subtitle: string;
  summary: string;
  cardSummary: string;
  status: string;
  stack: string[];
  color: ProjectColor;
  role: string;
  problem: string;
  approach: string;
  projectNotes: string[];
  liveUrl: string;
  repoUrl: string;
  relatedWork?: {
    title: string;
    summary: string;
    url: string;
  };
};

export const projects: Project[] = [
  {
    slug: "quantum-bureau",
    number: "01",
    title: "Quantum Lost & Found Bureau",
    subtitle: "A field journal for quantum ideas that went missing in the abstract.",
    summary:
      "A team-built popular-science site that guides first-time visitors through measurement, entanglement, and no-cloning as three short investigations.",
    cardSummary:
      "Prediction → test → finding. Three quantum cases, a local evidence ledger, and one very helpful mascot.",
    status: "Live · CCST9077 team project",
    stack: ["React 19", "TypeScript", "Motion", "Vite"],
    color: "quantum",
    role:
      "Group 1. The team credits Riyaan for website work, video editing, and the Qubi mascot.",
    problem:
      "Quantum ideas can feel like a locked filing cabinet to people meeting them for the first time. The project needed to make the first question clear without making the science sound simpler than it is.",
    approach:
      "The Bureau frames measurement, entanglement, and no-cloning as case files. Each follows Prediction → Test → Finding, with optional experiments, source notes, videos, and an evidence ledger stored in the visitor’s browser.",
    projectNotes: [
      "Three investigations: measurement, entanglement, and the no-cloning theorem.",
      "Visitors can skip a test and read the finding; saved predictions are a browsing aid, not a score.",
      "Qubi, the video episodes, and a field-journal interface give the science a friendly way in.",
    ],
    liveUrl: "https://riyaan-uni.github.io/CCST9077-26-27-SemOne/",
    repoUrl:
      "https://github.com/Riyaan-UNI/CCST9077-26-27-SemOne/tree/concept/quantum-bureau-field-journal",
    relatedWork: {
      title: "Quantum Atlas · another course build",
      summary:
        "The Atlas organized eleven topics into five regions and offered Watch, Explore, and View Art as three ways in.",
      url: "https://github.com/Riyaan-UNI/quantum-atlas",
    },
  },
  {
    slug: "harbour",
    number: "02",
    title: "Harbour",
    subtitle: "A steadier first week in a city that does not pause to explain itself.",
    summary:
      "A full-stack web-app prototype for international students finding their footing in Hong Kong: practical arrival tools, language help, and ways to assess unfamiliar situations.",
    cardSummary:
      "A first-week companion with a scam-message practice tool, settling-in list, Cantonese phrases, and a map of what to do next.",
    status: "Live prototype · sample features",
    stack: ["React", "TypeScript", "Vite", "Express"],
    color: "harbour",
    role:
      "Riyaan’s commits include the dashboard, chat, translation, people/profile, and Scam Shield features, plus deployment and test fixes.",
    problem:
      "The first weeks somewhere new produce a pile of small, urgent questions: Is this message suspicious? What needs doing first? How do I say this?",
    approach:
      "Harbour brings a settling-in checklist, scam-warning practice, Cantonese phrase support, rental guidance, and suggested next steps into one interface.",
    projectNotes: [
      "Profiles are local to the browser; this prototype is not a cross-device account system.",
      "Some listings and services use sample or simulated content, not live verification or emergency response.",
      "React and TypeScript power the client, with an Express API for server-backed features.",
    ],
    liveUrl: "https://harbour-v2-delta.vercel.app/",
    repoUrl: "https://github.com/Riyaan-UNI/harbour-v2",
  },
];

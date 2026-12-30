export type ContactDispatch = {
  id: string;
  word: string;
  monologue: string;
  emoji: string;
  signoff: string;
};

export const CONTACT_DISPATCHES: ContactDispatch[] = [
  {
    id: "communique",
    word: "Communique",
    monologue:
      "Drafted with the urgency of a Victorian telegram and the confidence of someone who still forgot to attach the PDF.",
    emoji: "📜",
    signoff: "Folded with mild panic",
  },
  {
    id: "correspondence",
    word: "Correspondence",
    monologue:
      "Politely interrupting your peaceful scroll to pitch a very reasonable idea.",
    emoji: "☕",
    signoff: "Best before it cools",
  },
  {
    id: "missive",
    word: "Missive",
    monologue:
      "Folded by hand because an email felt tragically low on aerodynamics.",
    emoji: "✈️",
    signoff: "Cleared for crosswind",
  },
  {
    id: "dispatch",
    word: "Dispatch",
    monologue:
      "No corporate synergy, no 'circle back' — just a suspiciously fast piece of paper.",
    emoji: "🫡",
    signoff: "Over and out",
  },
  {
    id: "epistle",
    word: "Epistle",
    monologue:
      "Long enough to sound thoughtful, short enough to survive a brisk autumn crosswind.",
    emoji: "🍂",
    signoff: "Signed in good faith",
  },
  {
    id: "parley",
    word: "Parley",
    monologue:
      "Requesting a peaceful truce between my curiosity and your inbox.",
    emoji: "🤝",
    signoff: "Flags lowered",
  },
  {
    id: "petition",
    word: "Petition",
    monologue:
      "Formally applying for five minutes of your attention and zero spam folders.",
    emoji: "📮",
    signoff: "Pending your stamp",
  },
  {
    id: "transmission",
    word: "Transmission",
    monologue:
      "Launching on questionable physics and unreasonably high optimism.",
    emoji: "🧭",
    signoff: "Tracking the breeze",
  },
];

const LAST_KEY = "riyaan-last-contact-dispatch";

export function pickRandomDispatch(): ContactDispatch {
  let lastId = "";
  try {
    lastId = window.sessionStorage.getItem(LAST_KEY) ?? "";
  } catch {
    // ignore storage errors
  }

  const pool =
    CONTACT_DISPATCHES.length > 1
      ? CONTACT_DISPATCHES.filter((d) => d.id !== lastId)
      : CONTACT_DISPATCHES;

  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? CONTACT_DISPATCHES[0];

  try {
    window.sessionStorage.setItem(LAST_KEY, chosen.id);
  } catch {
    // ignore storage errors
  }

  return chosen;
}

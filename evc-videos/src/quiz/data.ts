export type Question = {
  topic: string;
  question: string;
  options: string[];
  answer: number; // index of the right option
  explanation: string[];
};

// Contenu à valider par un médecin avant toute publication.
export const questions: Question[] = [
  {
    topic: "Curarisation",
    question:
      "Séquence rapide au rocuronium 1,2 mg/kg. Impossible d’intuber, impossible d’oxygéner. Dose de sugammadex ?",
    options: ["2 mg/kg", "4 mg/kg", "8 mg/kg", "16 mg/kg"],
    answer: 3,
    explanation: [
      "16 mg/kg IV : réversion immédiate.",
      "2 mg/kg si T2 réapparu · 4 mg/kg si bloc profond (PTC 1–2).",
    ],
  },
  {
    topic: "ALR",
    question:
      "Arrêt cardiaque juste après un bloc : toxicité des anesthésiques locaux. Bolus d’Intralipid 20 % ?",
    options: ["0,5 mL/kg", "1,5 mL/kg", "3 mL/kg", "10 mL/kg"],
    answer: 1,
    explanation: [
      "1,5 mL/kg en 1 min, puis 0,25 mL/kg/min.",
      "Adrénaline à doses réduites (≤ 1 µg/kg).",
    ],
  },
  {
    topic: "Urgence peropératoire",
    question:
      "Sous sévoflurane : rigidité des masséters, EtCO₂ qui grimpe, tachycardie. Dose initiale de dantrolène ?",
    options: ["0,5 mg/kg", "1 mg/kg", "2,5 mg/kg", "5 mg/kg"],
    answer: 2,
    explanation: [
      "2,5 mg/kg IV, à répéter jusqu’à 10 mg/kg.",
      "Arrêt des halogénés, O₂ 100 %, hyperventilation.",
    ],
  },
];

export const HOOK_DURATION = 90;
export const QUESTION_DURATION = 420;
export const OUTRO_DURATION = 150;
// Timing inside a question scene
export const COUNTDOWN_START = 75;
export const COUNTDOWN_SECONDS = 5;
export const REVEAL_AT = COUNTDOWN_START + COUNTDOWN_SECONDS * 30;

// Keep numbers glued to their unit (no "20 / %" line breaks)
export const nb = (t: string) => t.replace(/(\d|≤) /g, "$1\u00A0");

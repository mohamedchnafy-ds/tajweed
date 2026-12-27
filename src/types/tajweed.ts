import type { Check } from '../coach/words/align';

export type TajweedCategory = 'beginner' | 'intermediate' | 'advanced' | 'mastery';

export interface TajweedExample {
  id: string;
  arabicText: string;
  surahAyahRef?: string;       // e.g. "2:8"
  surahNameFr?: string;        // e.g. "Al-Baqarah"
  highlightSegment: string;    // e.g. "مَن يَقُولُ"
  highlightLetter: string;     // e.g. "ن + ي"
  ruleApplied: string;
  ruleTag: 'madd' | 'ghunnah' | 'qalqalah' | 'silent' | 'heavy' | 'izhar' | 'idgham' | 'iqlab' | 'ikhfa' | 'tarqiq' | 'tafkhim' | 'hams';
  explanationFr: string;
  transliteration: string;
  audioUrl?: string;           // Direct verse or clip audio URL
  audioStartSec?: number;      // Optional timing in audio
  audioEndSec?: number;
}

export interface MatnVerse {
  verseAr: string;
  transliteration?: string;
  translationFr: string;
  verseNumber?: string;
  chapterNameAr?: string;
  reference?: string;
}

export interface SubRule {
  id: string;
  nameFr: string;
  nameAr: string;
  mnemonic?: string;           // e.g. "يَرْمَلُونَ", "قُطْبُ جَدٍّ"
  letters: string[];
  definitionFr: string;
  definitionLughatan?: {
    ar?: string;
    fr: string;
  };
  definitionIstilahan?: {
    ar?: string;
    fr: string;
  };
  mechanismFr: string;         // Comment la bouche/langue se positionne
  physiologicalDetails?: {
    tongue?: string;
    lips?: string;
    vocalCords?: string;
    airflow?: string;
  };
  phoneticReasonFr?: string;   // Le "Pourquoi" de la règle (cause phonétique)
  durationHarakat?: number;    // ex: 2 temps
  matnJazariyyah?: MatnVerse;  // Strophe poétique mnémotechnique d'Ibn Al-Jazarī
  examples: TajweedExample[];
  commonMistakes: {
    trapFr: string;
    correctionFr: string;
  }[];
}

export interface GuidedExercise {
  id: string;
  title: string;
  verseArabic: string;
  surahAyahRef: string;
  targetSegment: string;
  promptFr: string;
  hintFr: string;
  solutionFr: string;
  breakdownSteps: string[];
  audioUrl?: string;
}

export type QuestionType = 'mcq' | 'click_word' | 'audio_identify' | 'error_detect';

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  promptFr: string;
  verseArabic?: string;
  surahAyahRef?: string;
  targetWord?: string;
  clickableSegments?: string[];
  options?: string[];
  correctAnswer: string | number; // String for mcq/click, index number
  explanationFr: string;
  audioUrl?: string;
  ruleId: string;
}

export interface Chapter {
  id: string;
  number: number;
  slug: string;
  titleFr: string;
  titleAr: string;
  category: TajweedCategory;
  summaryFr: string;
  estimatedMinutes: number;
  isPilotChapter: boolean;     // True for pilot chapters (8 & 10)
  isPilot?: boolean;
  subrules: SubRule[];
  guidedExercises?: GuidedExercise[];
  quizzes: QuizQuestion[];
  infographicPoints: string[];
}

export interface MistakeRecord {
  questionId: string;
  chapterId: string;
  questionPrompt: string;
  verseArabic: string;
  yourAnswer: string;
  correctAnswer: string;
  explanation: string;
  timestamp: number;
  retriedSuccessfully: boolean;
}

/** Une remarque du mot à mot. at : "verset.mot", mot compté depuis 0. sure : erreur affirmée, sinon à vérifier à l'oreille. */
export interface WordNote extends Pick<Check, 'kind' | 'fault' | 'letter' | 'ratio' | 'got'> { at: string; sure: boolean }
/** Ce que le mot à mot a entendu dans une prise. ok : mot reconnu -> règles réussies, une lettre par règle. */
export interface TakeWords { ok: Record<string, string>; notes: WordNote[] }

/** Une prise du coach vocal : seulement des chiffres, jamais le son. */
export interface CoachTake {
  t: number;                              // date (ms)
  kind: string;                           // 'passage' ou identifiant d'exercice
  passage?: string;                       // ex. "1:1-7"
  value?: number;                         // mesure de l'exercice
  breath?: number;                        // souffle le plus long (s)
  range?: number;                         // étendue (demi-tons)
  self?: Record<string, boolean>;         // règle -> réussie, notée à l'oreille
  words?: TakeWords;                      // absent si le mot à mot n'a pas été lancé
}

export interface UserStats {
  coachTakes?: CoachTake[];
  completedChapters: string[];
  chapterScores: Record<string, number>; // chapterId -> percentage (0-100)
  mistakeHistory: MistakeRecord[];
  voiceRecordingsCount: number;
  lastActive: number;
}

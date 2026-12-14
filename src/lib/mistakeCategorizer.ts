export type MistakeStatus = "REPEATED" | "CONQUERED" | "MONITORED";

export type MistakeCategory =
  | "UNITS_OMISSION"
  | "SIGN_OPPOSITE_TAIL"
  | "FORMULA_ALGEBRA"
  | "PREMATURE_ROUNDING"
  | "METHOD_OMISSION"
  | "VAGUE_REASON"
  | "BLANK_PART"
  | "OTHER";

export interface MistakeActionPlan {
  goal: string;
  steps: string[];
  priority: "CRITICAL" | "HIGH" | "MEDIUM";
  estimatedRecovery: string;
}

export interface MistakeTimelinePoint {
  assignmentId?: string;
  submissionId: string;
  studentName: string;
  paperTitle: string;
  assignmentType: string;
  date: string;
  timestamp: number;
  marksLost: number;
  mistakeCount: number;
}

export interface TrackedMistake {
  id: string;
  status: MistakeStatus;
  category: MistakeCategory;
  categoryLabel: string;
  subjectCode: string;
  studentName: string;
  candidateNumber?: string | null;
  paperTitle: string;
  assignmentType: string;
  assignmentId?: string;
  assignmentTitle?: string;
  questionNumber: number;
  partLabel: string;
  unitTitle: string;
  marksLost: number;
  marksAvailable: number;
  marksAwarded: number;
  studentAnswer: string;
  workingSummary: string;
  examinerReason: string;
  goldenRule: string;
  markPoints?: Array<{ code: string; badge: string; awarded: boolean; reason: string }>;
  detectedAt: string;
  timestamp: number;
  submissionId: string;
  occurrenceCount: number;
  progressNote?: string;
  actionRequired: string;
  actionPlan: MistakeActionPlan;
}

export function categorizeMistakeText(text: string): {
  category: MistakeCategory;
  label: string;
  goldenRule: string;
  actionRequired: string;
  actionPlan: MistakeActionPlan;
} {
  const t = (text || "").toLowerCase();

  if (t.includes("unit") || t.includes("m^3") || t.includes("cm") || t.includes("°c") || t.includes("omitted units")) {
    return {
      category: "UNITS_OMISSION",
      label: "Missing Measurement Units",
      goldenRule:
        "Always check the problem stem for measurement units (e.g. m³, £ millions, °C) and attach them explicitly to gradient and intercept interpretations.",
      actionRequired: "Revise Measurement Units & Interpretations",
      actionPlan: {
        goal: "Attach contextual measurement units to every gradient, intercept, and mean value.",
        steps: [
          "Identify units for both x and y variables in the question stem before writing interpretations.",
          "For regression gradients b: write 'For each 1 [x-unit] increase, [y] changes by b [y-units]'.",
          "Do a 5-second unit check on your final answer line before moving to the next part.",
        ],
        priority: "HIGH",
        estimatedRecovery: "+1 Mark on interpretation parts",
      },
    };
  }

  if (t.includes("sign") || t.includes("opposite") || t.includes("tail") || t.includes("z_x") || t.includes("negative")) {
    return {
      category: "SIGN_OPPOSITE_TAIL",
      label: "Opposite Tail / Sign Inversion",
      goldenRule:
        "When equating tail probabilities in opposite directions P(X > k) = P(Y < 2k), the z-scores MUST have opposite signs (z_X = -z_Y). Draw a bell curve every time.",
      actionRequired: "Focus on Normal Distribution Tail Symmetry",
      actionPlan: {
        goal: "Master Normal Distribution tail symmetry and opposite-sign z transformations.",
        steps: [
          "Draw a bell curve and shade both tails to inspect their positions relative to the mean.",
          "When upper tail equals lower tail probability, set up: z_upper = -z_lower.",
          "Substitute standardisations carefully and check the sign before solving.",
        ],
        priority: "CRITICAL",
        estimatedRecovery: "+2 to +3 Marks on Normal questions",
      },
    };
  }

  if (t.includes("round") || t.includes("significant figures") || t.includes("3 s.f.") || t.includes("premature")) {
    return {
      category: "PREMATURE_ROUNDING",
      label: "Premature Rounding (< 3 s.f.)",
      goldenRule:
        "Keep exact fractions or at least 4-5 decimal places in intermediate calculations. Only round the final stated answer to 3 significant figures.",
      actionRequired: "Focus on 3 s.f. & Intermediate Precision",
      actionPlan: {
        goal: "Preserve full precision through intermediate working to secure final accuracy marks.",
        steps: [
          "Store intermediate totals in calculator memories or keep exact fractions unrounded.",
          "Never round S_xx, S_xy, or standard deviations before substituting into later formulas.",
          "Round only the final stated answer to 3 significant figures.",
        ],
        priority: "MEDIUM",
        estimatedRecovery: "+1 Mark (prevents loss of A1 accuracy)",
      },
    };
  }

  if (t.includes("easy") || t.includes("generic") || t.includes("context") || t.includes("vague")) {
    return {
      category: "VAGUE_REASON",
      label: "Vague Contextual Interpretation",
      goldenRule:
        "Avoid casual phrases like 'makes it easy'. Explain statistical models in terms of representing real-world relationships and predictions within the data range.",
      actionRequired: "Revise Statistical Modelling Contexts",
      actionPlan: {
        goal: "Replace colloquial reasoning with formal statistical terminology grounded in context.",
        steps: [
          "Avoid vague phrases like 'easy to calculate' or 'simple'.",
          "State clearly that the model approximates a real-world relationship between the named variables.",
          "Specify whether predictions are within the observed range (interpolation vs extrapolation).",
        ],
        priority: "MEDIUM",
        estimatedRecovery: "+1 Mark on contextual explanation parts",
      },
    };
  }

  if (t.includes("show that") || t.includes("intermediate") || t.includes("step") || t.includes("calculator total")) {
    return {
      category: "METHOD_OMISSION",
      label: "Missing Intermediate Steps",
      goldenRule:
        "In 'Show that' questions, the final answer is already given. You earn ZERO marks unless you write out the explicit formula and substitution steps.",
      actionRequired: "Practice 'Show That' Step Expansions",
      actionPlan: {
        goal: "Write complete algebraic and numerical expansion steps when the answer is given.",
        steps: [
          "Never jump straight to the given numerical answer.",
          "Write the governing symbolic formula first.",
          "Show every substitution term explicitly before simplifying.",
        ],
        priority: "HIGH",
        estimatedRecovery: "+2 Method marks (M1/M2)",
      },
    };
  }

  if (t.includes("blank") || t.includes("not attempted") || t.includes("no handwritten") || t.includes("omitted")) {
    return {
      category: "BLANK_PART",
      label: "Omitted Question Part",
      goldenRule:
        "Never leave a part blank. Write the governing formula and substitute known values to collect baseline Method (M) marks.",
      actionRequired: "Review Baseline Method Mark Strategy",
      actionPlan: {
        goal: "Secure guaranteed method marks even on challenging question parts.",
        steps: [
          "Never leave any sub-question completely empty.",
          "Write the topic's core formula (e.g. Z = (X - μ)/σ or y = a + bx).",
          "Substitute any known values from the stem to unlock M1.",
        ],
        priority: "HIGH",
        estimatedRecovery: "+1 to +2 Method marks per blank part",
      },
    };
  }

  return {
    category: "FORMULA_ALGEBRA",
    label: "Formula / Algebraic Execution",
    goldenRule:
      "Double-check formula substitution, signs, and mark scheme conditions (e.g. cso / dependency gates) before finalizing.",
    actionRequired: "Review Formula & Worked Solution",
    actionPlan: {
      goal: "Eliminate algebraic slips and formula misapplications on multi-step questions.",
      steps: [
        "Write the exact formula from the formula booklet before plugging in numbers.",
        "Verify each arithmetic step and sign inversion.",
        "Compare your working against the official mark scheme points.",
      ],
      priority: "HIGH",
      estimatedRecovery: "+1 to +3 Marks",
    },
  };
}

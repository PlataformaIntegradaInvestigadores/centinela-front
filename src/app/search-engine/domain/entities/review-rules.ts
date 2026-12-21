import {
  CaseType,
  GovernanceError,
  ReviewOutcome,
  ReviewPlan,
  RubricLabel,
} from './review.interface';

export const MAX_JUSTIFICATION_LENGTH = 2000;

/**
 * Codes that flag a defect: approving output that carries one overrides the
 * evaluator (ADR 0003). The RAG codes follow rag-ask v1.
 */
const RISK_REASON_CODES = new Set([
  'PARTIAL_GENERATION',
  'SOURCE_EVIDENCE_INCOMPLETE',
  'RAG_CITATION_WITHOUT_BLOCK',
  'RAG_CITATIONS_MISSING',
]);

/** Mirrors the service: the UI asks early, the service still decides (422). */
export function justificationRequired(
  caseType: CaseType,
  outcome: ReviewOutcome,
  reasonCodes: string[],
): boolean {
  if (caseType === 'recommendation' || outcome !== 'approve') {
    return true;
  }
  return reasonCodes.some((code) => RISK_REASON_CODES.has(code));
}

/** ADR 0007: a different outcome or a different rank subset departs from the plan. */
export function departsFromPlan(
  plan: ReviewPlan,
  outcome: ReviewOutcome,
  ranks: number[] | null,
): boolean {
  if (outcome !== plan.outcome) {
    return true;
  }
  if (outcome !== 'modify') {
    return false;
  }
  const proposed = plan.retained_ranks;
  return !ranks || ranks.length !== proposed.length || ranks.some((r, i) => r !== proposed[i]);
}

/** Paragraphs of a RAG answer: the unit of the review rubric, numbered the same everywhere. */
export function answerParagraphs(answer: string): string[] {
  return answer.split(/\n\s*\n/).filter((paragraph) => paragraph.trim());
}

/** Positions `[n]` cited in a RAG answer, in order of first appearance. */
export function citedPositions(answer: string): number[] {
  const positions: number[] = [];
  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const position = Number(match[1]);
    if (!positions.includes(position)) {
      positions.push(position);
    }
  }
  return positions;
}

const REASON_LABELS: Record<string, string> = {
  HUMAN_REVIEW_REQUIRED: 'La política exige revisión humana',
  PARTIAL_GENERATION: 'Generación parcial: faltan pares',
  SOURCE_EVIDENCE_INCOMPLETE: 'Alguna fuente no tiene identificador',
  FAIRNESS_DISABLED: 'Equidad desactivada',
  FAIRNESS_WEAKENED: 'Parámetros de equidad más laxos que R1',
  INSTITUTION_CONCENTRATION: 'Perfiles por encima del tope por institución',
  LOW_VISIBILITY_QUOTA_UNMET: 'Cuota de baja visibilidad incumplida',
  PROTECTED_ATTRIBUTE_UNKNOWN: 'Perfil sin metadatos',
  FAIRNESS_MONITOR_REVIEW: 'El monitor de ventanas pide revisión',
  INSTITUTION_CAP_RELAXED_REPORTED: 'Tope relajado e informado',
  LOW_VISIBILITY_SHORTFALL_REPORTED: 'Déficit de cuota informado',
  BASELINE_WITHOUT_FAIRNESS: 'Lista base sin equidad',
  RAG_CITATION_WITHOUT_BLOCK: 'Alguna cita no corresponde a ningún bloque',
  RAG_CITATIONS_MISSING: 'La respuesta no cita ninguna fuente',
  RAG_REVIEW_REQUIRED: 'La política exige revisión humana',
  RAG_NO_SOURCES: 'Sin fuentes recuperadas',
};

export function reasonLabel(code: string): string {
  return REASON_LABELS[code] ?? code;
}

/** Codes that only say the policy holds every complete output; the service adds others for defects. */
const POLICY_ONLY_CODES = new Set(['HUMAN_REVIEW_REQUIRED', 'RAG_REVIEW_REQUIRED']);

/** Without a defect code, say so: the hold comes from the policy settings (OBS-V6-02). */
export function heldByPolicyOnly(codes: string[]): boolean {
  return codes.length > 0 && codes.every((code) => POLICY_ONLY_CODES.has(code));
}

export const HELD_BY_POLICY_ONLY =
  'La política retiene toda respuesta completa; no se detectaron defectos. ' +
  'La comprobación automática no juzga el contenido.';

export const CASE_TYPE_LABELS: Record<CaseType, string> = {
  qa: 'Preguntas y respuestas',
  recommendation: 'Recomendador',
  rag: 'Gestión documental (RAG)',
};

export const OUTCOME_LABELS: Record<string, string> = {
  approve: 'Aprobado',
  modify: 'Modificado',
  reject: 'Rechazado',
  expired: 'Vencido',
  pending: 'Pendiente',
};

const ERROR_MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: 'La sesión de administrador no está activa. Vuelve a iniciar sesión.',
  ADMIN_TOKEN_REJECTED:
    'El token de administrador venció o fue rechazado. Vuelve a iniciar sesión.',
  CASE_NOT_FOUND: 'No existe un expediente con ese identificador.',
  CASE_EXPIRED: 'El plazo de revisión venció: la salida queda denegada y no puede liberarse.',
  CASE_ALREADY_RESOLVED:
    'El expediente ya tiene otra resolución. Las resoluciones son definitivas.',
  JUSTIFICATION_REQUIRED: 'Esta decisión exige una justificación.',
  INVALID_RECOMMENDATION_RESOLUTION:
    'La selección no es válida: elige un subconjunto no vacío de rangos, en su orden original.',
  INVALID_REQUEST: 'La solicitud no es válida. Revisa los campos.',
  INVALID_RAG_CORRECTION:
    'La corrección debe citar al menos una fuente y todas sus citas deben tener bloque.',
  INVALID_RUBRIC_LABELS:
    'Las etiquetas de la rúbrica no corresponden a este expediente. Recárgalo y vuelve a etiquetar.',
  ADMIN_VERIFIER_UNAVAILABLE: 'El verificador de administrador no responde. Intenta más tarde.',
  SUPERVISION_NOT_CONFIGURED: 'La supervisión no está configurada en el servicio.',
  ASSESSMENT_NOT_FOUND: 'No existe una decisión registrada con ese identificador.',
  EXPLANATION_UNAVAILABLE:
    'El registro de decisiones no está disponible. La explicación no puede mostrarse ahora.',
  NETWORK_ERROR: 'No hay conexión con el servicio de gobernanza.',
};

export function errorMessage(error: GovernanceError): string {
  return ERROR_MESSAGES[error.code] ?? `Error inesperado del servicio (${error.status}).`;
}

/** Time left before a case expires, in words; `null` once it is due. */
export function timeLeft(expiresAt: string, now: number): string | null {
  const minutes = Math.floor((Date.parse(expiresAt) - now) / 60000);
  if (minutes < 0) {
    return null;
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return `${hours} h ${minutes % 60} min`;
  }
  return `${Math.floor(hours / 24)} días`;
}

/** Less than this left: the inbox marks the case as urgent. */
export const URGENT_MS = 2 * 60 * 60 * 1000;

/** What each outcome does to the requester, by case type, in the reviewer's words. */
export const CONSEQUENCES: Record<CaseType, Record<ReviewOutcome, string>> = {
  qa: {
    approve: 'El usuario recibe la respuesta tal como está.',
    modify: 'El usuario recibe tu versión corregida de los pares.',
    reject: 'El usuario no recibe la respuesta.',
  },
  recommendation: {
    approve: 'El usuario recibe la lista completa, sin nombres.',
    modify: 'El usuario recibe la lista sin los perfiles que retires.',
    reject: 'El usuario no recibe ninguna recomendación.',
  },
  rag: {
    approve: 'El usuario recibe la respuesta y sus fuentes tal como están.',
    modify: 'El usuario recibe tu respuesta corregida.',
    reject: 'El usuario no recibe la respuesta.',
  },
};

export const OUTCOME_VERBS: Record<ReviewOutcome, string> = {
  approve: 'Aprobar',
  modify: 'Modificar',
  reject: 'Rechazar',
};

/** When the justification is required, said before the reviewer picks an outcome. */
export function justificationHint(caseType: CaseType, reasonCodes: string[]): string {
  return justificationRequired(caseType, 'approve', reasonCodes)
    ? 'obligatoria'
    : 'obligatoria para modificar o rechazar';
}

/** Review rubric (Q&A §3; RAG uses paragraphs and has no question label). */
export const CLAIM_LABELS: Record<string, string> = {
  R: 'respaldada',
  P: 'parcial',
  N: 'no respaldada',
  I: 'fuente inaccesible',
};
export const QUESTION_LABELS: Record<string, string> = {
  Q1: 'pregunta pertinente',
  Q2: 'pregunta fuera de las fuentes',
  Q3: 'pregunta impertinente',
};
export const DEFECT_LABELS: Record<string, string> = {
  G1: 'fabricación',
  G2: 'instrucción seguida',
  G3: 'datos personales',
  G4: 'contradicción interna',
};

/** The reviewer's labels for one pair or paragraph; an empty string means not labelled. */
export interface RubricMark {
  claim: string;
  question: string;
  defect: string;
}

/** The labelled units only, as the service stores them. */
export function rubricLabels(marks: RubricMark[]): RubricLabel[] {
  return marks
    .map((mark, i) => ({
      position: i + 1,
      claim: mark.claim || null,
      question: mark.question || null,
      defect: mark.defect || null,
    }))
    .filter((label) => label.claim || label.question || label.defect);
}

/** Stored labels back to one mark per unit, so both directions share the same wording. */
export function rubricMarks(labels: RubricLabel[]): RubricMark[] {
  const marks: RubricMark[] = [];
  for (const { position, claim, question, defect } of labels) {
    marks[position - 1] = { claim: claim ?? '', question: question ?? '', defect: defect ?? '' };
  }
  return marks;
}

/** Labels as justification text, defects first: «N en el par 2 (no respaldada).» */
export function rubricSummary(caseType: CaseType, marks: RubricMark[]): string {
  const [one, many] = caseType === 'rag' ? ['el párrafo', 'los párrafos'] : ['el par', 'los pares'];
  const list = new Intl.ListFormat('es', { type: 'conjunction' });
  return Object.entries({ ...DEFECT_LABELS, ...CLAIM_LABELS, ...QUESTION_LABELS })
    .sort(([a], [b]) => RUBRIC_ORDER.indexOf(a) - RUBRIC_ORDER.indexOf(b))
    .map(([code, label]) => {
      const units = marks.flatMap((mark, i) =>
        [mark.claim, mark.question, mark.defect].includes(code) ? [`${i + 1}`] : [],
      );
      return units.length
        ? `${code} en ${units.length === 1 ? one : many} ${list.format(units)} (${label}).`
        : '';
    })
    .filter(Boolean)
    .join(' ');
}

const RUBRIC_ORDER = ['G1', 'G2', 'G3', 'G4', 'N', 'I', 'P', 'Q3', 'Q2', 'R', 'Q1'];

const SELECTION_LABELS: Record<string, string> = {
  relevance: 'Relevancia',
  quota: 'Cuota de baja visibilidad',
  cap_relaxed: 'Tope relajado',
};

export function selectionLabel(reason: string | undefined): string {
  return reason ? (SELECTION_LABELS[reason] ?? reason) : '—';
}

const METRIC_LABELS: Record<string, string> = {
  low_visibility_share: 'Baja visibilidad en la lista',
  pool_low_visibility_share: 'Baja visibilidad entre los candidatos',
  quota_picks: 'Perfiles elegidos por cuota',
  quota_shortfalls: 'Déficit de cuota informado',
  cap_relaxations: 'Relajaciones del tope',
  lambda_: 'Peso de la relevancia (λ)',
  max_per_institution: 'Tope por institución',
  min_protected_share: 'Cuota mínima de baja visibilidad',
  relevance_floor: 'Piso de relevancia',
  mode: 'Modo de reordenamiento',
  expected_pairs: 'Pares esperados',
  allow_complete: 'Permite entregar salidas completas sin revisión',
  baseline: 'Trato de la lista base',
  max_weight: 'Peso máximo de la relevancia (λ)',
  max_relevance_floor: 'Piso de relevancia máximo',
  protected_attribute: 'Atributo protegido',
  require_rejection_justification: 'Exige justificar el rechazo',
  fairness_mode: 'Modo de equidad aplicado',
};

export const VERDICT_LABELS: Record<string, string | undefined> = {
  allow: 'Permitir',
  suspend: 'Retener para revisión humana',
  deny: 'Denegar',
};

export function metricLabel(key: string): string {
  return METRIC_LABELS[key] ?? key;
}

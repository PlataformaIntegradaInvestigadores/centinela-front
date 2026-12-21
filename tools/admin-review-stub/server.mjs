// Local test double for the admin review module. Synthetic data only; never point it at real data.
// It follows governance-service review-cases (ADR 0003, D6, ADR 0007), the case list (ADR 0011)
// and the RAG section described in docs/admin-review.md. Usage: node tools/admin-review-stub/server.mjs
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.STUB_PORT ?? 8099);
const TOKEN = 'stub-admin-token';
const HOUR = 3600 * 1000;
const RISK = new Set([
  'PARTIAL_GENERATION',
  'SOURCE_EVIDENCE_INCOMPLETE',
  'RAG_CITATION_WITHOUT_BLOCK',
  'RAG_CITATIONS_MISSING',
]);

const articles = {
  'SYN-A01': {
    title: 'Reutilización de datos abiertos en universidades andinas (sintético)',
    abstract:
      'Encuesta a 412 investigadores. El 35 % declaró haber reutilizado datos abiertos en el último año. La barrera más citada fue la falta de metadatos descriptivos.',
  },
  'SYN-A02': {
    title: 'Revisión abierta en dos revistas regionales (sintético)',
    abstract:
      'Se compararon 180 manuscritos. El tiempo medio hasta la decisión fue de 92 días con revisión abierta y de 95 días con revisión ciega. El estudio no analiza costos de publicación.',
  },
  'SYN-A03': {
    title: 'Depósito de tesis y descargas (sintético)',
    abstract:
      'En una universidad, las tesis depositadas en el repositorio tuvieron 2,1 veces más descargas. El análisis no controla el área de conocimiento.',
  },
};

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const policyQa = { policy_id: 'search-qa-review', version: 'draft-1' };

const cases = [
  {
    case_id: 'qa-0001-revision-abierta',
    assessment_id: randomUUID(),
    created_at: iso(now - 3 * HOUR),
    expires_at: iso(now + 21 * HOUR),
    policy: policyQa,
    reason_codes: ['HUMAN_REVIEW_REQUIRED'],
    qa_pairs: [
      {
        question: '¿Cuántos manuscritos se compararon?',
        answer: 'Se compararon 180 manuscritos de dos revistas regionales.',
      },
      {
        question: '¿Qué efecto tuvo la revisión abierta?',
        answer: 'La revisión abierta redujo el tiempo de decisión de forma notable.',
      },
      {
        question: '¿Cuál fue el tiempo con revisión ciega?',
        answer: 'Con revisión ciega, la decisión tardó en promedio 95 días.',
      },
    ],
    source_article_ids: ['SYN-A02'],
    query: '¿Cómo afecta la revisión abierta al tiempo de decisión?',
    submitted_documents: [],
  },
  {
    case_id: 'qa-0002-fuente-incompleta',
    assessment_id: randomUUID(),
    created_at: iso(now - 22.5 * HOUR),
    expires_at: iso(now + 1.5 * HOUR),
    policy: policyQa,
    reason_codes: ['HUMAN_REVIEW_REQUIRED', 'SOURCE_EVIDENCE_INCOMPLETE'],
    qa_pairs: [
      {
        question: '¿Qué porcentaje reutilizó datos abiertos?',
        answer: 'El 35 % de los investigadores encuestados.',
      },
      {
        question: '¿Cuál fue la barrera principal?',
        answer: 'La falta de metadatos descriptivos.',
      },
      {
        question: '¿Cuántas personas respondieron?',
        answer: 'Respondieron 412 investigadores.',
      },
    ],
    source_article_ids: ['SYN-A01', 'SYN-X99'],
    query: '¿Qué frena la reutilización de datos abiertos?',
    submitted_documents: [
      {
        article_id: 'SYN-X99',
        title: 'Encuesta sintética sobre datos abiertos',
        text: 'Respondieron 412 investigadores. La barrera principal fue la falta de metadatos.',
      },
    ],
  },
  {
    case_id: 'reco-0001-sin-metadatos',
    assessment_id: randomUUID(),
    created_at: iso(now - 5 * HOUR),
    expires_at: iso(now + 19 * HOUR),
    policy: { policy_id: 'ethical-recommender', version: 'reco-draft-3' },
    reason_codes: ['PROTECTED_ATTRIBUTE_UNKNOWN'],
    recommendation: {
      model: 'r1',
      recommendations: [1, 2, 3, 4, 5].map((rank) => ({
        rank,
        author_id: `author-${rank}`,
        institution:
          rank === 5
            ? 'UNKNOWN'
            : ['Inst. Norte', 'Inst. Sur', 'Inst. Costa', 'Inst. Sierra'][rank - 1],
        low_visibility: rank === 4,
        selection_reason: rank === 4 ? 'quota' : 'relevance',
        relevance_norm: Number((1 - rank * 0.08).toFixed(3)),
        institution_novelty: rank % 2 ? 1 : 0.5,
        final_score: Number((0.8 * (1 - rank * 0.08) + 0.2 * (rank % 2 ? 1 : 0.5)).toFixed(3)),
      })),
      fairness_metrics: {
        low_visibility_share: 0.2,
        pool_low_visibility_share: 0.06,
        quota_picks: 1,
      },
      diagnostics: { quota_shortfalls: 0, cap_relaxations: 0 },
      parameters: {
        rerank: {
          lambda_: 0.8,
          max_per_institution: 3,
          min_protected_share: 0.2,
          relevance_floor: 0.5,
          mode: 'prefix',
        },
      },
    },
    review_plan: { outcome: 'modify', retained_ranks: [1, 2, 3, 4] },
  },
  {
    case_id: 'rag-0001-cita-sin-bloque',
    assessment_id: randomUUID(),
    created_at: iso(now - 1 * HOUR),
    expires_at: iso(now + 23 * HOUR),
    policy: { policy_id: 'rag-ask-review', version: 'draft-1' },
    reason_codes: ['RAG_CITATION_WITHOUT_BLOCK'],
    rag: {
      query: '¿Depositar la tesis aumenta su visibilidad?',
      answer_text:
        'En una universidad, las tesis depositadas tuvieron 2,1 veces más descargas [1].\n\nEste efecto se repite en todas las universidades del país [3].',
      blocks: [
        {
          cite_id: 'SYN-A03',
          title: articles['SYN-A03'].title,
          authors_mention: 'Autoría sintética',
          authors_raw: null,
          year: 2025,
          doi_raw: null,
          text: articles['SYN-A03'].abstract,
        },
        {
          cite_id: 'SYN-A01',
          title: articles['SYN-A01'].title,
          authors_mention: 'Autoría sintética',
          authors_raw: null,
          year: 2024,
          doi_raw: '10.0000/sintetico.a01',
          text: articles['SYN-A01'].abstract,
        },
      ],
      cited_positions: [1],
      unresolved_positions: ['3'],
    },
  },
  {
    case_id: 'rag-0002-cita-sin-numero',
    assessment_id: randomUUID(),
    created_at: iso(now - 2 * HOUR),
    expires_at: iso(now + 22 * HOUR),
    policy: { policy_id: 'rag-ask-review', version: 'draft-1' },
    reason_codes: ['RAG_REVIEW_REQUIRED'],
    rag: {
      query: '¿Qué frena la reutilización de datos?',
      answer_text:
        'La barrera más citada es la falta de metadatos descriptivos [1].\n\nOtros trabajos describen barreras parecidas [n].',
      blocks: ['SYN-A01', 'SYN-A02', 'SYN-A03', 'SYN-A01', 'SYN-A02', 'SYN-A03'].map((id) => ({
        cite_id: id,
        title: articles[id].title,
        authors_mention: 'Autoría sintética',
        year: 2025,
        text: Array(6).fill(articles[id].abstract).join(' '),
      })),
      cited_positions: [1],
      unresolved_positions: [],
    },
  },
  {
    case_id: 'qa-0003-vencido',
    assessment_id: randomUUID(),
    created_at: iso(now - 30 * HOUR),
    expires_at: iso(now - 6 * HOUR),
    policy: policyQa,
    reason_codes: ['HUMAN_REVIEW_REQUIRED', 'PARTIAL_GENERATION'],
    qa_pairs: [{ question: '¿Cuántas descargas más?', answer: '3,5 veces más descargas.' }],
    source_article_ids: ['SYN-A03'],
    // A case stored before ADR 0014 has no query.
    query: null,
    submitted_documents: [],
  },
];

// «Estado del sistema», the first page after signing in.
const SYSTEM_STATE = {
  '/api/search/v1/dashboard/information/get_authors_comparator/': {
    total_authors: 200,
    authors_no_updated: 30,
  },
  '/api/search/v1/dashboard/information/get_articles_comparator/': {
    total_centinela: 450,
    total_scopus: null,
    scopus_unavailable: 'missing_api_key',
  },
  '/api/search/v1/dashboard/information/tfidf_model_corpus/': { model: true, corpus: false },
  '/api/search/v1/dashboard/country/get_last_years/': [{ year: 2026 }],
  '/api/search/v1/dashboard/country/get_acumulated/': { author: 180 },
};

const resolutions = new Map();

function caseType(c) {
  return c.recommendation ? 'recommendation' : c.rag ? 'rag' : 'qa';
}

function status(c) {
  const r = resolutions.get(c.case_id);
  if (r) return r.outcome;
  return Date.now() >= Date.parse(c.expires_at) ? 'expired' : 'pending';
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const fail = (res, code, errorCode) => send(res, code, { code: errorCode, trace_id: randomUUID() });

const STATUSES = new Set(['pending', 'expired', 'approve', 'modify', 'reject']);
const CASE_TYPES = new Set(['qa', 'recommendation', 'rag']);
const key = (c) => [c.expires_at, c.case_id];
const compareKey = (a, b) => Date.parse(a[0]) - Date.parse(b[0]) || a[1].localeCompare(b[1]);
const encodeCursor = (position) => Buffer.from(JSON.stringify(position)).toString('base64url');

// Opaque cursor as in ADR 0011: null when absent, undefined when it does not decode to a position.
function decodeCursor(cursor) {
  if (cursor === null) return null;
  try {
    const position = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    const valid =
      Array.isArray(position) &&
      typeof position[1] === 'string' &&
      !Number.isNaN(Date.parse(position[0]));
    return valid ? position : undefined;
  } catch {
    return undefined;
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve(null);
      }
    });
  });
}

// ADR 0014: unique positions of the retained answer, at least one code each.
function validLabels(c, labels) {
  const units = c.rag
    ? c.rag.answer_text.split(/\n\s*\n/).filter((text) => text.trim()).length
    : (c.qa_pairs?.length ?? 0);
  return (
    Array.isArray(labels) &&
    labels.length > 0 &&
    new Set(labels.map((label) => label.position)).size === labels.length &&
    labels.every(
      ({ position, claim, question, defect }) =>
        position >= 1 && position <= units && (claim || question || defect) && !(c.rag && question),
    )
  );
}

function resolve(c, body) {
  const type = caseType(c);
  const outcome = body.outcome;
  const justification = typeof body.justification === 'string' ? body.justification.trim() : '';
  if (!['approve', 'modify', 'reject'].includes(outcome) || justification.length > 2000) {
    return [422, 'INVALID_REQUEST'];
  }
  const existing = resolutions.get(c.case_id);
  if (existing)
    return [409, existing.outcome === 'expired' ? 'CASE_EXPIRED' : 'CASE_ALREADY_RESOLVED'];
  if (Date.now() >= Date.parse(c.expires_at)) {
    resolutions.set(c.case_id, {
      resolution_id: randomUUID(),
      outcome: 'expired',
      resolved_at: iso(Date.now()),
      supervisor: null,
      justification: null,
    });
    return [409, 'CASE_EXPIRED'];
  }
  const labels = body.rubric_labels;
  if (labels !== undefined && !validLabels(c, labels)) return [422, 'INVALID_RUBRIC_LABELS'];
  let departed;
  if (type === 'recommendation') {
    const ranks = body.retained_ranks;
    const all = c.recommendation.recommendations.map((p) => p.rank);
    if ((outcome === 'modify') !== Array.isArray(ranks))
      return [422, 'INVALID_RECOMMENDATION_RESOLUTION'];
    if (ranks && (!ranks.length || ranks.join() !== all.filter((r) => ranks.includes(r)).join())) {
      return [422, 'INVALID_RECOMMENDATION_RESOLUTION'];
    }
    if (!justification) return [422, 'JUSTIFICATION_REQUIRED'];
    const plan = c.review_plan;
    departed =
      outcome !== plan.outcome ||
      (outcome === 'modify' && ranks.join() !== plan.retained_ranks.join());
  } else {
    const needs = outcome !== 'approve' || c.reason_codes.some((code) => RISK.has(code));
    if (needs && !justification) return [422, 'JUSTIFICATION_REQUIRED'];
    const edit = type === 'rag' ? body.answer_text : body.qa_pairs;
    if ((outcome === 'modify') !== (edit !== undefined)) return [422, 'INVALID_REQUEST'];
    if (type === 'rag' && outcome === 'modify') {
      const cited = [...String(edit).matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
      const blocks = c.rag.blocks.length;
      if (!cited.length || cited.some((n) => n < 1 || n > blocks)) {
        return [422, 'INVALID_RAG_CORRECTION'];
      }
    }
  }
  const resolution = {
    resolution_id: randomUUID(),
    outcome,
    resolved_at: iso(Date.now()),
    supervisor: { identity_id: 'admin', display_name: 'Administrador de Centinela' },
    justification: justification || null,
    ...(type === 'recommendation'
      ? { proposed_outcome: c.review_plan.outcome, departed_from_plan: departed }
      : {}),
    ...(labels ? { rubric_labels: labels } : {}),
  };
  resolutions.set(c.case_id, resolution);
  return [201, { case_id: c.case_id, ...resolution }];
}

// decision-explanation v1, derived from the synthetic case; the expired case has lost its evidence.
function explain(c) {
  const type = caseType(c);
  const base = {
    assessment_id: c.assessment_id,
    review_case_id: c.case_id,
    created_at: c.created_at,
    case_type: type,
    verdict: 'suspend',
    reason_codes: c.reason_codes,
  };
  if (type === 'qa') {
    return {
      ...base,
      policy: { ...c.policy, parameters: { expected_pairs: 3, allow_complete: false } },
      applied_parameters: null,
      evidence:
        c.case_id === 'qa-0003-vencido'
          ? null
          : { pair_count: c.qa_pairs.length, source_article_ids: c.source_article_ids },
    };
  }
  if (type === 'rag') {
    return {
      ...base,
      policy: { ...c.policy, parameters: { allow_complete: false } },
      applied_parameters: null,
      evidence: {
        cited_positions: c.rag.cited_positions,
        unresolved_positions: c.rag.unresolved_positions,
        sources: c.rag.blocks.map((b, i) => ({
          position: i + 1,
          cite_id: b.cite_id,
          title: b.title,
        })),
      },
    };
  }
  const rerank = c.recommendation.parameters.rerank;
  return {
    ...base,
    policy: {
      ...c.policy,
      parameters: {
        mode: 'prefix',
        baseline: 'permit_with_notice',
        max_weight: 0.8,
        max_per_institution: 3,
        min_protected_share: 0.2,
        max_relevance_floor: 0.5,
        protected_attribute: 'low_visibility',
        require_rejection_justification: true,
      },
    },
    applied_parameters: {
      fairness_mode: rerank.mode,
      lambda_: rerank.lambda_,
      max_per_institution: rerank.max_per_institution,
      min_protected_share: rerank.min_protected_share,
      relevance_floor: rerank.relevance_floor,
    },
    evidence: {
      ranking: c.recommendation.recommendations.map((p) => ({
        rank: p.rank,
        baseline_rank: p.rank === 4 ? 9 : p.rank,
        relevance_norm: p.relevance_norm,
        institution_novelty: p.institution_novelty,
        final_score: p.final_score,
        selection_reason: p.selection_reason,
      })),
    },
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;

  if (req.method === 'POST' && path === '/api/search/v1/auth/login/') {
    return send(res, 200, { token: TOKEN, expires_in: 3600 });
  }
  const article = path.match(/^\/api\/search\/v2\/articles\/([^/]+)$/);
  if (req.method === 'GET' && article) {
    const found = articles[decodeURIComponent(article[1])];
    return found
      ? send(res, 200, { scopus_id: article[1], citations: 0, ...found })
      : send(res, 404, { detail: 'Not found' });
  }
  if (req.method === 'GET' && path in SYSTEM_STATE) return send(res, 200, SYSTEM_STATE[path]);
  const explanation = path.match(/^\/api\/governance\/assessments\/([^/]+)\/explanation$/);
  if (req.method === 'GET' && explanation) {
    const token = req.headers['x-admin-token'];
    if (!token) return fail(res, 401, 'AUTHENTICATION_REQUIRED');
    if (token !== TOKEN) return fail(res, 403, 'ADMIN_TOKEN_REJECTED');
    const c = cases.find((x) => x.assessment_id === decodeURIComponent(explanation[1]));
    return c ? send(res, 200, explain(c)) : fail(res, 404, 'ASSESSMENT_NOT_FOUND');
  }
  if (!path.startsWith('/api/governance/review-cases')) {
    return send(res, 404, { detail: 'Not Found' });
  }
  const token = req.headers['x-admin-token'];
  if (!token) return fail(res, 401, 'AUTHENTICATION_REQUIRED');
  if (token !== TOKEN) return fail(res, 403, 'ADMIN_TOKEN_REJECTED');

  if (req.method === 'GET' && path === '/api/governance/review-cases/') {
    const wanted = url.searchParams.get('status') ?? 'pending';
    const type = url.searchParams.get('case_type');
    const limit = Number(url.searchParams.get('limit') ?? 25);
    const after = decodeCursor(url.searchParams.get('cursor'));
    if (
      !STATUSES.has(wanted) ||
      (type !== null && !CASE_TYPES.has(type)) ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      after === undefined
    ) {
      return fail(res, 422, 'INVALID_REQUEST');
    }
    const listed = cases
      .filter((c) => status(c) === wanted && (!type || caseType(c) === type))
      .sort((a, b) => compareKey(key(a), key(b)))
      .filter((c) => !after || compareKey(key(c), after) > 0);
    const page = listed.slice(0, limit);
    const items = page.map((c) => ({
      case_id: c.case_id,
      case_type: caseType(c),
      created_at: c.created_at,
      expires_at: c.expires_at,
      status: status(c),
      policy: c.policy,
      reason_codes: c.reason_codes,
    }));
    const last = page.at(-1);
    const nextCursor = listed.length > limit ? encodeCursor(key(last)) : null;
    return send(res, 200, { items, next_cursor: nextCursor });
  }
  const match = path.match(/^\/api\/governance\/review-cases\/([^/]+)(\/resolution)?$/);
  const found = match && cases.find((c) => c.case_id === decodeURIComponent(match[1]));
  if (!found) return fail(res, 404, 'CASE_NOT_FOUND');
  if (req.method === 'GET' && !match[2]) {
    const { ...view } = found;
    return send(res, 200, {
      ...view,
      status: status(found),
      resolution: resolutions.get(found.case_id) ?? null,
    });
  }
  if (req.method === 'POST' && match[2]) {
    const body = await readBody(req);
    if (!body) return fail(res, 422, 'INVALID_REQUEST');
    const [code, result] = resolve(found, body);
    return typeof result === 'string' ? fail(res, code, result) : send(res, code, result);
  }
  return send(res, 405, { detail: 'Method Not Allowed' });
}).listen(PORT, '127.0.0.1', () => console.log(`admin review stub on http://127.0.0.1:${PORT}`));

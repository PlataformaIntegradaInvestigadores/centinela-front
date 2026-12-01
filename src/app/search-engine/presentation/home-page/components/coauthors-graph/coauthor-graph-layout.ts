// Reglas de layout del grafo de coautores segun el tamano de la red.
// Una red de 5 nodos y una de 450 no pueden dibujarse igual: en la pequena
// sobra espacio y conviene ver todo; en la grande hay que encoger nodos,
// limitar etiquetas y filtrar enlaces para que no sea una bola de pelos.

export type GraphScale = 'small' | 'medium' | 'large';
export type LinkMode = 'direct' | 'top' | 'all';

export interface ScaleConfig {
  minR: number;
  maxR: number;
  rootR: number;
  linkDistance: number;
  charge: number;
  labelLimit: number | null;
  topK: number | null;
  defaultMode: LinkMode;
}

export const SCALE_CONFIG: Record<GraphScale, ScaleConfig> = {
  small: {
    minR: 26,
    maxR: 40,
    rootR: 48,
    linkDistance: 150,
    charge: -400,
    labelLimit: null,
    topK: null,
    defaultMode: 'all',
  },
  medium: {
    minR: 10,
    maxR: 24,
    rootR: 32,
    linkDistance: 80,
    charge: -180,
    labelLimit: 25,
    topK: 4,
    defaultMode: 'top',
  },
  large: {
    minR: 6,
    maxR: 16,
    rootR: 24,
    linkDistance: 55,
    charge: -90,
    labelLimit: 15,
    topK: 3,
    defaultMode: 'top',
  },
};

export interface RawLink {
  source: string;
  target: string;
  collabStrength: number;
  sharedPubs?: number;
}

export function scaleFor(nodeCount: number): GraphScale {
  if (nodeCount <= 12) return 'small';
  if (nodeCount <= 60) return 'medium';
  return 'large';
}

// collabStrength del backend vale 1.0 con un solo articulo compartido, asi que
// no sirve como peso; usamos sharedPubs cuando llegue y si no, peso uniforme.
export function tieWeight(link: RawLink): number {
  return link.sharedPubs ?? 1;
}

export function nodeRadius(weight: number, maxWeight: number, cfg: ScaleConfig): number {
  if (maxWeight <= 0) return cfg.minR;
  return cfg.minR + (cfg.maxR - cfg.minR) * Math.sqrt(weight / maxWeight);
}

/** Clave de par no dirigida: A-B y B-A son la misma relacion. */
export const pairKey = (l: Pick<RawLink, 'source' | 'target'>) =>
  l.source < l.target ? `${l.source}|${l.target}` : `${l.target}|${l.source}`;

export function selectVisibleLinks(
  links: RawLink[],
  rootId: string,
  mode: LinkMode,
  topK: number | null,
  pinnedId?: string | null,
): RawLink[] {
  if (mode === 'all') return links;

  const keep = new Set<string>();
  const touches = (l: RawLink, id: string) => l.source === id || l.target === id;

  links.forEach((l) => {
    if (touches(l, rootId) || (pinnedId && touches(l, pinnedId))) keep.add(pairKey(l));
  });

  if (mode === 'top' && topK) {
    const byNode = new Map<string, RawLink[]>();
    links.forEach((l) => {
      if (touches(l, rootId)) return;
      [l.source, l.target].forEach((id) => {
        if (!byNode.has(id)) byNode.set(id, []);
        byNode.get(id)!.push(l);
      });
    });
    byNode.forEach((nodeLinks) => {
      // sort es estable: ante empate gana el primero en orden de entrada
      [...nodeLinks]
        .sort((a, b) => tieWeight(b) - tieWeight(a))
        .slice(0, topK)
        .forEach((l) => keep.add(pairKey(l)));
    });
  }

  const seen = new Set<string>();
  return links.filter((l) => {
    const k = pairKey(l);
    if (!keep.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function pickLabelled(
  weights: Map<string, number>,
  rootId: string,
  limit: number | null,
): Set<string> {
  if (limit === null) return new Set(weights.keys());
  const top = [...weights.entries()]
    .filter(([id]) => id !== rootId)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
  return new Set([rootId, ...top]);
}

const PARTICLES = new Set([
  'da',
  'de',
  'del',
  'della',
  'di',
  'do',
  'dos',
  'du',
  'la',
  'las',
  'le',
  'los',
  'van',
  'von',
  'der',
  'den',
]);

export function displayName(firstName: string, lastName: string): string {
  const first = (firstName || '').trim().split(/\s+/)[0] || '';
  const surnameWords = (lastName || '').trim().split(/\s+/).filter(Boolean);
  const surname: string[] = [];
  for (const word of surnameWords) {
    surname.push(word);
    if (!PARTICLES.has(word.toLowerCase())) break;
  }
  return [first, surname.join(' ')].filter(Boolean).join(' ');
}

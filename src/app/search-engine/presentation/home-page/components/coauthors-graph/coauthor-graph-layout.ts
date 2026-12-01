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

// --- Layout de anillos ego ---------------------------------------------------
// Un grafo de fuerzas siempre apelotona una red densa (p. ej. un articulo de 100
// autores). En anillos la posicion se calcula: cabe lo que la circunferencia
// permite, asi que nodos y etiquetas no se solapan por construccion.

export interface RingNode {
  id: string;
  weight: number;
  level: number;
  parentId?: string | null;
}

export interface RingOptions {
  nodeR: number;
  rootR: number;
  labelSize: number;
  maxPerRing: number;
}

export interface RingPlacement {
  x: number;
  y: number;
  angle: number;
  ring: number;
}

/** Hueco radial entre anillos reservado para las etiquetas radiales. */
const LABEL_ROOM = 130;

/** BFS sobre las relaciones entre ids: deja juntos a quienes colaboran entre si. */
export function orderByNeighbourhood(
  ids: string[],
  links: RawLink[],
  weights: Map<string, number>,
): string[] {
  const inSet = new Set(ids);
  const position = new Map(ids.map((id, i) => [id, i]));
  const adjacency = new Map<string, string[]>();
  links.forEach((l) => {
    if (!inSet.has(l.source) || !inSet.has(l.target)) return;
    if (!adjacency.has(l.source)) adjacency.set(l.source, []);
    if (!adjacency.has(l.target)) adjacency.set(l.target, []);
    adjacency.get(l.source)!.push(l.target);
    adjacency.get(l.target)!.push(l.source);
  });
  const byPriority = (a: string, b: string) =>
    (weights.get(b) ?? 0) - (weights.get(a) ?? 0) || position.get(a)! - position.get(b)!;

  const seen = new Set<string>();
  const order: string[] = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    seen.add(start);
    const queue = [start];
    while (queue.length) {
      const id = queue.shift()!;
      order.push(id);
      [...(adjacency.get(id) ?? [])].sort(byPriority).forEach((n) => {
        if (seen.has(n)) return;
        seen.add(n);
        queue.push(n);
      });
    }
  }
  return order;
}

export function ringLayout(
  nodes: RingNode[],
  links: RawLink[],
  opts: RingOptions,
): Map<string, RingPlacement> {
  const spacing = Math.max(2 * opts.nodeR + 4, opts.labelSize + 3);
  const weights = new Map(nodes.map((n) => [n.id, n.weight]));
  const placements = new Map<string, RingPlacement>();
  const chunk = (ids: string[]) => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += opts.maxPerRing)
      out.push(ids.slice(i, i + opts.maxPerRing));
    return out;
  };

  const direct = nodes
    .filter((n) => n.level <= 1)
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
    .map((n) => n.id);
  const rings: string[][] = chunk(direct).map((ids) => orderByNeighbourhood(ids, links, weights));

  let radius = 0;
  let ring = 0;
  const placeRing = (ids: string[]) => {
    // Radio minimo para que la cuerda entre vecinos (no el arco) sea >= spacing
    const needed = ids.length > 1 ? spacing / (2 * Math.sin(Math.PI / ids.length)) : 0;
    radius =
      ring === 0
        ? Math.max(opts.rootR + opts.nodeR + 40, needed)
        : Math.max(radius + 2 * opts.nodeR + LABEL_ROOM, needed);
    ids.forEach((id, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / ids.length;
      placements.set(id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle), angle, ring });
    });
    ring++;
  };
  rings.forEach(placeRing);

  // Autores descubiertos al expandir: anillos exteriores, junto al angulo de su padre
  const parentAngle = (n: RingNode) => placements.get(n.parentId ?? '')?.angle ?? Math.PI * 1.5;
  const expanded = nodes
    .filter((n) => n.level > 1)
    .sort((a, b) => parentAngle(a) - parentAngle(b) || a.id.localeCompare(b.id))
    .map((n) => n.id);
  chunk(expanded).forEach(placeRing);
  return placements;
}

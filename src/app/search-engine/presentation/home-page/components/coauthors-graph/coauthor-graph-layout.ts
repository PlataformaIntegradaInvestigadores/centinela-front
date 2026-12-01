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
  // Radios pensados para que el nombre (dos renglones) quepa dentro del circulo
  small: {
    minR: 34,
    maxR: 40,
    rootR: 48,
    linkDistance: 150,
    charge: -400,
    labelLimit: null,
    topK: null,
    defaultMode: 'all',
  },
  medium: {
    minR: 26,
    maxR: 32,
    rootR: 44,
    linkDistance: 80,
    charge: -180,
    labelLimit: 25,
    topK: 4,
    defaultMode: 'top',
  },
  large: {
    minR: 22,
    maxR: 28,
    rootR: 40,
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
  // packed: nombres dentro del circulo, anillos llenos por circunferencia
  packed?: boolean;
  ringGap?: number;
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
  const parentAngleOf = (n: RingNode) => placements.get(n.parentId ?? '')?.angle ?? Math.PI * 1.5;
  const expandedNodes = () =>
    nodes
      .filter((n) => n.level > 1)
      .sort((a, b) => parentAngleOf(a) - parentAngleOf(b) || a.id.localeCompare(b.id))
      .map((n) => n.id);

  if (opts.packed)
    return packedRings(
      direct,
      nodes.filter((n) => n.level > 1),
      links,
      weights,
      spacing,
      opts,
      placements,
    );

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
  chunk(expandedNodes()).forEach(placeRing);
  return placements;
}

/**
 * Anillos llenos (nombres dentro del circulo): no hace falta hueco para etiquetas,
 * asi que cada anillo lleva los circulos que caben en su circunferencia y el
 * siguiente va pegado (un diametro + ringGap mas afuera).
 */
function packedRings(
  direct: string[],
  expanded: RingNode[],
  links: RawLink[],
  weights: Map<string, number>,
  spacing: number,
  opts: RingOptions,
  placements: Map<string, RingPlacement>,
): Map<string, RingPlacement> {
  const gap = opts.ringGap ?? 8;
  let radius = opts.rootR + opts.nodeR + gap;
  let ring = 0;
  // Cuantos caben sin que la cuerda entre vecinos baje de spacing. El epsilon evita
  // que el redondeo deje fuera al ultimo cuando el radio se calculo justo para n.
  const capacity = (r: number) =>
    spacing >= 2 * r ? 1 : Math.max(1, Math.floor(Math.PI / Math.asin(spacing / (2 * r)) + 1e-9));
  // Radio con el que n circulos caben en un solo anillo
  const radiusFor = (n: number) => (n > 1 ? spacing / (2 * Math.sin(Math.PI / n)) : 0);
  // Separacion angular minima entre vecinos en un anillo de radio r
  const angularStep = (r: number) => 2 * Math.asin(Math.min(1, spacing / (2 * r))) + 1e-9;
  const set = (id: string, angle: number) =>
    placements.set(id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle), angle, ring });
  const nextRing = () => {
    ring++;
    radius += 2 * opts.nodeR + gap;
  };

  // Coautores directos: anillos llenos repartidos en toda la vuelta
  let rest = direct;
  while (rest.length) {
    // Si todo lo que queda cabe en un anillo no mas lejos que el siguiente,
    // se pone junto (anillo algo mas ancho) en vez de dejar sueltos afuera
    const merge =
      rest.length > capacity(radius) && radiusFor(rest.length) <= radius + 2 * opts.nodeR + gap;
    if (merge) radius = Math.max(radius, radiusFor(rest.length));
    const take = merge ? rest : rest.slice(0, capacity(radius));
    rest = rest.slice(take.length);
    orderByNeighbourhood(take, links, weights).forEach((id, i, ids) =>
      set(id, -Math.PI / 2 + (2 * Math.PI * i) / ids.length),
    );
    nextRing();
  }

  // Autores descubiertos al expandir: nivel a nivel (asi su padre ya esta colocado),
  // cada grupo en un sector centrado en el angulo de su padre, en el anillo siguiente
  const levels = [...new Set(expanded.map((n) => n.level))].sort((a, b) => a - b);
  levels.forEach((level) => {
    const groups = new Map<string, string[]>();
    expanded
      .filter((n) => n.level === level)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((n) => {
        const key = n.parentId ?? '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(n.id);
      });
    const parentAngle = (key: string) => placements.get(key)?.angle ?? Math.PI * 1.5;
    let pending = [...groups.entries()]
      .map(([parent, ids]) => ({ angle: parentAngle(parent), ids }))
      .sort((a, b) => a.angle - b.angle);

    while (pending.length) {
      const step = angularStep(radius);
      const fit = capacity(radius);
      const leftover: typeof pending = [];
      let firstStart: number | null = null;
      let prevEnd = -Infinity;
      pending.forEach((group) => {
        // Un grupo mas grande que el anillo se parte: lo que no cabe sigue afuera
        let ids = group.ids;
        if (firstStart === null && ids.length > fit) {
          leftover.push({ angle: group.angle, ids: ids.slice(fit) });
          ids = ids.slice(0, fit);
        }
        const width = (ids.length - 1) * step;
        const start = Math.max(group.angle - width / 2, prevEnd + step);
        if (firstStart !== null && start + width > firstStart + 2 * Math.PI - step + 1e-9) {
          leftover.push(group);
          return;
        }
        if (firstStart === null) firstStart = start;
        ids.forEach((id, i) => set(id, start + i * step));
        prevEnd = start + width;
      });
      nextRing();
      pending = leftover.sort((a, b) => a.angle - b.angle);
    }
  });
  return placements;
}

export interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Caja que ocupan los nodos usando su posicion fijada (fx/fy) si la tienen: con
 * posiciones calculadas no hay que esperar a que la simulacion o el DOM las alcancen.
 */
export function nodeExtent(
  nodes: { x?: number; y?: number; fx?: number | null; fy?: number | null; r: number }[],
): Extent | null {
  if (!nodes.length) return null;
  const ext = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  nodes.forEach((n) => {
    const x = n.fx ?? n.x ?? 0;
    const y = n.fy ?? n.y ?? 0;
    ext.minX = Math.min(ext.minX, x - n.r);
    ext.minY = Math.min(ext.minY, y - n.r);
    ext.maxX = Math.max(ext.maxX, x + n.r);
    ext.maxY = Math.max(ext.maxY, y + n.r);
  });
  return ext;
}

/** Zoom y desplazamiento para encajar la caja centrada (90%, maximo 1.5x), dejando sitio al panel. */
export function fitTransform(
  ext: Extent,
  viewWidth: number,
  viewHeight: number,
  panelWidth: number,
): { k: number; tx: number; ty: number } {
  const width = Math.max(1, ext.maxX - ext.minX);
  const height = Math.max(1, ext.maxY - ext.minY);
  const effectiveWidth = Math.max(300, viewWidth - panelWidth);
  const k = Math.min(Math.min(effectiveWidth / width, viewHeight / height) * 0.9, 1.5);
  return {
    k,
    tx: effectiveWidth / 2 - k * (ext.minX + width / 2),
    ty: viewHeight / 2 - k * (ext.minY + height / 2),
  };
}

/**
 * Encaja un nombre dentro de un circulo de radio r: nombre y apellido en dos
 * renglones y letra reducida si el renglon mas largo no cabe (~0.56em por caracter).
 */
export function fitLabel(
  name: string,
  r: number,
  maxSize: number,
): { lines: string[]; size: number } {
  const trimmed = (name || '').trim();
  const firstSpace = trimmed.indexOf(' ');
  const lines =
    firstSpace > 0 ? [trimmed.slice(0, firstSpace), trimmed.slice(firstSpace + 1)] : [trimmed];
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const byWidth = (2 * r * 0.82) / (longest * 0.56);
  const byHeight = (2 * r * 0.75) / (lines.length * 1.15);
  return { lines, size: Math.min(maxSize, byWidth, byHeight) };
}

import {
  RawLink,
  SCALE_CONFIG,
  displayName,
  fitLabel,
  fitTransform,
  nodeExtent,
  nodeRadius,
  orderByNeighbourhood,
  pickLabelled,
  ringLayout,
  RingNode,
  scaleFor,
  selectVisibleLinks,
  tieWeight,
} from './coauthor-graph-layout';

const link = (source: string, target: string, sharedPubs?: number): RawLink => ({
  source,
  target,
  collabStrength: 1,
  sharedPubs,
});

const key = (l: RawLink) => [l.source, l.target].sort().join('-');

describe('coauthor-graph-layout', () => {
  describe('scaleFor', () => {
    it('maps node counts to the three scales at their boundaries', () => {
      expect(scaleFor(12)).toBe('small');
      expect(scaleFor(13)).toBe('medium');
      expect(scaleFor(60)).toBe('medium');
      expect(scaleFor(61)).toBe('large');
    });
  });

  describe('tieWeight', () => {
    it('falls back to 1 when the backend does not send sharedPubs', () => {
      expect(tieWeight(link('a', 'b'))).toBe(1);
    });

    it('uses sharedPubs when present', () => {
      expect(tieWeight(link('a', 'b', 4))).toBe(4);
    });
  });

  describe('nodeRadius', () => {
    it('spans minR..maxR of the scale', () => {
      expect(nodeRadius(1, 1, SCALE_CONFIG.large)).toBe(28);
      expect(nodeRadius(0, 1, SCALE_CONFIG.large)).toBe(22);
    });

    it('returns minR instead of NaN when every weight is zero', () => {
      const r = nodeRadius(1, 0, SCALE_CONFIG.large);
      expect(Number.isFinite(r)).toBeTrue();
      expect(r).toBe(22);
    });
  });

  describe('selectVisibleLinks', () => {
    const links: RawLink[] = [
      link('R', 'A', 1),
      link('R', 'B', 1),
      link('R', 'C', 1),
      link('A', 'B', 1),
      link('A', 'C', 3),
      link('B', 'C', 1),
    ];

    it("'direct' keeps only the links of the central author", () => {
      expect(selectVisibleLinks(links, 'R', 'direct', null).map(key).sort()).toEqual([
        'A-R',
        'B-R',
        'C-R',
      ]);
    });

    it("'all' keeps every link", () => {
      expect(selectVisibleLinks(links, 'R', 'all', null).length).toBe(6);
    });

    it("'top' keeps the central links plus each coauthor's heaviest neighbour link", () => {
      expect(selectVisibleLinks(links, 'R', 'top', 1).map(key).sort()).toEqual([
        'A-B',
        'A-C',
        'A-R',
        'B-R',
        'C-R',
      ]);
    });

    it('always keeps every link of the pinned (selected) author', () => {
      expect(selectVisibleLinks(links, 'R', 'direct', null, 'B').map(key).sort()).toEqual([
        'A-B',
        'A-R',
        'B-C',
        'B-R',
        'C-R',
      ]);
    });

    it("'top' keeps the central links when coauthors are not linked to each other", () => {
      const star = [link('R', 'A'), link('R', 'B')];
      expect(selectVisibleLinks(star, 'R', 'top', 3).length).toBe(2);
    });
  });

  describe('pickLabelled', () => {
    const weights = new Map([
      ['R', 0],
      ['A', 1],
      ['B', 5],
      ['C', 3],
    ]);

    it('always includes the central author plus the heaviest ones up to the limit', () => {
      expect([...pickLabelled(weights, 'R', 2)].sort()).toEqual(['B', 'C', 'R']);
    });

    it('labels everyone when there is no limit', () => {
      expect(pickLabelled(weights, 'R', null).size).toBe(4);
    });
  });

  describe('displayName', () => {
    it('keeps surname particles attached to the surname', () => {
      expect(displayName('Youszef', 'da Silva')).toBe('Youszef da Silva');
      expect(displayName('Rudolf', 'von Engelhardt')).toBe('Rudolf von Engelhardt');
      expect(displayName('María José', 'de la Torre Pérez')).toBe('María de la Torre');
    });

    it('uses the first given name and the first surname', () => {
      expect(displayName('Juan M.', 'Guayasamin')).toBe('Juan Guayasamin');
    });

    it('works without a first name', () => {
      expect(displayName('', 'Ron')).toBe('Ron');
    });
  });

  describe('orderByNeighbourhood', () => {
    it('walks a chain breadth-first from the first id', () => {
      const links = [link('a', 'b'), link('b', 'c'), link('c', 'd')];
      const w = new Map([
        ['a', 1],
        ['b', 1],
        ['c', 1],
        ['d', 1],
      ]);
      expect(orderByNeighbourhood(['a', 'c', 'b', 'd'], links, w)).toEqual(['a', 'b', 'c', 'd']);
    });

    it('appends disconnected authors in input order', () => {
      const w = new Map([
        ['a', 1],
        ['b', 1],
        ['z', 1],
      ]);
      expect(orderByNeighbourhood(['a', 'z', 'b'], [link('a', 'b')], w)).toEqual(['a', 'b', 'z']);
    });
  });

  describe('ringLayout', () => {
    const opts = { nodeR: 8, rootR: 24, labelSize: 11, maxPerRing: 180 };
    const coauthors = (n: number): RingNode[] =>
      Array.from({ length: n }, (_, i) => ({ id: String(i + 2), weight: 1, level: 1 }));
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);

    it('puts a small network on one ring starting at the top', () => {
      const pos = ringLayout(coauthors(4), [], opts);
      const angles = ['2', '3', '4', '5'].map((id) => pos.get(id)!.angle);
      expect(angles[0]).toBeCloseTo(-Math.PI / 2, 5);
      expect(angles[1]).toBeCloseTo(0, 5);
      expect(angles[2]).toBeCloseTo(Math.PI / 2, 5);
      expect(angles[3]).toBeCloseTo(Math.PI, 5);
      expect([...pos.values()].every((p) => p.ring === 0)).toBeTrue();
      expect(Math.hypot(pos.get('2')!.x, pos.get('2')!.y)).toBeGreaterThanOrEqual(24 + 8 + 40);
    });

    it('never overlaps nodes in a 123-author network', () => {
      const pos = [...ringLayout(coauthors(123), [], opts).values()];
      let min = Infinity;
      for (let i = 0; i < pos.length; i++)
        for (let j = i + 1; j < pos.length; j++) min = Math.min(min, dist(pos[i], pos[j]));
      expect(min).toBeGreaterThanOrEqual(2 * 8 + 4 - 1e-6);
    });

    it('splits big networks into rings with room for labels between them', () => {
      const nodes = coauthors(300);
      nodes[299].weight = 9;
      const pos = ringLayout(nodes, [], opts);
      const rings = [...pos.values()].map((p) => p.ring);
      expect(rings.filter((r) => r === 0).length).toBe(180);
      expect(rings.filter((r) => r === 1).length).toBe(120);
      expect(pos.get(nodes[299].id)!.ring).toBe(0);
      const r0 = Math.hypot(pos.get(nodes[299].id)!.x, pos.get(nodes[299].id)!.y);
      const outer = [...pos.values()].find((p) => p.ring === 1)!;
      expect(Math.hypot(outer.x, outer.y) - r0).toBeGreaterThanOrEqual(2 * 8 + 130 - 1e-6);
    });

    it('places expanded (level 2) authors on an outer ring ordered by parent angle', () => {
      const nodes: RingNode[] = [
        ...coauthors(4),
        { id: 'x', weight: 1, level: 2, parentId: '4' },
        { id: 'y', weight: 1, level: 2, parentId: '2' },
      ];
      const pos = ringLayout(nodes, [], opts);
      expect(pos.get('x')!.ring).toBe(1);
      expect(pos.get('y')!.ring).toBe(1);
      // padre '2' esta arriba (-pi/2) y '4' abajo (pi/2): 'y' va antes que 'x'
      expect(pos.get('y')!.angle).toBeLessThan(pos.get('x')!.angle);
    });
  });

  describe('ringLayout packed (names inside circles)', () => {
    const opts = {
      nodeR: 28,
      rootR: 40,
      labelSize: 11,
      maxPerRing: 1000,
      packed: true,
      ringGap: 8,
    };
    const coauthors = (n: number): RingNode[] =>
      Array.from({ length: n }, (_, i) => ({ id: String(i + 2), weight: 1, level: 1 }));

    it('fills rings by circumference without overlapping', () => {
      const pos = [...ringLayout(coauthors(123), [], opts).values()];
      let min = Infinity;
      for (let i = 0; i < pos.length; i++)
        for (let j = i + 1; j < pos.length; j++)
          min = Math.min(min, Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y));
      expect(min).toBeGreaterThanOrEqual(2 * 28 + 4 - 1e-6);
      expect(new Set(pos.map((p) => p.ring)).size).toBeGreaterThan(1);
    });

    it('keeps consecutive rings just one circle (plus gap) apart', () => {
      const pos = [...ringLayout(coauthors(40), [], opts).values()];
      const radiusOf = (ring: number) => {
        const p = pos.find((q) => q.ring === ring)!;
        return Math.hypot(p.x, p.y);
      };
      expect(radiusOf(1) - radiusOf(0)).toBeCloseTo(2 * 28 + 8, 5);
    });
  });

  describe('packed ring merging', () => {
    it('puts a few coauthors on one wider ring instead of leaving stragglers', () => {
      const nodes: RingNode[] = Array.from({ length: 8 }, (_, i) => ({
        id: String(i + 2),
        weight: 1,
        level: 1,
      }));
      const pos = ringLayout(nodes, [], {
        nodeR: 40,
        rootR: 48,
        labelSize: 13,
        maxPerRing: 1000,
        packed: true,
        ringGap: 8,
      });
      expect(new Set([...pos.values()].map((p) => p.ring)).size).toBe(1);
    });
  });

  describe('packed rings regressions', () => {
    const packedOpts = (scale: 'small' | 'medium' | 'large') => ({
      nodeR: SCALE_CONFIG[scale].maxR,
      rootR: SCALE_CONFIG[scale].rootR,
      labelSize: 11,
      maxPerRing: 1000,
      packed: true,
      ringGap: 8,
    });
    const direct = (n: number): RingNode[] =>
      Array.from({ length: n }, (_, i) => ({ id: String(i + 2), weight: 1, level: 1 }));

    it('never leaves a single author alone on the last ring', () => {
      (['small', 'medium', 'large'] as const).forEach((scale) => {
        for (let n = 2; n <= 150; n++) {
          const rings = [...ringLayout(direct(n), [], packedOpts(scale)).values()].map(
            (p) => p.ring,
          );
          const last = Math.max(...rings);
          const onLast = rings.filter((r) => r === last).length;
          if (onLast === 1) fail(`${scale} n=${n}: last ring holds 1 author`);
        }
      });
    });

    const angleGap = (a: number, b: number) => {
      const d = Math.abs(a - b) % (2 * Math.PI);
      return Math.min(d, 2 * Math.PI - d);
    };

    it('places expanded authors next to the author they came from', () => {
      const nodes: RingNode[] = [
        ...direct(8),
        ...['x1', 'x2', 'x3', 'x4', 'x5'].map((id) => ({ id, weight: 1, level: 2, parentId: '4' })),
      ];
      const pos = ringLayout(nodes, [], packedOpts('large'));
      const parent = pos.get('4')!;
      ['x1', 'x2', 'x3', 'x4', 'x5'].forEach((id) => {
        expect(pos.get(id)!.ring).toBeGreaterThan(parent.ring);
        // 5 hijos en sector centrado: los extremos quedan a 2 pasos (~0.85 rad)
        expect(angleGap(pos.get(id)!.angle, parent.angle)).toBeLessThan(1.0);
      });
    });

    it('keeps second-level expansions next to their own parent without overlaps', () => {
      const nodes: RingNode[] = [
        ...direct(8),
        ...['x1', 'x2', 'x3'].map((id) => ({ id, weight: 1, level: 2, parentId: '4' })),
        ...['y1', 'y2', 'y3'].map((id) => ({ id, weight: 1, level: 2, parentId: '5' })),
        ...['z1', 'z2'].map((id) => ({ id, weight: 1, level: 3, parentId: 'x2' })),
      ];
      const pos = ringLayout(nodes, [], packedOpts('large'));
      ['z1', 'z2'].forEach((id) =>
        expect(angleGap(pos.get(id)!.angle, pos.get('x2')!.angle)).toBeLessThan(0.8),
      );
      const all = [...pos.values()];
      let min = Infinity;
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++)
          min = Math.min(min, Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y));
      expect(min).toBeGreaterThanOrEqual(2 * SCALE_CONFIG.large.maxR + 4 - 1e-6);
    });
  });

  describe('fit to view', () => {
    it('measures nodes by their pinned target position and radius', () => {
      const ext = nodeExtent([
        { x: 999, y: 999, fx: 0, fy: 0, r: 10 },
        { x: 50, y: 20, r: 5 },
      ]);
      expect(ext).toEqual({ minX: -10, minY: -10, maxX: 55, maxY: 25 });
    });

    it('centres the extent and caps the zoom', () => {
      expect(fitTransform({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, 400, 400, 0)).toEqual({
        k: 1.5,
        tx: 125,
        ty: 125,
      });
    });

    it('leaves room for the side panel', () => {
      const t = fitTransform({ minX: 0, minY: 0, maxX: 1000, maxY: 100 }, 1000, 800, 300);
      expect(t.k).toBeCloseTo(0.63, 5);
      expect(t.tx).toBeCloseTo(350 - 0.63 * 500, 5);
    });
  });

  describe('fitLabel', () => {
    it('splits given name and surname into two lines', () => {
      expect(fitLabel('Pablo Venegas', 28, 11).lines).toEqual(['Pablo', 'Venegas']);
      expect(fitLabel('Ron', 28, 11).lines).toEqual(['Ron']);
    });

    it('keeps the max size when the name fits and shrinks it when it does not', () => {
      expect(fitLabel('Ana Ruiz', 28, 11).size).toBe(11);
      const long = fitLabel('Maximiliano Rivera-Correa', 28, 11);
      expect(long.size).toBeLessThan(11);
      // el renglon mas largo cabe en el 82% del diametro (~0.56em por caracter)
      expect('Rivera-Correa'.length * 0.56 * long.size).toBeLessThanOrEqual(2 * 28 * 0.82 + 1e-6);
    });
  });
});

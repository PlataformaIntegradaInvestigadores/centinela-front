import {
  RawLink,
  SCALE_CONFIG,
  displayName,
  nodeRadius,
  pickLabelled,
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
      expect(nodeRadius(1, 1, SCALE_CONFIG.large)).toBe(16);
      expect(nodeRadius(0, 1, SCALE_CONFIG.large)).toBe(6);
    });

    it('returns minR instead of NaN when every weight is zero', () => {
      const r = nodeRadius(1, 0, SCALE_CONFIG.large);
      expect(Number.isFinite(r)).toBeTrue();
      expect(r).toBe(6);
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
});

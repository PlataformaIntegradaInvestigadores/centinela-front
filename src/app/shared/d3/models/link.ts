import { Node } from './';

export class Link implements d3.SimulationLinkDatum<Node> {
  // optional - defining optional implementation properties - required for relevant typing assistance
  index?: number;

  // must - defining enforced implementation properties
  source: Node;
  target: Node;

  strokeWidth: number;

  // Estilo opcional de dibujo; strokeWidth sigue siendo el dato (fuerza * 5).
  color?: string;
  opacity?: number;
  width?: number;
  // Si se define, el enlace se dibuja curvo, doblado hacia este nodo (agrupa enlaces)
  curveVia?: Node;

  constructor(source: Node | string | number, target: Node | string | number, strokeWidth: number) {
    // @ts-expect-error source may be a string/number id before d3 resolves it to a Node instance
    this.source = source;

    // @ts-expect-error target may be a string/number id before d3 resolves it to a Node instance
    this.target = target;
    this.strokeWidth = strokeWidth;
  }
}

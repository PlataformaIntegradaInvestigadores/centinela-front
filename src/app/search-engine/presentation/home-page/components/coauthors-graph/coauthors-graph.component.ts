import { Component, ElementRef, Inject, Input, OnInit, ViewChild } from '@angular/core';

import { faDownload, faVectorSquare } from '@fortawesome/free-solid-svg-icons';
import { DOCUMENT } from '@angular/common';
import { Author, AuthorNode } from '../../../../../shared/interfaces/author.interface';
import { Node, Link, GraphForces } from '../../../../../shared/d3';
import { AuthorService } from '../../../../domain/services/author.service';
import * as htmlToImage from 'html-to-image';
import * as d3 from 'd3';
import { GraphComponent } from '../../../../../shared/components/visuals/graph/graph.component';
import {
  GraphScale,
  LinkMode,
  RawLink,
  SCALE_CONFIG,
  displayName,
  fitLabel,
  fitTransform,
  nodeExtent,
  nodeRadius,
  pairKey,
  ringLayout,
  scaleFor,
  selectVisibleLinks,
  tieWeight,
} from './coauthor-graph-layout';

const LINK_COLOR = '#94a3b8';
const HIGHLIGHT_COLOR = '#2563eb';
const LINK_OPACITY: Record<GraphScale, number> = { small: 0.6, medium: 0.35, large: 0.2 };

type ApiLink = {
  source: string | number;
  target: string | number;
  collabStrength: number;
  sharedPubs?: number;
};

@Component({
  selector: 'app-coauthors-graph',
  templateUrl: './coauthors-graph.component.html',
  styleUrls: ['./coauthors-graph.component.css'],
})
export class CoauthorsGraphComponent implements OnInit {
  @Input() author!: Author;

  d3Nodes: Node[] = [];
  d3Links: Link[] = [];

  apiNodes: AuthorNode[] = [];

  forces: GraphForces = {
    manyBody: 150,
    collide: 15,
  };

  // Todas las relaciones conocidas (carga inicial + expansiones). d3Links es solo
  // el subconjunto visible segun linkMode; grados y colaboradores salen de aqui.
  allLinks: RawLink[] = [];
  private allLinkKeys = new Set<string>();
  // Quien trajo a cada autor al expandir: su anillo exterior se alinea con el padre
  private parentOf = new Map<string, string>();
  private linkCache = new Map<string, Link>();
  scale: GraphScale = 'small';
  linkMode: LinkMode = 'all';
  userPickedMode = false;
  readonly linkModes: { value: LinkMode; label: string }[] = [
    { value: 'direct', label: 'Direct' },
    { value: 'top', label: 'Strongest' },
    { value: 'all', label: 'All' },
  ];

  showGraph: boolean = false;
  loading: boolean = false;
  expanding = false;
  expandedNodeIds = new Set<string>();
  showLegend = true;
  notificationMessage: string | null = null;
  notificationType: 'success' | 'warning' | 'error' | 'info' = 'info';
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;

  @ViewChild('downloadEl') downloadEl!: ElementRef;
  @ViewChild('graphRef') graphComponent!: GraphComponent;
  faDownload = faDownload;
  faVectorSquare = faVectorSquare;

  // Seleccion de zona para exportar solo una parte del grafo
  selectingRegion = false;
  regionStart: { x: number; y: number } | null = null;
  regionRect: { x: number; y: number; w: number; h: number } | null = null;
  selectedNode: {
    author: AuthorNode;
    degree: number;
    collaborators: { id: string; name: string; strength: number }[];
  } | null = null;
  showAllCollaborators = false;

  constructor(
    private authorService: AuthorService,
    @Inject(DOCUMENT) private coreDoc: Document,
  ) {
    this.d3Links = [];
    this.d3Nodes = [];
  }

  ngOnInit() {
    this.loading = true;
    this.authorService.getCoauthorsById(this.author.scopus_id).subscribe({
      next: (coauthors) => {
        // El backend degrada con gracia a coauthors: null cuando esa seccion
        // del profile falla (ver search-bff-service degraded[]); sin este
        // guard, leer .data de null tiraba un TypeError sincrono dentro de
        // next() que RxJS nunca enruta al callback error(), dejando
        // loading=true para siempre (spinner infinito).
        this.apiNodes = [...(coauthors?.data?.nodes || [])];
        // Si el autor no tiene coautores reales solo quedaria su propio nodo
        // suelto; en ese caso mostramos un mensaje en vez de un grafo vacio.
        const hasCoauthors = this.apiNodes.length > 0;
        if (
          !this.apiNodes.some((node) => String(node.scopus_id) === String(this.author.scopus_id))
        ) {
          this.apiNodes.push({
            scopus_id: this.author.scopus_id,
            initials: this.author.initials,
            first_name: this.author.first_name,
            last_name: this.author.last_name,
            weight: 0,
          });
        }
        this.setupNodes();
        this.setupLinks(coauthors?.data?.links || []);
        this.applyLayout();
        const rootId = String(this.author.scopus_id);
        this.expandedNodeIds.add(rootId);
        const rootNode = this.d3Nodes.find((node) => String(node.id) === rootId);
        if (rootNode) rootNode.isExpanded = true;
        this.showGraph = hasCoauthors;
        this.loading = false;
      },
      error: () => {
        this.showGraph = false;
        this.loading = false;
      },
    });
  }

  toggleLegend() {
    this.showLegend = !this.showLegend;
  }

  showNotification(message: string, type: 'success' | 'warning' | 'error' | 'info' = 'info') {
    this.notificationMessage = message;
    this.notificationType = type;
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    this.notificationTimer = setTimeout(() => {
      this.notificationMessage = null;
      this.notificationTimer = null;
    }, 3200);
  }

  setupNodes() {
    this.apiNodes.forEach((node) => {
      const nodeId = String(node.scopus_id);
      const nodeLevel = nodeId === String(this.author.scopus_id) ? 0 : 1;
      this.d3Nodes.push(
        new Node(
          nodeId,
          this.apiNodes.length,
          displayName(node.first_name, node.last_name),
          {
            enablePopover: false,
            title: 'Author',
            content:
              node.first_name && node.last_name
                ? `${node.first_name} ${node.last_name}`
                : node.last_name || '',
            link: 'profile/' + node.scopus_id,
            expandable: true,
            onExpand: () => this.expandGraph(nodeId),
            onSelect: () => this.selectNode(nodeId),
          },
          undefined,
          undefined,
          nodeLevel,
        ),
      );
    });
  }

  setupLinks(links: ApiLink[]) {
    links.forEach((link) => this.addRawLink(link));
  }

  /** Registra una relacion (sin duplicados en ningun sentido) y suma grado a ambos extremos. */
  private addRawLink(link: ApiLink): boolean {
    const sourceId = String(link.source);
    const targetId = String(link.target);
    const sourceIndex = this.getIndexByScopusId(sourceId);
    const targetIndex = this.getIndexByScopusId(targetId);
    if (sourceIndex === -1 || targetIndex === -1) return false;
    // Set de pares: con 13k relaciones un .some() por enlace era O(L^2)
    const key = pairKey({ source: sourceId, target: targetId });
    if (this.allLinkKeys.has(key)) return false;
    this.allLinkKeys.add(key);
    this.d3Nodes[sourceIndex].degree++;
    this.d3Nodes[targetIndex].degree++;
    this.allLinks.push({
      source: sourceId,
      target: targetId,
      collabStrength: link.collabStrength,
      sharedPubs: link.sharedPubs,
    });
    return true;
  }

  private get rootId(): string {
    return String(this.author.scopus_id);
  }

  private get rootNode(): Node | undefined {
    return this.d3Nodes.find((n) => String(n.id) === this.rootId);
  }

  setLinkMode(mode: LinkMode) {
    this.userPickedMode = true;
    this.linkMode = mode;
    this.refreshLinks();
    this.graphComponent?.refreshView();
  }

  /** Recalcula escala, radios, etiquetas, enlaces visibles y fuerzas segun el tamano de la red. */
  applyLayout() {
    this.scale = scaleFor(this.d3Nodes.length);
    const cfg = SCALE_CONFIG[this.scale];
    if (!this.userPickedMode) this.linkMode = cfg.defaultMode;

    const rootId = this.rootId;
    const rootWeights = new Map<string, number>();
    this.allLinks.forEach((l) => {
      if (l.source === rootId) rootWeights.set(l.target, tieWeight(l));
      else if (l.target === rootId) rootWeights.set(l.source, tieWeight(l));
    });
    // Orden de insercion estable e independiente del orden de dibujo de d3Nodes:
    // pickLabelled desempata por este orden, asi las etiquetas no saltan de nodo
    // al expandir (coautores directos primero, luego mas conectados, luego id).
    const ordered = [...this.d3Nodes].sort(
      (a, b) =>
        (a.level ?? 1) - (b.level ?? 1) ||
        b.degree - a.degree ||
        String(a.id).localeCompare(String(b.id)),
    );
    const weights = new Map<string, number>();
    ordered.forEach((node) => {
      const id = String(node.id);
      weights.set(id, id === rootId ? 0 : (rootWeights.get(id) ?? 1));
    });
    const maxWeight = Math.max(0, ...weights.values());
    const baseLabel = this.scale === 'small' ? 13 : 11;

    // Anillos llenos alrededor del central: posiciones calculadas, sin solapes, y
    // el nombre cabe dentro de cada circulo (ver ringLayout/fitLabel)
    const placements = ringLayout(
      this.d3Nodes
        .filter((n) => String(n.id) !== rootId)
        .map((n) => ({
          id: String(n.id),
          weight: weights.get(String(n.id)) ?? 1,
          level: n.level ?? 1,
          parentId: this.parentOf.get(String(n.id)) ?? null,
        })),
      this.allLinks,
      {
        nodeR: cfg.maxR,
        rootR: cfg.rootR,
        labelSize: baseLabel,
        maxPerRing: Number.MAX_SAFE_INTEGER,
        packed: true,
        ringGap: 8,
      },
    );

    this.d3Nodes.forEach((node) => {
      const id = String(node.id);
      const isRoot = id === rootId;
      node.radius = isRoot ? cfg.rootR : nodeRadius(weights.get(id) ?? 1, maxWeight, cfg);
      const fitted = fitLabel(node.label, node.radius, baseLabel + (isRoot ? 2 : 0));
      node.labelLines = fitted.lines;
      node.labelSize = fitted.size;
      node.showLabel = true;
      node.labelBelow = false;
      const place = placements.get(id);
      node.anchor = place ? { x: place.x, y: place.y } : undefined;
    });

    this.forces = {
      ...this.forces,
      charge: cfg.charge,
      linkDistance: cfg.linkDistance,
      // hueco extra para que las etiquetas bajo el circulo no se pisen
      collidePadding: this.scale === 'small' ? 18 : 6,
    };
    this.refreshLinks();
    this.graphComponent?.graph?.setForces?.(this.forces);
    // Vuelve a fijar fx/fy desde los anchors (initSimulation los aplica)
    this.graphComponent?.onResize?.();
    this.graphComponent?.refreshView();
    this.scheduleFit();
  }

  private fitTimer: ReturnType<typeof setTimeout> | null = null;

  /** Encaja el grafo cuando la simulacion ya se ha asentado (tras cargar o expandir). */
  private scheduleFit() {
    if (this.fitTimer) clearTimeout(this.fitTimer);
    this.fitTimer = setTimeout(() => {
      this.fitTimer = null;
      this.fitGraphToView(500);
    }, 900);
  }

  /**
   * Sincroniza d3Links (mismo array: la simulacion y <graph> guardan esa referencia).
   * Reutiliza las instancias de Link por par de autores para que *ngFor no recree
   * los componentes, y solo reinicia el forceLink si cambia el conjunto visible
   * (seleccionar un autor en modo 'All' solo cambia estilos).
   */
  private refreshLinks() {
    const cfg = SCALE_CONFIG[this.scale];
    const pinned = this.selectedNode ? String(this.selectedNode.author.scopus_id) : null;
    const visible = selectVisibleLinks(this.allLinks, this.rootId, this.linkMode, cfg.topK, pinned);
    const maxWeight = Math.max(1, ...visible.map(tieWeight));

    const levelOf = new Map(this.d3Nodes.map((n) => [String(n.id), n.level ?? 1]));
    const keys = visible.map(pairKey);
    const sameSet =
      keys.length === this.d3Links.length &&
      keys.every((k, i) => this.linkCache.get(k) === this.d3Links[i]);

    const next = visible.map((raw, i) => {
      let link = this.linkCache.get(keys[i]);
      if (!link) {
        link = new Link(raw.source, raw.target, raw.collabStrength * 5);
        this.linkCache.set(keys[i], link);
      }
      link.width = 0.75 + 1.25 * (tieWeight(raw) / maxWeight);
      // Solo los enlaces entre coautores directos se curvan hacia el central; los de
      // un autor expandido con su padre van rectos (estan uno junto al otro)
      const bothDirect = levelOf.get(raw.source) === 1 && levelOf.get(raw.target) === 1;
      link.curveVia = bothDirect ? this.rootNode : undefined;
      const touchesPinned = pinned !== null && (raw.source === pinned || raw.target === pinned);
      link.color = touchesPinned ? HIGHLIGHT_COLOR : LINK_COLOR;
      link.opacity = touchesPinned ? 0.9 : pinned ? 0.06 : LINK_OPACITY[this.scale];
      return link;
    });
    if (sameSet) return;

    this.d3Links.length = 0;
    this.d3Links.push(...next);
    this.graphComponent?.graph?.initLinks();
  }

  getIndexByScopusId(scopusId: string | number) {
    return this.d3Nodes.findIndex((node) => String(node.id) === String(scopusId));
  }

  selectNode(id: string | number, preserveShowAll = false) {
    if (this.selectingRegion) return;

    const idStr = String(id);
    const targetNode = this.d3Nodes.find((node) => String(node.id) === idStr);
    const targetApiNode = this.apiNodes.find((node) => String(node.scopus_id) === idStr);
    if (!targetNode || !targetApiNode) return;

    const collaborators: { id: string; name: string; strength: number }[] = [];
    // allLinks y no d3Links: el filtro de enlaces visibles no debe ocultar colaboradores
    this.allLinks.forEach((link) => {
      if (link.source !== idStr && link.target !== idStr) return;

      const collaboratorId = link.source === idStr ? link.target : link.source;
      const collaborator = this.d3Nodes.find((node) => String(node.id) === collaboratorId);
      if (collaborator) {
        collaborators.push({
          id: collaboratorId,
          name: collaborator.label,
          strength: Number(link.collabStrength.toFixed(2)),
        });
      }
    });

    collaborators.sort((a, b) => b.strength - a.strength);
    this.d3Nodes.forEach((node) => (node.isSelected = String(node.id) === idStr));
    this.selectedNode = {
      author: targetApiNode,
      degree: targetNode.degree,
      collaborators,
    };
    if (!preserveShowAll) this.showAllCollaborators = false;
    this.refreshLinks();
    this.graphComponent?.refreshView();
  }

  closePanel() {
    this.selectedNode = null;
    this.d3Nodes.forEach((node) => (node.isSelected = false));
    this.refreshLinks();
    this.graphComponent?.refreshView();
  }

  toggleShowAllCollaborators() {
    this.showAllCollaborators = !this.showAllCollaborators;
  }

  isNodeExpanded(scopusId: string | number) {
    return this.expandedNodeIds.has(String(scopusId));
  }

  onPanelExpandNetwork() {
    if (this.selectedNode) this.expandGraph(this.selectedNode.author.scopus_id);
  }

  expandGraph(scopusId: string | number) {
    const id = String(scopusId);
    if (this.expandedNodeIds.has(id) || this.expanding) return;

    this.expandedNodeIds.add(id);
    this.expanding = true;
    this.authorService.getCoauthorsById(scopusId).subscribe({
      next: (coauthors) => {
        const newApiNodes = [...(coauthors?.data?.nodes || [])];
        const newLinks = [...(coauthors?.data?.links || [])];
        const parentNode = this.d3Nodes.find((node) => String(node.id) === id);
        const newLevel = (parentNode?.level ?? 1) + 1;
        let addedNodes = 0;

        newApiNodes.forEach((apiNode) => {
          const nodeId = String(apiNode.scopus_id);
          if (this.getIndexByScopusId(nodeId) !== -1) return;

          addedNodes++;
          this.parentOf.set(nodeId, id);
          this.apiNodes.push(apiNode);
          this.d3Nodes.push(
            new Node(
              nodeId,
              this.apiNodes.length,
              displayName(apiNode.first_name, apiNode.last_name),
              {
                enablePopover: false,
                title: 'Author',
                content:
                  apiNode.first_name && apiNode.last_name
                    ? `${apiNode.first_name} ${apiNode.last_name}`
                    : apiNode.last_name || '',
                link: 'profile/' + apiNode.scopus_id,
                expandable: true,
                onExpand: () => this.expandGraph(nodeId),
                onSelect: () => this.selectNode(nodeId),
              },
              undefined,
              undefined,
              newLevel,
            ),
          );
        });

        this.d3Nodes.forEach((node) => (node.totalNodes = this.apiNodes.length));
        newLinks.forEach((link) => this.addRawLink(link));
        this.applyLayout();

        if (parentNode) {
          parentNode.isExpanded = true;
          parentNode.expandStatus = addedNodes > 0 ? 'success' : 'empty';
        }

        this.expanding = false;
        if (addedNodes > 0) {
          this.showNotification(
            `Network expanded. Discovered ${addedNodes} new coauthor${addedNodes === 1 ? '' : 's'}.`,
            'success',
          );
        } else {
          this.showNotification('No new coauthors were found for this author.', 'warning');
        }

        if (this.selectedNode) this.selectNode(this.selectedNode.author.scopus_id, true);
        if (this.graphComponent?.graph) {
          this.graphComponent.graph.initNodes();
          this.graphComponent.graph.initLinks();
          this.graphComponent.graph.simulation.alpha(0.3).restart();
          this.graphComponent.onResize();
        }
      },
      error: (error) => {
        this.expanding = false;
        this.expandedNodeIds.delete(id);
        console.error('Error expanding coauthor network', error);
        this.showNotification('Could not expand the network. Please try again later.', 'error');
      },
    });
  }

  downloadDataUrl(dataUrl: string, filename: string): void {
    const a = this.coreDoc.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    this.coreDoc.body.appendChild(a); //Firefox requires link to be in body
    a.click();
    this.coreDoc.body.removeChild(a);
  }

  onDownloadGraph(): void {
    // Encaja el grafo completo (fit-to-content) y captura el <svg> a alta resolucion,
    // para que la imagen salga centrada y con etiquetas legibles (mejora portada del
    // grafo de Relevant Authors).
    this.fitGraphToView(350);
    setTimeout(() => {
      const svgEl = this.downloadEl.nativeElement.querySelector('graph svg') as HTMLElement | null;
      const target = svgEl ?? this.downloadEl.nativeElement;
      htmlToImage.toPng(target, { pixelRatio: 3, backgroundColor: '#ffffff' }).then((dataUrl) => {
        this.downloadDataUrl(dataUrl, `coauthor-graph-${this.author.scopus_id}`);
      });
    }, 450);
  }

  private getSvgAndZoom() {
    if (!this.downloadEl) return null;
    const svgEl = this.downloadEl.nativeElement.querySelector('graph svg');
    if (!svgEl) return null;
    return { svg: d3.select(svgEl), zoom: (svgEl as any).__zoomBehavior, svgEl };
  }

  /** Mide el bounding box real del grafo y ajusta zoom+pan para que entre completo y centrado. */
  private fitGraphToView(durationMs: number): void {
    const data = this.getSvgAndZoom();
    if (!data || !data.zoom) return;
    // Con posiciones fijadas (anillos) la caja sale de los datos: el DOM puede no
    // haber alcanzado aun las posiciones finales cuando salta el encuadre automatico
    let ext = nodeExtent(this.d3Nodes);
    if (!ext) {
      const container = data.svgEl.querySelector('g.my-border') as SVGGraphicsElement | null;
      if (!container) return;
      const bbox = container.getBBox();
      if (!bbox.width || !bbox.height) return;
      ext = { minX: bbox.x, minY: bbox.y, maxX: bbox.x + bbox.width, maxY: bbox.y + bbox.height };
    }
    const vw = data.svgEl.clientWidth || 800;
    const vh = data.svgEl.clientHeight || 600;
    const panelWidth = this.selectedNode ? Math.min(vw * 0.45, 384) : 0;
    const { k, tx, ty } = fitTransform(ext, vw, vh, panelWidth);
    data.svg
      .transition()
      .duration(durationMs)
      .call(data.zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  }

  // --- Seleccion de zona: arrastrar un rectangulo sobre el grafo y exportar solo ese recorte ---
  toggleRegionSelect(): void {
    this.selectingRegion = !this.selectingRegion;
    this.regionStart = null;
    this.regionRect = null;
  }

  private regionCoords(e: MouseEvent): { x: number; y: number } {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  onRegionMouseDown(e: MouseEvent): void {
    const p = this.regionCoords(e);
    this.regionStart = p;
    this.regionRect = { x: p.x, y: p.y, w: 0, h: 0 };
  }

  onRegionMouseMove(e: MouseEvent): void {
    if (!this.regionStart) return;
    const p = this.regionCoords(e);
    this.regionRect = {
      x: Math.min(this.regionStart.x, p.x),
      y: Math.min(this.regionStart.y, p.y),
      w: Math.abs(p.x - this.regionStart.x),
      h: Math.abs(p.y - this.regionStart.y),
    };
  }

  onRegionMouseUp(): void {
    if (this.regionRect && this.regionRect.w > 5 && this.regionRect.h > 5) {
      this.exportRegion(this.regionRect);
      this.selectingRegion = false;
    }
    this.regionStart = null;
    this.regionRect = null;
  }

  /** Exporta solo el rectangulo seleccionado (en coords del viewport del grafo) en alta resolucion. */
  private exportRegion(rect: { x: number; y: number; w: number; h: number }): void {
    const svgEl = this.downloadEl.nativeElement.querySelector('graph svg') as HTMLElement | null;
    if (!svgEl) return;
    const PR = 3; // pixelRatio: alta resolucion para que las etiquetas se lean
    htmlToImage.toPng(svgEl, { pixelRatio: PR, backgroundColor: '#ffffff' }).then((dataUrl) => {
      const img = new Image();
      img.onload = () => {
        const canvas = this.coreDoc.createElement('canvas');
        canvas.width = Math.max(1, Math.round(rect.w * PR));
        canvas.height = Math.max(1, Math.round(rect.h * PR));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(
          img,
          rect.x * PR,
          rect.y * PR,
          rect.w * PR,
          rect.h * PR,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        this.downloadDataUrl(canvas.toDataURL('image/png'), `grafo-zona-${this.author.scopus_id}`);
      };
      img.src = dataUrl;
    });
  }

  // --- Controles de zoom ---
  zoomIn(): void {
    const data = this.getSvgAndZoom();
    if (data && data.zoom) {
      data.svg.transition().duration(300).call(data.zoom.scaleBy, 1.3);
    }
  }

  zoomOut(): void {
    const data = this.getSvgAndZoom();
    if (data && data.zoom) {
      data.svg.transition().duration(300).call(data.zoom.scaleBy, 0.7);
    }
  }

  resetZoom(): void {
    this.fitGraphToView(750);
  }
}

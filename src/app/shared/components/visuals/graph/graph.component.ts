import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { D3Service, ForceDirectedGraph, Link, Node } from '../../../d3';

@Component({
  selector: 'graph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg #svg [attr.width]="options.width" [attr.height]="options.height">
      <g [zoomableOf]="svg" class="my-border">
        <g [linkVisual]="link" *ngFor="let link of links"></g>
        <g
          [nodeVisual]="node"
          *ngFor="let node of nodes"
          [draggableNode]="node"
          [draggableInGraph]="graph"
        ></g>
      </g>
    </svg>
  `,
  styleUrls: ['./graph.component.css'],
})
export class GraphComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() nodes!: Node[];
  @Input() links!: Link[];
  @Input() forces: any;
  // Si es true, la simulacion usa el tamano real del contenedor (y lo sigue al
  // redimensionar) en vez de 70% del ancho de ventana x 600 de alto.
  @Input() fitContainer = false;
  private resizeObserver?: ResizeObserver;
  graph!: ForceDirectedGraph;
  private _options: { width: number; height: number } = { width: 400, height: 400 };

  @HostListener('window:resize')
  onResize() {
    this.graph.initSimulation(this.options);
  }

  constructor(
    private d3Service: D3Service,
    private ref: ChangeDetectorRef,
    private host: ElementRef<HTMLElement>,
  ) {}

  refreshView(): void {
    this.ref.markForCheck();
  }

  ngOnInit() {
    /** Receiving an initialized simulated graph from our custom d3 service */
    this.graph = this.d3Service.getForceDirectedGraph(
      this.nodes,
      this.links,
      this.options,
      this.forces,
    );

    /** Binding change detection check on each tick
     * This along with an onPush change detection strategy should enforce checking only when relevant!
     * This improves scripting computation duration in a couple of tests I've made, consistently.
     * Also, it makes sense to avoid unnecessary checks when we are dealing only with simulations data binding.
     */
    this.graph.ticker.subscribe(() => {
      this.ref.markForCheck();
    });
  }

  ngAfterViewInit() {
    this.graph.initSimulation(this.options);
    if (this.fitContainer && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.host.nativeElement);
    }
  }

  ngOnDestroy() {
    this.resizeObserver?.disconnect();
  }

  get options() {
    if (this.fitContainer) {
      const el = this.host.nativeElement;
      if (el.clientWidth && el.clientHeight) {
        return (this._options = { width: el.clientWidth, height: el.clientHeight });
      }
    }
    let width: number;

    if (window.innerWidth > 768) {
      width = window.innerWidth * 0.7;
    } else {
      width = window.innerWidth * 0.8;
    }

    return (this._options = {
      width: width,
      height: 600,
    });
  }
}

import { Component, Input } from '@angular/core';
import { Link } from '../../../d3';
import { NgbPopover } from '@ng-bootstrap/ng-bootstrap';

@Component({
  selector: '[linkVisual]',
  template: `
    <ng-template #popTitle>Relation</ng-template>

    <ng-template #popContent>
      <b>Collaboration strength:</b> {{ link.strokeWidth / 5 }}
    </ng-template>

    <svg:path
      *ngIf="path; else straight"
      class="line"
      fill="none"
      [attr.d]="path"
      [style.stroke-width]="width"
      [style.stroke]="stroke"
      [style.stroke-opacity]="opacity"
    ></svg:path>
    <ng-template #straight>
      <svg:line
        class="line"
        [style.stroke-width]="width"
        [style.stroke]="stroke"
        [style.stroke-opacity]="opacity"
        [attr.x1]="link.source.x"
        [attr.y1]="link.source.y"
        [attr.x2]="link.target.x"
        [attr.y2]="link.target.y"
        [ngbPopover]="popContent"
        [popoverTitle]="popTitle"
        triggers="manual"
        #p1="ngbPopover"
        (click)="togglePopover(p1)"
        container="body"
      ></svg:line>
    </ng-template>
  `,
  styleUrls: ['./link-visual.component.css'],
})
export class LinkVisualComponent {
  @Input('linkVisual') link!: Link;

  get stroke(): string {
    return this.link.color ?? 'rgb(0, 0, 0)';
  }

  get opacity(): number {
    return this.link.opacity ?? 1;
  }

  get width(): number {
    return this.link.width ?? this.link.strokeWidth;
  }

  /** Curva cuadratica cuyo control es el punto medio acercado a curveVia (35%). */
  get path(): string | null {
    const via = this.link.curveVia;
    if (!via) return null;
    const s = this.link.source;
    const t = this.link.target;
    const mx = ((s.x ?? 0) + (t.x ?? 0)) / 2;
    const my = ((s.y ?? 0) + (t.y ?? 0)) / 2;
    const cx = (via.x ?? 0) + (mx - (via.x ?? 0)) * 0.35;
    const cy = (via.y ?? 0) + (my - (via.y ?? 0)) * 0.35;
    return `M${s.x},${s.y} Q${cx},${cy} ${t.x},${t.y}`;
  }

  togglePopover(popover: NgbPopover) {
    if (popover.isOpen()) {
      popover.close();
    } else {
      popover.open();
    }
  }
}

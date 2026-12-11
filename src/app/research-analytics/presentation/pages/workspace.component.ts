import { Component, ElementRef, ViewChild, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';

@Component({
  selector: 'app-research-workspace',
  templateUrl: './workspace.component.html',
  styleUrls: ['./workspace.component.css'],
  encapsulation: ViewEncapsulation.None,
})
export class WorkspaceComponent {
  @ViewChild('content') content?: ElementRef<HTMLElement>;
  private visits = 0;
  entered(): void {
    if (this.visits++ > 0) requestAnimationFrame(() => this.content?.nativeElement.focus());
  }
  readonly nav = [
    { path: '', title: 'Resumen', icon: 'chart-column', sections: [''] },
    { path: 'study', title: 'Temas y tendencias', icon: 'chart-line', sections: ['study'] },
    { path: 'map', title: 'Mapa temático', icon: 'diagram-project', sections: ['map'] },
    { path: 'documents', title: 'Documentos', icon: 'file-lines', sections: ['documents'] },
    {
      path: 'lineage',
      title: 'Datos del estudio',
      icon: 'layer-group',
      sections: ['lineage', 'preparation', 'models'],
    },
  ];
  readonly current = this.router.events.pipe(
    filter((e) => e instanceof NavigationEnd),
    startWith(null),
    map(() => this.route.firstChild?.snapshot.routeConfig?.path || ''),
  );
  constructor(
    public route: ActivatedRoute,
    private router: Router,
  ) {}
}

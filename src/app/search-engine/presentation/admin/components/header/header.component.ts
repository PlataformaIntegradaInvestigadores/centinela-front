import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

export interface Crumb {
  label: string;
  link: string;
}

const SECTIONS: Record<string, string> = {
  'main-content': 'Estado del sistema',
  logger: 'Registro de eventos',
  reviews: 'Revisión humana',
  fairness: 'Equidad',
  analytics: 'Analítica',
  'update-centinela': 'Actualización',
  moderation: 'Moderación',
};

/** Where the admin is, from the URL: panel, section and, inside a review, the file. */
export function crumbsFor(url: string): Crumb[] {
  const path = url.split(/[?#]/)[0];
  const parts = path.split('/').filter(Boolean);
  const crumbs: Crumb[] = [{ label: 'Panel', link: '/admin/dashboard' }];
  const section = parts[2];
  if (section && SECTIONS[section]) {
    crumbs.push({ label: SECTIONS[section], link: `/admin/dashboard/${section}` });
    if (section === 'reviews' && parts[3]) {
      crumbs.push({ label: 'Expediente', link: path });
    }
  }
  return crumbs;
}

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css'],
})
export class HeaderDashboardComponent implements OnInit, OnDestroy {
  @Input() menuOpen = false;
  @Output() menuToggle = new EventEmitter<void>();

  crumbs: Crumb[] = [];
  private changes?: Subscription;

  constructor(private router: Router) {}

  ngOnInit(): void {
    this.crumbs = crumbsFor(this.router.url);
    this.changes = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => (this.crumbs = crumbsFor(e.urlAfterRedirects)));
  }

  ngOnDestroy(): void {
    this.changes?.unsubscribe();
  }
}

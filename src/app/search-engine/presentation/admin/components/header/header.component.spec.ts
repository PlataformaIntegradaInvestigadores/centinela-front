import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HeaderDashboardComponent, crumbsFor } from './header.component';
import { Router } from '@angular/router';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';

describe('HeaderDashboardComponent', () => {
  let component: HeaderDashboardComponent;
  let fixture: ComponentFixture<HeaderDashboardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [HeaderDashboardComponent],
      imports: [HttpClientTestingModule, FormsModule, ReactiveFormsModule, RouterTestingModule],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(HeaderDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('follows navigation and releases the router on destroy', async () => {
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: '**', children: [] }]);
    await router.navigateByUrl('/admin/dashboard/fairness');
    expect(component.crumbs.map((c) => c.label)).toEqual(['Panel', 'Equidad']);
    component.ngOnDestroy();
  });
});

describe('crumbsFor', () => {
  it('names the panel, the section and a review file', () => {
    expect(crumbsFor('/admin/dashboard/reviews/qa-1?x=1')).toEqual([
      { label: 'Panel', link: '/admin/dashboard' },
      { label: 'Revisión humana', link: '/admin/dashboard/reviews' },
      { label: 'Expediente', link: '/admin/dashboard/reviews/qa-1' },
    ]);
  });

  it('stops at the panel for unknown sections', () => {
    expect(crumbsFor('/admin/dashboard/other').map((c) => c.label)).toEqual(['Panel']);
    expect(crumbsFor('/admin/dashboard/logger').map((c) => c.label)).toEqual([
      'Panel',
      'Registro de eventos',
    ]);
  });
});

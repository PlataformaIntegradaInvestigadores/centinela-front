import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { SidebarDashboardComponent } from './sidebar.component';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';

describe('SidebarDashboardComponent', () => {
  let component: SidebarDashboardComponent;
  let fixture: ComponentFixture<SidebarDashboardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [SidebarDashboardComponent],
      imports: [HttpClientTestingModule, FormsModule, ReactiveFormsModule, RouterTestingModule],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(SidebarDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows how many review files are pending, or nothing when the list fails', () => {
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne((r) => r.url === '/api/governance/review-cases/')
      .flush({ items: [{}, {}, {}], next_cursor: null });
    expect(component.pending).toBe(3);
    component.ngOnInit();
    http
      .expectOne((r) => r.url === '/api/governance/review-cases/')
      .flush({ detail: 'Not Found' }, { status: 404, statusText: 'NF' });
    expect(component.pending).toBeNull();
  });

  it('shows the moderation queue as an admin section', () => {
    const link = fixture.nativeElement.querySelector('a[href="/moderation"]');
    expect(link).withContext('moderation link').not.toBeNull();
    expect(link.textContent).toContain('Moderación');
  });

  it('logout clears the admin session and goes back to the admin login', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    sessionStorage.setItem('adminToken', 'adm-1');
    localStorage.setItem('authState', 'authenticated');

    component.logout();

    expect(sessionStorage.getItem('adminToken')).toBeNull();
    expect(localStorage.getItem('authState')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/admin']);
  });
});

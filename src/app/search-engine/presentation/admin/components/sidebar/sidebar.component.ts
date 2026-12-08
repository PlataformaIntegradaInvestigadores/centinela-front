import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { Router } from '@angular/router';
import { AdminSessionService } from 'src/app/search-engine/domain/services/admin-session.service';
import { ReviewService } from 'src/app/search-engine/domain/services/review.service';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css'],
})
export class SidebarDashboardComponent implements OnInit {
  @Input() open = false;
  @Output() navigated = new EventEmitter<void>();

  /** Pending review files; `null` while unknown or when the list is unavailable. */
  pending: number | null = null;

  constructor(
    private router: Router,
    private adminSession: AdminSessionService,
    private reviews: ReviewService,
  ) {}

  ngOnInit(): void {
    this.reviews.listCases({ status: 'pending', limit: 100 }).subscribe({
      next: (page) => (this.pending = page.items.length),
      error: () => (this.pending = null),
    });
  }

  logout() {
    this.adminSession.clear();
    this.router.navigate(['/admin']);
  }
}

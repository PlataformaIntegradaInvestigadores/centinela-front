import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, startWith, switchMap, of, catchError } from 'rxjs';
import { AdminSessionService } from 'src/app/search-engine/domain/services/admin-session.service';
import { ReviewService } from 'src/app/search-engine/domain/services/review.service';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css'],
})
export class SidebarDashboardComponent implements OnInit, OnDestroy {
  @Input() open = false;
  @Output() navigated = new EventEmitter<void>();

  /** Pending review files; `null` while unknown or when the list is unavailable. */
  pending: number | null = null;
  /** The list has more pages than the one counted. */
  more = false;
  private counts?: Subscription;

  constructor(
    private router: Router,
    private adminSession: AdminSessionService,
    private reviews: ReviewService,
  ) {}

  ngOnInit(): void {
    this.counts?.unsubscribe();
    this.counts = this.reviews.resolved$
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.reviews
            .listCases({ status: 'pending', limit: 100 })
            .pipe(catchError(() => of(null))),
        ),
      )
      .subscribe((page) => {
        this.pending = page?.items.length ?? null;
        this.more = !!page?.next_cursor;
      });
  }

  ngOnDestroy(): void {
    this.counts?.unsubscribe();
  }

  logout() {
    this.adminSession.clear();
    this.router.navigate(['/admin']);
  }
}

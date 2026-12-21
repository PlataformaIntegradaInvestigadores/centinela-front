import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, catchError, forkJoin, map, of } from 'rxjs';
import { ArticleService } from 'src/app/search-engine/domain/services/article.service';

export interface SourceText {
  articleId: string;
  title: string | null;
  abstract: string | null;
  /** The corpus has no record with this identifier. */
  missing: boolean;
  /** The lookup failed for another reason, so nothing is known about the source. */
  failed?: boolean;
}

/**
 * Shows the corpus text behind each source ID of a retained Q&A answer (rubric §9).
 * The service keeps only the IDs, so the text comes from the search corpus, not from
 * the context the generator received.
 */
@Component({
  selector: 'app-review-sources',
  templateUrl: './review-sources.component.html',
})
export class ReviewSourcesComponent implements OnChanges, OnDestroy {
  @Input() articleIds: string[] = [];

  sources: SourceText[] = [];
  loading = false;
  private request?: Subscription;

  constructor(private articles: ArticleService) {}

  ngOnChanges(): void {
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.sources = [];
    if (this.articleIds.length === 0) {
      this.loading = false;
      return;
    }
    this.loading = true;
    this.request = forkJoin(
      this.articleIds.map((articleId) =>
        this.articles.getArticleById(articleId).pipe(
          map((article): SourceText => ({
            articleId,
            title: article.title || null,
            abstract: article.abstract || null,
            missing: false,
          })),
          catchError((error: HttpErrorResponse) => {
            const missing = error.status === 404;
            return of({ articleId, title: null, abstract: null, missing, failed: !missing });
          }),
        ),
      ),
    ).subscribe((sources) => {
      this.sources = sources;
      this.loading = false;
    });
  }

  get anyFailed(): boolean {
    return this.sources.some((source) => source.failed);
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }
}

import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ArticleDetail,
  ArticlePage,
  CorpusQuery,
  CorpusSummary,
  DescriptorPage,
} from '../entities/corpus';

@Injectable({ providedIn: 'root' })
export class CorpusService {
  private readonly base = environment.apiAnalytics;

  constructor(private readonly http: HttpClient) {}

  summary(release?: string): Observable<CorpusSummary> {
    return this.http.get<CorpusSummary>(`${this.base}/corpus/summary`, {
      params: this.releaseParams(release),
    });
  }

  articles(query: CorpusQuery, release?: string): Observable<ArticlePage> {
    let params = this.releaseParams(release).set('limit', query.limit).set('offset', query.offset);
    for (const key of ['year', 'has_abstract', 'author', 'descriptor'] as const) {
      const value = query[key];
      if (value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return this.http.get<ArticlePage>(`${this.base}/corpus/articles`, { params });
  }

  article(identifier: string, release?: string): Observable<ArticleDetail> {
    return this.http.get<ArticleDetail>(
      `${this.base}/corpus/articles/${encodeURIComponent(identifier)}`,
      { params: this.releaseParams(release) },
    );
  }

  suggestions(kind: 'author' | 'descriptor', q: string, release?: string) {
    return this.http.get<{ label: string; value: string }[]>(`${this.base}/corpus/filter-options`, {
      params: this.releaseParams(release).set('kind', kind).set('q', q),
    });
  }

  descriptors(release?: string): Observable<DescriptorPage> {
    return this.http.get<DescriptorPage>(`${this.base}/corpus/descriptors`, {
      params: this.releaseParams(release).set('limit', 10).set('offset', 0),
    });
  }

  private releaseParams(release?: string): HttpParams {
    const params = new HttpParams();
    return release ? params.set('release_id', release) : params;
  }
}

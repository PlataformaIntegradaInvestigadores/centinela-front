import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from 'src/environments/environment';

export interface TopicNode {
  topic_id: string;
  terms: string[];
  search_terms?: string[];
  label?: string;
  scope?: string;
  count: number;
  share: number;
}
export interface TopicMap {
  available_years?: number[];
  start_year?: number | null;
  end_year?: number | null;
  release_id: string;
  model_id: string;
  denominator: number;
  unassigned: number;
  nodes: TopicNode[];
  edges: { source: string; target: string; weight: number }[];
  coverage: string;
  space: string;
}
export type DocumentSort = 'affinity' | 'year_desc' | 'year_asc';
export interface TopicDocuments {
  term?: string | null;
  total: number;
  order?:
    | 'descending_assignment_share_then_article_id'
    | 'year_then_article_id'
    | 'descending_year_then_article_id';
  items: {
    article_id: string;
    title: string;
    year: number;
    assignment_share?: number;
    abstract_excerpt?: string;
  }[];
}
export interface TopicTerm {
  term: string;
  article_count: number;
  denominator: number;
  share: number;
  nmf_weight?: number;
}
export interface TopicTerms {
  release_id: string;
  model_id: string;
  topic_id: string | null;
  denominator: number;
  items: TopicTerm[];
}
@Injectable({ providedIn: 'root' })
export class TopicMapService {
  constructor(private readonly http: HttpClient) {}
  map(start: string, end: string, threshold: number, release?: string) {
    let params = this.filters(start, end).set('threshold', threshold);
    if (release) params = params.set('release_id', release);
    return this.http.get<TopicMap>(`${environment.apiAnalytics}/topic-map`, {
      params,
    });
  }
  terms(map: TopicMap, topic: string, start: string, end: string) {
    return this.http.get<TopicTerms>(`${environment.apiAnalytics}/topic-map/terms`, {
      params: this.topicFilters(map, topic, start, end),
    });
  }
  documents(
    map: TopicMap,
    topic: string,
    start: string,
    end: string,
    offset: number,
    term = '',
    all = false,
    sort?: DocumentSort,
  ) {
    let params = this.topicFilters(map, topic, start, end)
      .set('offset', offset)
      .set('limit', all || !topic ? 20 : 5)
      .set('representative', !!topic && !all);
    if (sort) params = params.set('sort', sort);
    if (term) params = params.set('term', term);
    return this.http.get<TopicDocuments>(`${environment.apiAnalytics}/topic-map/documents`, {
      params,
    });
  }
  private topicFilters(map: TopicMap, topic: string, start: string, end: string) {
    const params = this.filters(start, end).set('release_id', map.release_id);
    return topic ? params.set('topic_id', topic) : params;
  }
  private filters(start: string, end: string) {
    let p = new HttpParams();
    if (start) p = p.set('start_year', start);
    if (end) p = p.set('end_year', end);
    return p;
  }
}

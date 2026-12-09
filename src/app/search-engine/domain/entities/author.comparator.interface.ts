export interface AuthorComparator {
  authors_no_updated: number;
  total_authors: number;
}
export interface ArticleComparator {
  total_centinela: number;
  /** null when Scopus could not be queried (no API key, request error). */
  total_scopus: number | null;
  /** Why total_scopus is null, e.g. "missing_api_key"; null when it is set. */
  scopus_unavailable?: string | null;
}

export interface ModelCorpusObserver {
  model: boolean;
  corpus: boolean;
}

export interface Status {
  success: boolean;
  message: string;
}

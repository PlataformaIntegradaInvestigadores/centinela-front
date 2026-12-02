import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { LayerRelease } from '../entities/lineage';

@Injectable({ providedIn: 'root' })
export class LineageService {
  constructor(private readonly http: HttpClient) {}
  history() {
    return this.http.get<{ items: { release_id: string; published_at: string }[] }>(
      `${environment.apiAnalytics}/lineage/releases`,
    );
  }
  release(id: string) {
    return this.http.get<LayerRelease>(
      `${environment.apiAnalytics}/lineage/releases/${encodeURIComponent(id)}`,
    );
  }
  current(): Observable<LayerRelease> {
    return this.http.get<LayerRelease>(`${environment.apiAnalytics}/lineage/current`);
  }
}

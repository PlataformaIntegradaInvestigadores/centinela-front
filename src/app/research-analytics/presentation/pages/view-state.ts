import { ActivatedRoute, ParamMap, Params, Router } from '@angular/router';
import { Subscription } from 'rxjs';

// The router owns the history entry. Ignore our own echo and restore an external
// entry on Back/Forward, including when Angular reuses the page component.
export class ViewState {
  private own: string | null = null;
  private subscription?: Subscription;
  constructor(
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  listen(restore: (params: ParamMap) => void): void {
    const read = (p: ParamMap) => {
      const key = this.signature(p.keys.map((k) => [k, p.get(k) || '']));
      const local = this.own === key;
      this.own = null;
      if (!local) restore(p);
    };
    if (this.route.queryParamMap) this.subscription = this.route.queryParamMap.subscribe(read);
    else read(this.route.snapshot.queryParamMap);
  }

  write(values: Params, replace = false): void {
    const params: Params = {};
    for (const [key, value] of Object.entries(values)) {
      if (value !== null && value !== undefined && value !== '') params[key] = String(value);
    }
    const next = this.signature(Object.entries(params));
    const current = this.route.snapshot.queryParamMap;
    if (next === this.signature(current.keys.map((k) => [k, current.get(k) || '']))) return;
    this.own = next;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      replaceUrl: replace,
    });
  }
  destroy(): void {
    this.subscription?.unsubscribe();
  }
  private signature(entries: string[][]): string {
    return JSON.stringify(entries.sort(([a], [b]) => a.localeCompare(b)));
  }
}

export function termLabel(term: string): string {
  return term.replace(/_/g, ' ');
}

export function topicLabel(
  topic: { terms: string[]; topic_id: string; label?: string },
  size = 3,
): string {
  return topic.label || topic.terms.slice(0, size).map(termLabel).join(' · ') || topic.topic_id;
}

export function integerParam(raw: string | null, min: number, max: number): number | null {
  if (!raw || !/^[0-9]+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

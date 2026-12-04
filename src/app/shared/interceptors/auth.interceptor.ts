import { Injectable } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, throwError, BehaviorSubject } from 'rxjs';
import { catchError, switchMap, filter, take } from 'rxjs/operators';
import { AuthService } from 'src/app/auth/domain/services/auth.service';
import { AuthResponse } from 'src/app/auth/domain/entities/interfaces';
import { Router } from '@angular/router';
import { AdminSessionService } from 'src/app/search-engine/domain/services/admin-session.service';

// Rutas que exigen la sesión de admin (token firmado por search-service).
// La cola de moderación vive en social-service, pero la autoriza el mismo
// X-Admin-Token. Los reportes de usuarios (/posts|comments/.../report/) no entran.
const ADMIN_ROUTES =
  /\/api\/search\/v1\/(admin\/|generate-corpus\/|generate-model\/|scopus-integration\/|information\/update\/|dashboard\/populate)|\/api\/social\/v1\/moderation\//;
// governance-service supervision API (ADR 0005). Requester routes (`governed/`) use their own
// review token and the health check is public.
const GOVERNANCE_ADMIN_ROUTES = /\/api\/governance\/(?!governed\/|health)/;
const GOVERNED_REQUESTER_ROUTES = /\/api\/governance\/governed\//;

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private isRefreshing = false;
  private refreshTokenSubject: BehaviorSubject<string | null> = new BehaviorSubject<string | null>(
    null,
  );

  constructor(
    private authService: AuthService,
    private router: Router,
    private adminSession: AdminSessionService,
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // Agregar token de autorización si existe. Las rutas del solicitante de la gobernanza
    // llevan su propia credencial (review_token del Q&A retenido) y no se reemplaza.
    const token = localStorage.getItem('accessToken');
    if (
      token &&
      !(GOVERNED_REQUESTER_ROUTES.test(request.url) && request.headers.has('Authorization'))
    ) {
      request = this.addTokenHeader(request, token);
    }

    const isGovernanceAdminRoute = GOVERNANCE_ADMIN_ROUTES.test(request.url);
    const isAdminRoute = isGovernanceAdminRoute || ADMIN_ROUTES.test(request.url);
    if (isAdminRoute) {
      const adminToken = this.adminSession.token();
      if (adminToken) {
        request = request.clone({ headers: request.headers.set('X-Admin-Token', adminToken) });
      }
    }

    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        if (
          isAdminRoute &&
          (error.status === 403 || (isGovernanceAdminRoute && error.status === 401))
        ) {
          // Token de admin vencido o inexistente: volver al login del panel.
          this.adminSession.clear();
          this.router.navigate(['/admin']);
          return throwError(() => error);
        }

        if (error.status === 401 && this.shouldAttemptRefresh(request, error)) {
          return this.handle401Error(request, next);
        }

        return throwError(() => error);
      }),
    );
  }

  private addTokenHeader(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
    return request.clone({
      headers: request.headers.set('Authorization', `Bearer ${token}`),
    });
  }

  private isTokenExpiredError(error: HttpErrorResponse): boolean {
    const detail = typeof error.error?.detail === 'string' ? error.error.detail : '';
    const message = typeof error.error?.message === 'string' ? error.error.message : '';
    const code = error.error?.code || error.error?.detail?.code;
    return (
      code === 'token_not_valid' ||
      detail === 'Token is invalid or expired' ||
      message.includes('token') ||
      detail.includes('expired')
    );
  }

  private shouldAttemptRefresh(request: HttpRequest<unknown>, error: HttpErrorResponse): boolean {
    if (this.isAuthEndpoint(request.url) || error.status !== 401) {
      return false;
    }

    if (this.isTokenExpiredError(error)) {
      return true;
    }

    // Social consensus endpoints may return 401 for their own auth model.
    // Do not clear the identity session when a non-identity endpoint rejects a request.
    return this.isIdentityProtectedEndpoint(request.url);
  }

  private isIdentityProtectedEndpoint(url: string): boolean {
    return (
      url.includes('/api/identity/users') ||
      url.includes('/api/identity/groups') ||
      url.includes('/api/identity/test/user/groups') ||
      url.includes('/api/identity/test/users/groups') ||
      url.includes('/api/identity/profile-information')
    );
  }

  private isAuthEndpoint(url: string): boolean {
    return (
      url.includes('/token/') ||
      url.includes('/token/refresh/') ||
      url.includes('/auth/mfa/') ||
      url.includes('/register/') ||
      url.includes('/logout/')
    );
  }

  private handle401Error(
    request: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    if (!this.isRefreshing) {
      this.isRefreshing = true;
      this.refreshTokenSubject.next(null);

      return this.authService.refreshToken().pipe(
        switchMap((tokenResponse: AuthResponse) => {
          this.isRefreshing = false;
          this.refreshTokenSubject.next(tokenResponse.access);

          return next.handle(this.addTokenHeader(request, tokenResponse.access));
        }),
        catchError((error) => {
          this.isRefreshing = false;
          this.authService.clearLocalSession();
          this.router.navigate(['/login']);
          return throwError(() => error);
        }),
      );
    }

    return this.refreshTokenSubject.pipe(
      filter((token): token is string => token !== null),
      take(1),
      switchMap((token) => next.handle(this.addTokenHeader(request, token))),
    );
  }
}

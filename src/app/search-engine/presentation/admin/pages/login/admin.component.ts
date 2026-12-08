import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthenticationService } from 'src/app/search-engine/domain/services/authentication.service';
import { AdminSessionService } from 'src/app/search-engine/domain/services/admin-session.service';

const FALLBACK_ERROR =
  'No se pudo iniciar sesión. Revise el usuario y la clave e intente de nuevo.';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css'],
})
export class AdminComponent {
  username: string = '';
  password: string = '';
  message: string = '';
  submitting = false;
  showPassword = false;

  constructor(
    private AuthenticationService: AuthenticationService,
    private adminSession: AdminSessionService,
    private router: Router,
  ) {}

  login() {
    if (this.submitting) return;
    this.submitting = true;
    this.message = '';
    this.AuthenticationService.login(this.username, this.password).subscribe({
      next: (success) => {
        this.submitting = false;
        if (success) {
          if (success.token) {
            this.adminSession.start(success.token, success.expires_in);
          } else {
            // Backend anterior al token de admin: solo marca la sesion del panel.
            localStorage.setItem('authState', 'authenticated');
          }
          this.router.navigate(['/admin/dashboard']);
        }
      },
      error: (error) => {
        this.submitting = false;
        this.message = error?.error?.message || FALLBACK_ERROR;
      },
    });
  }
}

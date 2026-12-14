import { activeTask, operatorKey } from 'app/features/operator/active-task';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { SuperAdminAuthService } from 'app/features/super-admin/auth/super-admin-auth.service';
import { FocusInvalidFieldDirective } from 'shared/directives';

import { ThemeService } from 'core/services/theme.service';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { YardSceneComponent } from './yard-scene/yard-scene.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, FocusInvalidFieldDirective, YardSceneComponent, TranslatePipe],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  public readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);
  private readonly i18n = inject(LocalizationService);
  private readonly superAdmin = inject(SuperAdminAuthService);

  public readonly error = signal<string>('');
  public readonly showPassword = signal<boolean>(false);

  public readonly form = new FormGroup({
    userName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(4)],
    }),
    rememberMe: new FormControl(true, { nonNullable: true }),
  });

  public readonly isAuthenticating = signal<boolean>(false);
  public readonly splashStep = signal<string>('AUTH.SPLASH_AUTH');

  // Forgot password modal state
  public readonly showForgotPassword = signal<boolean>(false);
  public readonly forgotEmailOrUser = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(3)],
  });
  public readonly forgotStatus = signal<'idle' | 'loading' | 'success' | 'error'>('idle');
  public readonly forgotMessage = signal<string>('');

  constructor() {
    this.form.valueChanges.subscribe(() => {
      if (this.error()) {
        this.error.set('');
      }
    });
  }

  public openForgotPassword(): void {
    this.showForgotPassword.set(true);
    this.forgotStatus.set('idle');
    this.forgotMessage.set('');
    this.forgotEmailOrUser.reset();
  }

  public closeForgotPassword(): void {
    this.showForgotPassword.set(false);
  }

  public submitForgotPassword(): void {
    if (this.forgotEmailOrUser.invalid) {
      this.forgotEmailOrUser.markAsTouched();
      return;
    }
    const val = this.forgotEmailOrUser.value.trim();
    this.forgotStatus.set('loading');
    this.forgotMessage.set('');

    this.auth.forgotPassword(val).subscribe({
      next: () => {
        this.forgotStatus.set('success');
        this.forgotMessage.set(this.i18n.translate('AUTH.FORGOT_SUCCESS'));
      },
      error: (err) => {
        // Even on some backends, 204 or user not found is handled
        if (err?.status === 200 || err?.status === 204) {
          this.forgotStatus.set('success');
          this.forgotMessage.set(this.i18n.translate('AUTH.FORGOT_SUCCESS'));
        } else {
          this.forgotStatus.set('error');
          this.forgotMessage.set(
            err?.error?.message ||
              err?.error?.detail ||
              this.i18n.translate('AUTH.FORGOT_ERROR'),
          );
        }
      },
    });
  }

  public togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  public async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.error.set('');
    const { userName, password } = this.form.getRawValue();

    // Super Admin demo account: opens the Super Admin view without calling the CFS backend.
    if (await this.superAdmin.login(userName, password)) {
      void this.router.navigate(['/super-admin/dashboard']);
      return;
    }

    this.auth.login(userName, password).subscribe({
      next: () => {
        // By default, activate light mode on login
        this.theme.setDarkMode(false);
        this.isAuthenticating.set(true);
        this.splashStep.set('AUTH.SPLASH_AUTH');

        setTimeout(() => {
          this.splashStep.set('AUTH.SPLASH_CONNECT');
        }, 700);

        setTimeout(() => {
          this.splashStep.set('AUTH.SPLASH_SYNC');
        }, 1400);

        setTimeout(() => {
          this.splashStep.set('AUTH.SPLASH_WELCOME');
        }, 2100);

        setTimeout(() => {
          // An operator who logged out in the middle of a task goes straight back to it.
          const resume = activeTask(operatorKey(this.auth));
          if (resume && this.auth.hasModuleAccess('stacker-operator')) {
            void this.router.navigate(['/stacker-operator/task', resume]);
            return;
          }
          const target = this.auth.getDefaultModuleRoute();
          void this.router.navigate([target.startsWith('/') ? target : `/${target}`]);
        }, 2600);
      },
      error: (err) => {
        let message = this.i18n.translate('AUTH.ERR_INVALID');
        if (err?.status === 0 || err?.status === 504) {
          message = this.i18n.translate('AUTH.ERR_UNREACHABLE');
        } else if (err?.status === 429) {
          message = this.i18n.translate('AUTH.ERR_RATE_LIMIT');
        } else if (err?.status === 503) {
          message = this.i18n.translate('AUTH.ERR_UNAVAILABLE');
        } else if (err?.status === 423) {
          message = err?.error?.detail || this.i18n.translate('AUTH.ERR_LOCKED');
        } else if (err?.status === 401 || err?.status === 403) {
          message = this.i18n.translate('AUTH.ERR_INVALID');
        } else if (typeof err?.error === 'string' && err.error.trim().length > 0 && !err.error.includes('<html') && !err.error.includes('{')) {
          message = err.error.trim();
        } else if (err?.error?.detail && typeof err.error.detail === 'string') {
          message = err.error.detail.trim();
        } else if (err?.error?.message && typeof err.error.message === 'string') {
          message = err.error.message.trim();
        } else if (err?.error?.title && typeof err.error.title === 'string' && !err.error.title.includes('One or more')) {
          message = err.error.title.trim();
        }
        this.error.set(message);
      },
    });
  }

  public handleSso(): void {
    this.error.set(this.i18n.translate('AUTH.SSO_NOTE'));
  }
}

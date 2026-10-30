# Application Architecture Summary & Starter Blueprint

> **Purpose:** This document provides an architectural summary and template specification of the modern Angular enterprise application structure. Use this blueprint to bootstrap or standardize new frontend projects.

---

## 1. High-Level Architecture Overview

* **Architecture Paradigm:** Modular Clean Architecture (Core / Shared / Features / Layout)
* **Component Model:** Modern Angular Standalone Components (No `NgModule`)
* **State & Reactivity:** Angular Signals (`signal`, `computed`, `input`, `output`, `model`) for local UI state + RxJS for asynchronous HTTP data streams
* **Design Pattern:** Atomic Design System (`atoms` → `molecules` → `organisms`) in `shared/`
* **Change Detection:** Mandatory `ChangeDetectionStrategy.OnPush` across all components
* **Security & Routing:** Guard chain validation (`maintenance` → `authentication` → `feature/role permission`)

---

## 2. Technology Stack & Tooling

| Category | Technology | Purpose / Configuration |
|---|---|---|
| **Framework** | Angular 21+ | Standalone components, signals API, modern control flow (`@if`, `@for`, `@switch`) |
| **Language** | TypeScript 5.9+ | Strict compiler mode, explicit types (no `any`), path aliases |
| **Styling** | Tailwind CSS v3.4 + SCSS | `darkMode: 'class'`, `important: true`, custom responsive breakpoints |
| **Component Library** | Angular Material Design 3 (M3) | Material 3 tonal palettes with CSS custom property tokens |
| **HTTP Layer** | Angular `HttpClient` | Functional interceptors (`HttpInterceptorFn`) + Generic `BaseApiService` |
| **Testing** | Vitest + AnalogJS | Fast Vite-based unit testing with in-memory test mocks |
| **Code Formatting** | Prettier + Tailwind Plugin | Automatic Tailwind class sorting, strict linting rules |

---

## 3. Directory & Layering Structure

```text
src/
├── app/
│   ├── app.config.ts            # Application bootstrap DI providers & interceptors
│   ├── app.routes.ts            # Root routes & lazy feature loading
│   ├── app.component.{ts,html}  # Application root shell
│   │
│   ├── core/                    # SINGLETON INFRASTRUCTURE (Loaded once at app start)
│   │   ├── auth/                # Authentication services & tokens
│   │   ├── guards/              # Route & role-based guards (login, maintenance, root)
│   │   ├── http/                # HTTP utilities, base URL resolvers
│   │   ├── interceptors/        # Functional HTTP interceptors (auth token, global errors)
│   │   ├── maintenance/         # Maintenance mode components
│   │   └── services/            # Global singletons (Theme, Navigation, Context, Session)
│   │
│   ├── layout/                  # APPLICATION SHELL & CHROME
│   │   ├── shell/               # Main layout container (header, sidebar, content outlet)
│   │   ├── header/              # Top application bar, user menu, theme switcher
│   │   └── sidebar/             # Navigation drawer / menu items
│   │
│   ├── features/                # LAZY-LOADED DOMAIN MODULES
│   │   └── <feature-name>/      # e.g., dashboard, users, inventory, tasks
│   │       ├── <feature>.routes.ts       # Route configurations (child routes)
│   │       ├── <feature>.service.ts      # Feature-specific orchestration
│   │       ├── components/               # Feature-specific UI components
│   │       └── dialogs/                  # Feature modals/dialog overlays
│   │
│   └── shared/                  # REUSABLE PRESENTATIONAL ASSETS
│       ├── components/          # Atomic Design Hierarchy
│       │   ├── atoms/           # Badges, icons, buttons, spinners
│       │   ├── molecules/       # Form fields, search bars, stat chips, table cells
│       │   └── organisms/       # Data grids, modal templates, filter bars
│       ├── constants/           # Route names, regex patterns, table column configs
│       ├── directives/          # Shared DOM behaviors
│       ├── enums/               # Domain enumerations (statuses, roles)
│       ├── pipes/               # Data transformation pipes
│       ├── services/            # Shared services & BaseApiService<T, T1, T2>
│       ├── types/               # TypeScript interfaces & domain models
│       └── utility/             # Helper functions & unit-test mock repositories
│
├── assets/                      # Static icons, logos, translations
├── environments/                # Target environment configs (dev, test, prod)
├── m3-theme.scss                # Material 3 color definitions & typography
└── styles.scss                  # Tailwind directives, resets, design tokens
```

---

## 4. Core Implementation Patterns

### 4.1 Component Blueprint (Modern Signals + OnPush)
All components use the modern Signal API, avoid constructor injection, and enforce `OnPush`:

```typescript
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-user-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-card.component.html',
  styleUrls: ['./user-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserCardComponent {
  // 1. Inputs & Outputs (Signal API)
  public readonly username = input.required<string>();
  public readonly status = input<string>('active');
  public readonly isSelected = model<boolean>(false);
  public readonly actionTriggered = output<string>();

  // 2. Dependency Injection
  private readonly userService = inject(UserService);

  // 3. Local State & Computed
  private readonly _clickCount = signal(0);
  public readonly badgeLabel = computed(() => `${this.username()} (${this.status().toUpperCase()})`);

  public onClick(): void {
    this._clickCount.update((c) => c + 1);
    this.isSelected.update((v) => !v);
    this.actionTriggered.emit(this.username());
  }
}
```

Template control flow:
```html
@if (status() === 'active') {
  <span class="badge badge-success">{{ badgeLabel() }}</span>
} @else {
  <span class="badge badge-inactive">Inactive</span>
}

@for (item of items(); track item.id) {
  <div class="item-row">{{ item.name }}</div>
}
```

---

### 4.2 Generic HTTP Service Pattern (`BaseApiService`)
Create a generic base class to standardize backend API consumption across features:

```typescript
// shared/services/base-api.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export abstract class BaseApiService<TList, TDetail = TList, TPayload = TDetail> {
  protected constructor(
    protected readonly http: HttpClient,
    protected readonly baseUrl: string,
  ) {}

  public abstract controllerName(): string;

  protected get endpointUrl(): string {
    const base = (this.baseUrl ?? '').replace(/\/+$/, '');
    const ctrl = (this.controllerName() ?? '').replace(/^\/+/, '');
    return `${base}/${ctrl}`;
  }

  public get(options?: { params?: HttpParams | { [param: string]: any } }): Observable<TList> {
    return this.http.get<TList>(this.endpointUrl, options);
  }

  public getById(id: string | number): Observable<TDetail> {
    return this.http.get<TDetail>(`${this.endpointUrl}/${id}`);
  }

  public insert(payload: TPayload): Observable<TDetail> {
    return this.http.post<TDetail>(this.endpointUrl, payload);
  }

  public update(id: string | number, payload: TPayload): Observable<TDetail> {
    return this.http.put<TDetail>(`${this.endpointUrl}/${id}`, payload);
  }

  public patch(patches: Partial<TPayload>): Observable<TDetail> {
    return this.http.patch<TDetail>(this.endpointUrl, patches);
  }

  public patchById(id: string | number, patches: Partial<TPayload>): Observable<TDetail> {
    return this.http.patch<TDetail>(`${this.endpointUrl}/${id}`, patches);
  }

  public delete(id: string | number): Observable<void> {
    return this.http.delete<void>(`${this.endpointUrl}/${id}`);
  }
}
```

Feature Service extending `BaseApiService`:
```typescript
@Injectable({ providedIn: 'root' })
export class UserService extends BaseApiService<User[], UserDetail, CreateUserRequest> {
  constructor(http: HttpClient) {
    super(http, inject(ApiUrlService).apiUrl);
  }

  public override controllerName(): string {
    return 'users';
  }
}
```

---

### 4.3 HTTP Interceptor Pipeline (`app.config.ts`)
Set up functional interceptors for bearer token injection and centralized exception handling:

```typescript
// app.config.ts
import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { routes } from './app.routes';
import { apiInterceptor } from 'core/interceptors/api.interceptor';
import { exceptionInterceptor } from 'core/interceptors/exception-interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(routes),
    provideHttpClient(withInterceptors([apiInterceptor, exceptionInterceptor])),
    provideAnimationsAsync(),
  ],
};
```

---

### 4.4 Routing & Guard Chain Strategy
All domain features are lazy loaded, wrapped under the `ShellComponent`, and protected with guards:

```typescript
// app.routes.ts
import { Routes } from '@angular/router';
import { loginGuard } from 'core/guards/login.guard';
import { maintenanceGuard } from 'core/guards/maintenance-guard';
import { RootGuard } from 'core/guards/root.guard';
import { AppRoutes } from 'shared/constants/routes.const';
import { ShellComponent } from './layout/shell/shell.component';

export const routes: Routes = [
  {
    path: AppRoutes.LOGIN,
    canActivate: [loginGuard],
    loadChildren: () => import('app/features/auth/login.routes').then((m) => m.LOGIN_ROUTES),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [maintenanceGuard, RootGuard],
    children: [
      {
        path: AppRoutes.DASHBOARD,
        loadChildren: () => import('app/features/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
      },
      {
        path: AppRoutes.USERS,
        loadChildren: () => import('app/features/users/users.routes').then((m) => m.USERS_ROUTES),
      },
      { path: '', pathMatch: 'full', redirectTo: AppRoutes.DASHBOARD },
    ],
  },
  { path: '**', redirectTo: '' },
];
```

---

## 5. TypeScript Path Aliases

To avoid deep relative paths (`../../..`), configure paths in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "baseUrl": "./",
    "strict": true,
    "noImplicitOverride": true,
    "noPropertyAccessFromIndexSignature": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "paths": {
      "app/*": ["src/app/*"],
      "core/*": ["src/app/core/*"],
      "shared/*": ["src/app/shared/*"],
      "environment/*": ["src/environments/*"],
      "@feature-flags/*": ["src/app/shared/services/feature-flags/*"]
    }
  }
}
```

---

## 6. Styling, Theming & Dark Mode

### 6.1 Tailwind Configuration (`tailwind.config.js`)
```javascript
module.exports = {
  darkMode: 'class',          // Toggled via document.documentElement.classList.toggle('dark')
  content: ['./src/**/*.{html,ts}'],
  important: true,            // Ensures Tailwind utilities override Material defaults cleanly
  theme: {
    screens: {
      sm: '640px',            // Mobile handheld
      md: '800px',            // Tablet portrait
      lg: '1370px',           // Desktop widescreen displays
    },
    extend: {
      fontSize: {
        xs: '10px',
        sm: '12px',
        md: '14px',
        base: '16px',
        xl: '1.25rem',
        '2xl': '1.563rem',
        '3xl': '1.953rem',
      },
    },
  },
  plugins: [],
};
```

### 6.2 Dark Mode Rules
* Pair light and dark classes directly in HTML: `bg-white text-gray-900 dark:bg-gray-900 dark:text-white`.
* Toggle dark mode by adding/removing the `dark` class on the `<html>` or `<body>` element via `ThemeService`.
* Never hardcode color hexes directly inside component SCSS; use CSS custom properties or Tailwind classes.

---

## 7. Step-by-Step Guide to Scaffold a New Project

1. **Scaffold the project:**
   ```bash
   npx -y @angular/cli@latest new <project-name> --standalone --routing --style=scss
   cd <project-name>
   ```

2. **Install dependencies:**
   ```bash
   npm i @angular/material @angular/cdk rxjs tslib
   npm i -D tailwindcss@^3.4.7 postcss autoprefixer prettier prettier-plugin-tailwindcss vitest @analogjs/vite-plugin-angular
   ```

3. **Initialize Tailwind CSS:**
   ```bash
   npx tailwindcss init -p
   ```

4. **Configure paths & settings:**
   * Update `tsconfig.json` with the compiler flags and `paths` mappings from Section 5.
   * Update `tailwind.config.js` with `darkMode: 'class'` and `important: true`.
   * Add `@tailwind base; @tailwind components; @tailwind utilities;` to `src/styles.scss`.

5. **Establish Folder Structure:**
   * Create folders:
     * `src/app/core/{auth,guards,http,interceptors,services}`
     * `src/app/layout/{shell,header,sidebar}`
     * `src/app/shared/{components/{atoms,molecules,organisms},constants,enums,pipes,services,types,utility}`
     * `src/app/features/`

6. **Add Core Service & Interceptors:**
   * Create `BaseApiService` in `src/app/shared/services/base-api.service.ts`.
   * Create `apiInterceptor` and `exceptionInterceptor` in `src/app/core/interceptors/`.
   * Register interceptors in `src/app/app.config.ts`.

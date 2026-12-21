import { NgModule } from '@angular/core';
import { ActivatedRouteSnapshot, RouterModule, Routes } from '@angular/router';
import { AdminComponent } from './pages/login/admin.component';
import { AdminDashboardComponent } from './pages/admin-dashboard/admin-dashboard.component';
import { UpdateCentinelaComponent } from './components/update-centinela/update-centinela.component';
import { MainContentComponent } from './components/main-content/main-content.component';
import { loginGuard } from 'src/guards/login.guard';
import { LoggerComponent } from './components/logger/logger.component';
import { FairnessDashboardComponent } from './pages/fairness-dashboard/fairness-dashboard.component';
import { StrategicAnalyticsComponent } from './components/strategic-analytics/strategic-analytics.component';
import { ReviewInboxComponent } from './pages/review-inbox/review-inbox.component';
import { ReviewCaseComponent } from './pages/review-case/review-case.component';
import { unsavedDecisionGuard } from './pages/review-case/unsaved-decision.guard';

/** The tab names the file, so several open files can be told apart. */
export const reviewCaseTitle = (route: ActivatedRouteSnapshot): string =>
  `Expediente ${route.paramMap.get('caseId')} · Centinela`;

const routes: Routes = [
  {
    path: '',
    title: 'Acceso de administración · Centinela',
    component: AdminComponent,
  },
  {
    path: 'dashboard',
    component: AdminDashboardComponent,
    canActivate: [loginGuard],
    children: [
      {
        path: 'main-content',
        title: 'Estado del sistema · Centinela',
        component: MainContentComponent,
      },
      {
        path: 'update-centinela',
        title: 'Actualización · Centinela',
        component: UpdateCentinelaComponent,
      },
      {
        path: 'logger',
        title: 'Registro de eventos · Centinela',
        component: LoggerComponent,
      },
      {
        path: 'fairness',
        title: 'Equidad · Centinela',
        component: FairnessDashboardComponent,
      },
      {
        path: 'analytics',
        title: 'Analítica · Centinela',
        component: StrategicAnalyticsComponent,
      },
      {
        path: 'reviews',
        title: 'Revisión humana · Centinela',
        component: ReviewInboxComponent,
      },
      {
        path: 'reviews/:caseId',
        title: reviewCaseTitle,
        component: ReviewCaseComponent,
        canDeactivate: [unsavedDecisionGuard],
      },
      {
        // Hate-speech review queue. Same admin session as the rest of the panel
        // (shared key, X-Admin-Token). The parent loginGuard already covers it.
        path: 'moderation',
        title: 'Moderación · Centinela',
        loadChildren: () =>
          import('src/app/moderation/moderation.module').then((m) => m.ModerationModule),
      },
      {
        path: '',
        redirectTo: 'main-content',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'admin',
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  declarations: [],
  providers: [],
})
export class AdminRoutingModule {}

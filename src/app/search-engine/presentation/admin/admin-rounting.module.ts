import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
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

const routes: Routes = [
  {
    path: '',
    component: AdminComponent,
  },
  {
    path: 'dashboard',
    component: AdminDashboardComponent,
    canActivate: [loginGuard],
    children: [
      {
        path: 'main-content',
        component: MainContentComponent,
      },
      {
        path: 'update-centinela',
        component: UpdateCentinelaComponent,
      },
      {
        path: 'logger',
        component: LoggerComponent,
      },
      {
        path: 'fairness',
        component: FairnessDashboardComponent,
      },
      {
        path: 'analytics',
        component: StrategicAnalyticsComponent,
      },
      {
        path: 'reviews',
        component: ReviewInboxComponent,
      },
      {
        path: 'reviews/:caseId',
        component: ReviewCaseComponent,
        canDeactivate: [unsavedDecisionGuard],
      },
      {
        // Hate-speech review queue. Same admin session as the rest of the panel
        // (shared key, X-Admin-Token). The parent loginGuard already covers it.
        path: 'moderation',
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

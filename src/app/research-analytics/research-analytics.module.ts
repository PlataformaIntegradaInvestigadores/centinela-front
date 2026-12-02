import { LOCALE_ID, NgModule } from '@angular/core';
import { CommonModule, registerLocaleData } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { CorpusPageComponent } from './presentation/pages/corpus-page.component';
import { PreparationPageComponent } from './presentation/pages/preparation-page.component';
import { ModelsPageComponent } from './presentation/pages/models-page.component';
import { StudyPageComponent } from './presentation/pages/study-page.component';
import { LineagePageComponent } from './presentation/pages/lineage-page.component';
import { TopicMapPageComponent } from './presentation/pages/topic-map-page.component';

import localeEsEc from '@angular/common/locales/es-EC';
import { WorkspaceComponent } from './presentation/pages/workspace.component';
import { OverviewPageComponent } from './presentation/pages/overview-page.component';

registerLocaleData(localeEsEc);
@NgModule({
  providers: [{ provide: LOCALE_ID, useValue: 'es-EC' }],
  declarations: [
    WorkspaceComponent,
    OverviewPageComponent,
    CorpusPageComponent,
    PreparationPageComponent,
    ModelsPageComponent,
    StudyPageComponent,
    LineagePageComponent,
    TopicMapPageComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild([
      {
        path: '',
        component: WorkspaceComponent,
        children: [
          { path: '', pathMatch: 'full', component: OverviewPageComponent },
          { path: 'documents', component: CorpusPageComponent },
          { path: 'preparation', component: PreparationPageComponent },
          { path: 'models', component: ModelsPageComponent },
          { path: 'study', component: StudyPageComponent },
          { path: 'lineage', component: LineagePageComponent },
          { path: 'map', component: TopicMapPageComponent },
        ],
      },
    ]),
  ],
})
export class ResearchAnalyticsModule {}

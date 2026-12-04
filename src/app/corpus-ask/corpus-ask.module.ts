import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';

import { CorpusAskPageComponent } from './presentation/pages/corpus-ask-page/corpus-ask-page.component';

const routes: Routes = [{ path: '', component: CorpusAskPageComponent }];

/**
 * /home/ask: governed RAG questions. Uses the root HttpClient (with AuthInterceptor), so the
 * review token survives on governance routes.
 */
@NgModule({
  declarations: [CorpusAskPageComponent],
  imports: [CommonModule, ReactiveFormsModule, FontAwesomeModule, RouterModule.forChild(routes)],
})
export class CorpusAskModule {}

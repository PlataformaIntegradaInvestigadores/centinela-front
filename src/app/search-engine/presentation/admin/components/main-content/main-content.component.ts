import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import {
  ArticleComparator,
  AuthorComparator,
  Status,
} from 'src/app/search-engine/domain/entities/author.comparator.interface';
import { DashboardAdminService } from 'src/app/search-engine/domain/services/dashboard-admin.service';
import { UpdateCentinelaService } from 'src/app/search-engine/domain/services/update-centinela.service';

/** What failed, in the service's words when it gives any. */
function failure(error: HttpErrorResponse, fallback: string): Status {
  if (error.status === 0) {
    return { success: false, message: 'Sin conexión con el servidor. Inténtalo más tarde.' };
  }
  const body = error.error;
  return { success: false, message: body?.message || body?.detail || body?.error || fallback };
}

@Component({
  selector: 'app-main-content',
  templateUrl: './main-content.component.html',
  styleUrls: ['./main-content.component.css'],
})
export class MainContentComponent implements OnInit {
  modelExists: boolean = true;
  authorComparator: AuthorComparator | undefined;
  articleComparator: ArticleComparator | undefined;
  articlePercentage: number = 0;
  authorPercentage: number = 0;
  existsModel: boolean = false;
  existsCorpus: boolean = false;
  corpusStatus: Status | undefined;
  modelStatus: Status | undefined;
  generalStatus: Status | undefined;
  updateAuthorStatus: Status | undefined;
  loadingAuthors: boolean = false;
  loadingArticles: boolean = false;
  updateArticleStatus: Status | undefined;
  loadingArticleComparator: boolean = false;
  loadingAuthorsComparator: boolean = false;
  loadingModel: boolean = false;
  loadingCorpus: boolean = false;
  authorsNumberNoSqlDb: number = 0;
  lastYearInfoNoSqlDB: number = 0;
  messageNoSqlDb: string = '';
  isErrorUpdatingNoSqlDb: boolean = false;
  populating: boolean = false;

  constructor(
    private dashboardAdminService: DashboardAdminService,
    private updateCentinela: UpdateCentinelaService,
  ) {}

  ngOnInit(): void {
    this.getAuthorComparator();
    this.getArticlesComparator();
    this.getModelCorpusObserver();
    this.getNoSqlDbYears();
  }

  getAuthorComparator() {
    this.loadingAuthorsComparator = true;
    this.dashboardAdminService.getAuthorComparator().subscribe({
      next: (data) => {
        this.authorComparator = data;
        this.calculateAuthorPercentage();
        this.loadingAuthorsComparator = false;
      },
      error: (error) => {
        this.generalStatus = failure(error, 'No se pudo obtener el estado de los autores.');
        this.loadingAuthorsComparator = false;
        this.authorComparator = { authors_no_updated: 0, total_authors: 0 };
      },
    });
  }

  getArticlesComparator() {
    this.loadingArticleComparator = true;
    this.dashboardAdminService.getArticlesComparator().subscribe({
      next: (data) => {
        this.articleComparator = data;
        this.calculateArticlePercentage();
        this.loadingArticleComparator = false;
      },
      error: (error) => {
        this.generalStatus = failure(error, 'No se pudo obtener el estado de los artículos.');
        this.loadingArticleComparator = false;
        this.articleComparator = { total_centinela: 0, total_scopus: 0 };
      },
    });
  }

  calculateAuthorPercentage() {
    const HUNDRED = 100;

    if (!this.authorComparator) {
      this.authorPercentage = 0;
      return;
    }

    const { authors_no_updated, total_authors } = this.authorComparator;

    if (total_authors === 0) {
      this.authorPercentage = 0;
      return;
    }

    this.authorPercentage = Number(((authors_no_updated / total_authors) * HUNDRED).toFixed(2));
  }

  get scopusUnavailable(): boolean {
    return !!this.articleComparator && this.articleComparator.total_scopus === null;
  }

  calculateArticlePercentage() {
    const HUNDRED = 100;

    if (!this.articleComparator) {
      this.articlePercentage = 0;
      return;
    }

    const { total_centinela, total_scopus } = this.articleComparator;

    if (total_scopus === null || total_scopus === 0) {
      this.articlePercentage = 0;
      return;
    }

    this.articlePercentage = Number(((total_centinela / total_scopus) * HUNDRED).toFixed(2));
  }

  getModelCorpusObserver() {
    this.dashboardAdminService.getmodelCorpusObserver().subscribe({
      next: (data) => {
        this.existsModel = data.model;
        this.existsCorpus = data.corpus;
      },
      error: (error) => {
        this.generalStatus = failure(error, 'No se pudo comprobar el modelo ni el corpus.');
      },
    });
  }

  generateCorpus() {
    this.loadingCorpus = true;
    this.dashboardAdminService.generateCorpus().subscribe({
      next: (data) => {
        this.corpusStatus = { ...data, message: 'Corpus generado.' };
        this.getModelCorpusObserver();
        this.loadingCorpus = false;
      },
      error: (error) => {
        this.corpusStatus = failure(error, 'No se pudo generar el corpus.');
        this.loadingCorpus = false;
      },
    });
  }

  generateModel() {
    this.loadingModel = true;
    this.dashboardAdminService.generateModel().subscribe({
      next: (data) => {
        this.modelStatus = { ...data, message: 'Modelo generado.' };
        this.getModelCorpusObserver();
        this.loadingModel = false;
      },
      error: (error) => {
        this.modelStatus = failure(error, 'No se pudo generar el modelo.');
        this.loadingModel = false;
      },
    });
  }

  updateAuthors() {
    this.loadingAuthors = true;

    return this.updateCentinela.updateAuthorsCentinela().subscribe({
      next: (data) => {
        this.updateAuthorStatus = data;
        this.loadingAuthors = false;
      },
      error: (error) => {
        this.updateAuthorStatus = failure(error, 'No se pudieron actualizar los autores.');
        this.loadingAuthors = false;
      },
    });
  }

  updateArticlesCentinela() {
    this.loadingArticles = true;

    return this.updateCentinela.searchArticlesCentinela().subscribe({
      next: (data) => {
        this.updateArticleStatus = data;
        this.loadingArticles = false;
      },
      error: (error) => {
        this.updateArticleStatus = failure(error, 'No se pudieron actualizar los artículos.');
        this.loadingArticles = false;
      },
    });
  }

  getNoSqlDbYears() {
    this.dashboardAdminService.getNoSqlDbYears().subscribe({
      next: (data) => {
        if (data.length) {
          this.lastYearInfoNoSqlDB = data[data.length - 1].year;
          this.getNoSqlInfo();
        }
      },
      error: (error) => {
        this.generalStatus = failure(error, 'No se pudo consultar la base de analítica.');
      },
    });
  }

  getNoSqlInfo() {
    this.dashboardAdminService.getNoSqlDbCounts(this.lastYearInfoNoSqlDB).subscribe({
      next: (data) => (this.authorsNumberNoSqlDb = data.author),
      error: (error) => {
        this.generalStatus = failure(error, 'No se pudo consultar la base de analítica.');
      },
    });
  }

  populateNoSqlDb() {
    this.populating = true;
    this.dashboardAdminService.populateNoSqlDb().subscribe({
      next: (response) => {
        this.messageNoSqlDb = response.message;
        this.isErrorUpdatingNoSqlDb = false;
        this.populating = false;
      },
      error: (error) => {
        this.messageNoSqlDb = failure(error, 'No se pudo actualizar la base.').message;
        this.isErrorUpdatingNoSqlDb = true;
        this.populating = false;
      },
    });
  }
}

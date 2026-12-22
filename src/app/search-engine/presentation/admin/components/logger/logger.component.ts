import { Component, OnInit } from '@angular/core';
import { LogService } from 'src/app/search-engine/domain/services/logger.service';

@Component({
  selector: 'app-models',
  templateUrl: './logger.component.html',
  styleUrls: ['./logger.component.css'],
})
export class LoggerComponent implements OnInit {
  logs: string[] = [];
  currentPage: number = 1;
  linesPerPage: number = 10;
  totalLogs: number = 0;
  totalPages: number = 0;

  logLevel: string = '';
  startDate: string = '';
  endDate: string = '';
  keyword: string = '';
  failed = false;

  constructor(private logService: LogService) {}

  ngOnInit(): void {
    this.fetchLogs();
  }

  fetchLogs(): void {
    this.logService
      .getLogs(
        this.currentPage,
        this.linesPerPage,
        this.logLevel,
        this.startDate,
        this.endDate,
        this.keyword,
      )
      .subscribe({
        next: (response) => {
          this.failed = false;
          this.logs = response.logs;
          this.totalLogs = response.total_lines;
          this.totalPages = Math.ceil(this.totalLogs / this.linesPerPage);
        },
        error: () => (this.failed = true),
      });
  }

  /** New filters start at the first page: the current one may not exist in their results. */
  filter(): void {
    this.currentPage = 1;
    this.fetchLogs();
  }

  prevPage(): void {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.fetchLogs();
    }
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.fetchLogs();
    }
  }
}

import { Component, OnInit, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BackendService } from '../../core/services/backend.service';
import { Router, NavigationEnd } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDividerModule } from '@angular/material/divider';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { combineLatest, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'app-transactions-list',
  standalone: true,
  imports: [CommonModule, MatCardModule, MatTableModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatDividerModule, MatChipsModule, MatTooltipModule],
  templateUrl: './transactions-list.component.html',
  styleUrls: ['./transactions-list.component.scss']
})
export class TransactionsListComponent implements OnInit, OnDestroy {
  files: any[] = [];
  loading = false;
  error: string | null = null;
  displayedColumns = ['filename','tenant','scenario','transaction_date','record_count','size','generated_at','actions'];

  // helper map from rule_code -> rule name
  rulesMap: { [code: string]: string } = {};

  getRuleNames(file: any): string {
    return file?._ruleNames || '';
  }

  private subs: any[] = [];
  constructor(private backend: BackendService, private cdr: ChangeDetectorRef, private router: Router) { }

  ngOnInit(): void {
    console.log('[TransactionsList] ngOnInit - starting refresh');
    // Load rules and files together and only set files once both are available
    this.loading = true;
    combineLatest([
      this.backend.getRulesets().pipe(catchError(() => of([]))),
      this.backend.listExports().pipe(catchError(() => of([])))
    ]).subscribe({
      next: ([rules, files]) => {
        (rules || []).forEach((r: any) => { if (r.code) { this.rulesMap[r.code] = r.name || r.code; } });

        const enriched = (files || []).map((f: any) => ({
          ...f,
          _ruleNames: (f.rule_codes || []).map((c: string) => this.rulesMap[c] || c).join(', ')
        }));

        this.files = enriched;
        this.loading = false;
        try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
      },
      error: (err) => {
        console.error('[TransactionsList] combined load error', err);
        this.error = String(err);
        this.loading = false;
        try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
      }
    });

    // auto-refresh when navigating to the exports route
    const navSub = this.router.events.subscribe((ev) => {
      if (ev instanceof NavigationEnd) {
        if (ev.urlAfterRedirects && ev.urlAfterRedirects.includes('/main/exports')) {
          console.log('[TransactionsList] detected navigation to exports, refreshing');
          this.refresh();
        }
      }
    });
    this.subs.push(navSub);
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => { try { s.unsubscribe?.(); } catch (e) { /* noop */ } });
  }

  refresh() {
    this.loading = true;
    this.error = null;
    console.log('[TransactionsList] calling backend.listExports()');

    // safety timeout in case request hangs
    const timeoutMs = 8000;
    let timedOut = false;
    const to = window.setTimeout(() => {
      if (this.loading) {
        timedOut = true;
        this.loading = false;
        this.error = 'Request timed out after ' + (timeoutMs/1000) + 's';
        console.warn('[TransactionsList] listExports timed out');
        // zoneless apps require manual change detection
        try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
      }
    }, timeoutMs);

    this.backend.listExports().subscribe({
      next: (data) => {
        console.log('[TransactionsList] listExports.next', data);
        if (!timedOut) {
          this.files = data || [];
          this.loading = false;
          try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
        }
        clearTimeout(to);
      },
      error: (err) => {
        console.error('[TransactionsList] listExports.error', err);
        if (!timedOut) {
          this.error = err?.message || String(err);
          this.loading = false;
          try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
        }
        clearTimeout(to);
      },
      complete: () => {
        console.log('[TransactionsList] listExports.complete');
        clearTimeout(to);
      }
    });
  }

  download(file: any) {
    const path = file.filepath || ('transactions/' + file.filename);
    this.backend.downloadExport(path).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      },
      error: (err) => this.error = err?.message || String(err)
    });
  }

  deleteOne(file: any) {
    const ok = window.confirm(`Delete ${file.filename}? This will remove the file and its metadata.`);
    if (!ok) { return; }

    this.backend.deleteExport(file.filename).subscribe({
      next: (resp: any) => {
        // remove from list locally
        this.files = this.files.filter(f => f.filename !== file.filename);
        try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
      },
      error: (err) => this.error = err?.message || String(err)
    });
  }

  deleteAll() {
    const ok = window.confirm('Delete ALL generated exports? This cannot be undone.');
    if (!ok) { return; }

    this.backend.deleteAllExports().subscribe({
      next: (resp: any) => {
        this.files = [];
        try { this.cdr.detectChanges(); } catch (e) { /* noop */ }
      },
      error: (err) => this.error = err?.message || String(err)
    });
  }
}

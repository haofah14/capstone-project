import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { map, retryWhen, mergeMap, delay, scan, shareReplay, catchError } from 'rxjs/operators';
import { Tenant, Ruleset, GenerateResponse } from '../models/test-data.model';
import { API_BASE } from '../../app.config';

@Injectable({
  providedIn: 'root'
})
export class BackendService {
  private tenantsUrl = `${API_BASE}/tenants`;
  private rulesUrl = `${API_BASE}/rules`;

  // cached observables
  private tenants$?: Observable<Tenant[]>;
  private rules$?: Observable<Ruleset[]>;
  private perTenantRules: { [tenantCode: string]: Observable<Ruleset[]> } = {};
  private apiBase = API_BASE;

  constructor(private http: HttpClient) {}

  getTenants(): Observable<Tenant[]> {
    if (!this.tenants$) {
      this.tenants$ = this.http.get<any[]>(this.tenantsUrl).pipe(
        map(items => items.map(i => ({ code: i.tenant_code, name: i.name, id: i.id } as Tenant))),
        retryWhen(errors => errors.pipe(
          scan((acc, err) => {
            if (acc >= 2) { throw err; }
            return acc + 1;
          }, 0),
          delay(500)
        )),
        catchError(err => {
          // clear cache on error so callers can retry later
          this.tenants$ = undefined;
          return throwError(() => err);
        }),
        shareReplay(1)
      );
    }
    return this.tenants$;
  }

  getRulesets(): Observable<Ruleset[]> {
    if (!this.rules$) {
      this.rules$ = this.http.get<any[]>(this.rulesUrl).pipe(
  // normalize id to string and fall back to rule_code or rule_name when id is missing
  map(items => items.map(i => ({ id: String(i.id ?? i.rule_code ?? i.rule_name), name: i.rule_name, description: i.description, code: i.rule_code } as Ruleset))),
        retryWhen(errors => errors.pipe(
          scan((acc, err) => {
            if (acc >= 2) { throw err; }
            return acc + 1;
          }, 0),
          delay(500)
        )),
        catchError(err => {
          this.rules$ = undefined;
          return throwError(() => err);
        }),
        shareReplay(1)
      );
    }
    return this.rules$;
  }

  /**
   * Fetch rulesets for a specific tenant code. Uses per-tenant caching.
   */
  getRulesetsForTenant(tenantCode: string): Observable<Ruleset[]> {
    if (!tenantCode) { return of([]); }
    if (!this.perTenantRules[tenantCode]) {
      const url = `${this.apiBase}/rules/${encodeURIComponent(tenantCode)}`;
      this.perTenantRules[tenantCode] = this.http.get<any[]>(url).pipe(
  // normalize id to string and fall back to rule_code or rule_name when id is missing
  map(items => items.map(i => ({ id: String(i.id ?? i.rule_code ?? i.rule_name), name: i.rule_name, description: i.description, code: i.rule_code } as Ruleset))),
        retryWhen(errors => errors.pipe(
          scan((acc, err) => {
            if (acc >= 2) { throw err; }
            return acc + 1;
          }, 0),
          delay(500)
        )),
        catchError(err => {
          delete this.perTenantRules[tenantCode];
          return throwError(() => err);
        }),
        shareReplay(1)
      );
    }
    return this.perTenantRules[tenantCode];
  }

  generateTransactions(payload: {
    tenant_code: string;
    transaction_date: string;
    scenario: string;
    rule_codes: string[];
  }): Observable<GenerateResponse> {
  const url = `${this.apiBase}/generate_transactions`;
    return this.http.post<GenerateResponse>(url, payload).pipe(
      retryWhen(errors => errors.pipe(
        scan((acc, err) => {
          if (acc >= 2) { throw err; }
          return acc + 1;
        }, 0),
        delay(500)
      )),
      catchError(err => throwError(() => err))
    );
  }

  /**
   * Lists generated export files with metadata from the backend.
   */
  listExports(): Observable<any[]> {
    const url = `${this.apiBase}/transactions/files`;
    return this.http.get<any[]>(url).pipe(
      retryWhen(errors => errors.pipe(
        scan((acc, err) => {
          if (acc >= 2) { throw err; }
          return acc + 1;
        }, 0),
        delay(300)
      )),
      catchError(err => throwError(() => err))
    );
  }

  /** Delete a single export file by filename (not path) */
  deleteExport(filename: string): Observable<any> {
    if (!filename) { return throwError(() => new Error('No filename provided')); }
    const url = `${this.apiBase}/transactions/files/${encodeURIComponent(filename)}`;
    return this.http.delete(url).pipe(
      retryWhen(errors => errors.pipe(
        scan((acc, err) => {
          if (acc >= 1) { throw err; }
          return acc + 1;
        }, 0),
        delay(300)
      )),
      catchError(err => throwError(() => err))
    );
  }

  /** Delete all exports in the transactions folder */
  deleteAllExports(): Observable<any> {
    const url = `${this.apiBase}/transactions/files`;
    return this.http.delete(url).pipe(
      catchError(err => throwError(() => err))
    );
  }

  /**
   * Download an export file as a Blob. Accepts either an absolute URL or a server-relative path
   * (e.g. "transactions/transactions_SG_...txt"). Returned Observable emits a Blob.
   */
  downloadExport(exportPath: string): Observable<Blob> {
    // exportPath expected like: "transactions/transactions_SG_20251018_173351.txt"
    if (!exportPath) {
      return throwError(() => new Error('No export path provided'));
    }

    // Extract filename portion after the 'transactions/' prefix if present
    const parts = exportPath.split('/');
    const filename = parts.length ? parts[parts.length - 1] : exportPath;

    const downloadUrl = `${this.apiBase}/download/${encodeURIComponent(filename)}`;
    return this.http.get(downloadUrl, { responseType: 'blob' });
  }
}

import { Component, Output, EventEmitter, ViewChild, ElementRef, OnDestroy, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatNativeDateModule } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatGridListModule } from '@angular/material/grid-list';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatCardModule } from '@angular/material/card';
import { HttpClientModule } from '@angular/common/http';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TestData, Tenant, Scenario, Ruleset } from '../../core/models/test-data.model';
import { Subscription, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { BackendService } from '../../core/services/backend.service';

@Component({
  selector: 'app-input-form',
  standalone: true,
  imports: [
    CommonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatDatepickerModule,
    FormsModule,
    ReactiveFormsModule,
    MatNativeDateModule,
    MatButtonModule,
    MatGridListModule,
    MatCheckboxModule,
    MatDividerModule,
    MatCardModule,
    HttpClientModule,
    MatProgressSpinnerModule,
  MatIconModule,
  // Router is used for inline navigation
    
    MatSnackBarModule
  ],
  templateUrl: './input-form.component.html',
  styleUrls: ['./input-form.component.scss']
})
export class InputFormComponent implements OnInit, OnDestroy {
  
  testDataForm!: FormGroup;
  private subscriptions = new Subscription();

  tenants: Tenant[] = [];
  scenarios: Scenario[] = [
    { id: 'POS', name: 'Positive', description: 'Generate positive transactions' },
    { id: 'NEG', name: 'Negative', description: 'Generate negative transactions' }
  ];
  rulesets: Ruleset[] = [];

  loading = false;
  loadingTenants = false;
  loadingRules = false;
  error: string | null = null;
  generating = false;
  generateResult: import('../../core/models/test-data.model').GenerateResponse | null = null;
  downloading = false;
  downloadError: string | null = null;

  constructor(
    private formBuilder: FormBuilder,
    private backend: BackendService,
    private cdr: ChangeDetectorRef,
    private snackBar: MatSnackBar,
    private router: Router
  ) {}
  

  ngOnInit(): void {
    this.initializeForm();
    this.loadTenants();
    this.watchTenantSelection();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private loadTenants(): void {
    this.loadingTenants = true;
    this.error = null;
    const sub = this.backend.getTenants().subscribe({
      next: (t) => {
        this.tenants = t;
        this.loadingTenants = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error loading tenants', err);
        this.error = 'Failed to load tenants. Please try again.';
        this.loadingTenants = false;
        this.cdr.detectChanges();
      }
    });
    this.subscriptions.add(sub);
  }

  private watchTenantSelection(): void {
    const control = this.testDataForm.get('tenantCode');
    if (!control) { return; }
    const sub = control.valueChanges.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      switchMap((code: string) => {
        if (!code) {
          this.rulesets = [];
          this.loadingRules = false;
          this.cdr.detectChanges();
          return of([] as Ruleset[]);
        }
        this.loadingRules = true;
        this.cdr.detectChanges();
        return this.backend.getRulesetsForTenant(code as string);
      })
    ).subscribe({
      next: (rules: Ruleset[]) => {
        this.rulesets = rules.map(r => {
          let category = 'Default';

          if (r.code?.includes('AML-ATM-TH-') || r.code?.includes('AML-TRX-TH-')) {
            category = 'Specific';
          }

          return { ...r, category };
        });

        // Reset any previously-selected rulesets when tenant changes so stale IDs
        // (from a different tenant) don't remain selected as unknown rulesets.
        // Keep an empty array to represent no selection.
        try {
          this.testDataForm.patchValue({ selectedRulesets: [] });
        } catch (e) {
          // swallow if form isn't ready for some reason
          console.warn('Could not clear selectedRulesets on tenant change', e);
        }

        this.loadingRules = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error loading rules for tenant', err);
        this.error = 'Failed to load rules for selected tenant.';
        this.loadingRules = false;
        this.cdr.detectChanges();
      }
    });
    this.subscriptions.add(sub as unknown as Subscription);
  }

  retryLoad(): void {
    this.error = null;
    this.loadTenants();
  }

  private initializeForm(): void {
    this.testDataForm = this.formBuilder.group({
      tenantCode: ['', [Validators.required]],
      transactionDate: [new Date(), [Validators.required]],
      scenario: ['', [Validators.required]],
      selectedRulesets: [[]]
    });
  }

  onRulesetChange(rulesetId: string, checked: boolean): void {
    const idStr = String(rulesetId);
    const currentRulesets: string[] = (this.testDataForm.get('selectedRulesets')?.value || []).map(String);

    if (checked) {
      if (!currentRulesets.includes(idStr)) {
        this.testDataForm.patchValue({
          selectedRulesets: [...currentRulesets, idStr]
        });
      }
    } else {
      this.testDataForm.patchValue({
        selectedRulesets: currentRulesets.filter((id: string) => id !== idStr)
      });
    }
  }

  isRulesetSelected(rulesetId: string): boolean {
    const selectedRulesets: string[] = (this.testDataForm.get('selectedRulesets')?.value || []).map(String);
    return selectedRulesets.includes(String(rulesetId));
  }

  onSubmit(): void {
    if (this.testDataForm.valid) {
      const formValue = this.testDataForm.value;

      const selectedIds: string[] = formValue.selectedRulesets || [];
      const rule_codes = selectedIds
        .map(id => this.rulesets.find(r => r.id === id)?.code)
        .filter((c): c is string => !!c);

      const payload = {
        tenant_code: formValue.tenantCode,
        transaction_date: this.formatDate(formValue.transactionDate),
        scenario: formValue.scenario,
        rule_codes
      };

      this.generating = true;
      this.generateResult = null;
      this.error = null;

      const sub = this.backend.generateTransactions(payload).subscribe({
        next: (resp) => {
          this.generateResult = resp;
          this.generating = false;
          this.cdr.detectChanges();
          // stay on the generated page — user can download using the UI below
          this.snackBar.open('Transactions generated successfully', 'Close', { duration: 3000 });
        },
        error: (err) => {
          console.error('Generate error', err);
          this.error = 'Error: Failed to generate transactions. Please try again.';
          this.generating = false;
          this.cdr.detectChanges();
          this.snackBar.open('Failed to generate transactions', 'Retry', { duration: 5000 });
        }
      });

      this.subscriptions.add(sub);
    }
  }

  private formatDate(d: Date | string): string {
    const dt = typeof d === 'string' ? new Date(d) : d;
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  downloadExportFile(): void {
    if (!this.generateResult?.export_file) { return; }
    this.downloading = true;
    this.downloadError = null;

    const sub = this.backend.downloadExport(this.generateResult.export_file).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const parts = this.generateResult!.export_file.split('/');
        a.download = parts[parts.length - 1] || 'export.dat';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        this.downloading = false;
        this.cdr.detectChanges();
        this.snackBar.open('Export downloaded', 'Close', { duration: 3000 });
      },
      error: (err) => {
        console.error('Download error', err);
        this.downloadError = 'Failed to download file.';
        this.downloading = false;
        this.cdr.detectChanges();
        this.snackBar.open('Failed to download export file', 'Retry', { duration: 5000 });
      }
    });

    this.subscriptions.add(sub);
  }

  goToExports(): void {
    // Navigate to the exports view; TransactionsListComponent listens to NavigationEnd and will refresh
    try {
      this.router.navigate(['/main/exports']);
    } catch (err) {
      console.error('Navigation to exports failed', err);
      this.snackBar.open('Failed to open exports view', 'Close', { duration: 3000 });
    }
  }

  onReset(): void {
    this.testDataForm.reset();
    this.testDataForm.patchValue({
      transactionDate: new Date(),
      selectedRulesets: []
    });
  }

  getRulesetsByCategory(): { [key: string]: Ruleset[] } {
    return this.rulesets.reduce((acc, ruleset) => {
      const category = ruleset.category || 'Default';
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push(ruleset);
      return acc;
    }, {} as { [key: string]: Ruleset[] });
  }

  trackByRuleset(index: number, item: Ruleset): string {
    return String(item.id ?? item.code ?? item.name ?? index);
  }

  getCategories(): string[] {
    return Object.keys(this.getRulesetsByCategory());
  }

  getSelectedRulesets(): string[] {
    return this.testDataForm.get('selectedRulesets')?.value || [];
  }

  getRulesetName(rulesetId: string): string {
    const ruleset = this.rulesets.find(r => r.id === rulesetId);
    return ruleset?.name || 'Unknown Ruleset';
  }

  getScenarioName(id: string): string {
    return this.scenarios.find(s => s.id === id)?.name || '';
  }
}

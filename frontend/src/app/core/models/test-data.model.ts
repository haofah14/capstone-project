export interface TestData {
  id?: string;
  tenantCode: string;
  transactionDate: Date;
  scenario: string;
  selectedRulesets: string[];
  createdDate?: Date;
}

export interface Tenant {
  code: string;
  name: string;
}

export interface Scenario {
  id: string;
  name: string;
  description?: string;
}

export interface Ruleset {
  id: string;
  name: string;
  description?: string;
  category?: string;
  code?: string; // backend rule_code
}

export interface GeneratedTransaction {
  amount: number;
  banking_source: string;
  currency_code: string;
  from_country: string;
  rule_code: string;
  tenant_code: string;
  to_country: string;
  transaction_date: string;
  transaction_ref: string;
}

export interface GenerateResponse {
  export_file: string;
  message: string;
  transactions: GeneratedTransaction[];
}
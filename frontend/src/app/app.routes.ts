import { Routes } from '@angular/router';
// import { DashboardComponent } from './dashboard/dashboard.component';
import { InputFormComponent } from './dashboard/input-form/input-form.component';
import { DashboardComponent } from './dashboard/dashboard.component';

export const routes: Routes = [
  { path: '', redirectTo: 'main', pathMatch: 'full' }, // default
  {
    path: 'main',
    loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent),
    children: [
      { path: '', redirectTo: 'form', pathMatch: 'full' },
      { path: 'form', component: InputFormComponent },
      { path: 'exports', loadComponent: () => import('./dashboard/transactions-list/transactions-list.component').then(m => m.TransactionsListComponent) }
    ]
  },
  // other routes...
];

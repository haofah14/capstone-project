# Test Data Tool

A web application developed to generate mock data for testing purposes. This tool provides a simple, user-friendly interface to create test data in various formats (JSON, CSV, XML) for different data types.

## Set Up

### A. Clone Repo

```
git clone https://github.com/haofah14/capstone_project
```

### B. Set Up Backend 

#### 1. Navigate to "backend"

```
cd backend
```

#### 2. Create Virtual Environment

```
python -m venv venv
```

on windows:

```
venv\Scripts\activate
```

on macOS/linux:

```
source venv/bin/activate
```

#### 3. Install Dependencies

```
pip install -r requirements.txt
```

#### 4. Add Supabase Credentials

Create a new file named .env in the project folder (same level as app.py and db.py)

Paste your Supbase credentials

Supabase url can be found in project settings > data API > project URL

Supabase key can be found in project settings > API keys > legacy API keys > service_role

```
SUPABASE_URL=https://yourproject.supabase.co
SUPABASE_KEY=your-service-role-key
```

#### 5. Start Flask Server

```
python app.py
```

If everything is correct, you will see in the terminal:

```
 Flask server connected and running at http://127.0.0.1:5000
 * Serving Flask app 'app'
 * Debug mode: on
```

#### 6. Stop Server

```
deactivate
```

### C. Set Up Frontend

#### Prerequisites

No build tools or dependencies are required. This is a standalone HTML/CSS/JavaScript application.

#### 1. Navigate to "frontend"

```
cd frontend
```

#### 2. Install Dependencies

```
npm install
```

#### 3. Start Development Server

```
Start-Process "http://localhost:4200/input-form"; ng serve
```

If everything is correct, you should be redirected to the website on localhost.

## Project Structure

```
capstone_project/
│
├── backend/
│   ├── app.py
│   ├── db.py
│   ├── functions.py
│   ├── requirements.txt
│   ├── .env
│   └── transactions/
│
├── db/
│   └── schema.sql
│
├── frontend/
│   ├── package.json
│   ├── angular.json
│   └── src/
│       ├── index.html
│       ├── styles.scss
│       ├── _palette.scss
│       ├── main.ts
│       │
│       └── app/
│           │
│           ├── core/
│           │   ├── models/
│           │   │   └── test-data.model.ts
│           │   └── services/
│           │       ├── backend.service.ts
│           │       └── storage.service.ts
│           │
│           ├── dashboard/
│           │   └── input-form/
│           │       ├── input-form.component.html
│           │       ├── input-form.component.scss
│           │       └── input-form.component.ts
│           │
│           ├── app.component.ts
│           ├── app.component.html
│           ├── app.component.scss
│           ├── app.routes.ts
│           ├── app.module.ts
│           └── README.md
│
├── .gitignore
└── README.md
```
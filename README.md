# INKORA Client

React + Vite frontend for the INKORA digital handwritten examination prototype.

## Setup

    npm install
    npm run dev

Open http://localhost:5173

## Demo accounts (mock auth)

| Role     | Email                 | Password    |
|----------|-----------------------|-------------|
| Student  | student@inkora.test   | student123  |
| Examiner | examiner@inkora.test  | examiner123 |
| Admin    | admin@inkora.test     | admin123    |

## Structure

    src/
      api/          API calls (currently mocked in auth.js)
      components/   Shared components (route guard)
      context/      Auth state
      layouts/      App shell with top bar
      pages/        Login and role dashboards
      styles/       Global CSS

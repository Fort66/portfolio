# Technical Plan: 3D Portfolio Website

## 1. Technical Stack
*   **Backend**: Python, Flask, SQLAlchemy, SQLite.
*   **Frontend**: HTML5, CSS3, JavaScript (Vanilla or lightweight library), served by Flask.
*   **API**: RESTful JSON API (`/api/portfolio`).
*   **Database**: SQLite (for local development and simplicity).

## 2. High-Level Architecture

### Backend (Flask)
*   **`app.py`**: Main entry point, defines routes and initializes the app.
*   **`database.py`**: Database connection and session management.
*   **`models/`**: SQLAlchemy models defining the schema for `Stack`, `Project`, and `Contact`.
*   **`seed.py`** (or initialization logic in `app.py`): Populates the database with initial data on first run.

### API Endpoints
*   `GET /api/portfolio`: Returns a JSON object containing:
    *   `stack`: List of technologies.
    *   `projects`: List of GitHub project placeholders.
    *   `contacts`: List of contact information.

### Frontend
*   **`templates/index.html`**: Main page structure.
*   **`static/`**:
    *   `css/`: Stylesheets.
    *   `js/`: Client-side logic and API fetching.
    *   `icons/`: SVG or image icons.

## 3. Implementation Roadmap

### Phase 1: Backend & Database (Current)
*   Set up Flask environment with `uv`.
*   Implement SQLAlchemy models and SQLite database.
*   Create the `/api/portfolio` endpoint.
*   Implement automatic database seeding.
*   Verify API response.

### Phase 2: Frontend Foundation
*   Create basic HTML/CSS layout.
*   Implement JS to fetch and display data from the API.

### Phase 3: 3D Integration (Future)
*   Integrate Three.js/R3F into the frontend.
*   Animate 3D elements based on API data.

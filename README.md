# Freshman Guide | RRCE Student Portal

A responsive, full-stack Student Portal & Freshman Guide backed by a relational **SQLite** database (`node:sqlite`, zero external dependencies).

## Quick Start

```bash
npm start
```

Then open [http://localhost:3000](http://localhost:3000) in your browser.

On first run, `data/portal.db` is automatically created from `db/schema.sql` and populated with sample departments, faculty, timetables, notices, clubs, contacts, and demo accounts.

## Demo Accounts

- **Student**: Admission No `RRCE2026CSE001` · Password `student123`
- **Admin**: Admission No `ADMIN001` · Password `admin123`

## Database Schema (`db/schema.sql`)

- `departments`: Engineering branches, HODs, building blocks, intake
- `students`: Student profiles with salted `scrypt` password hashes
- `sessions`: Token-based authentication sessions
- `faculty`: Faculty directory linked to `departments`
- `timetable_slots`: Weekly Mon–Sat period schedule by department, semester, and section
- `updates`: Campus announcements by category (`Academic`, `Students`, `Events`, `Exams`)
- `clubs` & `club_memberships`: Many-to-many student club memberships
- `study_tasks`: Personal student assignments and due dates
- `guide_progress`: Beginner's Guide 5-step onboarding tracker
- `contacts` & `resources`: Emergency helplines, administration offices, and learning links

## Running Tests

```bash
npm test
```

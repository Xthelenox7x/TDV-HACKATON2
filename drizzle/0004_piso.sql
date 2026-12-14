CREATE TABLE operator_profiles (username TEXT PRIMARY KEY REFERENCES users(username), display_name TEXT NOT NULL, employee_code TEXT NOT NULL UNIQUE, shift TEXT NOT NULL, supervisor TEXT REFERENCES users(username), daily_goal INTEGER, unit TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE work_assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, commercial_id INTEGER REFERENCES commercial_requests(id), operator TEXT NOT NULL REFERENCES users(username), supervisor TEXT NOT NULL REFERENCES users(username), area TEXT NOT NULL, product TEXT NOT NULL, operation TEXT NOT NULL, lot TEXT NOT NULL, machine TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>0), unit TEXT NOT NULL, priority TEXT NOT NULL CHECK(priority IN ('Normal','Alta','Urgente')), deadline TEXT NOT NULL, instructions TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Asignada' CHECK(status IN ('Asignada','En proceso','Pausada','Bloqueada','Pendiente de validación','Validada','Observada')), effective_ms INTEGER NOT NULL DEFAULT 0, interrupted_ms INTEGER NOT NULL DEFAULT 0, state_since TEXT NOT NULL, created_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE INDEX work_by_operator ON work_assignments(operator,status);
--> statement-breakpoint
CREATE TABLE floor_records (id INTEGER PRIMARY KEY AUTOINCREMENT, request_key TEXT NOT NULL UNIQUE, assignment_id INTEGER NOT NULL REFERENCES work_assignments(id), author TEXT NOT NULL REFERENCES users(username), kind TEXT NOT NULL CHECK(kind IN ('produccion','calidad','merma','maquinaria','materiales')), quantity REAL NOT NULL DEFAULT 0, defective REAL NOT NULL DEFAULT 0, details TEXT NOT NULL CHECK(json_valid(details)), status TEXT NOT NULL, incident_code TEXT REFERENCES incidents(code), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX floor_by_assignment ON floor_records(assignment_id,kind);
--> statement-breakpoint
CREATE TABLE floor_events (id INTEGER PRIMARY KEY AUTOINCREMENT, operator TEXT NOT NULL REFERENCES users(username), actor TEXT NOT NULL REFERENCES users(username), assignment_id INTEGER REFERENCES work_assignments(id), kind TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT);
--> statement-breakpoint
CREATE TABLE attendance (id INTEGER PRIMARY KEY AUTOINCREMENT, operator TEXT NOT NULL REFERENCES users(username), day TEXT NOT NULL, shift TEXT NOT NULL, clock_in TEXT NOT NULL, clock_out TEXT, UNIQUE(operator,day));
--> statement-breakpoint
CREATE TABLE technical_sheets (code TEXT PRIMARY KEY, area TEXT NOT NULL, title TEXT NOT NULL, revision INTEGER NOT NULL, details TEXT NOT NULL CHECK(json_valid(details)), updated_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);

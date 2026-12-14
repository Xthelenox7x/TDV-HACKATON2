CREATE TABLE commercial_accounts (username TEXT PRIMARY KEY REFERENCES users(username), role TEXT NOT NULL CHECK(role IN ('cliente','planeamiento')));
--> statement-breakpoint
CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT NOT NULL, price_cents INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE commercial_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL REFERENCES users(username), company TEXT NOT NULL, ruc TEXT NOT NULL, dni TEXT NOT NULL, contact TEXT NOT NULL, items TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pendiente', version INTEGER NOT NULL DEFAULT 1, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, accepted_at TEXT, sequence INTEGER UNIQUE, production_code TEXT);
--> statement-breakpoint
CREATE TABLE commercial_events (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES commercial_requests(id), actor TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL);

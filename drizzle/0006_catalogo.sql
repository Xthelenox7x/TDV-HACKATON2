CREATE TABLE catalog_models (product_id TEXT PRIMARY KEY REFERENCES products(id), category TEXT NOT NULL, silhouette TEXT NOT NULL, size_system TEXT NOT NULL, attributes TEXT NOT NULL CHECK(json_valid(attributes)), active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE catalog_extras (code TEXT PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents>=0));
--> statement-breakpoint
CREATE TABLE catalog_discounts (minimum INTEGER PRIMARY KEY, percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 50));
--> statement-breakpoint
CREATE TABLE catalog_settings (id INTEGER PRIMARY KEY CHECK(id=1), usd_rate INTEGER NOT NULL CHECK(usd_rate>0), packaging_cents INTEGER NOT NULL DEFAULT 0, shipping_cents INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
ALTER TABLE commercial_requests ADD COLUMN configuration TEXT;
--> statement-breakpoint
ALTER TABLE commercial_requests ADD COLUMN quote_at TEXT;
--> statement-breakpoint
ALTER TABLE commercial_requests ADD COLUMN quote_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX commercial_quote_key ON commercial_requests(quote_key) WHERE quote_key IS NOT NULL;
--> statement-breakpoint
CREATE TABLE quote_documents (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES commercial_requests(id), revision INTEGER NOT NULL, snapshot TEXT NOT NULL CHECK(json_valid(snapshot)), created_at TEXT NOT NULL, UNIQUE(request_id,revision));
--> statement-breakpoint
CREATE TABLE commercial_attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES commercial_requests(id), name TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, item_ref TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE seed_runs (id TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE users (
  username TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('operario','supervisor','planeamiento')),
  area TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE procedures (
  code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0), category TEXT NOT NULL, area TEXT NOT NULL,
  title TEXT NOT NULL, section TEXT NOT NULL, issued_on TEXT NOT NULL, keywords TEXT NOT NULL CHECK(json_valid(keywords)),
  steps TEXT NOT NULL CHECK(json_valid(steps)), PRIMARY KEY(code, revision)
);
--> statement-breakpoint
CREATE TABLE responsibility_rules (
  matrix_code TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0), category TEXT NOT NULL, area TEXT NOT NULL,
  responsible_role TEXT NOT NULL, issued_on TEXT NOT NULL, PRIMARY KEY(matrix_code, revision, category, area)
);
--> statement-breakpoint
CREATE TABLE orders (
  code TEXT PRIMARY KEY, product TEXT NOT NULL, eta TEXT, updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, changed_by TEXT REFERENCES users(username), change_note TEXT
);
--> statement-breakpoint
CREATE TABLE order_stages (
  order_code TEXT NOT NULL REFERENCES orders(code), position INTEGER NOT NULL, name TEXT NOT NULL,
  area TEXT NOT NULL, segment TEXT NOT NULL CHECK(segment IN ('Hilo','Tela','Prenda','Logística')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 100),
  changed_by TEXT REFERENCES users(username), changed_at TEXT, change_note TEXT, PRIMARY KEY(order_code, position)
);
--> statement-breakpoint
CREATE TABLE incidents (
  code TEXT PRIMARY KEY, category TEXT NOT NULL, area TEXT NOT NULL, author TEXT NOT NULL REFERENCES users(username),
  lot TEXT, original_description TEXT NOT NULL, description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Reportada' CHECK(status IN ('Reportada','En revisión','Cerrada')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  changed_by TEXT NOT NULL REFERENCES users(username), change_note TEXT NOT NULL, resolution TEXT
);
--> statement-breakpoint
CREATE INDEX incident_listing ON incidents(area, status, updated_at);
--> statement-breakpoint
CREATE INDEX incident_owner ON incidents(author, area, updated_at);
--> statement-breakpoint
CREATE TABLE change_history (
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL CHECK(entity IN ('incident','order')), entity_code TEXT NOT NULL,
  action TEXT NOT NULL, author TEXT NOT NULL REFERENCES users(username), occurred_at TEXT NOT NULL,
  previous_value TEXT, new_value TEXT NOT NULL, reason TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX history_record ON change_history(entity, entity_code, id);
--> statement-breakpoint
CREATE TRIGGER incident_created AFTER INSERT ON incidents
BEGIN
  INSERT INTO change_history(entity, entity_code, action, author, occurred_at, new_value, reason)
  VALUES ('incident', NEW.code, 'Registro', NEW.author, NEW.created_at, NEW.status, NEW.change_note);
END;
--> statement-breakpoint
CREATE TRIGGER incident_changed AFTER UPDATE OF description, status ON incidents
WHEN OLD.description IS NOT NEW.description OR OLD.status IS NOT NEW.status
BEGIN
  INSERT INTO change_history(entity, entity_code, action, author, occurred_at, previous_value, new_value, reason)
  VALUES ('incident', NEW.code, CASE WHEN OLD.status IS NOT NEW.status THEN 'Estado' ELSE 'Descripción' END,
    NEW.changed_by, NEW.updated_at, CASE WHEN OLD.status IS NOT NEW.status THEN OLD.status ELSE OLD.description END,
    CASE WHEN OLD.status IS NOT NEW.status THEN NEW.status ELSE NEW.description END, NEW.change_note);
END;
--> statement-breakpoint
CREATE TRIGGER stage_changed AFTER UPDATE OF progress ON order_stages WHEN OLD.progress IS NOT NEW.progress
BEGIN
  UPDATE orders SET version = version + 1, updated_at = NEW.changed_at WHERE code = NEW.order_code;
  INSERT INTO change_history(entity, entity_code, action, author, occurred_at, previous_value, new_value, reason)
  VALUES ('order', NEW.order_code, 'Avance · ' || NEW.name, NEW.changed_by, NEW.changed_at, OLD.progress || ' %', NEW.progress || ' %', NEW.change_note);
END;
--> statement-breakpoint
CREATE TRIGGER eta_changed AFTER UPDATE OF eta ON orders WHEN OLD.eta IS NOT NEW.eta
BEGIN
  INSERT INTO change_history(entity, entity_code, action, author, occurred_at, previous_value, new_value, reason)
  VALUES ('order', NEW.code, 'Entrega estimada', NEW.changed_by, NEW.updated_at, OLD.eta, COALESCE(NEW.eta, 'Sin fecha estimada'), NEW.change_note);
END;

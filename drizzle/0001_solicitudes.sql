ALTER TABLE orders ADD COLUMN specifications TEXT CHECK(specifications IS NULL OR json_valid(specifications));
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN requested_by TEXT REFERENCES users(username);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN accepted_at TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN accepted_by TEXT REFERENCES users(username);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN request_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX orders_request_key ON orders(request_key) WHERE request_key IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER order_requested AFTER INSERT ON orders WHEN NEW.requested_by IS NOT NULL
BEGIN
  INSERT INTO change_history(entity,entity_code,action,author,occurred_at,new_value,reason)
  VALUES ('order',NEW.code,'Solicitud',NEW.requested_by,NEW.updated_at,'Por aceptar','Solicitud de producción simulada');
END;
--> statement-breakpoint
CREATE TRIGGER order_accepted AFTER UPDATE OF accepted_at ON orders
WHEN OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL AND NEW.requested_by IS NOT NULL
BEGIN
  INSERT INTO change_history(entity,entity_code,action,author,occurred_at,previous_value,new_value,reason)
  VALUES ('order',NEW.code,'Aceptación',NEW.accepted_by,NEW.accepted_at,'Por aceptar','Por iniciar','Solicitud aceptada por Supervisión');
END;

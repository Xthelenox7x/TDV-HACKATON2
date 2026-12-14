ALTER TABLE orders ADD COLUMN started_at TEXT;
--> statement-breakpoint
CREATE TRIGGER order_started AFTER UPDATE OF started_at ON orders
WHEN OLD.started_at IS NULL AND NEW.started_at IS NOT NULL
BEGIN
  INSERT INTO change_history(entity,entity_code,action,author,occurred_at,previous_value,new_value,reason)
  VALUES ('order',NEW.code,'Inicio',NEW.changed_by,NEW.started_at,'Por iniciar','En proceso','Liberación simulada por Supervisión');
END;

CREATE TRIGGER floor_incident_notice AFTER UPDATE OF status ON incidents
WHEN OLD.status <> NEW.status AND NEW.author IN (SELECT username FROM operator_profiles)
BEGIN
  INSERT INTO floor_events(operator,actor,assignment_id,kind,message,created_at)
  VALUES(NEW.author,NEW.changed_by,(SELECT assignment_id FROM floor_records WHERE incident_code=NEW.code LIMIT 1),'Incidencia',NEW.code||' · '||NEW.status||' · '||NEW.change_note,NEW.updated_at);
END;
--> statement-breakpoint
CREATE TRIGGER floor_incident_created_notice AFTER INSERT ON incidents
WHEN NEW.author IN (SELECT username FROM operator_profiles)
BEGIN
  INSERT INTO floor_events(operator,actor,kind,message,created_at)
  VALUES(NEW.author,NEW.author,'Incidencia',NEW.code||' · Reportada',NEW.created_at);
END;

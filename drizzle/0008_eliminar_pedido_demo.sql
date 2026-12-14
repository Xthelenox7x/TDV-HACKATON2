-- Eliminación explícita del pedido de demostración P001 solicitado por el titular.
-- El filtro exige el ID, correlativo, empresa y ausencia de orden de producción.
DELETE FROM commercial_attachments
WHERE request_id IN (SELECT id FROM commercial_requests WHERE id=1 AND sequence=1 AND company='SEBAS CHERO DE CHEROS SAC' AND production_code IS NULL AND NOT EXISTS(SELECT 1 FROM work_assignments WHERE commercial_id=commercial_requests.id));
--> statement-breakpoint
DELETE FROM quote_documents
WHERE request_id IN (SELECT id FROM commercial_requests WHERE id=1 AND sequence=1 AND company='SEBAS CHERO DE CHEROS SAC' AND production_code IS NULL AND NOT EXISTS(SELECT 1 FROM work_assignments WHERE commercial_id=commercial_requests.id));
--> statement-breakpoint
DELETE FROM commercial_events
WHERE request_id IN (SELECT id FROM commercial_requests WHERE id=1 AND sequence=1 AND company='SEBAS CHERO DE CHEROS SAC' AND production_code IS NULL AND NOT EXISTS(SELECT 1 FROM work_assignments WHERE commercial_id=commercial_requests.id));
--> statement-breakpoint
DELETE FROM commercial_requests
WHERE id=1 AND sequence=1 AND company='SEBAS CHERO DE CHEROS SAC' AND production_code IS NULL AND NOT EXISTS(SELECT 1 FROM work_assignments WHERE commercial_id=commercial_requests.id);

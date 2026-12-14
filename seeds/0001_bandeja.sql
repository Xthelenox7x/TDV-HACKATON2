UPDATE orders SET specifications = CASE code
  WHEN '9090' THEN '{"type":"Liso","size":"M","neck":"Redondo","color":"Terracota","quantity":120,"finishes":[]}'
  WHEN '9091' THEN '{"type":"Rayado","size":"L","neck":"Redondo","color":"Piedra","quantity":80,"finishes":[]}'
  WHEN '9124' THEN '{"type":"Estampado","size":"S","neck":"Redondo","color":"Natural","quantity":60,"finishes":[]}'
  WHEN '9201' THEN '{"type":"Liso","size":"M","neck":"Redondo","color":"Carbón","quantity":100,"finishes":["Bordado","Lavado"]}'
  END
WHERE code IN ('9090','9091','9124','9201') AND specifications IS NULL;
--> statement-breakpoint
INSERT OR IGNORE INTO orders(code,product,eta,updated_at,specifications,requested_by,accepted_at,accepted_by) VALUES
 ('9301','Polo piqué',NULL,'2026-12-14T16:30:00Z','{"type":"Piqué","size":"L","neck":"Camisa","color":"Natural","quantity":40,"finishes":[]}','planeamiento',NULL,NULL),
 ('9302','Polo liso',NULL,'2026-12-14T16:28:00Z','{"type":"Liso","size":"XS","neck":"En V","color":"Terracota","quantity":30,"finishes":[]}','planeamiento','2026-12-14T16:28:00Z','supervisor'),
 ('9303','Polo liso','2026-12-14','2026-12-14T16:00:00Z','{"type":"Liso","size":"XL","neck":"Redondo","color":"Carbón","quantity":55,"finishes":[]}',NULL,NULL,NULL);
--> statement-breakpoint
INSERT OR IGNORE INTO order_stages(order_code,position,name,area,segment,progress)
SELECT sample.code, route.position, route.name, route.area, route.segment, CASE WHEN sample.code='9303' THEN 100 ELSE 0 END
FROM orders sample CROSS JOIN order_stages route
WHERE sample.code IN ('9301','9302','9303') AND route.order_code='9090';

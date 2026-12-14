INSERT OR IGNORE INTO users(username, role, area) VALUES
 ('operario','operario','Tintorería'), ('supervisor','supervisor','Tintorería'), ('planeamiento','planeamiento','Empresa cliente');
--> statement-breakpoint
INSERT OR IGNORE INTO procedures(code,revision,category,area,title,section,issued_on,keywords,steps) VALUES
 ('PO-TIN-01',1,'Curva de teñido','Tintorería','Registro ante una desviación en la curva de teñido','3. Registro y comunicación','2026-12-01','[["curva","desviacion","desvia","desvio","temperatura"],["tenido","tintoreria","curva","temperatura"]]','["Registra el lote, la hora y la desviación observada.","Comunica el registro al Supervisor de Tintorería del turno."]'),
 ('PO-TIN-02',1,'Diferencia de tono','Tintorería','Registro de diferencias de tono','2. Identificación de la muestra','2026-12-01','[["tono","color","tonalidad"],["diferencia","diferente","desviacion","discrepancia","variacion"]]','["Identifica el lote y registra la diferencia observada.","Envía la observación al Supervisor de Tintorería para revisión."]'),
 ('PO-TIN-03',1,'Otro incidente','Tintorería','Registro general de incidencias de Tintorería','1. Datos mínimos del reporte','2026-12-01','[["incidencia","incidente"],["general","otro"]]','["Describe el hallazgo, el lugar y la hora.","Comunica el reporte al Supervisor de Tintorería."]');
--> statement-breakpoint
INSERT OR IGNORE INTO responsibility_rules(matrix_code,revision,category,area,responsible_role,issued_on) VALUES
 ('MI-TIN-01',1,'Curva de teñido','Tintorería','Supervisor de Tintorería','2026-12-01'),
 ('MI-TIN-01',1,'Diferencia de tono','Tintorería','Supervisor de Tintorería','2026-12-01'),
 ('MI-TIN-01',1,'Otro incidente','Tintorería','Supervisor de Tintorería','2026-12-01');
--> statement-breakpoint
INSERT OR IGNORE INTO orders(code,product,eta,updated_at) VALUES
 ('9090','Polo liso','2026-12-16','2026-12-14T16:15:00Z'),
 ('9091','Polo rayado',NULL,'2026-12-14T16:05:00Z'),
 ('9124','Polo estampado','2026-12-18','2026-12-14T16:10:00Z'),
 ('9201','Polo con bordado y lavado',NULL,'2026-12-14T16:25:00Z');
--> statement-breakpoint
INSERT OR IGNORE INTO order_stages(order_code,position,name,area,segment,progress) VALUES
 ('9090',1,'Materia prima','Almacén','Hilo',100), ('9090',2,'Tejeduría','Tejeduría','Tela',100),
 ('9090',3,'Tintorería y acabado de tela','Tintorería','Tela',80), ('9090',4,'Corte','Corte','Prenda',0),
 ('9090',5,'Costura','Costura','Prenda',0), ('9090',6,'Acabado de prenda','Acabado','Prenda',0),
 ('9090',7,'Empaque','Empaque','Logística',0), ('9090',8,'Despacho','Despacho','Logística',0),
 ('9091',1,'Materia prima','Almacén','Hilo',100), ('9091',2,'Tintorería de hilo','Tintorería','Hilo',100),
 ('9091',3,'Tejeduría','Tejeduría','Tela',55), ('9091',4,'Corte','Corte','Prenda',0),
 ('9091',5,'Costura','Costura','Prenda',0), ('9091',6,'Acabado de prenda','Acabado','Prenda',0),
 ('9091',7,'Empaque','Empaque','Logística',0), ('9091',8,'Despacho','Despacho','Logística',0),
 ('9124',1,'Materia prima','Almacén','Hilo',100), ('9124',2,'Tejeduría','Tejeduría','Tela',100),
 ('9124',3,'Tintorería y acabado de tela','Tintorería','Tela',100), ('9124',4,'Estampado de tela','Estampado','Tela',60),
 ('9124',5,'Corte','Corte','Prenda',0), ('9124',6,'Costura','Costura','Prenda',0),
 ('9124',7,'Acabado de prenda','Acabado','Prenda',0), ('9124',8,'Empaque','Empaque','Logística',0), ('9124',9,'Despacho','Despacho','Logística',0),
 ('9201',1,'Materia prima','Almacén','Hilo',100), ('9201',2,'Tejeduría','Tejeduría','Tela',100),
 ('9201',3,'Tintorería y acabado de tela','Tintorería','Tela',100), ('9201',4,'Corte','Corte','Prenda',100),
 ('9201',5,'Bordado de piezas','Bordado','Prenda',35), ('9201',6,'Costura','Costura','Prenda',0),
 ('9201',7,'Lavandería de prenda','Lavandería','Prenda',0), ('9201',8,'Acabado de prenda','Acabado','Prenda',0),
 ('9201',9,'Empaque','Empaque','Logística',0), ('9201',10,'Despacho','Despacho','Logística',0);

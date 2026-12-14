INSERT OR IGNORE INTO users(username,role,area) VALUES ('cliente','planeamiento','Empresa cliente');
--> statement-breakpoint
INSERT OR IGNORE INTO commercial_accounts VALUES ('cliente','cliente'),('planeamiento','planeamiento');
--> statement-breakpoint
UPDATE users SET area='Planeamiento' WHERE username='planeamiento';
--> statement-breakpoint
INSERT OR IGNORE INTO products VALUES ('liso','Polo algodón liso',1500),('rayado','Polo rayado',1900),('pique','Polo piqué',2400),('estampado','Polo estampado',2200),('bordado','Polo bordado',2800);

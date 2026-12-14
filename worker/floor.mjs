const floorUnits=['kg','unidades','metros','rollos'];
const floorDefects={
 'Tintorería':['Diferencia de tono','Manchas','Desviación de temperatura','Desviación de pH','Contaminación','Variación dimensional','Otros'],
 'Tejeduría':['Defecto de tejido','Agujeros','Contaminación','Otros'],
 'Corte':['Variación dimensional','Corte defectuoso','Otros'],
 'Confección':['Defecto de costura','Manchas','Otros'],
 'Acabado':['Problema de acabado','Etiquetado','Otros']
};
const floorPauses=['Falla de maquinaria','Falta de materiales','Problemas de calidad','Espera de instrucciones','Mantenimiento','Cambio de lote','Descanso autorizado','Otros'];
const floorDay=()=>new Date(Date.now()-5*3600000).toISOString().slice(0,10);
const floorCode=id=>'OT-'+String(id).padStart(3,'0');
const floorNow=()=>new Date().toISOString();
function floorEvent(db,o,actor,id,kind,message,now){return sql(db,'INSERT INTO floor_events(operator,actor,assignment_id,kind,message,created_at) VALUES(?,?,?,?,?,?)',o,actor,id,kind,message,now);}
async function floorApi(request,db,user,url){
 const role=user.role,op=role==='operario',sup=role==='supervisor',plan=role==='planeamiento';
 if(!op&&!sup&&!plan)return json({error:'Acceso operativo restringido.'},403);
 const path=url.pathname.replace(/\/+$/,''),now=floorNow(),day=floorDay();
 const scope=op?'w.operator=?':sup?'w.area=?':'w.commercial_id IS NOT NULL',args=op?[user.username]:sup?[user.area]:[];
 if(path==='/api/floor'&&request.method==='GET'){
  const orders=await rows(db,`SELECT w.*, COALESCE((SELECT SUM(quantity) FROM floor_records f WHERE f.assignment_id=w.id AND f.kind='produccion'),0) produced,COALESCE((SELECT SUM(defective) FROM floor_records f WHERE f.assignment_id=w.id AND f.kind='produccion'),0) defective, c.sequence FROM work_assignments w LEFT JOIN commercial_requests c ON c.id=w.commercial_id WHERE ${scope} ORDER BY w.id DESC`,...args);
  if(plan)return json({orders:orders.map(({id,commercial_id,area,product,operation,target,unit,status,produced,sequence})=>({id,commercial_id,area,product,operation,target,unit,status,produced,sequence})),accepted:await rows(db,"SELECT id,sequence,company,items,production_code FROM commercial_requests WHERE status='Aceptado' ORDER BY id DESC")});
  const records=await rows(db,`SELECT f.*,i.status incident_status FROM floor_records f JOIN work_assignments w ON w.id=f.assignment_id LEFT JOIN incidents i ON i.code=f.incident_code WHERE ${scope} ORDER BY f.id DESC`,...args);
  const events=await rows(db,op?'SELECT * FROM floor_events WHERE operator=? ORDER BY id DESC LIMIT 300':'SELECT e.* FROM floor_events e LEFT JOIN work_assignments w ON w.id=e.assignment_id WHERE w.area=? ORDER BY e.id DESC LIMIT 300',op?user.username:user.area);
  const incidents=await rows(db,op?'SELECT code,category,status,updated_at FROM incidents WHERE author=? ORDER BY updated_at DESC':'SELECT code,category,status,updated_at FROM incidents WHERE area=? ORDER BY updated_at DESC',op?user.username:user.area);
  const profile=op?await sql(db,'SELECT * FROM operator_profiles WHERE username=?',user.username).first():null;
  const attendance=op?await rows(db,'SELECT * FROM attendance WHERE operator=? ORDER BY day DESC',user.username):[];
  const sheets=await rows(db,'SELECT * FROM technical_sheets WHERE area=? AND active=1',user.area);
  const accepted=sup?await rows(db,"SELECT id,sequence,company,items,production_code FROM commercial_requests WHERE status='Aceptado' AND production_code IS NOT NULL ORDER BY id DESC"):[];
  const operators=sup?await rows(db,"SELECT u.username,u.area,p.display_name FROM users u LEFT JOIN operator_profiles p ON p.username=u.username WHERE u.role='operario' AND u.area=?",user.area):[];
  const procedures=await rows(db,latestProcedures,user.area);
  return json({orders,records:records.map(r=>({...r,details:JSON.parse(r.details)})),events,incidents,profile,attendance,sheets:sheets.map(s=>({...s,details:JSON.parse(s.details)})),accepted,operators,procedures:procedures.map(p=>({code:p.code,title:p.title,category:p.category,revision:p.revision})),defects:floorDefects[user.area]||['Otros'],pauses:floorPauses,day});
 }
 if(!['POST','PATCH'].includes(request.method))return json({error:'Operación no disponible'},405);
 const x=await request.json().catch(()=>null);if(!x)return json({error:'Datos inválidos'},400);
 if(path==='/api/floor/release'&&plan){
  const r=await sql(db,"UPDATE commercial_requests SET production_code='FAB-'||printf('%03d',sequence) WHERE id=? AND status='Aceptado' AND production_code IS NULL",Number(x.id)).run();
  return r.meta.changes?json({ok:true}):json({error:'El pedido ya fue liberado o no está aceptado.'},409);
 }
 if(path==='/api/floor/assign'&&sup){
  const assigned=await getUser(db,String(x.operator));const commercial=await sql(db,"SELECT id,items FROM commercial_requests WHERE id=? AND status='Aceptado' AND production_code IS NOT NULL",Number(x.commercial_id)).first();
  const product=trimText(x.product,100),operation=trimText(x.operation,100),lot=trimText(x.lot,60),machine=trimText(x.machine,60),target=Number(x.target);
  if(!assigned||assigned.role!=='operario'||assigned.area!==user.area||!product||!operation||!lot||!machine||!Number.isSafeInteger(target)||target<1||target>1000000||!floorUnits.includes(x.unit)||!['Normal','Alta','Urgente'].includes(x.priority)||!validDate(x.deadline)||(x.commercial_id&&!commercial))return json({error:'Revisa los datos y el pedido liberado.'},400);
  if(commercial&&!JSON.parse(commercial.items).some(i=>i.name===product))return json({error:'Selecciona un producto del pedido liberado.'},400);
  const instructions=String(x.instructions||'').slice(0,500);
  await db.batch([sql(db,'INSERT INTO work_assignments(commercial_id,operator,supervisor,area,product,operation,lot,machine,target,unit,priority,deadline,instructions,state_since,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',commercial?.id??null,assigned.username,user.username,user.area,product,operation,lot,machine,target,x.unit,x.priority,x.deadline,instructions,now,now),sql(db,"INSERT INTO floor_events(operator,actor,assignment_id,kind,message,created_at) SELECT operator,?,id,'Orden','Nueva orden asignada',? FROM work_assignments WHERE operator=? AND created_at=? ORDER BY id DESC LIMIT 1",user.username,now,assigned.username,now)]);
  return json({ok:true},201);
 }
 if(path==='/api/floor/attendance'&&op){
  const profile=await sql(db,'SELECT shift FROM operator_profiles WHERE username=?',user.username).first();
  if(x.action==='in'){
   const result=await sql(db,'INSERT OR IGNORE INTO attendance(operator,day,shift,clock_in) VALUES(?,?,?,?)',user.username,day,profile?.shift||'Sin turno configurado',now).run();
   if(!result.meta.changes)return json({error:'Ya registraste el ingreso hoy.'},409);
  }else if(x.action==='out'){
   const result=await sql(db,'UPDATE attendance SET clock_out=? WHERE operator=? AND day=? AND clock_out IS NULL',now,user.username,day).run();
   if(!result.meta.changes)return json({error:'No hay ingreso abierto.'},409);
  }else return json({error:'Acción inválida'},400);
  return json({ok:true});
 }
 if(path==='/api/floor/read'&&op){await sql(db,'UPDATE floor_events SET read_at=? WHERE operator=? AND read_at IS NULL',now,user.username).run();return json({ok:true});}
 if(path==='/api/floor/review-quality'&&sup){
   const r=await sql(db,"SELECT f.*,w.operator,w.area FROM floor_records f JOIN work_assignments w ON w.id=f.assignment_id WHERE f.id=? AND f.kind='calidad' AND w.area=?",Number(x.id),user.area).first();
   const note=trimText(x.note,300);if(!r||r.status!=='Registrado'||!['Validado','Observado'].includes(x.status)||!note)return json({error:'Revisa el registro y la observación de calidad.'},409);
   await db.batch([sql(db,"UPDATE floor_records SET status=?,updated_at=? WHERE id=? AND status='Registrado'",x.status,now,r.id),floorEvent(db,r.operator,user.username,r.assignment_id,'Calidad',x.status+' · '+note,now)]);return json({ok:true});
 }
 if(path==='/api/floor/support'&&sup){
  const row=await sql(db,"SELECT f.*,w.operator,w.area FROM floor_records f JOIN work_assignments w ON w.id=f.assignment_id WHERE f.id=? AND f.kind='materiales' AND w.area=?",Number(x.id),user.area).first();
  if(!row)return json({error:'Solicitud no encontrada'},404);
  const allowed={'Pendiente':['En revisión','Rechazada'],'En revisión':['Aprobada','Rechazada'],'Aprobada':['En preparación'],'En preparación':['Entregada']};
  if(!allowed[row.status]?.includes(x.status))return json({error:'Cambio de estado inválido'},409);
  await db.batch([sql(db,'UPDATE floor_records SET status=?,updated_at=? WHERE id=? AND status=?',x.status,now,row.id,row.status),floorEvent(db,row.operator,user.username,row.assignment_id,'Materiales','Solicitud de materiales: '+x.status,now)]);return json({ok:true});
 }
 if(!op&&!sup)return json({error:'Acceso restringido'},403);
 const w=await sql(db,`SELECT w.* FROM work_assignments w WHERE w.id=? AND ${scope}`,Number(x.id),...args).first();
 if(!w)return json({error:'Orden no encontrada'},404);
 if(path==='/api/floor/state'){
  const action=String(x.action),reason=trimText(x.reason,300)||'';
  const transitions=op?{'Asignada':{iniciar:'En proceso'},'En proceso':{pausar:'Pausada',bloquear:'Bloqueada',finalizar:'Pendiente de validación'},'Pausada':{reanudar:'En proceso',bloquear:'Bloqueada'},'Observada':{reanudar:'En proceso'}}:{'Pendiente de validación':{validar:'Validada',observar:'Observada'},'Bloqueada':{liberar:'Pausada'}};
  const next=transitions[w.status]?.[action];if(!next||Number(x.version)!==w.version)return json({error:'La acción no está disponible para el estado actual. Actualiza.'},409);
  if(['pausar','bloquear','observar','liberar'].includes(action)&&!reason)return json({error:'Indica el motivo.'},400);
  if(action==='liberar'){const unresolved=await sql(db,"SELECT i.code FROM floor_records f JOIN incidents i ON i.code=f.incident_code WHERE f.assignment_id=? AND i.status<>'Cerrada' LIMIT 1",w.id).first();if(unresolved)return json({error:'Resuelve y cierra primero la incidencia de maquinaria con Supervisión.'},409);}
  if(action==='iniciar'||action==='reanudar'){const busy=await sql(db,"SELECT id FROM work_assignments WHERE operator=? AND status='En proceso' AND id<>?",w.operator,w.id).first();if(busy)return json({error:'Pausa o finaliza la orden activa primero.'},409);}
  if(action==='validar'){const pending=await sql(db,"SELECT id FROM floor_records WHERE assignment_id=? AND kind='calidad' AND status='Registrado' LIMIT 1",w.id).first();if(pending)return json({error:'Revisa primero los registros de calidad de esta orden.'},409);}
  if(action==='finalizar'||action==='validar'){const produced=await sql(db,"SELECT COALESCE(SUM(quantity-defective),0) AS good FROM floor_records WHERE assignment_id=? AND kind='produccion'",w.id).first();if(produced.good<w.target)return json({error:'Aún no se alcanzó la cantidad conforme objetivo.'},409);}
  const delta=Math.max(0,Date.parse(now)-Date.parse(w.state_since));
  const effective=w.effective_ms+(w.status==='En proceso'?delta:0),interrupted=w.interrupted_ms+(['Pausada','Bloqueada'].includes(w.status)?delta:0);
  const batch=await db.batch([sql(db,'UPDATE work_assignments SET status=?,effective_ms=?,interrupted_ms=?,state_since=?,version=version+1 WHERE id=? AND version=?',next,effective,interrupted,now,w.id,w.version),sql(db,"INSERT INTO floor_events(operator,actor,assignment_id,kind,message,created_at) SELECT operator,?,id,'Orden',?,? FROM work_assignments WHERE id=? AND version=? AND state_since=?",user.username,next+(reason?' · '+reason:''),now,w.id,w.version+1,now)]);
  return batch[0].meta.changes?json({ok:true}):json({error:'La orden cambió. Actualiza.'},409);
 }
 if(path==='/api/floor/record'&&op){
  const kind=x.kind,key=String(x.key||'');if(!['produccion','calidad','merma','maquinaria','materiales'].includes(kind)||!/^[-a-f0-9]{36}$/.test(key))return json({error:'Registro inválido'},400);
  const prior=await sql(db,'SELECT id FROM floor_records WHERE request_key=? AND author=?',key,user.username).first();if(prior)return json({ok:true});
  if(['produccion','calidad','merma'].includes(kind)&&w.status!=='En proceso')return json({error:'Inicia o reanuda la orden antes de registrar.'},409);
  if(['Validada','Pendiente de validación'].includes(w.status))return json({error:'La orden está cerrada para registros.'},409);
  const count=Number(x.quantity),defective=Number(x.defective||0);let quantity=['maquinaria'].includes(kind)?0:count;
  if(!Number.isFinite(quantity)||quantity<0||quantity>1000000||!Number.isFinite(defective)||defective<0||defective>quantity||(!['maquinaria'].includes(kind)&&quantity===0))return json({error:'Cantidad inválida'},400);
  const detail={note:String(x.note||'').slice(0,500),category:String(x.category||'').slice(0,100),material:String(x.material||'').slice(0,100),unit:['produccion','calidad'].includes(kind)?w.unit:String(x.unit||w.unit),priority:String(x.priority||'Normal'),consumed:Number(x.consumed||0),machine:w.machine,lot:w.lot};
  if(kind==='calidad'&&!((floorDefects[user.area]||['Otros']).includes(detail.category)||defective===0))return json({error:'Selecciona un defecto del área.'},400);
  if(kind==='merma'&&(!detail.material||!floorUnits.includes(detail.unit)||!Number.isFinite(detail.consumed)||detail.consumed<quantity||detail.consumed<=0))return json({error:'Indica material, unidad y consumo válido.'},400);
  if(kind==='materiales'&&(!detail.material||!floorUnits.includes(detail.unit)))return json({error:'Indica material y unidad.'},400);
  if(kind==='maquinaria'&&!detail.note)return json({error:'Describe la falla.'},400);
  if(['produccion','calidad'].includes(kind)&&['unidades','rollos'].includes(w.unit)&&(!Number.isInteger(quantity)||!Number.isInteger(defective)))return json({error:'La unidad requiere cantidades enteras.'},400);
  if(!['produccion','calidad'].includes(kind))x.defective=0;
  const code=kind==='maquinaria'?'INC-'+crypto.randomUUID().replace(/-/g,'').slice(0,16).toUpperCase():null;
  const statements=[];
  if(code)statements.push(sql(db,'INSERT INTO incidents(code,category,area,author,lot,original_description,description,created_at,updated_at,changed_by,change_note) VALUES(?,?,?,?,?,?,?,?,?,?,?)',code,'Otro incidente',user.area,user.username,w.lot,'Maquinaria '+w.machine+' · '+detail.priority+' · '+detail.note,'Maquinaria '+w.machine+' · '+detail.priority+' · '+detail.note,now,now,user.username,'Reporte de máquina'));
  statements.push(sql(db,'INSERT INTO floor_records(request_key,assignment_id,author,kind,quantity,defective,details,status,incident_code,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',key,w.id,user.username,kind,quantity,['produccion','calidad'].includes(kind)?defective:0,JSON.stringify(detail),kind==='materiales'?'Pendiente':kind==='maquinaria'?'Reportada':'Registrado',code,now,now));
  if(code&&(x.stopped||detail.priority==='Urgente')&&w.status==='En proceso')statements.push(sql(db,"UPDATE work_assignments SET status='Bloqueada',effective_ms=effective_ms+?,state_since=?,version=version+1 WHERE id=? AND status='En proceso'",Math.max(0,Date.parse(now)-Date.parse(w.state_since)),now,w.id));
  statements.push(floorEvent(db,w.operator,user.username,w.id,kind,'Registro de '+kind+(code?' · '+code:''),now));await db.batch(statements);return json({ok:true},201);
 }
 return json({error:'Operación no disponible'},404);
}

async function floorConsult(db,user,query){
 if(user.role!=='operario')return null;
 const q=normalizeQuery(query),code=q.match(/\bot[- ]?(\d{1,8})\b/);
 const answer=(title,guidance,tab)=>({kind:'floor_answer',title,guidance,tab,source:'Registros autorizados del portal operativo'});
 if(code||/\b(mi orden|orden actual|orden de trabajo|ordenes asignadas)\b/.test(q)){
  const list=await rows(db,'SELECT w.*,COALESCE((SELECT SUM(quantity-defective) FROM floor_records WHERE assignment_id=w.id AND kind=\'produccion\'),0) AS good FROM work_assignments w WHERE operator=? ORDER BY CASE status WHEN \'En proceso\' THEN 0 ELSE 1 END,id DESC',user.username);
  const w=code?list.find(w=>w.id===Number(code[1])):list.find(w=>w.status==='En proceso')||list.find(w=>!['Validada','Pendiente de validación'].includes(w.status));
  return answer('Orden de trabajo',w?floorCode(w.id)+' · '+w.product+' · '+w.status+' · Lote '+w.lot+' · '+w.good+' / '+w.target+' '+w.unit+' conformes.':'No hay una orden coincidente asignada a tu cuenta.','ordenes');
 }
 if(/\b(meta|rendimiento|productividad|cuanto me falta|produje|produccion de hoy)\b/.test(q)){
  const profile=await sql(db,'SELECT * FROM operator_profiles WHERE username=?',user.username).first();
  const prod=await sql(db,"SELECT COALESCE(SUM(f.quantity),0) total,COALESCE(SUM(f.defective),0) defective FROM floor_records f JOIN work_assignments w ON w.id=f.assignment_id WHERE f.author=? AND f.kind='produccion' AND w.unit=? AND substr(datetime(f.created_at,'-5 hours'),1,10)=?",user.username,profile?.unit||'',floorDay()).first();
  return answer('Rendimiento de hoy',prod.total+' '+(profile?.unit||'unidades')+' procesadas; '+(prod.total-prod.defective)+' conformes; '+prod.defective+' defectuosas. '+(profile?.daily_goal?'Meta: '+profile.daily_goal+'; faltan '+Math.max(0,profile.daily_goal-prod.total)+'.':'No hay una meta configurada.'),'rendimiento');
 }
 if(/\b(ficha tecnica|fichas tecnicas|especificaciones de mi orden)\b/.test(q)){const data=await rows(db,'SELECT code,title,revision FROM technical_sheets WHERE area=? AND active=1',user.area);return answer('Fichas autorizadas',data.map(s=>s.code+' · '+s.title+' · Rev. '+s.revision).join(' | ')||'No hay fichas vigentes en tu área.','fichas');}
 if(/\b(solicitud de materiales|mis materiales|estado de materiales|insumos)\b/.test(q)){const data=await rows(db,"SELECT details,status FROM floor_records WHERE author=? AND kind='materiales' ORDER BY id DESC LIMIT 8",user.username);return answer('Solicitudes de materiales',data.map(r=>JSON.parse(r.details).material+' · '+r.status).join(' | ')||'Aún no tienes solicitudes.','materiales');}
 if(/\b(mis incidencias|incidencias pendientes|incidencias abiertas)\b/.test(q)){const data=await rows(db,"SELECT code,category,status FROM incidents WHERE author=? AND status<>'Cerrada' ORDER BY updated_at DESC LIMIT 8",user.username);return answer('Incidencias abiertas',data.map(i=>i.code+' · '+i.category+' · '+i.status).join(' | ')||'No tienes incidencias abiertas.','reportes');}
 if(/\b(merma|desperdicio)\b/.test(q))return answer('Registrar merma','Comunica el desperdicio a Supervisión mediante Mis incidencias; indica material, cantidad, unidad y lote.','reportes');
 if(/\b(maquinaria|falla de maquina|equipo detenido)\b/.test(q))return answer('Reporte de maquinaria','Comunica la falla al supervisor de '+user.area+' mediante Mis incidencias, seleccionando Maquinaria. Si está detenida o existe una condición de riesgo, sigue el procedimiento oficial y espera autorización.','reportes');
 return null;
}

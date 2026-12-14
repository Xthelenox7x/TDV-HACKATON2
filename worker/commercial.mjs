const money = n => 'S/ '+(n/100).toFixed(2);
const orderNumber = n => 'P'+String(n).padStart(3,'0');
const invoiceNumber = n => 'F001-'+String(n).padStart(3,'0');
function commercialView(row){
 const items=JSON.parse(row.items), config=row.configuration?JSON.parse(row.configuration):null, pricing=config?.pricing;
 const subtotal=pricing?.taxable??items.reduce((s,i)=>s+i.quantity*i.unit,0), tax=pricing?.tax??Math.round(subtotal*.18);
 return {...row,items,config,pricing,currency:pricing?.currency||'PEN',quote:config?quoteCode(row.id):null,subtotal,tax,total:subtotal+tax,code:row.sequence?orderNumber(row.sequence):null,invoice:row.sequence?invoiceNumber(row.sequence):null,due:row.accepted_at?new Date(Date.parse(row.accepted_at)+15*86400000).toISOString().slice(0,10):null};
}
async function commercialItems(db, input){
 if(!Array.isArray(input)||!input.length||input.length>30) return null;
 const products=await rows(db,'SELECT * FROM products');
 const result=[];
 for(const x of input){
 const p=products.find(p=>p.id===x.product); const q=Number(x.quantity);
 if(!p||!Number.isSafeInteger(q)||q<1||q>10000||!['XS','S','M','L','XL','XXL'].includes(x.size)||typeof x.color!=='string'||!x.color.trim()||x.color.length>40) return null;
 result.push({product:p.id,name:p.name,quantity:q,size:x.size,color:x.color.trim(),unit:p.price_cents});
 }return result;
}
async function commercialApi(request,db,user,url){
 if(!['cliente','planeamiento'].includes(user.role))return json({error:'Acceso restringido'},403);
 const client=user.role==='cliente', now=new Date().toISOString();
 const path=url.pathname.replace(/\/+$/, '');
 if(path==='/api/commercial'&&request.method==='GET'){
 const records=await rows(db,'SELECT * FROM commercial_requests WHERE (?=0 OR client=?) ORDER BY id DESC',Number(client),user.username);
 const events=await rows(db,'SELECT e.* FROM commercial_events e JOIN commercial_requests r ON r.id=e.request_id WHERE (?=0 OR r.client=?) ORDER BY e.id DESC LIMIT 100',Number(client),user.username);
 const work=await rows(db, `SELECT w.commercial_id,w.status,w.area,w.product,w.target,w.unit,COALESCE((SELECT SUM(quantity-defective) FROM floor_records f WHERE f.assignment_id=w.id AND f.kind='produccion'),0) conforming FROM work_assignments w JOIN commercial_requests c ON c.id=w.commercial_id WHERE (?=0 OR c.client=?)`,Number(client),user.username);
 const documents=await rows(db,'SELECT d.id,d.request_id,d.revision,d.created_at FROM quote_documents d JOIN commercial_requests c ON c.id=d.request_id WHERE (?=0 OR c.client=?)',Number(client),user.username);
 const attachments=await rows(db,'SELECT a.id,a.request_id,a.name,a.mime,a.item_ref FROM commercial_attachments a JOIN commercial_requests c ON c.id=a.request_id WHERE (?=0 OR c.client=?)',Number(client),user.username);
 return json({records:records.map(r=>({...commercialView(r),work:work.filter(w=>w.commercial_id===r.id),documents:documents.filter(d=>d.request_id===r.id),attachments:attachments.filter(a=>a.request_id===r.id)})),products:await rows(db,'SELECT * FROM products ORDER BY price_cents'),events});
 }
 if(['/api/commercial','/api/commercial/solicitar'].includes(path)&&request.method==='POST'){
 if(!client)return json({error:'Ingresa con el usuario Cliente para registrar un pedido.'},403);
 const x=await request.json();
 let items,configuration=null;
 if(x.configs){try{const q=await configureQuote(db,x);items=q.items;configuration=q.configuration;}catch(e){return json({error:e.message},400);}}
 else items=await commercialItems(db,x.items);
 if(!items||!/^\d{11}$/.test(x.ruc)||!/^\d{8}$/.test(x.dni)||!trimText(x.company,120)||!trimText(x.contact,120))return json({error:'Completa razón social, RUC de 11 dígitos, DNI de 8 dígitos, solicitante y productos.'},400);
 if(configuration&&(!configuration.logistics.contactEmail.includes('@')||!configuration.logistics.phone||!configuration.logistics.billing||!configuration.logistics.delivery||!validDate(configuration.logistics.requiredDate)))return json({error:'Completa la información de contacto, dirección y fecha requerida.'},400);
 const key=configuration&&/^[-a-f0-9]{36}$/.test(x.key||'')?x.key:null;
 if(configuration&&!key)return json({error:'Identificador de solicitud inválido'},400);
 if(key){const old=await sql(db,'SELECT id FROM commercial_requests WHERE quote_key=? AND client=?',key,user.username).first();if(old)return json({ok:true,id:old.id});}
 await db.batch([sql(db,'INSERT INTO commercial_requests(client,company,ruc,dni,contact,items,created_at,updated_at,configuration,quote_key,status) VALUES(?,?,?,?,?,?,?,?,?,?,?)',user.username,x.company.trim(),x.ruc,x.dni,x.contact.trim(),JSON.stringify(items),now,now,configuration?JSON.stringify(configuration):null,key,configuration?'En revisión comercial':'Pendiente'),sql(db,'INSERT INTO commercial_events(request_id,actor,note,created_at) SELECT id,?,?,? FROM commercial_requests WHERE client=? AND created_at=? ORDER BY id DESC LIMIT 1',user.username,configuration?'Solicitud de cotización recibida':'Nueva solicitud recibida',now,user.username,now)]);
 const created=await sql(db,'SELECT id FROM commercial_requests WHERE client=? AND created_at=? ORDER BY id DESC LIMIT 1',user.username,now).first();
 return json({ok:true,id:created.id},201);
 }
 const doc=path.match(/^\/api\/commercial\/(attachments|quotes)\/(\d+)$/);
 if(doc&&request.method==='GET'){
   const table=doc[1]==='attachments'?'commercial_attachments':'quote_documents';
   const r=await sql(db,'SELECT d.*,c.client FROM '+table+' d JOIN commercial_requests c ON c.id=d.request_id WHERE d.id=?',Number(doc[2])).first();
   if(!r||(client&&r.client!==user.username))return json({error:'Documento no disponible'},404);
   if(doc[1]==='attachments')return new Response(Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),{headers:{'Content-Type':r.mime,'Content-Disposition':'attachment; filename="archivo-'+r.id+'.'+(r.mime==='application/pdf'?'pdf':r.mime==='image/png'?'png':'jpg')+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
   const snap=JSON.parse(r.snapshot);return new Response(invoicePdf({...snap,isQuote:true,quoteRevision:r.revision}),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="DEMO-'+snap.quote+'-V'+r.revision+'.pdf"','Cache-Control':'no-store'}});
 }
 const m=path.match(/^\/api\/commercial\/(\d+)(?:\/(pdf|cotizar|aceptar|rechazar|editar|adjuntar|logistica))?$/);
 if(!m)return json({error:'Operación no disponible'},404);
 const row=await sql(db,'SELECT * FROM commercial_requests WHERE id=?',Number(m[1])).first();
 if(!row||(client&&row.client!==user.username))return json({error:'Solicitud no encontrada'},404);
 if(m[2]==='adjuntar'&&request.method==='POST'&&client&&row.status==='En revisión comercial'){
   const x=await request.json(),data=String(x.data||''),mime=x.mime,name=catalogText(x.name,100);
   if(!name||!['application/pdf','image/png','image/jpeg'].includes(mime)||data.length>350000||!/^[-A-Za-z0-9+/=]+$/.test(data))return json({error:'Adjunta PDF, PNG o JPG de hasta 250 KB.'},400);
   let bytes;try{bytes=atob(data);}catch{return json({error:'Archivo inválido'},400);}
   if(!(mime==='application/pdf'?bytes.startsWith('%PDF-'):mime==='image/png'?bytes.charCodeAt(0)===137&&bytes.slice(1,4)==='PNG':bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216))return json({error:'El contenido del archivo no coincide con el formato.'},400);
   const n=await sql(db,'SELECT COUNT(*) AS n FROM commercial_attachments WHERE request_id=?',row.id).first();if(n.n>=8)return json({error:'Máximo 8 adjuntos por pedido.'},400);
   await sql(db,'INSERT INTO commercial_attachments(request_id,name,mime,data,item_ref,created_at) VALUES(?,?,?,?,?,?)',row.id,name,mime,data,catalogText(x.item_ref,100),now).run();return json({ok:true},201);
 }
 if(m[2]==='logistica'&&request.method==='POST'&&!client){
  const x=await request.json(),note=trimText(x.note,300);
  if(row.status!=='Aceptado'||!row.production_code||!note)return json({error:'Libera el pedido y documenta el cambio.'},409);
  const stage=row.fulfillment_stage||'Producción',next={'Producción':'Empaquetado','Empaquetado':'Listo para despacho','Listo para despacho':'Despachado','Despachado':'Entregado'}[stage];
  if(x.date){if(!validDate(x.date))return json({error:'Fecha comprometida inválida'},400);await db.batch([sql(db,'UPDATE commercial_requests SET committed_date=? WHERE id=?',x.date,row.id),sql(db,'INSERT INTO commercial_events(request_id,actor,note,created_at) VALUES(?,?,?,?)',row.id,user.username,'Fecha comprometida: '+x.date+' · '+note,now)]);return json({ok:true});}
  if(x.stage!==next)return json({error:'Transición logística no permitida.'},409);
  if(stage==='Producción'){const work=await rows(db,'SELECT product,status FROM work_assignments WHERE commercial_id=?',row.id),names=new Set(JSON.parse(row.items).map(i=>i.name));if(!work.length||work.some(w=>w.status!=='Validada')||[...names].some(n=>!work.some(w=>w.product===n)))return json({error:'Faltan órdenes validadas para uno o más modelos. Confirma la producción antes de empacar.'},409);}
  await db.batch([sql(db,'UPDATE commercial_requests SET fulfillment_stage=? WHERE id=? AND COALESCE(fulfillment_stage,\'Producción\')=?',next,row.id,stage),sql(db,'INSERT INTO commercial_events(request_id,actor,note,created_at) VALUES(?,?,?,?)',row.id,user.username,next+' · '+note,now)]);return json({ok:true});
 }
 if(m[2]==='pdf'&&request.method==='GET'&&row.status==='Aceptado'){
 return new Response(invoicePdf(commercialView(row)),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="DEMO-'+invoiceNumber(row.sequence)+'.pdf"','Cache-Control':'no-store'}});
 }
 if(!['PATCH','POST'].includes(request.method))return json({error:'Operación no disponible'},405);
 const x=await request.json(), action=m[2];
 const current=String(row.status).trim().toLowerCase();
 const enhanced=!!row.configuration;
 const allowed=enhanced?(client?current==='cotización emitida'&&['aceptar','rechazar'].includes(action):['en revisión comercial','cotización emitida'].includes(current)&&['cotizar','editar','rechazar'].includes(action)):
 client ? current==='contrapropuesta' && ['aceptar','rechazar'].includes(action) : action==='editar' ? ['pendiente','contrapropuesta'].includes(current) : current==='pendiente' && ['aceptar','rechazar'].includes(action);
 if(!allowed)return json({error:current==='aceptado'||current==='rechazado'?'El pedido ya está cerrado.':client?'Solo puedes responder una contrapropuesta de Planeamiento.':'La propuesta está a la espera de la respuesta del cliente.'},409);
 if(Number(x.version)!==Number(row.version))return json({error:'El pedido fue actualizado. Vuelve a abrirlo desde la bandeja.'},409);
 let status,items=row.items,configuration=row.configuration,quoteAt=row.quote_at,note=String(x.note??'').slice(0,300);
 if(enhanced&&['cotizar','editar'].includes(action)){
   try{if(x.configs){const q=await configureQuote(db,{configs:x.configs,logistics:x.logistics||JSON.parse(row.configuration).logistics});items=JSON.stringify(q.items);configuration=JSON.stringify(q.configuration);}}
   catch(e){return json({error:e.message},400);}
   if(JSON.parse(configuration).pricing.custom)return json({error:'Requiere cotización personalizada. Configura un precio válido para todos los modelos y verifica el tratamiento tributario antes de emitir.'},409);
   status='Cotización emitida';quoteAt=now;
 }else
 if(action==='editar'&&!client){const revised=await commercialItems(db,x.items);if(!revised)return json({error:'Revisa los productos'},400);items=JSON.stringify(revised);status='Contrapropuesta';}
 else if(action==='aceptar'){if(enhanced&&(!row.quote_at||Date.now()-Date.parse(row.quote_at)>15*86400000))return json({error:'La cotización venció. Solicita una revisión comercial.'},409);status='Aceptado';}
 else if(action==='rechazar')status='Rechazado';
 else return json({error:'Acción no permitida'},403);
 const batch=await db.batch([
 sql(db,`UPDATE commercial_requests SET status=?,items=?,configuration=?,quote_at=?,note=?,updated_at=?,version=version+1,accepted_at=CASE WHEN ?='Aceptado' THEN ? ELSE NULL END,sequence=CASE WHEN ?='Aceptado' THEN (SELECT COALESCE(MAX(sequence),0)+1 FROM commercial_requests) ELSE NULL END WHERE id=? AND version=?`,status,items,configuration,quoteAt,note,now,status,now,status,row.id,row.version),
 sql(db,'INSERT INTO commercial_events(request_id,actor,note,created_at) SELECT id,?,?,? FROM commercial_requests WHERE id=? AND version=? AND updated_at=?',user.username,status+(note?' · '+note:''),now,row.id,row.version+1,now)]);
 if(!batch[0].meta.changes)return json({error:'Solicitud actualizada por otro usuario'},409);
 if(status==='Cotización emitida'){
   const updated=await sql(db,'SELECT * FROM commercial_requests WHERE id=?',row.id).first();
   await sql(db,'INSERT OR IGNORE INTO quote_documents(request_id,revision,snapshot,created_at) VALUES(?,?,?,?)',row.id,updated.version,JSON.stringify(commercialView(updated)),now).run();
 }
 return json({ok:true});
}
function invoicePdf(r) {
  // All values come from the accepted order snapshot; this PDF is a simulation.
  const ink='0.075 0.085 0.085', orange='0.98 0.39 0.09', muted='0.34 0.37 0.38',
    lineColor='0.80 0.81 0.81', soft='0.96 0.96 0.95', white='1 1 1';
  const num=n=>Number(n).toFixed(2);
  const currency=n=>(r.currency==='USD'?'US$ ':'S/ ')+(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  // Helvetica WinAnsi encoding. Escape every byte that could alter PDF syntax.
  const escape=s=>[...String(s??'').normalize('NFC')].map(ch=>{
    const code=ch.codePointAt(0);
    if(code>=32&&code<=126)return ['(',')','\\'].includes(ch)?'\\'+ch:ch;
    if(code>=160&&code<=255)return '\\'+code.toString(8).padStart(3,'0');
    return '?';
  }).join('');
  const measure=(s,size,bold=false)=>[...String(s)].reduce((v,c)=>v+(/[ilI.,:;!|]/.test(c)?.25:/[MW@]/.test(c)?.84:/[A-ZÁÉÍÓÚÑ]/.test(c)?.68:/[0-9]/.test(c)?.56:c===' '?.28:.53),0)*size*(bold?1.035:1);
  const wrap=(s,max,size,bold=false)=>{
    const out=[];let part='';
    for(const token of String(s??'').split(/\s+/)){
      if(measure(part+' '+token,size,bold)>max&&part){out.push(part);part='';}
      for(const char of (part?' ':'')+token){if(part&&measure(part+char,size,bold)>max){out.push(part);part='';}part+=char;}
    }if(part)out.push(part);return out.length?out:[''];
  };
  const pages=[];
  const perPage=r.isQuote?4:10;
  const printItems=[...r.items];if(r.pricing?.shipping)printItems.push({name:'Servicio de envío',size:'',color:'',quantity:1,unit:r.pricing.shipping});if(r.pricing?.packaging)printItems.push({name:'Embalaje especial',size:'',color:'',quantity:1,unit:r.pricing.packaging});
  const count=Math.max(1,Math.ceil(printItems.length/perPage));
  for(let page=0;page<count;page++){
    const cmds=[];
    const rect=(x,y,w,h,color)=>cmds.push(color+' rg '+num(x)+' '+num(y)+' '+num(w)+' '+num(h)+' re f');
    const stroke=(x,y,x2,y2,color=lineColor,width=.6)=>cmds.push(color+' RG '+width+' w '+num(x)+' '+num(y)+' m '+num(x2)+' '+num(y2)+' l S');
    const text=(x,y,size,value,{bold=false,color=ink,align='left'}={})=>{
      const w=measure(value,size,bold);if(align==='right')x-=w;else if(align==='center')x-=w/2;
      cmds.push('BT /'+(bold?'F2':'F1')+' '+size+' Tf '+color+' rg 1 0 0 1 '+num(x)+' '+num(y)+' Tm ('+escape(value)+') Tj ET');
    };
    const mult=(x,y,size,value,width,opts={})=>{for(const [i,l] of wrap(value,width,size,opts.bold).entries())text(x,y-i*(size+3),size,l,opts);};
    // White page, subdued watermark, and TDV's orange symbol in vector form.
    rect(0,0,595,842,white);
    cmds.push('q 0.92 0.92 0.92 rg BT /F2 66 Tf 0.819 0.574 -0.574 0.819 75 235 Tm (SIMULACI'+escape('Ó')+'N) Tj ET Q');
    const cx=62,cy=775,rad=25,k=rad*.55228475;
    cmds.push(orange+' rg '+(cx+rad)+' '+cy+' m '+(cx+rad)+' '+(cy+k)+' '+(cx+k)+' '+(cy+rad)+' '+cx+' '+(cy+rad)+' c '+(cx-k)+' '+(cy+rad)+' '+(cx-rad)+' '+(cy+k)+' '+(cx-rad)+' '+cy+' c '+(cx-rad)+' '+(cy-k)+' '+(cx-k)+' '+(cy-rad)+' '+cx+' '+(cy-rad)+' c '+(cx+k)+' '+(cy-rad)+' '+(cx+rad)+' '+(cy-k)+' '+(cx+rad)+' '+cy+' c f');
    for(const [dx,dy] of [[-11,-11],[4,-11],[-3.5,-3.5],[-11,4],[4,4]])rect(cx+dx,cy+dy,8.5,8.5,'1 0.96 0.91');
    text(96,771,39,'TDV',{bold:true});text(97,751,12,'Textil del Valle');
    stroke(267,746,267,802,lineColor,1);
    rect(289,747,269,55,orange);rect(290,748,267,53,white);rect(290,776,267,25,ink);
    text(423.5,784,16,r.isQuote?'COTIZACIÓN SIMULADA':'FACTURA SIMULADA',{bold:true,color:white,align:'center'});
    text(423.5,757,14,r.isQuote?r.quote+' · V'+r.quoteRevision:r.invoice+' / Pedido '+r.code,{align:'center',bold:true});
    rect(36,707,523,26,orange);text(297.5,716,13,'SIN VALIDEZ TRIBUTARIA - DEMOSTRACIÓN',{bold:true,color:white,align:'center'});
    text(36,684,17,'Textil del Valle S.A. BIC',{bold:true});
    text(36,667,10,'RUC 20104498044  |  Panamericana Sur km 200, Chincha Baja, Ica',{color:muted});
    stroke(36,654,559,654);
    text(36,635,10,'CLIENTE / RAZÓN SOCIAL',{bold:true,color:muted});
    mult(36,619,12,r.company,520,{bold:true});
    text(36,583,10,'RUC: '+r.ruc,{bold:true});text(185,583,10,'DNI: '+r.dni,{bold:true});
    mult(36,566,10,'Solicitante: '+r.contact,520);
    rect(36,515,523,30,soft);
    text(46,533,8,'EMISIÓN',{color:muted,bold:true});text(46,520,10,(r.isQuote?r.quote_at:r.accepted_at).slice(0,10),{bold:true});
    text(218,533,8,'CONDICIÓN DE PAGO',{color:muted,bold:true});text(218,520,10,r.isQuote?'Cotización · 15 días':'Crédito a 15 días',{bold:true});
    text(411,533,8,'VENCIMIENTO',{color:muted,bold:true});text(411,520,10,r.isQuote?new Date(Date.parse(r.quote_at)+15*86400000).toISOString().slice(0,10):r.due,{bold:true});
    rect(36,478,523,26,ink);rect(36,477,523,1.5,orange);
    text(45,488,10,'DESCRIPCIÓN',{bold:true,color:white});
    text(342,488,10,'CANT.',{bold:true,color:white,align:'right'});
    text(434,488,10,'P. UNIT.',{bold:true,color:white,align:'right'});
    text(550,488,10,'IMPORTE',{bold:true,color:white,align:'right'});
    let y=477;
    for(const [index,item] of printItems.slice(page*perPage,(page+1)*perPage).entries()){
      const desc=wrap([item.name,item.size,item.color,item.pantone].filter(Boolean).join(' / ')+(r.isQuote&&item.specs?' · '+item.specs.material+' · '+Object.entries(item.specs.attributes).map(([k,v])=>k+': '+v).join(', ')+' · '+item.specs.finishes.join(', '):''),255,9.5);
      const height=Math.max(24,desc.length*11+9);
      if(index%2===1)rect(36,y-height,523,height,'0.98 0.98 0.98');
      desc.forEach((d,i)=>text(45,y-15-i*11,9.5,d));
      text(342,y-15,10,String(item.quantity),{align:'right'});
      text(434,y-15,10,currency(item.unit),{align:'right'});
      text(550,y-15,10,currency(item.unit*item.quantity),{align:'right',bold:true});
      y-=height;stroke(36,y,559,y);
    }
    if(page===count-1){
      const top=Math.min(y-15,448);
      text(42,top-14,10,r.currency==='USD'?'Moneda: dólares estadounidenses':'Moneda: soles peruanos',{color:muted});
      text(42,top-32,10,r.isQuote?'Vigencia: 15 días':'Pago a crédito · 15 días',{color:muted});
      if(r.pricing){text(42,top-50,10,'Subtotal: '+currency(r.pricing.subtotal),{color:muted});text(42,top-66,10,'Descuento: '+currency(r.pricing.discount),{color:muted});text(42,top-82,10,'Otros cargos: '+currency(r.pricing.shipping+r.pricing.packaging),{color:muted});}
      rect(318,top-51,241,51,soft);
      text(329,top-16,11,'Base imponible');text(549,top-16,11,currency(r.subtotal),{align:'right',bold:true});
      stroke(329,top-25,549,top-25);
      text(329,top-41,11,'IGV (18 %)');text(549,top-41,11,currency(r.tax),{align:'right',bold:true});
      rect(318,top-87,241,36,orange);
      text(329,top-74,13,'TOTAL',{bold:true,color:white});
      text(549,top-74,15,currency(r.total),{bold:true,color:white,align:'right'});
    }else text(559,y-20,10,'Continúa en la siguiente página',{color:muted,align:'right'});
    stroke(36,40,559,40,orange,1);
    text(36,26,8,'Documento de demostración · Sin validez tributaria',{color:muted});
    text(559,26,8,'Página '+(page+1)+' de '+count,{color:muted,align:'right'});
    pages.push(cmds.join('\n'));
  }
  const obj=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+pages.map((_,i)=>(5+i*2)+' 0 R').join(' ')+'] /Count '+pages.length+' >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  for(const [i,stream] of pages.entries()){
    obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(6+i*2)+' 0 R >>');
    obj.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  }
  let pdf='%PDF-1.4\n',offset=[0];obj.forEach((o,i)=>{offset.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
  const start=pdf.length;pdf+='xref\n0 '+offset.length+'\n0000000000 65535 f \n'+offset.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
  return new TextEncoder().encode(pdf);
}

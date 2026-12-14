const catalogSizes={alpha:['XS','S','M','L','XL','XXL','3XL'],numeric:['26','28','30','32','34','36','38','40','42','44'],kids:['2','4','6','8','10','12','14','16']};
async function catalogData(db){
 const models=await rows(db,'SELECT p.*,m.category,m.silhouette,m.size_system,m.attributes FROM products p JOIN catalog_models m ON m.product_id=p.id WHERE m.active=1 ORDER BY m.category,p.name');
 return {models:models.map(m=>({...m,attributes:JSON.parse(m.attributes),sizes:catalogSizes[m.size_system]})),extras:await rows(db,'SELECT * FROM catalog_extras ORDER BY kind,label'),discounts:await rows(db,'SELECT * FROM catalog_discounts ORDER BY minimum'),settings:await sql(db,'SELECT * FROM catalog_settings WHERE id=1').first()};
}
function catalogText(v,limit=100){return typeof v==='string'?v.trim().slice(0,limit):'';}
async function configureQuote(db,payload){
 const cat=await catalogData(db),configs=payload.configs,logistics=payload.logistics||{};
 if(!Array.isArray(configs)||!configs.length||configs.length>15)throw Error('Selecciona de 1 a 15 configuraciones.');
 const currency=logistics.currency==='USD'?'USD':'PEN';
 const country=catalogText(logistics.country,60)||'Perú';
 const domestic=['perú','peru'].includes(country.toLowerCase());
 const converted=c=>currency==='USD'?Math.round(c*100/cat.settings.usd_rate):c;
 const items=[],snapshots=[];let custom=!domestic;
 for(const [idx,c] of configs.entries()){
  const m=cat.models.find(m=>m.id===c.product);if(!m)throw Error('Modelo no disponible.');
  const material=cat.extras.find(e=>e.kind==='material'&&e.code===c.material);if(!material)throw Error('Selecciona un material válido.');
  if(!Array.isArray(c.finishes)||new Set(c.finishes).size!==c.finishes.length||c.finishes.some(v=>!cat.extras.some(e=>e.code===v&&e.kind==='acabado')))throw Error('Acabados inválidos.');
  const attrs={};for(const [field,choices] of Object.entries(m.attributes)){if(!choices.includes(c.attributes?.[field]))throw Error('Completa las características de '+m.name+' ('+field+').');attrs[field]=c.attributes[field];}
  if(!Array.isArray(c.variants)||!c.variants.length||c.variants.length>80)throw Error('Completa la distribución por talla y color.');
  const total=c.variants.reduce((s,v)=>s+Number(v.quantity),0);
  if(!Number.isSafeInteger(total)||total<1||total>1000000)throw Error('Cantidad total inválida.');
  const discount=[...cat.discounts].reverse().find(d=>total>=d.minimum)?.percent||0;
  const additions=material.price_cents+c.finishes.reduce((s,v)=>s+cat.extras.find(e=>e.code===v).price_cents,0)+(Number(attrs.gramaje)>=240?200:0);
  if(!m.price_cents)custom=true;
  const base=converted(m.price_cents+additions),unit=Math.round(base*(100-discount)/100);
  const specs={material:material.label,attributes:attrs,finishes:cat.extras.filter(e=>c.finishes.includes(e.code)).map(e=>e.label),location:catalogText(c.location,60),collection:catalogText(c.collection,100),reference:catalogText(c.reference,100)};
  const seen=new Set();
  for(const v of c.variants){
   const q=Number(v.quantity),size=catalogText(v.size,12),color=catalogText(v.color,40),pantone=catalogText(v.pantone,30);
   if(!Number.isSafeInteger(q)||q<1||q>10000||!size||!color||(!m.sizes.includes(size)&&!/^ESP-[A-Z0-9]{1,8}$/.test(size)))throw Error('Revisa tallas, colores o cantidades (1 a 10 000 por variante).');
   const sku=m.id.toUpperCase()+'-'+size+'-'+color.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-zA-Z0-9]/g,'').slice(0,12).toUpperCase()+(pantone?'-'+pantone.replace(/[^a-zA-Z0-9]/g,'').toUpperCase():'');
   if(seen.has(sku))throw Error('Hay variantes repetidas en '+m.name);seen.add(sku);
   items.push({product:m.id,name:m.name,quantity:q,size,color,pantone,sku,configuration:idx,specs,base,unit,discount,custom:!m.price_cents});
  }
  snapshots.push({product:m.id,material:material.code,attributes:attrs,finishes:c.finishes,location:specs.location,collection:specs.collection,reference:specs.reference,variants:c.variants.map(v=>({size:catalogText(v.size,12),color:catalogText(v.color,40),pantone:catalogText(v.pantone,30),quantity:Number(v.quantity)}))});
 }
 if(items.length>180)throw Error('Máximo de 180 variantes por pedido.');
 const subtotal=items.reduce((s,i)=>s+i.base*i.quantity,0),discount=items.reduce((s,i)=>s+(i.base-i.unit)*i.quantity,0);
 const shipping=logistics.dispatch==='Envío'&&domestic?converted(cat.settings.shipping_cents):0;
 const packaging=logistics.packaging==='Especial'?converted(cat.settings.packaging_cents):0;
 const taxable=subtotal-discount+shipping+packaging,tax=domestic?Math.round(taxable*.18):0;
 const clean={currency,country,contactEmail:catalogText(logistics.contactEmail,120),phone:catalogText(logistics.phone,40),billing:catalogText(logistics.billing,240),delivery:catalogText(logistics.delivery,240),requiredDate:catalogText(logistics.requiredDate,10),dispatch:logistics.dispatch==='Envío'?'Envío':'Recojo en planta',packaging:logistics.packaging==='Especial'?'Especial':'Estándar',purchaseOrder:catalogText(logistics.purchaseOrder,100),notes:catalogText(logistics.notes,500),sample:!!logistics.sample};
 return {items,configuration:{version:2,configs:snapshots,logistics:clean,pricing:{currency,rate:cat.settings.usd_rate,subtotal,discount,shipping,packaging,taxable,tax,total:taxable+tax,custom,taxRate:domestic?18:null}}};
}
function quoteCode(id){return 'COT-'+String(id).padStart(4,'0');}
async function catalogEndpoint(request,db,user,url){
 const path=url.pathname;
 if(!['cliente','planeamiento'].includes(user.role))return json({error:'Acceso restringido'},403);
 if(path==='/api/catalog'&&request.method==='GET')return json(await catalogData(db));
 if(path==='/api/catalog/preview'&&request.method==='POST'){try{return json(await configureQuote(db,await request.json()));}catch(e){return json({error:e.message},400);}}
 if(path==='/api/catalog/prices'&&request.method==='POST'&&user.role==='planeamiento'){
  const x=await request.json(),price=Number(x.price);if(!Number.isSafeInteger(price)||price<0||price>10000000)return json({error:'Precio inválido'},400);
  const r=await sql(db,'UPDATE products SET price_cents=? WHERE id=?',price,x.product).run();return r.meta.changes?json({ok:true}):json({error:'Producto no encontrado'},404);
 }
 if(path==='/api/catalog/settings'&&request.method==='POST'&&user.role==='planeamiento'){
  const x=await request.json(),rate=Number(x.rate),packaging=Number(x.packaging),shipping=Number(x.shipping);
  if(!Number.isInteger(rate)||rate<100||rate>10000||![packaging,shipping].every(v=>Number.isInteger(v)&&v>=0&&v<=10000000))return json({error:'Parámetros inválidos'},400);
  await sql(db,'UPDATE catalog_settings SET usd_rate=?,packaging_cents=?,shipping_cents=? WHERE id=1',rate,packaging,shipping).run();return json({ok:true});
 }
 if(path==='/api/catalog/rules'&&request.method==='POST'&&user.role==='planeamiento'){
  const x=await request.json(),minimum=Number(x.minimum),percent=Number(x.percent);if(!Number.isInteger(minimum)||minimum<1||!Number.isInteger(percent)||percent<0||percent>50)return json({error:'Escala inválida'},400);
  await sql(db,'INSERT INTO catalog_discounts VALUES(?,?) ON CONFLICT(minimum) DO UPDATE SET percent=excluded.percent',minimum,percent).run();return json({ok:true});
 }
 return json({error:'Operación no disponible'},404);
}

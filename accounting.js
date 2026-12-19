export function initAccounting(db, root) {
  const $ = (s) => root.querySelector(s);
  let rows = [], page = "home", cart = {}, search = "", channel = null;
  const RECEIPT_BUCKET = "tsnt-justificatifs";
  const receiptUrls = new Map();

  let ocrWorkerPromise = null;
  function parseReceiptText(raw){
    const lines=String(raw||"").split(/\r?\n/).map(x=>x.replace(/\s+/g," ").trim()).filter(Boolean);
    const value=s=>Number(String(s||"").replace(/[ €]/g,"").replace(/\.(?=\d{3}(?:[,]|$))/g,"").replace(",","."));
    const totalLines=lines.filter(x=>/(NET\s*A\s*PAYER|TOTAL\s*(?:TTC|A\s*PAYER|À\s*PAYER)?|MONTANT\s*(?:DU|DÛ)|A\s*PAYER)/i.test(x)&&!/(TVA|TOTAL\s*HT)/i.test(x));
    let total=null;
    for(const line of totalLines.reverse()){
      const matches=line.match(/\d[\d .]*[,.]\d{2}/g);
      if(matches?.length){total=value(matches[matches.length-1]);break;}
    }
    if(total===null){
      for(const line of lines.slice(-8).reverse()){
        const matches=line.match(/\d[\d .]*[,.]\d{2}/g);
        if(matches?.length){total=value(matches[matches.length-1]);break;}
      }
    }
    const excluded=/(TOTAL|SOUS.?TOTAL|TVA|TICKET|CB|CARTE|ESPECES|ESPÈCES|RENDU|MONNAIE|REMISE|FIDELITE|FIDÉLITÉ|MERCI|CLIENT|CAISSE|DATE|HEURE|SIRET|RCS|ADRESSE|TTC|HT|NET A PAYER|A PAYER|MONTANT|PAIEMENT|BANQUE|AUTORISATION|TRANSACTION)/i;
    const items=[];
    for(const line of lines){
      const m=line.match(/^(.+?)\s+(\d[\d ]*[,.]\d{2})\s*€?$/);
      if(!m||excluded.test(line)||!/[A-Za-zÀ-ÿ]/.test(m[1]))continue;
      const name=m[1].replace(/^\d+(?:[,.]\d+)?\s*[xX×]\s*/,"").trim();
      const price=value(m[2]);
      if(name.length>1&&Number.isFinite(price)&&price>=0)items.push({name,quantity:1,unitPrice:price,total:price});
    }
    const dateMatch=String(raw||"").match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
    let date=new Date().toISOString().slice(0,10);
    if(dateMatch){let y=Number(dateMatch[3]);if(y<100)y+=2000;date=String(y)+"-"+String(dateMatch[2]).padStart(2,"0")+"-"+String(dateMatch[1]).padStart(2,"0");}
    const merchant=lines.slice(0,8).find(x=>/[A-Za-zÀ-ÿ]{3}/.test(x)&&!/^https?:|^www\./i.test(x)&&!/(ticket|caisse|siret|tva|facture)/i.test(x))||"";
    return {merchant,date,total,items,raw:String(raw||"")};
  }
  function renderReceiptItems(items){
    const target=$("#receipt-items");if(!target)return;
    target.innerHTML=items.map(item=>'<div class="form-grid receipt-item-row"><label>Article<input name="item_name" value="'+esc(item.name)+'" maxlength="160"></label><label>Prix (€)<input name="item_price" type="number" min="0" step=".01" value="'+Number(item.total??item.unitPrice??0).toFixed(2)+'"></label></div>').join("");
  }

  const safeName = s => String(s||"ticket").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]/g,"-").slice(-90);
  const money = n => new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR"}).format(Number(n)||0);
  const date = v => v ? new Date(v).toLocaleDateString("fr-FR") : "—";
  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const rec = c => rows.filter(r=>r.category===c).map(r=>({id:r.id,...(r.data||{})}));
  const sum = account => rec("transaction").filter(x=>x.account===account).reduce((s,x)=>s+Number(x.amount||0),0);
  const toast = s => { const el=$("#accounting-toast"); el.textContent=s; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); };
  const button = (label,action,cls="secondary",id="") => '<button class="'+cls+'" data-action="'+action+'" '+(id?'data-id="'+id+'"':"")+'>'+label+'</button>';
  const head = (title,sub,action="") => '<div class="page-head"><div><p class="eyebrow2">TOUS SOLIDAIRES NÉO-TUILERIES</p><h1>'+title+'</h1><p>'+sub+'</p></div>'+action+'</div>';
  function render(){
    const bank=sum("banque"), cash=sum("caisse"), stock=rec("stock"), tx=rec("transaction").sort((a,b)=>new Date(b.date)-new Date(a.date));
    let html="";
    if(page==="home"){
      const expiring=stock.filter(x=>Number(x.quantite)>0&&expiryStatus(x.datePeremption)?.days<=7).sort((a,b)=>a.datePeremption.localeCompare(b.datePeremption));
      html=head("Comptabilité","La situation financière de l'association.")+
      (expiring.length?'<div class="panel" role="status"><strong>⚠️ Péremptions à surveiller</strong><p>'+expiring.map(x=>esc(x.nom)+' — '+esc(date(x.datePeremption))+' ('+esc(expiryStatus(x.datePeremption).label)+')').join('<br>')+'</p></div>':'')+
      '<div class="grid stats"><div class="stat"><span>Compte bancaire</span><strong>'+money(bank)+'</strong><small>Solde calculé</small></div><div class="stat"><span>Caisse espèces</span><strong>'+money(cash)+'</strong><small>Solde calculé</small></div><div class="stat"><span>Total disponible</span><strong>'+money(bank+cash)+'</strong><small>Banque + caisse</small></div></div>'+
      '<div class="grid quick"><button data-page="bar"><span>＋</span>Nouvelle vente<small>Encaisser à la buvette</small></button><button data-action="add-transaction"><span>€</span>Opération<small>Recette ou dépense</small></button><button data-action="add-stock"><span>▦</span>Ajouter un produit<small>Gérer le stock</small></button></div>'+
      '<div class="panel" style="margin-top:18px"><div class="panel-head"><h2>Dernières opérations</h2>'+button("Tout voir","go-accounts")+'</div><div class="list">'+(tx.length?tx.slice(0,6).map(x=>'<div class="list-row"><div><strong>'+esc(x.label)+'</strong><small>'+(x.account==="banque"?"Banque":"Caisse")+' · '+date(x.date)+'</small></div><span class="amount '+(x.amount>=0?"positive":"negative")+'">'+(x.amount>0?"+":"")+money(x.amount)+'</span></div>').join(""):'<div class="empty">Aucune opération enregistrée.</div>')+'</div></div>'+
      '<div class="grid stats"><div class="stat"><span>Produits en stock</span><strong>'+stock.length+'</strong><small>Références</small></div><div class="stat"><span>Valeur du stock</span><strong>'+money(stock.reduce((s,x)=>s+Number(x.quantite||0)*Number(x.prixAchatUnitaire||0),0))+'</strong><small>Au prix d’achat</small></div><div class="stat"><span>Commandes buvette</span><strong>'+rec("order").length+'</strong><small>Historique total</small></div></div>';
    } else if(page==="stock"){
      const items=stock.filter(x=>(x.nom||"").toLowerCase().includes(search.toLowerCase()));
      const alerts=stock.filter(x=>Number(x.quantite)>0&&expiryStatus(x.datePeremption)?.days<=7).sort((a,b)=>a.datePeremption.localeCompare(b.datePeremption));
      html=head("Stock","Produits, quantités et conditionnements.",button("＋ Ajouter","add-stock","primary"))+(alerts.length?'<div class="panel" role="status"><strong>⚠️ Dates de péremption à surveiller</strong><p>'+alerts.map(x=>esc(x.nom)+' — '+esc(date(x.datePeremption))+' ('+esc(expiryStatus(x.datePeremption).label)+')').join('<br>')+'</p></div>':"")+'<div class="toolbar" style="margin-bottom:14px"><input id="accounting-search" placeholder="Rechercher un produit…" value="'+esc(search)+'"></div><div class="grid product-grid">'+(items.length?items.map(x=>{const moves=rec("stock_movement").filter(m=>m.productId===x.id).slice(0,3);return '<div class="product"><strong>'+esc(x.nom)+'</strong><br>'+expiryBadge(x)+'<small>'+x.quantite+' '+esc(x.unite||"unités")+' disponibles<br>Achat : '+money(x.prixAchatUnitaire)+' / unité<br>Vente : '+money(x.ventePrix)+' / '+esc(x.venteNom||"unité")+'</small><div class="product-foot"><span class="pill">'+(Number(x.quantite)<Number(x.venteUnites||1)?"Stock faible":"En stock")+'</span>'+button("Modifier","edit-stock","secondary",x.id)+'</div><div class="product-foot">'+(x.typeStock==="materiel"?button("− Sortie","stock-out","secondary",x.id):"")+button("＋ Réapprovisionner","restock","secondary",x.id)+'</div>'+(moves.length?'<small>Derniers mouvements : '+moves.map(m=>(m.direction==="out"?"−":"+")+m.quantity+" "+esc(x.unite||"unités")+" · "+esc(m.reason||"Sans motif")).join("<br>")+'</small>':"")+'</div>'}).join(""):'<div class="empty">Aucun produit enregistré.</div>')+'</div>';
    } else if(page==="bar"){
      const items=stock.filter(x=>(x.typeStock||"vente")==="vente"&&Number(x.quantite||0)>=Number(x.venteUnites||1));
      const total=Object.entries(cart).reduce((s,[id,q])=>{const p=items.find(x=>x.id===id);return s+(p?Number(p.ventePrix||0)*q:0)},0);
      html=head("Buvette","Sélectionne les produits puis encaisse.",button("← Accueil","go-home"))+'<div class="grid product-grid">'+(items.map(x=>'<div class="product"><strong>'+esc(x.nom)+'</strong><small>'+money(x.ventePrix)+' / '+esc(x.venteNom||"unité")+'<br>Disponible : '+x.quantite+' '+esc(x.unite||"")+'</small><div class="product-foot"><span class="pill">'+(cart[x.id]||0)+' sélectionné(s)</span>'+button("＋ Ajouter","cart-add","secondary",x.id)+'</div></div>').join("")||'<div class="empty">Aucun produit disponible.</div>')+'</div><div class="panel" style="margin-top:18px"><div class="panel-head"><h2>Commande en cours</h2>'+button("Vider","cart-clear")+'</div><div class="list">'+(Object.entries(cart).filter(([,q])=>q>0).map(([id,q])=>{const x=items.find(p=>p.id===id);return x?'<div class="cart-line"><div><strong>'+esc(x.nom)+'</strong><small>'+money(x.ventePrix)+' × '+q+'</small></div><div class="qty">'+button("−","cart-sub","secondary",id)+' <b>'+q+'</b> '+button("+","cart-add","secondary",id)+'</div></div>':""}).join("")||'<div class="empty">Aucun produit sélectionné.</div>')+'</div><div class="panel-head" style="margin-top:16px"><strong>Total à encaisser</strong><span class="cart-total">'+money(total)+'</span></div><div class="grid" style="grid-template-columns:1fr 1fr">'+button("Espèces · Caisse","checkout-caisse","primary") + button("Carte · Banque","checkout-banque","secondary")+'</div></div>';
    } else if(page==="accounts"){
      html=head("Comptabilité","Toutes les recettes et dépenses.",button("＋ Opération","add-transaction","primary"))+'<div class="grid stats"><div class="stat"><span>Banque</span><strong>'+money(bank)+'</strong></div><div class="stat"><span>Caisse</span><strong>'+money(cash)+'</strong></div><div class="stat"><span>Solde global</span><strong>'+money(bank+cash)+'</strong></div></div><div class="panel"><div class="panel-head"><h2>Journal des opérations</h2></div><div class="list">'+(tx.length?tx.map(x=>'<div class="list-row"><div><strong>'+esc(x.label)+'</strong><small>'+(x.account==="banque"?"Banque":"Caisse")+' · '+date(x.date)+' · '+esc(x.kind||"Opération")+'</small></div><div style="text-align:right"><span class="amount '+(x.amount>=0?"positive":"negative")+'">'+(x.amount>0?"+":"")+money(x.amount)+'</span><br>'+button("Annuler","delete-transaction","danger",x.id)+'</div></div>').join(""):'<div class="empty">Aucune opération.</div>')+'</div></div>';
    } else {
      const tickets=rec("ticket"),cards=rec("card"),orders=rec("order").sort((a,b)=>new Date(b.date)-new Date(a.date));
      html=head("Plus","Justificatifs, cartes, historique et sauvegarde.")+
      '<div class="panel"><div class="panel-head"><div><h2>Justificatifs</h2><small class="muted">Tickets photographiés ou importés, conservés dans un espace privé.</small></div>'+button("📷 Ajouter un ticket","add-ticket","primary")+'</div><div class="receipt-list">'+(tickets.map(x=>{const files=Array.isArray(x.files)?x.files:[];return '<article class="receipt-row"><div class="receipt-info"><strong>'+esc(x.label)+'</strong><small>'+date(x.date)+' · '+esc(x.filename||files.map(f=>f.name).join(", ")||"Sans photo")+'</small><small>'+(Array.isArray(x.items)?x.items.length:0)+' article(s) enregistré(s)</small><small>'+(Array.isArray(x.items)?x.items.slice(0,8).map(i=>esc(i.name)+" · "+money(i.total)).join(" / "):"")+(Array.isArray(x.items)&&x.items.length>8?" / …":"")+'</small><div class="receipt-thumbs">'+files.map(f=>{const u=receiptUrls.get(f.path);return u?'<button type="button" class="receipt-thumb" data-action="view-receipt" data-path="'+esc(f.path)+'" aria-label="Afficher le ticket"><img src="'+u+'" alt="Photo du justificatif"></button>':'<span class="muted">Photo indisponible</span>'}).join("")+'</div></div><div class="receipt-actions"><span class="amount">'+money(x.amount)+'</span>'+button("Supprimer","delete-ticket","danger",x.id)+'</div></article>'}).join("")||'<div class="empty">Aucun justificatif pour le moment.</div>')+'</div></div>'+
      '<div class="panel"><div class="panel-head"><h2>Cartes de fidélité</h2>'+button("＋ Ajouter","add-card")+'</div><div class="list">'+(cards.map(x=>'<div class="list-row"><div><strong>'+esc(x.label)+'</strong><small>'+esc(x.number||"")+'</small></div><span class="pill">Carte</span></div>').join("")||'<div class="empty">Aucune carte.</div>')+'</div></div>'+
      '<div class="panel"><div class="panel-head"><h2>Historique buvette</h2></div><div class="list">'+(orders.slice(0,25).map(x=>'<div class="list-row"><div><strong>'+date(x.date)+' · '+(x.payment==="caisse"?"Espèces":"Carte")+'</strong><small>'+esc((x.items||[]).map(i=>i.name+" × "+i.qty).join(", "))+(x.cancelled?" · ANNULÉE":"")+'</small></div><div style="text-align:right"><span class="amount">'+money(x.total)+'</span>'+(x.cancelled?"":"<br>"+button("Annuler","cancel-order","danger",x.id))+'</div></div>').join("")||'<div class="empty">Aucune commande.</div>')+'</div></div>'+
      '<div class="panel"><div class="panel-head"><h2>Sauvegarde et transfert</h2></div><p class="muted">Exporter ou importer une sauvegarde JSON de l’ancienne comptabilité.</p><div class="nav-actions">'+button("↓ Exporter","export","primary")+'<label class="secondary" style="display:inline-flex;align-items:center;cursor:pointer">↑ Importer une sauvegarde<input id="accounting-import" type="file" accept="application/json" hidden></label></div></div>';
    }
    $("#accounting-view").innerHTML=html;
    root.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  }
  function modal(title,body){$("#accounting-modal")?.remove();const el=document.createElement("div");el.id="accounting-modal";el.className="modal-backdrop";el.innerHTML='<section class="modal-card"><div class="panel-head"><h2>'+title+'</h2><button class="secondary" type="button" data-action="close-modal">Fermer ×</button></div>'+body+'</section>';root.append(el);}
  function txForm(){modal("Nouvelle opération",'<form id="accounting-tx-form" class="form-grid"><label>Libellé<input name="label" required></label><label>Montant (€)<input name="amount" type="number" step=".01" min=".01" required></label><label>Type<select name="kind"><option value="recette">Recette</option><option value="dépense">Dépense</option></select></label><label>Compte<select name="account"><option value="banque">Banque</option><option value="caisse">Caisse</option></select></label><label>Date<input name="date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label><div class="wide"><button class="primary full">Enregistrer</button></div></form>');}
  function expiryStatus(v){
    if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
    const t=new Date(),start=Date.UTC(t.getFullYear(),t.getMonth(),t.getDate());
    const [y,m,d]=v.split("-").map(Number),days=Math.round((Date.UTC(y,m-1,d)-start)/86400000);
    if(days<0)return {days,label:"Date dépassée",color:"#b42318"};
    if(days===0)return {days,label:"Aujourd’hui",color:"#b42318"};
    if(days<=7)return {days,label:"Dans "+days+" j",color:"#b54708"};
    return {days,label:"Date enregistrée",color:"#667085"};
  }
  function expiryBadge(x){
    const e=expiryStatus(x.datePeremption);if(!e)return "";
    return '<small style="color:'+e.color+';font-weight:600">Péremption : '+esc(date(x.datePeremption))+' · '+esc(e.label)+'</small><br>';
  }
  function stockForm(x={}){const p=Number(x.packsAchetes??1),u=Number(x.achatUnites??1),c=Number(x.prixPack??x.achatTotal??0);modal(x.id?"Modifier le produit":"Ajouter un produit",'<form id="accounting-stock-form" class="form-grid"><label class="wide">Nom du produit<input name="nom" required value="'+esc(x.nom||"")+'"></label><label class="wide">Date de péremption (facultative)<input name="datePeremption" type="date" value="'+esc(x.datePeremption||"")+'"></label><label class="wide">Type de stock<select name="typeStock"><option value="vente" '+((x.typeStock||"vente")==="vente"?"selected":"")+'>Produit vendu à la buvette</option><option value="materiel" '+(x.typeStock==="materiel"?"selected":"")+'>Matériel / consommable</option></select></label><label>Prix d’achat du conditionnement (€)<input name="prixPack" type="number" step=".01" min="0" required value="'+c+'"></label><label>Unités par conditionnement<input name="achatUnites" type="number" min="1" required value="'+u+'"></label><label>Conditionnements achetés<input name="packsAchetes" type="number" min="0" required value="'+p+'"></label><label>Unité de stock<input name="unite" required value="'+esc(x.unite||"unités")+'"></label><label>Nom unité vendue<input name="venteNom" required value="'+esc(x.venteNom||"unité")+'"></label><label>Unités par vente<input name="venteUnites" type="number" step=".01" min=".01" value="'+(x.venteUnites??1)+'"></label><label>Prix de vente (€)<input name="ventePrix" type="number" step=".01" min="0" value="'+(x.ventePrix??0)+'"></label><p class="wide muted">Le stock initial est calculé à partir des conditionnements achetés.</p><div class="wide"><button class="primary full">Enregistrer</button></div></form>');$("#accounting-stock-form").dataset.id=x.id||"";}
  function restockForm(x){modal("Réapprovisionner · "+esc(x.nom),'<form id="accounting-restock-form" class="form-grid" data-id="'+x.id+'"><p class="wide muted">Stock actuel : '+x.quantite+' '+esc(x.unite||"unités")+'</p><label>Quantité ajoutée<input name="quantity" type="number" min="1" step="1" required></label><label>Date de péremption du produit (facultative)<input name="datePeremption" type="date"></label><label>Prix total payé (€)<input name="cost" type="number" min="0" step=".01" required></label><label class="wide">Payé avec<select name="account"><option value="banque">Compte bancaire</option><option value="caisse">Caisse espèces</option></select></label><button class="primary full wide">Valider le réapprovisionnement</button></form>');}
  async function save(cat,data,id){const payload={category:cat,data,updated_at:new Date().toISOString()};const r=id?await db.from("records").update(payload).eq("id",id):await db.from("records").insert(payload).select("id").single();if(r.error)throw r.error;return id||r.data?.id||null;}
  async function load(){const r=await db.from("records").select("*").order("created_at",{ascending:false});if(r.error)throw r.error;rows=r.data||[];receiptUrls.clear();const files=rec("ticket").flatMap(t=>(Array.isArray(t.files)?t.files:[]));await Promise.all(files.map(async f=>{const {data,error}=await db.storage.from(RECEIPT_BUCKET).createSignedUrl(f.path,3600);if(!error&&data?.signedUrl)receiptUrls.set(f.path,data.signedUrl);}));render();}
  async function checkout(account){const items=Object.entries(cart).filter(([,q])=>q>0).map(([id,qty])=>({id,qty}));if(!items.length)throw Error("La commande est vide.");const r=await db.rpc("tsnt_checkout",{p_account:account,p_items:items});if(r.error)throw r.error;cart={};await load();toast("Vente encaissée, stock mis à jour.");}
  async function cancelOrder(id){if(!confirm("Annuler cette commande ? Le stock sera recrédité et l’écriture inverse créée."))return;const r=await db.rpc("tsnt_cancel_order",{p_order_id:id});if(r.error)throw r.error;await load();toast("Commande annulée.");}
  async function handleSubmit(e){const f=e.target;if(!f.id.startsWith("accounting-"))return;e.preventDefault();const isRestock=f.id==="accounting-restock-form";if(isRestock){if(f.dataset.busy==="1")return;f.dataset.busy="1";const submit=f.querySelector('button[type="submit"]');if(submit){submit.disabled=true;submit.textContent="Enregistrement…";}}const d=Object.fromEntries(new FormData(f).entries());try{
    if(f.id==="accounting-tx-form")await save("transaction",{label:d.label,amount:Number(d.amount)*(d.kind==="dépense"?-1:1),account:d.account,kind:d.kind,date:d.date});
    if(f.id==="accounting-stock-form"){const old=f.dataset.id?rec("stock").find(x=>x.id===f.dataset.id):null;const units=Number(d.achatUnites)||1,packs=Number(d.packsAchetes)||0,price=Number(d.prixPack)||0;await save("stock",{nom:d.nom,datePeremption:d.datePeremption||null,typeStock:d.typeStock,quantite:packs*units,unite:d.unite,packsAchetes:packs,achatUnites:units,prixPack:price,achatTotal:packs*price,prixAchatUnitaire:price/units,venteNom:d.venteNom,venteUnites:Number(d.venteUnites),ventePrix:Number(d.ventePrix)},old?.id);}
    if(f.id==="accounting-restock-form"){const p=rec("stock").find(x=>x.id===f.dataset.id);if(!p)throw Error("Produit introuvable.");const q=Number(d.quantity),cost=Number(d.cost),old=Number(p.quantite||0),newQty=old+q;if(!Number.isInteger(q)||q<=0||!Number.isFinite(cost)||cost<0)throw Error("Quantité ou montant invalide.");const expiry=d.datePeremption&&old>0&&p.datePeremption?(d.datePeremption<p.datePeremption?d.datePeremption:p.datePeremption):(d.datePeremption||p.datePeremption||null);await save("stock",{...p,datePeremption:expiry,quantite:newQty,prixAchatUnitaire:newQty?((old*Number(p.prixAchatUnitaire||0))+cost)/newQty:0},p.id);await save("transaction",{label:"Réapprovisionnement – "+p.nom,amount:-cost,account:d.account,kind:"dépense",date:new Date().toISOString().slice(0,10)});await save("stock_movement",{productId:p.id,productName:p.nom,direction:"in",quantity:q,reason:"Achat – "+money(cost),date:new Date().toISOString()});}
    if(f.id==="accounting-ticket-form"){
      const input=f.querySelector('input[name="receipt_files"]'),selected=[...(input?.files||[])];
      if(!selected.length)throw Error("Ajoute au moins une photo ou un fichier du ticket.");
      if(!Number.isFinite(Number(d.amount))||Number(d.amount)<=0)throw Error("Le montant total doit être supérieur à zéro.");
      const {data:{user},error:userError}=await db.auth.getUser();if(userError||!user)throw Error("Session expirée. Reconnecte-toi.");
      const signature=(d.ocr_text||"").toLocaleLowerCase("fr").replace(/[^a-z0-9]/g,"").slice(0,700);
      if(signature&&rec("ticket").some(t=>t.signature===signature))throw Error("Ce ticket semble déjà avoir été enregistré. Vérifie la liste des justificatifs.");
      const uploaded=[];let ticketId=null;
      try{
        for(const file of selected){
          if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type))throw Error("Format accepté : photo JPG, PNG, WebP ou PDF.");
          if(file.size>10*1024*1024)throw Error("Chaque fichier doit faire 10 Mo maximum.");
          const path=user.id+"/"+crypto.randomUUID()+"-"+safeName(file.name);
          const {error}=await db.storage.from(RECEIPT_BUCKET).upload(path,file,{contentType:file.type,upsert:false});
          if(error)throw error;
          uploaded.push({path,name:file.name,type:file.type,size:file.size});
        }
        const names=[...f.querySelectorAll('input[name="item_name"]')];
        const prices=[...f.querySelectorAll('input[name="item_price"]')];
        const items=names.map((el,i)=>({name:el.value.trim(),total:Number(prices[i]?.value||0)})).filter(x=>x.name&&Number.isFinite(x.total));
        ticketId=await save("ticket",{label:d.label,merchant:d.label,amount:Number(d.amount),date:d.date,account:d.account,items,ocrText:d.ocr_text||"",signature,files:uploaded,filename:uploaded.map(x=>x.name).join(", ")});
        const tx=await db.from("records").insert({category:"transaction",data:{label:"Ticket – "+d.label,amount:-Number(d.amount),account:d.account,kind:"dépense",date:d.date,ticketId}});
        if(tx.error)throw tx.error;
      }catch(err){
        if(ticketId)await db.from("records").delete().eq("id",ticketId).eq("category","ticket");
        if(uploaded.length)await db.storage.from(RECEIPT_BUCKET).remove(uploaded.map(x=>x.path));
        throw err;
      }
    }
    if(f.id==="accounting-card-form")await save("card",d);
    $("#accounting-modal")?.remove();await load();toast("Enregistré et synchronisé.");
  }catch(err){toast(err.message||"Une erreur est survenue.");}finally{if(isRestock){f.dataset.busy="0";const submit=f.querySelector('button[type="submit"]');if(submit){submit.disabled=false;submit.textContent="Valider le réapprovisionnement";}}}}
  root.addEventListener("submit",handleSubmit);
  root.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;try{
    if(b.dataset.page){page=b.dataset.page;search="";render();return;}
    const a=b.dataset.action,id=b.dataset.id;
    if(a==="close-modal")$("#accounting-modal")?.remove();
    if(a==="add-transaction")txForm();
    if(a==="add-stock")stockForm();
    if(a==="edit-stock")stockForm(rec("stock").find(x=>x.id===id)||{});
    if(a==="restock"){const p=rec("stock").find(x=>x.id===id);if(p)restockForm(p);}
    if(a==="add-ticket")modal("Scanner un ticket de caisse",'<form id="accounting-ticket-form" class="form-grid"><label class="wide">Magasin / libellé de l’achat<input name="label" required placeholder="Ex. Carrefour – courses buvette"></label><label>Montant total (€)<input name="amount" type="number" min="0" step=".01" required></label><label>Date du ticket<input name="date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label><label class="wide">Compte à débiter<select name="account"><option value="banque">Compte bancaire</option><option value="caisse">Caisse espèces</option></select></label><label class="wide">Photo du ticket (JPG, PNG ou WebP) ou facture PDF<input name="receipt_files" type="file" accept="image/*,application/pdf" capture="environment" multiple required></label><button type="button" class="secondary full wide" data-action="scan-ticket">🔎 Lire le ticket automatiquement</button><p id="receipt-ocr-status" class="wide muted" role="status">Prends une photo nette, bien cadrée et lisible, puis lance la lecture automatique.</p><div class="wide"><h3>Articles détectés – à vérifier</h3><div id="receipt-items"></div></div><label class="wide">Texte reconnu (facultatif)<textarea name="ocr_text" rows="3" readonly placeholder="Le texte du ticket apparaîtra ici après le scan."></textarea></label><p class="wide muted">Vérifie toujours les montants avant validation. Les PDF sont conservés comme justificatifs, mais la lecture automatique nécessite une photo.</p><button class="primary full wide">Enregistrer le ticket et la dépense</button></form>'); 
    if(a==="scan-ticket"){
      const form=$("#accounting-ticket-form"),input=form?.querySelector('input[name="receipt_files"]'),images=[...(input?.files||[])].filter(f=>f.type.startsWith("image/")),status=$("#receipt-ocr-status");
      if(!images.length)throw Error("Choisis d’abord une photo du ticket. Les PDF ne peuvent pas être lus automatiquement.");
      if(status)status.textContent="Chargement du moteur de lecture…";
      const {createWorker}=await import("https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/+esm");
      if(!ocrWorkerPromise)ocrWorkerPromise=createWorker("fra",1,{logger:m=>{if(status&&m.status==="recognizing text")status.textContent="Lecture du ticket… "+Math.round((m.progress||0)*100)+" %";}});
      const worker=await ocrWorkerPromise;let fullText="";
      for(const imageFile of images){const result=await worker.recognize(imageFile);fullText+="\n"+(result.data.text||"");}
      const parsed=parseReceiptText(fullText);
      form.querySelector('[name="ocr_text"]').value=fullText.trim();
      if(parsed.merchant)form.querySelector('[name="label"]').value=parsed.merchant;
      form.querySelector('[name="date"]').value=parsed.date;
      if(parsed.total!==null&&Number.isFinite(parsed.total))form.querySelector('[name="amount"]').value=parsed.total.toFixed(2);
      renderReceiptItems(parsed.items);
      if(status)status.textContent="Lecture terminée : "+parsed.items.length+" article(s) détecté(s). Vérifie le magasin, la date, les articles et le total avant d’enregistrer.";
      if(parsed.total===null)toast("Articles lus, mais le total n’a pas été identifié. Vérifie-le manuellement.");
    }
    if(a==="view-receipt"){const u=receiptUrls.get(b.dataset.path);if(u)window.open(u,"_blank","noopener");else toast("Photo indisponible. Actualise la page.");}
    if(a==="delete-ticket"){if(confirm("Supprimer ce justificatif, sa dépense associée et ses photos ?")){const t=rec("ticket").find(x=>x.id===id);if(t?.files?.length){const {error}=await db.storage.from(RECEIPT_BUCKET).remove(t.files.map(x=>x.path));if(error)throw error;}const linked=rec("transaction").filter(x=>x.ticketId===id);for(const tx of linked){const {error}=await db.from("records").delete().eq("id",tx.id).eq("category","transaction");if(error)throw error;}const {error}=await db.from("records").delete().eq("id",id).eq("category","ticket");if(error)throw error;await load();toast("Justificatif et dépense supprimés.");}}
    if(a==="add-card")modal("Ajouter une carte",'<form id="accounting-card-form" class="form-grid"><label>Enseigne<input name="label" required></label><label>Numéro<input name="number"></label><button class="primary full wide">Enregistrer</button></form>');
    if(a==="stock-out"){const p=rec("stock").find(x=>x.id===id);if(p){const q=Number(prompt("Quantité à sortir :", "1"));if(!Number.isFinite(q)||q<=0||q>Number(p.quantite))throw Error("Quantité invalide ou stock insuffisant.");const reason=prompt("Motif de la sortie :","Utilisation");await save("stock",{...p,quantite:Number(p.quantite)-q},p.id);await save("stock_movement",{productId:p.id,productName:p.nom,direction:"out",quantity:q,reason:reason||"",date:new Date().toISOString()});await load();toast("Sortie enregistrée.");}}
    if(a==="cart-add"){cart[id]=(cart[id]||0)+1;render();}
    if(a==="cart-sub"){cart[id]=Math.max(0,(cart[id]||0)-1);render();}
    if(a==="cart-clear"){cart={};render();}
    if(a==="checkout-caisse")await checkout("caisse");
    if(a==="checkout-banque")await checkout("banque");
    if(a==="delete-transaction"){if(confirm("Supprimer cette opération du journal ?")){const r=await db.from("records").delete().eq("id",id).eq("category","transaction");if(r.error)throw r.error;await load();toast("Opération supprimée.");}}
    if(a==="cancel-order")await cancelOrder(id);
    if(a==="go-accounts"){page="accounts";render();}
    if(a==="go-home"){page="home";render();}
    if(a==="export"){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),records:rows},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="compta-tsnt-sauvegarde.json";link.click();URL.revokeObjectURL(url);}
  }catch(err){toast(err.message||"Erreur");}});
  root.addEventListener("input",e=>{if(e.target.id==="accounting-search"){search=e.target.value;const y=scrollY;render();$("#accounting-search")?.focus();window.scrollTo(0,y);}});
  root.addEventListener("change",async e=>{if(e.target.id!=="accounting-import"||!e.target.files?.[0])return;try{const backup=JSON.parse(await e.target.files[0].text());if(!Array.isArray(backup.records))throw Error("Sauvegarde JSON invalide.");if(!confirm("Importer "+backup.records.length+" lignes ? Les données seront ajoutées sans supprimer les données présentes."))return;for(const row of backup.records){const {error}=await db.from("records").insert({id:row.id,category:row.category,data:row.data,created_at:row.created_at,updated_at:row.updated_at});if(error)throw error;}await load();toast("Import terminé.");}catch(err){toast("Import impossible : "+err.message);}});
  async function init(){try{await load();if(channel)await db.removeChannel(channel);channel=db.channel("tsnt-accounting-live").on("postgres_changes",{event:"*",schema:"public",table:"records"},()=>load().catch(e=>toast(e.message))).subscribe();}catch(e){toast("Comptabilité : "+e.message);$("#accounting-view").innerHTML='<div class="panel"><h2>Comptabilité indisponible</h2><p>'+esc(e.message)+'</p></div>';}}
  init();
  return {refresh:load,destroy:()=>{if(channel)db.removeChannel(channel);root.removeEventListener("submit",handleSubmit);$("#accounting-view").innerHTML="";}};
}

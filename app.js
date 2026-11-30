import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { initAccounting } from "./accounting.js";

const SUPABASE_URL = "https://btitquxwtprlpngzclnx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xLCKTso6eMPaMRrHlnAoRQ_29t_3CyG";
const VAPID_PUBLIC_KEY = "BDo8GpO2kliEGlCuwcYOwvaSa56B9RNBb82R4uHrzvzC2VXsYTE97G1NpVdJjae-mEoKSnnClVAXcCi_Ua4Y7co";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const ACCOUNTING_OWNER_ID = "4e3d425e-2efd-4540-a0b9-39ecf911ea7d";
const state = { user:null, profile:null, activities:[], announcements:[], registrations:[], memberships:[], legacy:[], documents:[], feedbackThreads:[], feedbackMessages:[], feedbackProfiles:{}, selectedFeedbackId:null, accountingAccess:false, accountingOwner:false };
let accountingModule = null;
let loginEmail = "";
let sessionLoading = false;
let realtimeChannel = null;
let reloadQueued = false;


function pushKeyBytes(value){
  const padding="=".repeat((4-value.length%4)%4);
  const base64=(value+padding).replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(base64);
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function refreshPushUi(){
  const button=$("#push-toggle"),status=$("#push-status");
  if(!button||!status||!state.user)return;
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){
    button.disabled=true;status.textContent="Les notifications push ne sont pas prises en charge par ce navigateur.";return;
  }
  const isIOS=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  const installed=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;
  if(isIOS&&!installed)status.textContent="Sur iPhone/iPad, ajoutez d'abord TSNT à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis ouvrez l'application depuis son icône.";
  try{
    const registration=await navigator.serviceWorker.ready;
    const subscription=await registration.pushManager.getSubscription();
    button.textContent=subscription?"Désactiver les notifications":"Activer les notifications";
    if(subscription){
      status.textContent="Les notifications sont activées sur cet appareil. Vous serez prévenu lors de la publication d'une nouvelle activité.";
      button.disabled=false;
    }else if(Notification.permission==="denied"){
      status.textContent="Les notifications sont bloquées dans les réglages du navigateur. Autorisez-les pour TSNT, puis réessayez.";
      button.disabled=false;
    }else if(!(isIOS&&!installed)){
      status.textContent="Activez les notifications sur cet appareil pour être prévenu dès qu'une nouvelle activité est publiée.";
      button.disabled=false;
    }else button.disabled=true;
  }catch(error){console.warn("État des notifications",error);button.disabled=true;status.textContent="Impossible de vérifier les notifications sur cet appareil."}
}
async function togglePushNotifications(){
  const button=$("#push-toggle"),status=$("#push-status");
  if(!state.user)return;
  button.disabled=true;button.textContent="Configuration…";
  try{
    const registration=await navigator.serviceWorker.ready;
    let subscription=await registration.pushManager.getSubscription();
    if(subscription){
      const endpoint=subscription.endpoint;
      await subscription.unsubscribe();
      const {error}=await supabase.from("push_subscriptions").delete().eq("endpoint",endpoint).eq("user_id",state.user.id);
      if(error)throw error;
      toast("Notifications désactivées sur cet appareil.");
    }else{
      const permission=await Notification.requestPermission();
      if(permission!=="granted")throw new Error(permission==="denied"?"Autorisation refusée. Activez les notifications dans les réglages du navigateur.":"Autorisation non accordée.");
      subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKeyBytes(VAPID_PUBLIC_KEY)});
      const json=subscription.toJSON();
      const {error}=await supabase.from("push_subscriptions").upsert({
        user_id:state.user.id,endpoint:json.endpoint,p256dh:json.keys?.p256dh,auth:json.keys?.auth,updated_at:new Date().toISOString()
      },{onConflict:"endpoint"});
      if(error){await subscription.unsubscribe();throw error}
      toast("Notifications activées sur cet appareil !");
    }
  }catch(error){
    console.error("Configuration push",error);
    status.textContent=error?.message||"Impossible d'activer les notifications.";
    toast(error?.message||"Erreur lors de l'activation.");
  }finally{button.disabled=false;await refreshPushUi()}
}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function fmtDate(value,opts={dateStyle:"medium",timeStyle:"short"}){if(!value)return "Date à préciser";return new Intl.DateTimeFormat("fr-FR",opts).format(new Date(value))}
function money(value){return Number(value||0).toLocaleString("fr-FR",{style:"currency",currency:"EUR"})}
function isStaff(){return ["president","tresorier","secretaire","animateur"].includes(state.profile?.role)}
function membershipPrice(q){q=Number(q);return q<=400?5:q<=600?10:q<=800?15:q<=1000?20:q<=1200?25:30}
function statusLabel(s){return s==="paye"?"Payé":s==="offert"?"Offerte":s==="gratuit"?"Gratuit":s==="en_attente"||s==="a_verifier"?"À régler":"—"}
function membershipPaymentActions(status,id,kind){const actions=[];if(status==="paye"||status==="offert")actions.push(`<button class="button button-small button-outline" data-member-payment="en_attente" data-kind="${kind}" data-id="${id}">${status==="paye"?"Annuler le paiement":"Annuler l’offre"}</button>`);if(status!=="paye")actions.push(`<button class="button button-small button-outline" data-member-payment="paye" data-kind="${kind}" data-id="${id}">Marquer payée</button>`);if(status!=="offert")actions.push(`<button class="button button-small button-outline" data-member-payment="offert" data-kind="${kind}" data-id="${id}">Marquer offerte</button>`);return actions.join("")}
function decisionLabel(s){return s==="acceptee"?"Acceptée":s==="refusee"?"Refusée":"À traiter"}
function setConnected(yes){$("#auth-screen").classList.toggle("hidden",yes);$("#app-screen").classList.toggle("hidden",!yes);$("#logout").classList.toggle("hidden",!yes);$("#connection").textContent=yes?"● Connecté":"● Déconnecté";$("#connection").classList.toggle("offline",!yes)}
function showPage(name){if(name==="admin"&&!isStaff())name="home";if(name==="accounting"&&!state.accountingAccess)name="home";$$(".page").forEach(p=>p.classList.add("hidden"));$("#page-"+name)?.classList.remove("hidden");$$(".tab").forEach(t=>t.classList.toggle("active",t.dataset.page===name))}
function activityRegistrationStats(activityId){const rows=state.registrations.filter(r=>r.activity_id===activityId);return {registrations:rows.length,people:rows.reduce((n,r)=>n+Number(r.participant_count||0),0)}}
function activityCard(a){
  const stats=activityRegistrationStats(a.id);
  const full=Boolean(a.capacity&&stats.people>=a.capacity);
  const seats=a.capacity?Math.max(0,a.capacity-stats.people):null;
  const mine=state.registrations.find(r=>r.activity_id===a.id&&r.profile_id===state.user.id);
  const price=Number(a.price||0);
  const button=mine?'<button class="button button-outline" disabled>Déjà inscrit</button>':`<button class="button button-primary register-btn" data-id="${a.id}" data-title="${escapeHtml(a.title)}" ${full?'disabled':''}>${full?'Activité complète':"M'inscrire"}</button>`;
  return `<article class="activity-card"><span class="activity-date">${escapeHtml(fmtDate(a.start_at))}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.description||"Retrouvez-nous pour ce moment convivial.")}</p><div class="activity-meta"><span>⌖ ${escapeHtml(a.location||"Lieu à confirmer")}</span><span>${price===0?"Gratuit":money(price)+" / personne"}</span>${a.capacity?'<span>♧ '+a.capacity+' places</span>':""}</div><div class="activity-admin-count">${stats.registrations} inscription(s) · ${stats.people} participant(s)${seats!==null?' · '+seats+' place(s) restante(s)':''}</div>${button}</article>`
}
function announcementItem(a){return `<article class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.created_at,{dateStyle:"medium"}))}</small><p class="muted" style="font-size:13px;margin:8px 0 0;white-space:pre-wrap">${escapeHtml(a.content)}</p></article>`}
async function loadData(){
  if(!state.user)return;
  const now=new Date().toISOString();
  const regQuery=isStaff()
    ?supabase.from("registrations").select("*, activities(title,start_at,price), profiles(full_name,email,phone)").order("created_at",{ascending:false}).limit(300)
    :supabase.from("registrations").select("*, activities(title,start_at)").eq("profile_id",state.user.id).order("created_at",{ascending:false}).limit(100);
  const membershipQuery=isStaff()
    ?supabase.from("memberships").select("*, profiles(full_name,email,phone)").order("created_at",{ascending:false}).limit(300)
    :supabase.from("memberships").select("*").eq("profile_id",state.user.id).order("year",{ascending:false}).limit(10);
  const [acts,news,regs,members,docs,legacy]=await Promise.all([
    supabase.from("activities").select("*").neq("status","annulee").gte("start_at",now).order("start_at").limit(50),
    supabase.from("announcements").select("*").eq("published",true).order("created_at",{ascending:false}).limit(30),
    regQuery,membershipQuery,
    supabase.from("documents").select("*").order("created_at",{ascending:false}).limit(50),
    isStaff()?supabase.from("legacy_member_import").select("id,last_name,first_name,email,phone,household_size,family_quotient,membership_year,membership_amount,payment_method,payment_status,duplicate_count,source_last_submitted_at").order("last_name").limit(500):Promise.resolve({data:[],error:null})
  ]);
  for(const [name,result] of [["activités",acts],["actualités",news],["inscriptions",regs],["adhésions",members],["documents",docs],["import historique",legacy]])if(result.error)console.warn("Chargement "+name,result.error);
  state.activities=acts.data||[];state.announcements=news.data||[];state.registrations=regs.data||[];state.memberships=members.data||[];
  state.documents=await Promise.all((docs.data||[]).map(async d=>{
    if(/^https?:\/\//i.test(d.file_path))return {...d,signed_url:d.file_path};
    const {data,error}=await supabase.storage.from("tsnt-documents").createSignedUrl(d.file_path,3600);
    if(error)console.warn("Lien du document "+d.title,error);
    return {...d,signed_url:data?.signedUrl||null};
  }));
  state.legacy=legacy.data||[];
  renderData();
  await loadFeedback();
}
async function loadFeedback(){
  if(!state.user)return;
  let query=supabase.from("feedback_threads").select("*").order("last_message_at",{ascending:false}).limit(300);
  if(!isStaff())query=query.eq("user_id",state.user.id);
  const {data,error}=await query;
  if(error){console.error("Chargement des retours",error);toast("Impossible de charger les retours : "+error.message);return}
  state.feedbackThreads=data||[];
  const ownerIds=[...new Set(state.feedbackThreads.map(t=>t.user_id))];
  state.feedbackProfiles={};
  if(ownerIds.length){
    const {data:profiles,error:profileError}=await supabase.from("profiles").select("id,full_name,email").in("id",ownerIds);
    if(profileError)console.warn("Profils des retours",profileError);
    state.feedbackProfiles=Object.fromEntries((profiles||[]).map(p=>[p.id,p]));
  }
  if(!state.feedbackThreads.some(t=>t.id===state.selectedFeedbackId))state.selectedFeedbackId=state.feedbackThreads[0]?.id||null;
  await loadFeedbackMessages();
  renderFeedback();
}
async function loadFeedbackMessages(){
  state.feedbackMessages=[];
  if(!state.selectedFeedbackId)return;
  const {data,error}=await supabase.from("feedback_messages").select("*").eq("thread_id",state.selectedFeedbackId).order("created_at",{ascending:true}).limit(500);
  if(error){console.error("Chargement conversation",error);toast("Impossible de charger cette conversation : "+error.message);return}
  state.feedbackMessages=data||[];
  const senderIds=[...new Set(state.feedbackMessages.map(m=>m.sender_id))].filter(id=>!state.feedbackProfiles[id]);
  if(senderIds.length){
    const {data:profiles}=await supabase.from("profiles").select("id,full_name,email").in("id",senderIds);
    for(const p of profiles||[])state.feedbackProfiles[p.id]=p;
  }
}
function feedbackStatusLabel(status){return ({nouveau:"Nouveau",en_cours:"En cours",repondu:"Répondu",clos:"Clôturé"})[status]||"Nouveau"}
function renderFeedback(){
  const list=$("#feedback-thread-list"),conversation=$("#feedback-conversation"),newForm=$("#feedback-new-form");
  if(!list||!conversation||!newForm)return;
  newForm.classList.toggle("hidden",isStaff());$("#feedback-page-title").textContent=isStaff()?"Retours des adhérents":"Mes retours";$("#feedback-list-title").textContent=isStaff()?"Conversations des adhérents":"Mes conversations";
  list.innerHTML=state.feedbackThreads.length?state.feedbackThreads.map(t=>{
    const p=state.feedbackProfiles[t.user_id];
    const who=isStaff()?(p?.full_name||p?.email||"Adhérent"):"Vous";
    return `<button type="button" class="feedback-thread ${t.id===state.selectedFeedbackId?"active":""}" data-feedback-open="${t.id}"><span class="feedback-thread-top"><b>${escapeHtml(t.subject)}</b><span class="status-pill">${escapeHtml(feedbackStatusLabel(t.status))}</span></span><small>${escapeHtml(who)} · ${escapeHtml(fmtDate(t.last_message_at))}</small><span class="feedback-category">${escapeHtml(t.category)}</span></button>`
  }).join(""):'<p class="muted">Aucun retour pour le moment.</p>';
  const thread=state.feedbackThreads.find(t=>t.id===state.selectedFeedbackId);
  if(!thread){conversation.innerHTML='<div class="feedback-empty"><span>💬</span><b>Vos échanges avec TSNT</b><p class="muted">Sélectionnez une conversation ou envoyez un nouveau retour.</p></div>';return}
  const owner=state.feedbackProfiles[thread.user_id];
  const messages=state.feedbackMessages.map(m=>{
    const own=m.sender_id===state.user.id;
    const label=own?"Vous":(isStaff()&&m.sender_id===thread.user_id?(owner?.full_name||"Adhérent"):"Dirigeants");
    return `<article class="feedback-message ${own?"mine":"theirs"}"><div class="feedback-message-meta"><b>${escapeHtml(label)}</b><time>${escapeHtml(fmtDate(m.created_at))}</time></div><p>${escapeHtml(m.body).replace(/\n/g,"<br>")}</p></article>`
  }).join("");
  const statusControl=isStaff()?'<div class="feedback-status-actions"><label>État du retour<select id="feedback-status-select" data-thread="'+thread.id+'"><option value="nouveau" '+(thread.status==="nouveau"?"selected":"") +'>Nouveau</option><option value="en_cours" '+(thread.status==="en_cours"?"selected":"") +'>En cours</option><option value="repondu" '+(thread.status==="repondu"?"selected":"") +'>Répondu</option><option value="clos" '+(thread.status==="clos"?"selected":"") +'>Clôturé</option></select></label></div>':"";
  conversation.innerHTML=`<div class="feedback-conversation-head"><div><span class="eyebrow">${escapeHtml(thread.category)}</span><h3>${escapeHtml(thread.subject)}</h3><small class="muted">${isStaff()?escapeHtml(owner?.full_name||owner?.email||"Adhérent"):"Échange privé avec les dirigeants"}</small></div><span class="status-pill">${escapeHtml(feedbackStatusLabel(thread.status))}</span></div>${statusControl}<div class="feedback-messages">${messages||'<p class="muted">Aucun message dans cette conversation.</p>'}</div><form id="feedback-reply-form" class="feedback-reply-form"><label for="feedback-reply">Votre message</label><textarea id="feedback-reply" name="body" rows="3" maxlength="4000" required placeholder="Écrivez votre réponse…"></textarea><button class="button button-primary" type="submit">Envoyer le message</button></form>`;
  const box=conversation.querySelector(".feedback-messages");if(box)box.scrollTop=box.scrollHeight;
}
function renderMembershipPage(){
  const currentYear=new Date().getFullYear();
  const current=state.memberships.find(m=>m.year===currentYear&&m.profile_id===state.user.id);
  const status=$("#membership-status");
  const formPanel=$("#membership-form-panel");
  if(current){
    status.innerHTML=`<div class="membership-current"><span class="eyebrow">ADHÉSION ${currentYear}</span><h3>${decisionLabel(current.decision_status)}</h3><p>Montant : <b>${money(current.amount)}</b></p><p class="muted">${current.decision_status==="acceptee"?(current.payment_status==="offert"?"Votre adhésion a été acceptée et offerte.":current.payment_status==="paye"?"Votre adhésion est acceptée et votre paiement est enregistré.":"Votre adhésion est acceptée. Le règlement reste à suivre.") :current.decision_status==="refusee"?"Votre demande d’adhésion a été refusée. Vous pouvez contacter les dirigeants pour plus d’informations.":"Votre demande est enregistrée et attend la décision des dirigeants."}</p><p class="muted">Suivi du règlement : ${statusLabel(current.payment_status)}</p></div>`;
    formPanel.classList.add("hidden");
  }else{
    status.innerHTML='<h3>Aucune adhésion enregistrée pour cette année</h3><p class="muted">Remplissez le formulaire ci-dessous pour envoyer votre demande aux dirigeants.</p>';
    formPanel.classList.remove("hidden");
    const f=$("#membership-form");
    if(!f.elements.full_name.value)f.elements.full_name.value=state.profile?.full_name||"";
    if(!f.elements.phone.value)f.elements.phone.value=state.profile?.phone||"";
    updateMembershipPrice();
  }
}
function renderAdminMemberships(){
  const rows=state.memberships;
  const year=new Date().getFullYear();
  const current=rows.filter(m=>m.year===year);
  const legacyCurrent=state.legacy.filter(m=>Number(m.membership_year)===year);
  const acceptedRows=current.filter(m=>m.decision_status==="acceptee");
  const pendingRequests=current.filter(m=>(m.decision_status||"a_traiter")==="a_traiter");
  const refused=current.filter(m=>m.decision_status==="refusee");
  const allCurrentMembers=[
    ...acceptedRows.map(m=>({kind:"membership",id:m.id,year:m.year,name:m.profiles?.full_name||"Nom à compléter",email:m.profiles?.email||"",phone:m.profiles?.phone||"",amount:m.amount,household:m.household_size,quotient:m.family_quotient,payment_status:m.payment_status||"en_attente",payment_method:m.payment_method||"",created_at:m.created_at})),
    ...legacyCurrent.map(m=>({kind:"legacy",id:m.id,year:m.membership_year,name:[m.first_name,m.last_name].filter(Boolean).join(" "),email:m.email||"",phone:m.phone||"",amount:m.membership_amount,household:m.household_size,quotient:m.family_quotient,payment_status:m.payment_status||"en_attente",payment_method:m.payment_method||"",created_at:m.imported_at}))
  ];
  const paid=allCurrentMembers.filter(m=>m.payment_status==="paye");
  const offered=allCurrentMembers.filter(m=>m.payment_status==="offert");
  const toPay=allCurrentMembers.filter(m=>!["paye","offert"].includes(m.payment_status));
  const collected=paid.reduce((n,m)=>n+Number(m.amount||0),0);
  const remaining=toPay.reduce((n,m)=>n+Number(m.amount||0),0);
  const total=allCurrentMembers.reduce((n,m)=>n+Number(m.amount||0),0)+pendingRequests.reduce((n,m)=>n+Number(m.amount||0),0);
  $("#admin-membership-summary").innerHTML=`
    <div class="admin-stat"><strong>${current.length+legacyCurrent.length}</strong><span>Adhésions ${year}</span></div>
    <div class="admin-stat"><strong>${pendingRequests.length}</strong><span>Demandes à traiter</span></div>
    <div class="admin-stat"><strong>${allCurrentMembers.length}</strong><span>Adhérents confirmés</span></div>
    <div class="admin-stat"><strong>${paid.length}</strong><span>Payées</span></div>
    <div class="admin-stat"><strong>${toPay.length}</strong><span>À régler</span></div>
    <div class="admin-stat"><strong>${offered.length}</strong><span>Offertes</span></div>
    <div class="admin-stat"><strong>${money(collected)}</strong><span>Réellement encaissé</span></div>
    <div class="admin-stat"><strong>${money(remaining)}</strong><span>Reste à percevoir</span></div>
    <div class="admin-stat"><strong>${money(total)}</strong><span>Total des adhésions</span></div>`;
  $("#admin-membership-requests").innerHTML=pendingRequests.length?`<table><thead><tr><th>Demandeur</th><th>Année</th><th>Montant</th><th>Questionnaire</th><th>État</th><th>Suivi du règlement</th><th>Actions</th></tr></thead><tbody>${pendingRequests.map(m=>`<tr data-membership-row="${m.id}"><td><b>${escapeHtml(m.profiles?.full_name||"Nom à compléter")}</b><small class="table-sub">${escapeHtml(m.profiles?.email||"")}</small><small class="table-sub">${escapeHtml(m.profiles?.phone||"")}</small></td><td>${m.year}</td><td>${money(m.amount)}</td><td><small>Foyer : ${m.household_size||"—"} personne(s)</small><small class="table-sub">Quotient : ${m.family_quotient??"—"} € · Photo : ${m.photo_consent===true?"Oui":m.photo_consent===false?"Non":"—"}</small>${m.specific_information?`<small class="table-sub">Précisions : ${escapeHtml(m.specific_information)}</small>`:""}</td><td><b>${decisionLabel(m.decision_status||"a_traiter")}</b></td><td><input type="text" data-payment-note value="${escapeHtml(m.payment_method||"")}" placeholder="Ex. Virement reçu…" aria-label="Suivi du règlement"><button class="button button-small button-primary" data-membership-decision="acceptee" data-id="${m.id}">Confirmer et enregistrer</button></td><td><div class="admin-row-actions"><button class="button button-small button-outline" data-membership-decision="refusee" data-id="${m.id}">Refuser</button></div></td></tr>`).join("")}</tbody></table>`:'<p class="muted">Aucune demande en attente de confirmation.</p>';
  const memberRows=allCurrentMembers.map(m=>`<tr data-member-row="${m.id}" data-kind="${m.kind}">
    <td><b>${escapeHtml(m.name)}</b><small class="table-sub">${escapeHtml(m.email)}</small><small class="table-sub">${escapeHtml(m.phone)}</small></td>
    <td>${m.year}</td><td>${money(m.amount)}</td>
    <td><b>Adhésion confirmée</b><small class="table-sub">Foyer : ${m.household||"—"} personne(s)${m.quotient!==null&&m.quotient!==undefined?" · Quotient : "+m.quotient+" €":""}</small></td>
    <td><span class="status-pill">${escapeHtml(statusLabel(m.payment_status))}</span><input type="text" data-member-payment-note value="${escapeHtml(m.payment_method)}" placeholder="Mode / suivi du règlement" aria-label="Suivi du règlement"><button class="button button-small button-primary" data-member-save data-kind="${m.kind}" data-id="${m.id}">Enregistrer</button></td>
    <td><div class="admin-row-actions">${membershipPaymentActions(m.payment_status,m.id,m.kind)}${!m.email||["paye","offert"].includes(m.payment_status)?"":`<button class="button button-small button-outline" data-member-remind data-kind="${m.kind}" data-id="${m.id}">Relancer</button>`}</div></td>
  </tr>`).join("");
  $("#admin-members-list").innerHTML=memberRows?`<table><thead><tr><th>Adhérent</th><th>Année</th><th>Tarif</th><th>Statut</th><th>Suivi du règlement</th><th>Actions</th></tr></thead><tbody>${memberRows}</tbody></table>`:'<p class="muted">Aucun adhérent confirmé pour le moment.</p>';
}
function dateTimeLocalValue(value){if(!value)return "";const date=new Date(value);date.setMinutes(date.getMinutes()-date.getTimezoneOffset());return date.toISOString().slice(0,16)}
function openActivityEdit(id){
  if(!isStaff())return;
  const activity=state.activities.find(a=>a.id===id);
  if(!activity){toast("Activité introuvable.");return}
  const form=$("#activity-edit-form");
  form.elements.id.value=activity.id;
  form.elements.title.value=activity.title||"";
  form.elements.location.value=activity.location||"";
  form.elements.start_at.value=dateTimeLocalValue(activity.start_at);
  form.elements.end_at.value=dateTimeLocalValue(activity.end_at);
  form.elements.capacity.value=activity.capacity??"";
  form.elements.price.value=Number(activity.price||0);
  form.elements.description.value=activity.description||"";
  $("#activity-edit-title").textContent="Modifier · "+activity.title;
  $("#activity-edit-dialog").showModal();
}
function socialPublicationText(activity,network){
  const start=new Date(activity.start_at);
  const date=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(start);
  const time=new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(start);
  const end=activity.end_at?new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(new Date(activity.end_at)):"";
  const timeText=end&&end!==time?time+" à "+end:time;
  const price=Number(activity.price||0);
  const lines=network==="facebook"
    ?[`🟢 TSNT — ${activity.title} !`,"",`📅 ${date}`,`🕒 ${timeText}`,`📍 ${activity.location||"Lieu à confirmer"}`,...(activity.description?[ "",activity.description]:[]),...(price>0?["",`💶 Participation : ${money(price)} par personne`]:["","🎟️ Activité gratuite"]), "", "Venez nombreux partager ce moment avec nous ! 💚","","👉 Inscriptions directement sur l'application TSNT :","https://tsnt42.github.io/TSNT-2.0/","","Tous Solidaires Néo-Tuileries","","#TSNT #Mably #LesTuileries #VieDeQuartier"]
    :[`🟢 ${activity.title} — TSNT`,"",`📅 ${date}`,`🕒 ${timeText}`,`📍 ${activity.location||"Lieu à confirmer"}`,...(activity.description?[ "",activity.description]:[]),...(price>0?["",`💶 ${money(price)} / personne`]:["","🎟️ Activité gratuite"]),"","On vous attend nombreux ! 💚","","👉 Inscriptions : lien en bio","","#TSNT #Mably #LesTuileries #Roanne #VieDeQuartier #Association"];
  return lines.join("\n");
}
function openSocialPublication(id){
  if(!isStaff())return;
  const activity=state.activities.find(a=>a.id===id);
  if(!activity){toast("Activité introuvable.");return}
  $("#social-facebook-text").value=socialPublicationText(activity,"facebook");
  $("#social-instagram-text").value=socialPublicationText(activity,"instagram");
  $("#social-publication-title").textContent="Publications · "+activity.title;
  $("#social-publication-dialog").showModal();
}
async function copySocialText(id){
  const field=$(id);
  try{await navigator.clipboard.writeText(field.value);toast("Texte copié !")}
  catch(error){field.focus();field.select();const copied=document.execCommand("copy");toast(copied?"Texte copié !":"Sélectionnez le texte puis copiez-le.")}
}
function renderAdminActivities(){
  const activities=state.activities;
  $("#admin-activities").innerHTML=activities.length?activities.map(a=>{
    const rows=state.registrations.filter(r=>r.activity_id===a.id);
    const people=rows.reduce((n,r)=>n+Number(r.participant_count||0),0);
    const expected=rows.reduce((n,r)=>n+Number(a.price||0)*Number(r.participant_count||0),0);
    const received=rows.filter(r=>r.payment_status==="paye").reduce((n,r)=>n+Number(a.price||0)*Number(r.participant_count||0),0);
    const capacity=a.capacity?Math.max(0,a.capacity-people):null;
    return `<details class="activity-detail"><summary><span><b>${escapeHtml(a.title)}</b><small>${money(a.price||0)} / personne</small></span><span class="activity-total"><b>${rows.length}</b> inscription(s)<small>${people} participant(s)${capacity!==null?' · '+capacity+' place(s) libre(s)':''}</small><small>${a.price>0?money(received)+" réglés / "+money(expected)+" attendus":"Activité gratuite"}</small></span></summary><div class="activity-social-tools"><button class="button button-primary" type="button" data-social-publication="${a.id}">📣 Générer la publication Facebook / Instagram</button><button class="button button-small button-outline" type="button" data-activity-edit="${a.id}">Modifier</button><button class="button button-small button-outline" type="button" data-activity-delete="${a.id}">Supprimer l’activité</button></div><div class="table-wrap activity-detail-table">${rows.length?`<table><thead><tr><th>Inscrit</th><th>Participants</th><th>Téléphone</th><th>Montant</th><th>Paiement</th><th>Présence</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${escapeHtml(r.participant_name)}</b><small class="table-sub">${escapeHtml(r.profiles?.email||"")}</small></td><td>${r.participant_count}</td><td>${escapeHtml(r.phone||r.profiles?.phone||"—")}</td><td><b>${money(Number(a.price||0)*Number(r.participant_count||0))}</b></td><td><span class="status-pill">${escapeHtml(statusLabel(r.payment_status))}</span><div class="admin-row-actions"><button class="button button-small button-outline" data-registration-action="paye" data-id="${r.id}" ${r.payment_status==="gratuit"?"disabled":""}>Payé</button><button class="button button-small button-outline" data-registration-action="gratuit" data-id="${r.id}" ${r.payment_status==="paye"?"disabled":""}>Offert</button></div></td><td><span class="status-pill">${r.presence_status==="present"?"Présent":r.presence_status==="absent"?"Absent":"À pointer"}</span><div class="admin-row-actions"><button class="button button-small button-outline" data-presence-action="present" data-id="${r.id}">Présent</button><button class="button button-small button-outline" data-presence-action="absent" data-id="${r.id}">Absent</button></div></td></tr>`).join("")}</tbody></table>`:'<p class="muted">Personne ne s’est encore inscrit à cette activité.</p>'}</div></details>`;
  }).join(""):'<p class="muted">Aucune activité à venir.</p>';
}
function renderData(){
  const upcoming=state.activities.filter(a=>a.status==="ouverte");
  $("#stat-activities").textContent=upcoming.length;
  $("#stat-registrations").textContent=state.registrations.length;
  const current=state.memberships.find(m=>m.year===new Date().getFullYear()&&m.profile_id===state.user.id);
  $("#stat-membership").textContent=current?(current.payment_status==="paye"?"À jour":current.payment_status==="offert"?"Offerte":"En attente"):"À faire";
  $("#stat-membership-note").textContent="Adhésion "+new Date().getFullYear();
  $("#home-activities").innerHTML=state.activities.slice(0,3).map(a=>`<div class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.start_at))} · ${escapeHtml(a.location||"Lieu à confirmer")}</small></div>`).join("")||'<p class="muted">Aucune activité programmée pour le moment.</p>';
  $("#home-news").innerHTML=state.announcements.slice(0,3).map(a=>`<div class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.created_at,{dateStyle:"medium"}))}</small></div>`).join("")||'<p class="muted">Aucune actualité publiée.</p>';
  $("#activities-list").innerHTML=state.activities.map(activityCard).join("")||'<div class="panel"><p class="muted">Aucune activité à venir pour le moment. Revenez bientôt !</p></div>';
  $("#news-list").innerHTML=state.announcements.map(announcementItem).join("")||'<p class="muted">Aucune actualité publiée.</p>';
  $("#documents-list").innerHTML=state.documents.map(d=>{
    const visibility=d.visibility==="dirigeants"?"Dirigeants uniquement":d.visibility==="adherents"?"Adhérents":"Tous les comptes connectés";
    const open=d.signed_url?'<a class="button button-outline" href="'+escapeHtml(d.signed_url)+'" target="_blank" rel="noopener">Ouvrir ↗</a>':'<span class="muted tiny">Fichier indisponible</span>';
    const remove=isStaff()?'<button class="button button-small button-outline" type="button" data-document-delete="'+d.id+'">Supprimer</button>':"";
    return '<article class="document-card"><div class="document-icon">▤</div><div class="document-info"><b>'+escapeHtml(d.title)+'</b><p>'+escapeHtml(d.description||"Document partagé par l’association.")+'</p><small>'+visibility+' · '+escapeHtml(fmtDate(d.created_at,{dateStyle:"medium"}))+'</small></div><div class="document-actions">'+open+remove+'</div></article>';
  }).join("")||'<div class="panel"><p class="muted">Aucun document partagé pour le moment.</p></div>';
  renderMembershipPage();
  if(isStaff()){renderAdminMemberships();renderAdminActivities()}
}
async function loadAccountingPermission(){
  state.accountingOwner=state.user.id===ACCOUNTING_OWNER_ID;
  if(state.accountingOwner){state.accountingAccess=true;}
  else{
    const {data,error}=await supabase.from("accounting_access").select("user_id").eq("user_id",state.user.id).maybeSingle();
    if(error)throw error;
    state.accountingAccess=!!data;
  }
  $("#accounting-tab")?.classList.toggle("hidden",!state.accountingAccess);
  if(state.accountingAccess&&!accountingModule)accountingModule=initAccounting(supabase,$("#accounting-root"));
  else if(state.accountingAccess&&accountingModule)await accountingModule.refresh();
  if(!state.accountingAccess&&accountingModule){accountingModule.destroy();accountingModule=null;}
  $("#accounting-access-management")?.classList.toggle("hidden",!state.accountingOwner);
  if(state.accountingOwner)await renderAccountingAccess();
}
async function renderAccountingAccess(){
  const target=$("#accounting-access-list"),select=$("#accounting-access-user");
  if(!target||!select||!state.accountingOwner)return;
  const [{data:access,error:accessError},{data:profiles,error:profilesError}]=await Promise.all([
    supabase.from("accounting_access").select("user_id,granted_at").order("granted_at",{ascending:false}),
    supabase.from("profiles").select("id,full_name,email").order("full_name")
  ]);
  if(accessError||profilesError){target.textContent="Impossible de charger les accès : "+(accessError||profilesError).message;return;}
  const byId=new Map((profiles||[]).map(p=>[p.id,p]));
  const granted=new Set((access||[]).map(a=>a.user_id));
  select.innerHTML='<option value="">Choisir un compte TSNT…</option>'+(profiles||[]).filter(p=>p.id!==ACCOUNTING_OWNER_ID&&!granted.has(p.id)).map(p=>'<option value="'+p.id+'">'+escapeHtml(p.full_name||p.email)+' — '+escapeHtml(p.email)+'</option>').join("");
  target.innerHTML=(access||[]).length?(access||[]).map(a=>{const p=byId.get(a.user_id);return '<div class="list-item access-row"><div><b>'+escapeHtml(p?.full_name||"Compte TSNT")+'</b><small>'+escapeHtml(p?.email||a.user_id)+'</small></div><button class="button button-small button-outline" data-accounting-revoke="'+a.user_id+'">Retirer l’accès</button></div>'}).join(""):'<p class="muted">Aucun autre compte n’a accès à la comptabilité.</p>';
}
async function loadProfile(){
  const {data,error}=await supabase.from("profiles").select("*").eq("id",state.user.id).maybeSingle();
  if(error)throw error;
  if(!data){
    const {data:created,error:createError}=await supabase.from("profiles").insert({id:state.user.id,email:state.user.email,full_name:state.user.user_metadata?.full_name||""}).select().single();
    if(createError)throw createError;state.profile=created;
  }else state.profile=data;
  $("#user-name").textContent=(state.profile.full_name||state.user.email.split("@")[0]).split(" ")[0];
  $("#user-role").textContent=isStaff()?"Espace dirigeants":"Espace adhérent";
  $$(".staff-only").forEach(el=>el.classList.toggle("hidden",!isStaff()));
  const form=$("#profile-form");form.elements.full_name.value=state.profile.full_name||"";form.elements.email.value=state.user.email||"";form.elements.phone.value=state.profile.phone||"";
}
function startRealtime(){
  if(realtimeChannel)supabase.removeChannel(realtimeChannel);
  realtimeChannel=supabase.channel("tsnt-live-updates")
    .on("postgres_changes",{event:"*",schema:"public",table:"memberships"},queueReload)
    .on("postgres_changes",{event:"*",schema:"public",table:"registrations"},queueReload)
    .on("postgres_changes",{event:"*",schema:"public",table:"activities"},queueReload)
    .on("postgres_changes",{event:"*",schema:"public",table:"feedback_threads"},queueReload)
    .on("postgres_changes",{event:"*",schema:"public",table:"feedback_messages"},queueReload)
    .on("postgres_changes",{event:"*",schema:"public",table:"accounting_access",filter:"user_id=eq."+state.user.id},async()=>{try{await loadAccountingPermission();if(!state.accountingAccess){showPage("home");toast("Ton accès à la comptabilité a été retiré.");}}catch(error){console.warn("Vérification accès comptable",error)}})
    .subscribe();
}
function queueReload(){if(reloadQueued)return;reloadQueued=true;setTimeout(()=>{reloadQueued=false;loadData().catch(console.error)},500)}
async function startSession(user){
  if(sessionLoading)return;
  sessionLoading=true;state.user=user;
  let stage="chargement du profil";
  try{await loadProfile();await loadAccountingPermission();setConnected(true);$("#today").textContent=new Intl.DateTimeFormat("fr-FR",{dateStyle:"full"}).format(new Date());stage="chargement des données";await loadData();await refreshPushUi();stage="mise en place de la synchronisation";startRealtime();const requestedPage=new URLSearchParams(location.search).get("page");showPage(requestedPage||"home")}
  catch(error){console.error("Échec de connexion TSNT ("+stage+")",error);const message="Connexion impossible ("+stage+") : "+(error?.message||String(error));try{await supabase.auth.signOut()}catch(signOutError){console.warn("Déconnexion de secours impossible",signOutError)}state.user=null;state.profile=null;setConnected(false);$("#login-form").classList.remove("hidden");$("#otp-form").classList.add("hidden");$("#auth-message").textContent=message;toast(message)}
  finally{sessionLoading=false}
}
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();loginEmail=$("#email").value.trim();const btn=e.submitter;btn.disabled=true;btn.textContent="Envoi…";const {error}=await supabase.auth.signInWithOtp({email:loginEmail,options:{shouldCreateUser:true}});btn.disabled=false;btn.textContent="Recevoir mon code de connexion";if(error){$("#auth-message").textContent=error.message;return}$("#login-form").classList.add("hidden");$("#otp-form").classList.remove("hidden");$("#auth-message").textContent="Un code à 8 chiffres vient d'être envoyé à "+loginEmail+"."});
$("#otp-form").addEventListener("submit",async e=>{e.preventDefault();const token=$("#otp").value.trim();const {data,error}=await supabase.auth.verifyOtp({email:loginEmail,token,type:"email"});if(error){$("#auth-message").textContent="Code invalide ou expiré : "+error.message;return}$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Connexion…";if(data.user)await startSession(data.user)});
$("#back-email").addEventListener("click",()=>{$("#otp-form").classList.add("hidden");$("#login-form").classList.remove("hidden");$("#auth-message").textContent="Saisissez votre adresse e-mail."});
$("#logout").addEventListener("click",async()=>{if(realtimeChannel){await supabase.removeChannel(realtimeChannel);realtimeChannel=null}await supabase.auth.signOut();state.user=null;state.profile=null;setConnected(false);$("#login-form").classList.remove("hidden");$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Vous êtes déconnecté."});
supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!state.user){setTimeout(()=>{if(!state.user)startSession(session.user)},0)}if(!session){state.user=null;state.profile=null;setConnected(false)}});
$$(".tab").forEach(t=>t.addEventListener("click",()=>showPage(t.dataset.page)));
$("#accounting-access-grant")?.addEventListener("click",async()=>{if(!state.accountingOwner)return;const userId=$("#accounting-access-user").value;if(!userId){toast("Choisis un compte TSNT.");return}const {error}=await supabase.from("accounting_access").insert({user_id:userId,granted_by:state.user.id});if(error){toast("Attribution impossible : "+error.message);return}toast("Accès comptable accordé.");await renderAccountingAccess();});
document.addEventListener("click",async e=>{const b=e.target.closest("[data-accounting-revoke]");if(!b||!state.accountingOwner)return;if(!confirm("Retirer l’accès à la comptabilité pour ce compte ?"))return;const {error}=await supabase.from("accounting_access").delete().eq("user_id",b.dataset.accountingRevoke);if(error){toast("Retrait impossible : "+error.message);return}toast("Accès retiré.");await renderAccountingAccess();});
document.addEventListener("click",async e=>{
  const go=e.target.closest("[data-go]");if(go)showPage(go.dataset.go);
  const feedbackOpen=e.target.closest("[data-feedback-open]");if(feedbackOpen){state.selectedFeedbackId=feedbackOpen.dataset.feedbackOpen;await loadFeedbackMessages();renderFeedback();return}
  const deleteDocument=e.target.closest("[data-document-delete]");if(deleteDocument&&isStaff()){
    const doc=state.documents.find(d=>d.id===deleteDocument.dataset.documentDelete);if(!doc)return;
    if(!window.confirm("Supprimer le document « "+doc.title+" » ?"))return;
    deleteDocument.disabled=true;deleteDocument.textContent="Suppression…";
    const {error}=await supabase.from("documents").delete().eq("id",doc.id);
    if(error){toast("Suppression impossible : "+error.message);deleteDocument.disabled=false;deleteDocument.textContent="Supprimer";return}
    if(!/^https?:\/\//i.test(doc.file_path)){
      const {error:storageError}=await supabase.storage.from("tsnt-documents").remove([doc.file_path]);
      if(storageError)console.warn("Fichier à nettoyer dans le stockage",storageError);
    }
    toast("Document supprimé.");await loadData();return;
  }
  const socialBtn=e.target.closest("[data-social-publication]");if(socialBtn){openSocialPublication(socialBtn.dataset.socialPublication);return}
  const editActivity=e.target.closest("[data-activity-edit]");if(editActivity&&isStaff()){openActivityEdit(editActivity.dataset.activityEdit);return}
  const closeActivityEdit=e.target.closest("[data-close-activity-edit]");if(closeActivityEdit){$("#activity-edit-dialog").close();return}
  const deleteActivity=e.target.closest("[data-activity-delete]");if(deleteActivity&&isStaff()){
    const activity=state.activities.find(a=>a.id===deleteActivity.dataset.activityDelete);
    if(!activity){toast("Activité introuvable.");return}
    const count=state.registrations.filter(r=>r.activity_id===activity.id).length;
    if(!window.confirm(`Retirer « ${activity.title} » de l’application ?${count?` ${count} inscription(s) seront conservées dans l’historique.`:""}`))return;
    deleteActivity.disabled=true;deleteActivity.textContent="Suppression…";
    const {error}=await supabase.from("activities").update({status:"annulee"}).eq("id",activity.id);
    if(error){console.error("Suppression activité",error);toast("Impossible de supprimer l’activité : "+error.message);deleteActivity.disabled=false;deleteActivity.textContent="Supprimer l’activité";return}
    toast("Activité retirée de l’application. Les inscriptions sont conservées.");await loadData();return;
  }
  const copyFacebook=e.target.closest("[data-copy-facebook]");if(copyFacebook){await copySocialText("#social-facebook-text");return}
  const copyInstagram=e.target.closest("[data-copy-instagram]");if(copyInstagram){await copySocialText("#social-instagram-text");return}
  const btn=e.target.closest(".register-btn");if(btn){const activity=state.activities.find(a=>a.id===btn.dataset.id);if(!activity)return;$("#register-title").textContent="S'inscrire · "+btn.dataset.title;$("#register-form").elements.activity_id.value=btn.dataset.id;$("#register-form").dataset.price=String(Number(activity.price||0));$("#register-form").elements.participant_count.value="1";updateRegistrationPrice();$("#register-dialog").showModal()}
  const memberRemind=e.target.closest("[data-member-remind]");if(memberRemind&&isStaff()){
    const kind=memberRemind.dataset.kind;
    memberRemind.disabled=true;memberRemind.textContent="Envoi…";
    const {data,error}=await supabase.functions.invoke("relance-adhesion",{body:{member_id:memberRemind.dataset.id,member_type:kind==="membership"?"membership":"legacy"}});
    if(error||data?.error){
      let detail=data?.error||error?.message||"Erreur inconnue.";
      try{if(error?.context){const response=error.context.clone?error.context.clone():error.context;const payload=await response.json();if(payload?.error)detail=payload.error;}}catch{}
      toast("E-mail non envoyé : "+detail);memberRemind.disabled=false;memberRemind.textContent="Relancer";return
    }
    toast("Relance envoyée à "+data.sent_to);memberRemind.textContent="Envoyé";
  }
  const regAction=e.target.closest("[data-registration-action]");if(regAction&&isStaff()){
    const value=regAction.dataset.registrationAction;regAction.disabled=true;
    const {error}=await supabase.from("registrations").update({payment_status:value}).eq("id",regAction.dataset.id);
    if(error){toast("Mise à jour impossible : "+error.message);regAction.disabled=false;return}
    toast(value==="paye"?"Paiement de l'inscription validé.":"Inscription marquée gratuite.");await loadData();
  }
  const presenceAction=e.target.closest("[data-presence-action]");if(presenceAction&&isStaff()){
    const value=presenceAction.dataset.presenceAction;presenceAction.disabled=true;
    const {error}=await supabase.from("registrations").update({presence_status:value}).eq("id",presenceAction.dataset.id);
    if(error){toast("Mise à jour impossible : "+error.message);presenceAction.disabled=false;return}
    toast(value==="present"?"Présence enregistrée.":"Absence enregistrée.");await loadData();
  }
  const saveMember=e.target.closest("[data-member-save]");if(saveMember&&isStaff()){
    const row=saveMember.closest("[data-member-row]");
    const method=row.querySelector("[data-member-payment-note]").value.trim();
    const table=saveMember.dataset.kind==="legacy"?"legacy_member_import":"memberships";
    saveMember.disabled=true;saveMember.textContent="Enregistrement…";
    const {error}=await supabase.from(table).update({payment_method:method||null}).eq("id",saveMember.dataset.id);
    if(error){toast("Enregistrement impossible : "+error.message);saveMember.disabled=false;saveMember.textContent="Enregistrer";return}
    toast("Suivi du règlement enregistré.");await loadData();
  }
  const membershipDecision=e.target.closest("[data-membership-decision]");if(membershipDecision&&isStaff()){
    const decision=membershipDecision.dataset.membershipDecision;membershipDecision.disabled=true;
    const requestRow=membershipDecision.closest("[data-membership-row]");
    const paymentMethod=requestRow?.querySelector("[data-payment-note]")?.value.trim()||"";
    const {error}=await supabase.from("memberships").update({decision_status:decision,payment_method:paymentMethod||null}).eq("id",membershipDecision.dataset.id);
    if(error){toast("Décision impossible à enregistrer : "+error.message);membershipDecision.disabled=false;return}
    toast(decision==="acceptee"?"Adhésion acceptée.":"Adhésion refusée.");await loadData();
  }
  const memberPayment=e.target.closest("[data-member-payment]");if(memberPayment&&isStaff()){
    const status=memberPayment.dataset.memberPayment,kind=memberPayment.dataset.kind;
    const table=kind==="legacy"?"legacy_member_import":"memberships";
    memberPayment.disabled=true;
    const patch=kind==="legacy"?{payment_status:status}:{payment_status:status,decision_status:"acceptee",paid_at:status==="paye"?new Date().toISOString():null};
    const {error}=await supabase.from(table).update(patch).eq("id",memberPayment.dataset.id);
    if(error){toast("Mise à jour impossible : "+error.message);memberPayment.disabled=false;return}
    toast(status==="paye"?"Paiement enregistré.":status==="offert"?"Adhésion marquée comme offerte.":"Règlement remis à « À régler ».");await loadData();
  }
});
function updateRegistrationPrice(){const f=$("#register-form");if(!f)return;const price=Number(f.dataset.price||0);const count=Math.max(1,Number(f.elements.participant_count.value||1));$("#registration-cost").textContent=price===0?"Cette activité est gratuite.":"Montant total à régler : "+money(price*count)+" ("+money(price)+" par personne)."}
$("#register-form").elements.participant_count.addEventListener("input",updateRegistrationPrice);
$("#document-upload-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!isStaff()){toast("Seuls les dirigeants peuvent ajouter un document.");return}
  const f=e.currentTarget,file=f.elements.file.files[0];if(!file){toast("Choisissez un fichier.");return}
  if(file.size>20*1024*1024){toast("Le fichier dépasse la limite de 20 Mo.");return}
  const ext=(file.name.split(".").pop()||"").toLowerCase();
  const mimeByExt={pdf:"application/pdf",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp"};
  const contentType=mimeByExt[ext];if(!contentType){toast("Format de fichier non accepté.");return}
  const submit=f.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="Téléversement…";
  const safeName=file.name.replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-110)||("document."+ext);
  const path=state.user.id+"/"+Date.now()+"-"+safeName;
  const {error:uploadError}=await supabase.storage.from("tsnt-documents").upload(path,file,{cacheControl:"3600",upsert:false,contentType});
  if(uploadError){toast("Envoi du fichier impossible : "+uploadError.message);submit.disabled=false;submit.textContent="Ajouter le document";return}
  const {error:rowError}=await supabase.from("documents").insert({title:f.elements.title.value.trim(),description:f.elements.description.value.trim()||null,file_path:path,visibility:f.elements.visibility.value,uploaded_by:state.user.id});
  if(rowError){
    await supabase.storage.from("tsnt-documents").remove([path]);
    toast("Document non enregistré : "+rowError.message);submit.disabled=false;submit.textContent="Ajouter le document";return;
  }
  f.reset();submit.disabled=false;submit.textContent="Ajouter le document";toast("Document ajouté et partagé.");await loadData();
});
$("#feedback-new-form").addEventListener("submit",async e=>{
  e.preventDefault();const f=e.currentTarget,submit=f.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="Envoi…";
  const {data:thread,error}=await supabase.from("feedback_threads").insert({user_id:state.user.id,category:f.elements.category.value,subject:f.elements.subject.value.trim()}).select("id").single();
  if(error){submit.disabled=false;submit.textContent="Envoyer mon retour";toast("Retour non créé : "+error.message);return}
  const {error:messageError}=await supabase.from("feedback_messages").insert({thread_id:thread.id,sender_id:state.user.id,body:f.elements.body.value.trim()});
  if(messageError)toast("Le retour est créé mais le message n’a pas pu être envoyé : "+messageError.message);
  else toast("Ton retour a bien été envoyé aux dirigeants.");
  f.reset();submit.disabled=false;submit.textContent="Envoyer mon retour";state.selectedFeedbackId=thread.id;await loadFeedback();showPage("feedback");
});
$("#feedback-conversation").addEventListener("submit",async e=>{
  if(e.target.id!=="feedback-reply-form")return;e.preventDefault();const f=e.target,body=f.elements.body.value.trim();if(!body||!state.selectedFeedbackId)return;
  const submit=f.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="Envoi…";
  const {error}=await supabase.from("feedback_messages").insert({thread_id:state.selectedFeedbackId,sender_id:state.user.id,body});
  if(error){toast("Message non envoyé : "+error.message);submit.disabled=false;submit.textContent="Envoyer le message";return}
  if(isStaff())await supabase.from("feedback_threads").update({status:"repondu",last_message_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",state.selectedFeedbackId);
  await loadFeedback();
});
$("#feedback-conversation").addEventListener("change",async e=>{
  if(e.target.id!=="feedback-status-select"||!isStaff())return;
  const {error}=await supabase.from("feedback_threads").update({status:e.target.value,updated_at:new Date().toISOString()}).eq("id",e.target.dataset.thread);
  if(error){toast("Statut non modifié : "+error.message);return}toast("Statut du retour mis à jour.");await loadFeedback();
});
$("#register-form").addEventListener("submit",async e=>{const f=e.currentTarget;if(e.submitter?.value==="cancel"){e.preventDefault();$("#register-dialog").close();f.reset();return}e.preventDefault();const activity=state.activities.find(a=>a.id===f.elements.activity_id.value);if(!activity){toast("Cette activité n'est plus disponible.");return}if(state.registrations.some(r=>r.activity_id===activity.id&&r.profile_id===state.user.id)){toast("Vous êtes déjà inscrit à cette activité.");$("#register-dialog").close();await loadData();return}const count=Number(f.elements.participant_count.value);if(!Number.isInteger(count)||count<1){toast("Indiquez un nombre de participants valide.");return}const stats=activityRegistrationStats(activity.id);if(activity.capacity&&stats.people+count>activity.capacity){toast("Il ne reste pas assez de places pour ce nombre de participants.");return}const payload={activity_id:activity.id,profile_id:state.user.id,participant_name:f.elements.participant_name.value.trim(),participant_count:count,phone:f.elements.phone.value.trim()||null,payment_status:Number(activity.price||0)>0?"en_attente":"gratuit"};const submit=f.querySelector('button[type="submit"]');submit.disabled=true;const {error}=await supabase.from("registrations").insert(payload);submit.disabled=false;if(error){toast("Inscription non enregistrée : "+error.message);return}$("#register-dialog").close();f.reset();toast(Number(activity.price||0)>0?"Inscription enregistrée. Le règlement sera à effectuer auprès des dirigeants.":"Votre inscription gratuite est enregistrée !");await loadData()});
$("#membership-form").elements.family_quotient.addEventListener("input",updateMembershipPrice);
function updateMembershipPrice(){const f=$("#membership-form");if(!f)return;const q=f.elements.family_quotient.value;$("#membership-price").textContent=q===""?"—":money(membershipPrice(q))}
$("#membership-form").addEventListener("submit",async e=>{
  e.preventDefault();const f=e.currentTarget;const q=Number(f.elements.family_quotient.value);const amount=membershipPrice(q);const year=new Date().getFullYear();
  const profilePatch={full_name:f.elements.full_name.value.trim(),phone:f.elements.phone.value.trim()};
  const {data:profile,error:profileError}=await supabase.from("profiles").update(profilePatch).eq("id",state.user.id).select().single();
  if(profileError){toast("Impossible d'enregistrer vos coordonnées : "+profileError.message);return}
  state.profile=profile;$("#user-name").textContent=profile.full_name.split(" ")[0];
  const payload={profile_id:state.user.id,year,amount,payment_status:"en_attente",payment_method:f.elements.payment_method.value,family_quotient:q,household_size:Number(f.elements.household_size.value),photo_consent:f.elements.photo_consent.value==="true",specific_information:f.elements.specific_information.value.trim()||null};
  const {data:membership,error}=await supabase.from("memberships").insert(payload).select("id").single();
  if(error){toast(error.code==="23505"?"Une demande existe déjà pour cette année.": "Demande non enregistrée : "+error.message);await loadData();return}
  const {error:mailError}=await supabase.functions.invoke("confirmation-adhesion",{body:{membership_id:membership.id}});
  if(mailError){console.error("E-mail adhésion",mailError);toast("Demande enregistrée. L’envoi du mail a échoué ; contactez les dirigeants.");}
  else toast("Demande envoyée ! Un e-mail avec le montant et le RIB vient de vous être adressé.");
  await loadData();showPage("membership");
});
$("#activity-edit-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!isStaff())return;
  const f=e.currentTarget,id=f.elements.id.value;
  const start=new Date(f.elements.start_at.value);
  const end=f.elements.end_at.value?new Date(f.elements.end_at.value):null;
  if(Number.isNaN(start.getTime())||(end&&Number.isNaN(end.getTime()))){toast("Vérifiez les dates de l’activité.");return}
  if(end&&end<start){toast("La fin doit être après le début.");return}
  const payload={
    title:f.elements.title.value.trim(),
    location:f.elements.location.value.trim()||null,
    start_at:start.toISOString(),
    end_at:end?end.toISOString():null,
    capacity:f.elements.capacity.value?Number(f.elements.capacity.value):null,
    price:Number(f.elements.price.value||0),
    description:f.elements.description.value.trim()||null
  };
  const submit=f.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="Enregistrement…";
  const {error}=await supabase.from("activities").update(payload).eq("id",id);
  submit.disabled=false;submit.textContent="Enregistrer les modifications";
  if(error){console.error("Modification activité",error);toast("Modification impossible : "+error.message);return}
  $("#activity-edit-dialog").close();toast("Activité modifiée. Les inscriptions déjà reçues sont conservées.");await loadData();
});
$("#activity-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const payload={title:f.elements.title.value.trim(),location:f.elements.location.value.trim()||null,start_at:new Date(f.elements.start_at.value).toISOString(),end_at:f.elements.end_at.value?new Date(f.elements.end_at.value).toISOString():null,capacity:f.elements.capacity.value?Number(f.elements.capacity.value):null,price:Number(f.elements.price.value||0),description:f.elements.description.value.trim()||null,status:"ouverte",created_by:state.user.id};const {data:createdActivity,error}=await supabase.from("activities").insert(payload).select("id").single();if(error){toast("Erreur : "+error.message);return}f.reset();const {data:pushResult,error:pushError}=await supabase.functions.invoke("notify-new-activity",{body:{activity_id:createdActivity.id}});if(pushError||pushResult?.error){console.error("Notifications nouvelle activité",pushError||pushResult?.error);toast("Activité publiée. L’envoi des notifications a échoué.");}else{toast(pushResult?.sent?`Activité publiée. ${pushResult.sent} notification(s) envoyée(s).`:"Activité publiée. Aucun appareil n’a encore activé les notifications.");}await loadData()});
$("#news-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const {error}=await supabase.from("announcements").insert({title:f.elements.title.value.trim(),content:f.elements.content.value.trim(),published:true,created_by:state.user.id});if(error){toast("Erreur : "+error.message);return}f.reset();toast("Actualité publiée.");await loadData()});
$("#profile-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;const {data,error}=await supabase.from("profiles").update({full_name:f.elements.full_name.value.trim(),phone:f.elements.phone.value.trim()||null}).eq("id",state.user.id).select().single();if(error){$("#profile-message").textContent="Erreur : "+error.message;return}state.profile=data;$("#user-name").textContent=(data.full_name||state.user.email).split(" ")[0];$("#profile-message").textContent="Profil enregistré."});
$("#refresh").addEventListener("click",async()=>{await loadData();toast("Données actualisées.")});
$("#push-toggle").addEventListener("click",togglePushNotifications);
if("serviceWorker" in navigator)window.addEventListener("load",async()=>{
  try{
    const hadController=!!navigator.serviceWorker.controller;
    const registration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
    registration.update().catch(console.warn);
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")registration.update().catch(console.warn)});
    let refreshed=false;
    navigator.serviceWorker.addEventListener("controllerchange",()=>{
      if(hadController&&!refreshed){refreshed=true;window.location.reload()}
    });
  }catch(error){console.warn("Mise à jour TSNT :",error)}
});
const {data:{session}}=await supabase.auth.getSession();if(session?.user)await startSession(session.user);else setConnected(false);

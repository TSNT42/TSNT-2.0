import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://btitquxwtprlpngzclnx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xLCKTso6eMPaMRrHlnAoRQ_29t_3CyG";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const state = { user:null, profile:null, activities:[], announcements:[], registrations:[], memberships:[], legacy:[], documents:[] };
let loginEmail = "";
let sessionLoading = false;
let realtimeChannel = null;
let reloadQueued = false;

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function fmtDate(value,opts={dateStyle:"medium",timeStyle:"short"}){if(!value)return "Date à préciser";return new Intl.DateTimeFormat("fr-FR",opts).format(new Date(value))}
function money(value){return Number(value||0).toLocaleString("fr-FR",{style:"currency",currency:"EUR"})}
function isStaff(){return ["president","tresorier","secretaire","animateur"].includes(state.profile?.role)}
function membershipPrice(q){q=Number(q);return q<=400?5:q<=600?10:q<=800?15:q<=1000?20:q<=1200?25:30}
function statusLabel(s){return s==="paye"?"Payé":s==="offert"?"Offerte":s==="gratuit"?"Gratuit":s==="en_attente"||s==="a_verifier"?"À régler":"—"}
function membershipPaymentActions(status,id,legacy=false){const attr=legacy?"data-legacy-payment-action":"data-membership-action";const actions=[];if(status==="paye"||status==="offert")actions.push(`<button class="button button-small button-outline" ${attr}="en_attente" data-id="${id}">${status==="paye"?"Annuler le paiement":"Annuler l’offre"}</button>`);if(status!=="paye")actions.push(`<button class="button button-small button-outline" ${attr}="paye" data-id="${id}">Marquer payée</button>`);if(status!=="offert")actions.push(`<button class="button button-small button-outline" ${attr}="offert" data-id="${id}">Marquer offerte</button>`);return actions.join("")}
function decisionLabel(s){return s==="acceptee"?"Acceptée":s==="refusee"?"Refusée":"À traiter"}
function setConnected(yes){$("#auth-screen").classList.toggle("hidden",yes);$("#app-screen").classList.toggle("hidden",!yes);$("#logout").classList.toggle("hidden",!yes);$("#connection").textContent=yes?"● Connecté":"● Déconnecté";$("#connection").classList.toggle("offline",!yes)}
function showPage(name){if(name==="admin"&&!isStaff())name="home";$$(".page").forEach(p=>p.classList.add("hidden"));$("#page-"+name)?.classList.remove("hidden");$$(".tab").forEach(t=>t.classList.toggle("active",t.dataset.page===name))}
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
  state.activities=acts.data||[];state.announcements=news.data||[];state.registrations=regs.data||[];state.memberships=members.data||[];state.documents=docs.data||[];state.legacy=legacy.data||[];
  renderData();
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
  const paid=current.filter(m=>m.payment_status==="paye").length+legacyCurrent.filter(m=>m.payment_status==="paye").length;
  const pending=current.filter(m=>(m.decision_status||"a_traiter")==="a_traiter").length;
  const acceptedRows=current.filter(m=>m.decision_status==="acceptee");
  const accepted=acceptedRows.length+legacyCurrent.length;
  const refused=current.filter(m=>m.decision_status==="refusee").length;
  const total=current.reduce((n,m)=>n+Number(m.amount||0),0)+legacyCurrent.reduce((n,m)=>n+Number(m.membership_amount||0),0);
  $("#admin-membership-summary").innerHTML=`<div class="admin-stat"><strong>${current.length}</strong><span>Demandes ${year}</span></div><div class="admin-stat"><strong>${pending}</strong><span>À traiter</span></div><div class="admin-stat"><strong>${accepted}</strong><span>Adhérents confirmés</span></div><div class="admin-stat"><strong>${refused}</strong><span>Refusées</span></div><div class="admin-stat"><strong>${paid}</strong><span>Payées</span></div><div class="admin-stat"><strong>${money(total)}</strong><span>Montant demandé</span></div>`;
  const requests=rows.filter(m=>(m.decision_status||"a_traiter")!=="acceptee");
  $("#admin-membership-requests").innerHTML=requests.length?`<table><thead><tr><th>Demandeur</th><th>Année</th><th>Montant</th><th>Questionnaire</th><th>État</th><th>Suivi du règlement</th><th>Actions</th></tr></thead><tbody>${requests.map(m=>`<tr data-membership-row="${m.id}"><td><b>${escapeHtml(m.profiles?.full_name||"Nom à compléter")}</b><small class="table-sub">${escapeHtml(m.profiles?.email||"")}</small><small class="table-sub">${escapeHtml(m.profiles?.phone||"")}</small></td><td>${m.year}</td><td>${money(m.amount)}</td><td><small>Foyer : ${m.household_size||"—"} personne(s)</small><small class="table-sub">Quotient : ${m.family_quotient??"—"} € · Photo : ${m.photo_consent===true?"Oui":m.photo_consent===false?"Non":"—"}</small>${m.specific_information?`<small class="table-sub">Précisions : ${escapeHtml(m.specific_information)}</small>`:""}</td><td><b>${decisionLabel(m.decision_status||"a_traiter")}</b></td><td><input type="text" data-payment-note value="${escapeHtml(m.payment_method||"")}" placeholder="Ex. Virement reçu…" aria-label="Suivi du règlement"><button class="button button-small button-primary" data-membership-save="${m.id}">Enregistrer</button></td><td><div class="admin-row-actions"><button class="button button-small button-outline" data-membership-decision="acceptee" data-id="${m.id}">Confirmer l'adhésion</button><button class="button button-small button-outline" data-membership-decision="refusee" data-id="${m.id}">Refuser</button></div></td></tr>`).join("")}</tbody></table>`:'<p class="muted">Aucune demande en attente de confirmation.</p>';
  const memberRows=acceptedRows.map(m=>`<tr data-membership-row="${m.id}"><td><b>${escapeHtml(m.profiles?.full_name||"Nom à compléter")}</b><small class="table-sub">${escapeHtml(m.profiles?.email||"")}</small><small class="table-sub">${escapeHtml(m.profiles?.phone||"")}</small></td><td>${m.year}</td><td>${money(m.amount)}</td><td><b>Adhésion confirmée</b><small class="table-sub">Foyer : ${m.household_size||"—"} personne(s) · Quotient : ${m.family_quotient??"—"} €</small></td><td><span class="status-pill">${escapeHtml(statusLabel(m.payment_status||"en_attente"))}</span><input type="text" data-payment-note value="${escapeHtml(m.payment_method||"")}" placeholder="Ex. Virement reçu…" aria-label="Suivi du règlement"><button class="button button-small button-primary" data-membership-save="${m.id}">Enregistrer</button></td><td><div class="admin-row-actions">${membershipPaymentActions(m.payment_status||"en_attente",m.id)}${!m.profiles?.email||["paye","offert"].includes(m.payment_status)?"":`<button class="button button-small button-outline" data-membership-remind="${m.id}">Relancer</button>`}</div></td></tr>`);
  const legacyRows=state.legacy.map(m=>`<tr data-legacy-row="${m.id}"><td><b>${escapeHtml(m.first_name)} ${escapeHtml(m.last_name)}</b><small class="table-sub">${escapeHtml(m.email||"")}</small><small class="table-sub">${escapeHtml(m.phone||"")}</small></td><td>${m.membership_year||"—"}</td><td>${money(m.membership_amount)}</td><td><b>Adhérent historique</b><small class="table-sub">Foyer : ${m.household_size||"—"} personne(s)</small></td><td><span class="status-pill">${escapeHtml(statusLabel(m.payment_status||"en_attente"))}</span><input type="text" data-legacy-payment-note value="${escapeHtml(m.payment_method||"")}" placeholder="Ex. Virement reçu…" aria-label="Suivi du règlement"><button class="button button-small button-primary" data-legacy-payment-save="${m.id}">Enregistrer</button></td><td><div class="admin-row-actions">${membershipPaymentActions(m.payment_status||"en_attente",m.id,true)}${!m.email||["paye","offert"].includes(m.payment_status)? "":`<button class="button button-small button-outline" data-legacy-remind="${m.id}">Relancer</button>`}<button class="button button-small button-outline" data-legacy-delete="${m.id}" data-name="${escapeHtml(m.first_name+" "+m.last_name)}">Supprimer</button></div></td></tr>`);
  const allMembers=[...memberRows,...legacyRows];
  $("#admin-members-list").innerHTML=allMembers.length?`<table><thead><tr><th>Adhérent</th><th>Année</th><th>Tarif</th><th>Statut</th><th>Suivi du règlement</th><th>Actions</th></tr></thead><tbody>${allMembers.join("")}</tbody></table>`:'<p class="muted">Aucun adhérent confirmé pour le moment. Les demandes apparaîtront ici après confirmation.</p>';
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
    return `<details class="activity-detail"><summary><span><b>${escapeHtml(a.title)}</b><small>${money(a.price||0)} / personne</small></span><span class="activity-total"><b>${rows.length}</b> inscription(s)<small>${people} participant(s)${capacity!==null?' · '+capacity+' place(s) libre(s)':''}</small><small>${a.price>0?money(received)+" réglés / "+money(expected)+" attendus":"Activité gratuite"}</small></span></summary><div class="activity-social-tools"><button class="button button-primary" type="button" data-social-publication="${a.id}">📣 Générer la publication Facebook / Instagram</button></div><div class="table-wrap activity-detail-table">${rows.length?`<table><thead><tr><th>Inscrit</th><th>Participants</th><th>Téléphone</th><th>Montant</th><th>Paiement</th><th>Présence</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${escapeHtml(r.participant_name)}</b><small class="table-sub">${escapeHtml(r.profiles?.email||"")}</small></td><td>${r.participant_count}</td><td>${escapeHtml(r.phone||r.profiles?.phone||"—")}</td><td><b>${money(Number(a.price||0)*Number(r.participant_count||0))}</b></td><td><span class="status-pill">${escapeHtml(statusLabel(r.payment_status))}</span><div class="admin-row-actions"><button class="button button-small button-outline" data-registration-action="paye" data-id="${r.id}" ${r.payment_status==="gratuit"?"disabled":""}>Payé</button><button class="button button-small button-outline" data-registration-action="gratuit" data-id="${r.id}" ${r.payment_status==="paye"?"disabled":""}>Offert</button></div></td><td><span class="status-pill">${r.presence_status==="present"?"Présent":r.presence_status==="absent"?"Absent":"À pointer"}</span><div class="admin-row-actions"><button class="button button-small button-outline" data-presence-action="present" data-id="${r.id}">Présent</button><button class="button button-small button-outline" data-presence-action="absent" data-id="${r.id}">Absent</button></div></td></tr>`).join("")}</tbody></table>`:'<p class="muted">Personne ne s’est encore inscrit à cette activité.</p>'}</div></details>`;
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
  $("#documents-list").innerHTML=state.documents.map(d=>`<div class="list-item"><b>▤ ${escapeHtml(d.title)}</b><small>${escapeHtml(d.description||"Document partagé")} · ${escapeHtml(d.visibility)}</small><p><a href="${escapeHtml(d.file_path)}" target="_blank" rel="noopener">Ouvrir le document ↗</a></p></div>`).join("")||'<p class="muted">Aucun document partagé pour le moment.</p>';
  renderMembershipPage();
  if(isStaff()){renderAdminMemberships();renderAdminActivities()}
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
    .subscribe();
}
function queueReload(){if(reloadQueued)return;reloadQueued=true;setTimeout(()=>{reloadQueued=false;loadData().catch(console.error)},500)}
async function startSession(user){
  if(sessionLoading)return;
  sessionLoading=true;state.user=user;
  let stage="chargement du profil";
  try{await loadProfile();setConnected(true);$("#today").textContent=new Intl.DateTimeFormat("fr-FR",{dateStyle:"full"}).format(new Date());stage="chargement des données";await loadData();stage="mise en place de la synchronisation";startRealtime();showPage("home")}
  catch(error){console.error("Échec de connexion TSNT ("+stage+")",error);const message="Connexion impossible ("+stage+") : "+(error?.message||String(error));try{await supabase.auth.signOut()}catch(signOutError){console.warn("Déconnexion de secours impossible",signOutError)}state.user=null;state.profile=null;setConnected(false);$("#login-form").classList.remove("hidden");$("#otp-form").classList.add("hidden");$("#auth-message").textContent=message;toast(message)}
  finally{sessionLoading=false}
}
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();loginEmail=$("#email").value.trim();const btn=e.submitter;btn.disabled=true;btn.textContent="Envoi…";const {error}=await supabase.auth.signInWithOtp({email:loginEmail,options:{shouldCreateUser:true}});btn.disabled=false;btn.textContent="Recevoir mon code de connexion";if(error){$("#auth-message").textContent=error.message;return}$("#login-form").classList.add("hidden");$("#otp-form").classList.remove("hidden");$("#auth-message").textContent="Un code à 8 chiffres vient d'être envoyé à "+loginEmail+"."});
$("#otp-form").addEventListener("submit",async e=>{e.preventDefault();const token=$("#otp").value.trim();const {data,error}=await supabase.auth.verifyOtp({email:loginEmail,token,type:"email"});if(error){$("#auth-message").textContent="Code invalide ou expiré : "+error.message;return}$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Connexion…";if(data.user)await startSession(data.user)});
$("#back-email").addEventListener("click",()=>{$("#otp-form").classList.add("hidden");$("#login-form").classList.remove("hidden");$("#auth-message").textContent="Saisissez votre adresse e-mail."});
$("#logout").addEventListener("click",async()=>{if(realtimeChannel){await supabase.removeChannel(realtimeChannel);realtimeChannel=null}await supabase.auth.signOut();state.user=null;state.profile=null;setConnected(false);$("#login-form").classList.remove("hidden");$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Vous êtes déconnecté."});
supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!state.user){setTimeout(()=>{if(!state.user)startSession(session.user)},0)}if(!session){state.user=null;state.profile=null;setConnected(false)}});
$$(".tab").forEach(t=>t.addEventListener("click",()=>showPage(t.dataset.page)));
document.addEventListener("click",async e=>{
  const go=e.target.closest("[data-go]");if(go)showPage(go.dataset.go);
  const socialBtn=e.target.closest("[data-social-publication]");if(socialBtn){openSocialPublication(socialBtn.dataset.socialPublication);return}
  const copyFacebook=e.target.closest("[data-copy-facebook]");if(copyFacebook){await copySocialText("#social-facebook-text");return}
  const copyInstagram=e.target.closest("[data-copy-instagram]");if(copyInstagram){await copySocialText("#social-instagram-text");return}
  const btn=e.target.closest(".register-btn");if(btn){const activity=state.activities.find(a=>a.id===btn.dataset.id);if(!activity)return;$("#register-title").textContent="S'inscrire · "+btn.dataset.title;$("#register-form").elements.activity_id.value=btn.dataset.id;$("#register-form").dataset.price=String(Number(activity.price||0));$("#register-form").elements.participant_count.value="1";updateRegistrationPrice();$("#register-dialog").showModal()}
  const membershipRemind=e.target.closest("[data-membership-remind]");if(membershipRemind&&isStaff()){
    membershipRemind.disabled=true;membershipRemind.textContent="Envoi…";
    const {data,error}=await supabase.functions.invoke("relance-adhesion",{body:{member_id:membershipRemind.dataset.membershipRemind,member_type:"membership"}});
    if(error||data?.error){toast("E-mail non envoyé : "+(data?.error||error.message));membershipRemind.disabled=false;membershipRemind.textContent="Relancer";return}
    toast("Relance envoyée à "+data.sent_to);membershipRemind.textContent="Envoyé";
  }
  const legacyRemind=e.target.closest("[data-legacy-remind]");if(legacyRemind&&isStaff()){
    legacyRemind.disabled=true;legacyRemind.textContent="Envoi…";
    const {data,error}=await supabase.functions.invoke("relance-adhesion",{body:{member_id:legacyRemind.dataset.legacyRemind}});
    if(error||data?.error){toast("E-mail non envoyé : "+(data?.error||error.message));legacyRemind.disabled=false;legacyRemind.textContent="Relancer";return}
    toast("Relance envoyée à "+data.sent_to);legacyRemind.textContent="Envoyé";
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
  const saveMembership=e.target.closest("[data-membership-save]");if(saveMembership&&isStaff()){
    const row=saveMembership.closest("[data-membership-row]");
    const method=row.querySelector("[data-payment-note]").value.trim();
    saveMembership.disabled=true;saveMembership.textContent="Enregistrement…";
    const {error}=await supabase.from("memberships").update({payment_method:method||null}).eq("id",saveMembership.dataset.membershipSave);
    if(error){toast("Enregistrement impossible : "+error.message);saveMembership.disabled=false;saveMembership.textContent="Enregistrer";return}
    toast("Suivi du règlement enregistré.");await loadData();
  }
  const saveLegacyPayment=e.target.closest("[data-legacy-payment-save]");if(saveLegacyPayment&&isStaff()){
    const row=saveLegacyPayment.closest("[data-legacy-row]");
    const method=row.querySelector("[data-legacy-payment-note]").value.trim();
    saveLegacyPayment.disabled=true;saveLegacyPayment.textContent="Enregistrement…";
    const {error}=await supabase.from("legacy_member_import").update({payment_method:method||null}).eq("id",saveLegacyPayment.dataset.legacyPaymentSave);
    if(error){toast("Enregistrement impossible : "+error.message);saveLegacyPayment.disabled=false;saveLegacyPayment.textContent="Enregistrer";return}
    toast("Suivi du règlement enregistré.");await loadData();
  }
  const membershipDecision=e.target.closest("[data-membership-decision]");if(membershipDecision&&isStaff()){
    const decision=membershipDecision.dataset.membershipDecision;membershipDecision.disabled=true;
    const {error}=await supabase.from("memberships").update({decision_status:decision}).eq("id",membershipDecision.dataset.id);
    if(error){toast("Décision impossible à enregistrer : "+error.message);membershipDecision.disabled=false;return}
    toast(decision==="acceptee"?"Adhésion acceptée.":"Adhésion refusée.");await loadData();
  }
  const deleteLegacy=e.target.closest("[data-legacy-delete]");if(deleteLegacy&&isStaff()){
    const memberName=deleteLegacy.dataset.name||"cet adhérent";
    if(!window.confirm("Supprimer définitivement le dossier historique de "+memberName+" ? Cette action ne supprimera pas son compte utilisateur."))return;
    deleteLegacy.disabled=true;deleteLegacy.textContent="Suppression…";
    const {data:deleted,error}=await supabase.from("legacy_member_import").delete().eq("id",deleteLegacy.dataset.legacyDelete).select("id").maybeSingle();
    if(error){toast("Suppression impossible : "+error.message);deleteLegacy.disabled=false;deleteLegacy.textContent="Supprimer";return}
    if(!deleted){toast("Aucun dossier supprimé. Vérifiez vos droits ou actualisez la page.");return}
    toast("Dossier historique supprimé.");await loadData();
  }
  const payment=e.target.closest("[data-membership-action]");if(payment&&isStaff()){
    const status=payment.dataset.membershipAction;payment.disabled=true;
    const patch={payment_status:status,decision_status:"acceptee",paid_at:status==="paye"?new Date().toISOString():null};
    const {error}=await supabase.from("memberships").update(patch).eq("id",payment.dataset.id);
    if(error){toast("Mise à jour impossible : "+error.message);payment.disabled=false;return}
    toast(status==="paye"?"Paiement de l'adhésion enregistré.":"Adhésion marquée comme offerte.");await loadData();
  }
  const legacyPayment=e.target.closest("[data-legacy-payment-action]");if(legacyPayment&&isStaff()){
    const status=legacyPayment.dataset.legacyPaymentAction;legacyPayment.disabled=true;
    const {error}=await supabase.from("legacy_member_import").update({payment_status:status}).eq("id",legacyPayment.dataset.id);
    if(error){toast("Mise à jour impossible : "+error.message);legacyPayment.disabled=false;return}
    toast(status==="paye"?"Paiement de l'adhérent historique enregistré.":"Adhésion historique marquée comme offerte.");await loadData();
  }
});
function updateRegistrationPrice(){const f=$("#register-form");if(!f)return;const price=Number(f.dataset.price||0);const count=Math.max(1,Number(f.elements.participant_count.value||1));$("#registration-cost").textContent=price===0?"Cette activité est gratuite.":"Montant total à régler : "+money(price*count)+" ("+money(price)+" par personne)."}
$("#register-form").elements.participant_count.addEventListener("input",updateRegistrationPrice);
$("#register-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;const activity=state.activities.find(a=>a.id===f.elements.activity_id.value);if(!activity){toast("Cette activité n'est plus disponible.");return}if(state.registrations.some(r=>r.activity_id===activity.id&&r.profile_id===state.user.id)){toast("Vous êtes déjà inscrit à cette activité.");$("#register-dialog").close();await loadData();return}const count=Number(f.elements.participant_count.value);if(!Number.isInteger(count)||count<1){toast("Indiquez un nombre de participants valide.");return}const stats=activityRegistrationStats(activity.id);if(activity.capacity&&stats.people+count>activity.capacity){toast("Il ne reste pas assez de places pour ce nombre de participants.");return}const payload={activity_id:activity.id,profile_id:state.user.id,participant_name:f.elements.participant_name.value.trim(),participant_count:count,phone:f.elements.phone.value.trim()||null,payment_status:Number(activity.price||0)>0?"en_attente":"gratuit"};const submit=f.querySelector('button[type="submit"]');submit.disabled=true;const {error}=await supabase.from("registrations").insert(payload);submit.disabled=false;if(error){toast("Inscription non enregistrée : "+error.message);return}$("#register-dialog").close();f.reset();toast(Number(activity.price||0)>0?"Inscription enregistrée. Le règlement sera à effectuer auprès des dirigeants.":"Votre inscription gratuite est enregistrée !");await loadData()});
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
$("#activity-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const payload={title:f.elements.title.value.trim(),location:f.elements.location.value.trim()||null,start_at:new Date(f.elements.start_at.value).toISOString(),end_at:f.elements.end_at.value?new Date(f.elements.end_at.value).toISOString():null,capacity:f.elements.capacity.value?Number(f.elements.capacity.value):null,price:Number(f.elements.price.value||0),description:f.elements.description.value.trim()||null,status:"ouverte",created_by:state.user.id};const {error}=await supabase.from("activities").insert(payload);if(error){toast("Erreur : "+error.message);return}f.reset();toast("Activité publiée.");await loadData()});
$("#news-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const {error}=await supabase.from("announcements").insert({title:f.elements.title.value.trim(),content:f.elements.content.value.trim(),published:true,created_by:state.user.id});if(error){toast("Erreur : "+error.message);return}f.reset();toast("Actualité publiée.");await loadData()});
$("#profile-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;const {data,error}=await supabase.from("profiles").update({full_name:f.elements.full_name.value.trim(),phone:f.elements.phone.value.trim()||null}).eq("id",state.user.id).select().single();if(error){$("#profile-message").textContent="Erreur : "+error.message;return}state.profile=data;$("#user-name").textContent=(data.full_name||state.user.email).split(" ")[0];$("#profile-message").textContent="Profil enregistré."});
$("#refresh").addEventListener("click",async()=>{await loadData();toast("Données actualisées.")});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));
const {data:{session}}=await supabase.auth.getSession();if(session?.user)await startSession(session.user);else setConnected(false);

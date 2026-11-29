import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://btitquxwtprlpngzclnx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xLCKTso6eMPaMRrHlnAoRQ_29t_3CyG";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const state = { user:null, profile:null, activities:[], announcements:[], registrations:[], memberships:[], documents:[] };
let loginEmail = "";
let sessionLoading = false;

function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function fmtDate(value,opts={dateStyle:"medium",timeStyle:"short"}){if(!value)return "Date à préciser";return new Intl.DateTimeFormat("fr-FR",opts).format(new Date(value))}
function isStaff(){return ["president","tresorier","secretaire","animateur"].includes(state.profile?.role)}
function setConnected(yes){$("#auth-screen").classList.toggle("hidden",yes);$("#app-screen").classList.toggle("hidden",!yes);$("#logout").classList.toggle("hidden",!yes);$("#connection").textContent=yes?"● Connecté":"● Déconnecté";$("#connection").classList.toggle("offline",!yes)}
function showPage(name){$$(".page").forEach(p=>p.classList.add("hidden"));$("#page-"+name)?.classList.remove("hidden");$$(".tab").forEach(t=>t.classList.toggle("active",t.dataset.page===name))}
function activityCard(a){const date=fmtDate(a.start_at);return `<article class="activity-card"><span class="activity-date">${escapeHtml(date)}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.description||"Retrouvez-nous pour ce moment convivial.")}</p><div class="activity-meta"><span>⌖ ${escapeHtml(a.location||"Lieu à confirmer")}</span><span>€ ${Number(a.price||0).toLocaleString("fr-FR",{minimumFractionDigits:0,maximumFractionDigits:2})}</span>${a.capacity?'<span>♧ '+a.capacity+' places</span>':""}</div><button class="button button-primary register-btn" data-id="${a.id}" data-title="${escapeHtml(a.title)}">M'inscrire</button></article>`}
function announcementItem(a){return `<article class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.created_at,{dateStyle:"medium"}))}</small><p class="muted" style="font-size:13px;margin:8px 0 0;white-space:pre-wrap">${escapeHtml(a.content)}</p></article>`}
async function loadData(){
  const now=new Date().toISOString();
  const [acts,news,regs,members,docs]=await Promise.all([
    supabase.from("activities").select("*").neq("status","annulee").gte("start_at",now).order("start_at").limit(30),
    supabase.from("announcements").select("*").eq("published",true).order("created_at",{ascending:false}).limit(20),
    (isStaff()?supabase.from("registrations").select("*, activities(title,start_at)").order("created_at",{ascending:false}).limit(100):supabase.from("registrations").select("*, activities(title,start_at)").eq("profile_id",state.user.id).order("created_at",{ascending:false}).limit(50)),
    supabase.from("memberships").select("*").eq("profile_id",state.user.id).order("year",{ascending:false}).limit(5),
    supabase.from("documents").select("*").order("created_at",{ascending:false}).limit(50)
  ]);
  if(acts.error)console.warn("activities",acts.error);if(news.error)console.warn("announcements",news.error);
  state.activities=acts.data||[];state.announcements=news.data||[];state.registrations=regs.data||[];state.memberships=members.data||[];state.documents=docs.data||[];
  renderData();
}
function renderData(){
  const upcoming=state.activities.filter(a=>a.status==="ouverte");
  $("#stat-activities").textContent=upcoming.length;
  $("#stat-registrations").textContent=state.registrations.length;
  const current=state.memberships.find(m=>m.year===new Date().getFullYear());
  $("#stat-membership").textContent=current?(current.payment_status==="paye"?"À jour":current.payment_status==="offert"?"Offerte":"En attente"):"Non renseignée";
  $("#stat-membership-note").textContent="Adhésion "+new Date().getFullYear();
  $("#home-activities").innerHTML=state.activities.slice(0,3).map(a=>`<div class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.start_at))} · ${escapeHtml(a.location||"Lieu à confirmer")}</small></div>`).join("")||'<p class="muted">Aucune activité programmée pour le moment.</p>';
  $("#home-news").innerHTML=state.announcements.slice(0,3).map(a=>`<div class="list-item"><b>${escapeHtml(a.title)}</b><small>${escapeHtml(fmtDate(a.created_at,{dateStyle:"medium"}))}</small></div>`).join("")||'<p class="muted">Aucune actualité publiée.</p>';
  $("#activities-list").innerHTML=state.activities.map(activityCard).join("")||'<div class="panel"><p class="muted">Aucune activité à venir pour le moment. Revenez bientôt !</p></div>';
  $("#news-list").innerHTML=state.announcements.map(announcementItem).join("")||'<p class="muted">Aucune actualité publiée.</p>';
  $("#documents-list").innerHTML=state.documents.map(d=>`<div class="list-item"><b>▤ ${escapeHtml(d.title)}</b><small>${escapeHtml(d.description||"Document partagé")} · ${escapeHtml(d.visibility)}</small><p><a href="${escapeHtml(d.file_path)}" target="_blank" rel="noopener">Ouvrir le document ↗</a></p></div>`).join("")||'<p class="muted">Aucun document partagé pour le moment.</p>';
  $("#admin-registrations").innerHTML=isStaff()?renderAdminRegistrations():"";
}
function renderAdminRegistrations(){
  const rows=state.registrations;
  return rows.length?'<table><thead><tr><th>Activité</th><th>Participant</th><th>Personnes</th><th>Paiement</th></tr></thead><tbody>'+rows.map(r=>`<tr><td>${escapeHtml(r.activities?.title||"—")}</td><td>${escapeHtml(r.participant_name)}</td><td>${r.participant_count}</td><td>${escapeHtml(r.payment_status)}</td></tr>`).join("")+'</tbody></table>':'<p class="muted">Aucune inscription visible dans cet espace.</p>';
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
async function startSession(user){
  if(sessionLoading)return;
  sessionLoading=true;
  state.user=user;
  try{await loadProfile();setConnected(true);$("#today").textContent=new Intl.DateTimeFormat("fr-FR",{dateStyle:"full"}).format(new Date());await loadData();showPage("home")}
  catch(error){console.error(error);toast("Impossible de charger votre profil : "+error.message);await supabase.auth.signOut()}
  finally{sessionLoading=false}
}
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();loginEmail=$("#email").value.trim();const btn=e.submitter;btn.disabled=true;btn.textContent="Envoi…";const {error}=await supabase.auth.signInWithOtp({email:loginEmail,options:{shouldCreateUser:true}});btn.disabled=false;btn.textContent="Recevoir mon code de connexion";if(error){$("#auth-message").textContent=error.message;return}$("#login-form").classList.add("hidden");$("#otp-form").classList.remove("hidden");$("#auth-message").textContent="Un code à 8 chiffres vient d'être envoyé à "+loginEmail+"."});
$("#otp-form").addEventListener("submit",async e=>{e.preventDefault();const token=$("#otp").value.trim();const {data,error}=await supabase.auth.verifyOtp({email:loginEmail,token,type:"email"});if(error){$("#auth-message").textContent="Code invalide ou expiré : "+error.message;return}$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Connexion…";if(data.user)await startSession(data.user)});
$("#back-email").addEventListener("click",()=>{$("#otp-form").classList.add("hidden");$("#login-form").classList.remove("hidden");$("#auth-message").textContent="Saisissez votre adresse e-mail."});
$("#logout").addEventListener("click",async()=>{await supabase.auth.signOut();state.user=null;state.profile=null;setConnected(false);$("#login-form").classList.remove("hidden");$("#otp-form").classList.add("hidden");$("#auth-message").textContent="Vous êtes déconnecté."});
supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!state.user){setTimeout(()=>{if(!state.user)startSession(session.user)},0)}if(!session){state.user=null;state.profile=null;setConnected(false)}});
$$(".tab").forEach(t=>t.addEventListener("click",()=>showPage(t.dataset.page)));
document.addEventListener("click",e=>{const go=e.target.closest("[data-go]");if(go)showPage(go.dataset.go);const btn=e.target.closest(".register-btn");if(btn){$("#register-title").textContent="S'inscrire · "+btn.dataset.title;$("#register-form").elements.activity_id.value=btn.dataset.id;$("#register-dialog").showModal()}});
$("#register-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;const payload={activity_id:f.elements.activity_id.value,profile_id:state.user.id,participant_name:f.elements.participant_name.value.trim(),participant_count:Number(f.elements.participant_count.value),phone:f.elements.phone.value.trim()||null};const {error}=await supabase.from("registrations").insert(payload);if(error){toast("Inscription non enregistrée : "+error.message);return}$("#register-dialog").close();f.reset();toast("Votre demande d'inscription est envoyée !");await loadData()});
$("#activity-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const payload={title:f.elements.title.value.trim(),location:f.elements.location.value.trim()||null,start_at:new Date(f.elements.start_at.value).toISOString(),end_at:f.elements.end_at.value?new Date(f.elements.end_at.value).toISOString():null,capacity:f.elements.capacity.value?Number(f.elements.capacity.value):null,price:Number(f.elements.price.value||0),description:f.elements.description.value.trim()||null,status:"ouverte",created_by:state.user.id};const {error}=await supabase.from("activities").insert(payload);if(error){toast("Erreur : "+error.message);return}f.reset();toast("Activité publiée.");await loadData()});
$("#news-form").addEventListener("submit",async e=>{e.preventDefault();if(!isStaff())return;const f=e.currentTarget;const {error}=await supabase.from("announcements").insert({title:f.elements.title.value.trim(),content:f.elements.content.value.trim(),published:true,created_by:state.user.id});if(error){toast("Erreur : "+error.message);return}f.reset();toast("Actualité publiée.");await loadData()});
$("#profile-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget;const {data,error}=await supabase.from("profiles").update({full_name:f.elements.full_name.value.trim(),phone:f.elements.phone.value.trim()||null}).eq("id",state.user.id).select().single();if(error){$("#profile-message").textContent="Erreur : "+error.message;return}state.profile=data;$("#user-name").textContent=(data.full_name||state.user.email).split(" ")[0];$("#profile-message").textContent="Profil enregistré."});
$("#refresh").addEventListener("click",async()=>{await loadData();toast("Données actualisées.")});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));
const {data:{session}}=await supabase.auth.getSession();if(session?.user)await startSession(session.user);else setConnected(false);

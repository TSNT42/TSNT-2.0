import { QUESTION_BANK, CATEGORIES, buildQuestions } from "./questions.js";
const API = "https://btitquxwtprlpngzclnx.supabase.co/functions/v1/quiz-battle-api";
const KEY = "sb_publishable_xLCKTso6eMPaMRrHlnAoRQ_29t_3CyG";
const $ = s => document.querySelector(s);
const state = { session:null, snapshot:null, poll:null, clock:null, sound:true, audio:null, publicMode:false, publicCode:null, submitted:false, autoRevealFor:null, localQuestions:[], localIndex:0, localBuzzTeamId:null, localAttemptedTeams:[] };
const colors = ["#ef4444","#2878e5","#16a36a","#9256d8","#f59e0b","#ec4899"];
let customQuestions=[];
try{customQuestions=JSON.parse(localStorage.getItem("tsnt-quiz-custom-questions")||"[]");if(!Array.isArray(customQuestions))customQuestions=[];}catch{customQuestions=[];}
const typeLabels = {classic:"QUIZ CLASSIQUE",true_false:"VRAI OU FAUX",buzzer:"BUZZER",mystery:"QUESTION MYSTÈRE",final:"GRANDE FINALE"};
function escapeHtml(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600);}
function playTone(freq=660,duration=.12){if(!state.sound)return;try{state.audio ||= new (window.AudioContext||window.webkitAudioContext)();const o=state.audio.createOscillator(),g=state.audio.createGain();o.frequency.value=freq;o.type="sine";g.gain.setValueAtTime(.08,state.audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,state.audio.currentTime+duration);o.connect(g);g.connect(state.audio.destination);o.start();o.stop(state.audio.currentTime+duration);}catch{}}
async function api(action,body={},session=state.session){
 const headers={"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+KEY};
 if(session?.organizerToken)headers["x-organizer-token"]=session.organizerToken;
 if(session?.playerToken)headers["x-player-token"]=session.playerToken;
 const response=await fetch(API,{method:"POST",headers,body:JSON.stringify({action,...body})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Le serveur ne répond pas.");
 return data;
}
function showScreen(name){["home-screen","room-screen","public-screen"].forEach(id=>$("#"+id).classList.toggle("hidden",id!==name));}

function renderCustomQuestions(){
 $("#custom-count").textContent=customQuestions.length+" question"+(customQuestions.length>1?"s":"")+" personnelle"+(customQuestions.length>1?"s":"");
 $("#custom-question-list").innerHTML=customQuestions.map((q,i)=>'<div class="custom-question-row"><span>'+escapeHtml(q.prompt)+'</span><button type="button" data-custom-remove="'+i+'" aria-label="Supprimer">×</button></div>').join("")||'<p class="form-note">Aucune question personnelle enregistrée.</p>';
 $("#custom-question-list").querySelectorAll("[data-custom-remove]").forEach(btn=>btn.addEventListener("click",()=>{
  customQuestions.splice(Number(btn.dataset.customRemove),1);saveCustomQuestions();
 }));
}
function saveCustomQuestions(){
 localStorage.setItem("tsnt-quiz-custom-questions",JSON.stringify(customQuestions));
 categoryUI();renderCustomQuestions();
}
function addCustomQuestion(){
 const options=["a","b","c","d"].map(k=>$("#custom-"+k).value.trim());
 const correct=options[Number($("#custom-correct").value)];
 const prompt=$("#custom-prompt").value.trim();
 if(!prompt||options.some(x=>!x)||!correct){toast("Complète la question et ses quatre réponses.");return;}
 customQuestions.push({category:$("#custom-category").value.trim()||"Personnalisé",difficulty:$("#custom-difficulty").value,prompt,options,correctAnswer:correct,explanation:$("#custom-explanation").value.trim()});
 saveCustomQuestions();["custom-prompt","custom-a","custom-b","custom-c","custom-d","custom-explanation"].forEach(id=>$("#"+id).value="");$("#custom-category").value="Personnalisé";toast("Question ajoutée à ta banque personnelle !");
}
function exportCustomQuestions(){
 const blob=new Blob([JSON.stringify(customQuestions,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="quiz-battle-questions-tsnt.json";a.click();URL.revokeObjectURL(url);
}
async function importCustomQuestions(file){
 try{
  const parsed=JSON.parse(await file.text());
  if(!Array.isArray(parsed))throw new Error("Le fichier doit contenir une liste de questions.");
  const valid=parsed.filter(q=>q&&typeof q.prompt==="string"&&typeof q.correctAnswer==="string"&&Array.isArray(q.options)&&q.options.length>=2);
  if(!valid.length)throw new Error("Aucune question valide trouvée.");
  customQuestions=[...customQuestions,...valid.slice(0,200)].slice(0,300);saveCustomQuestions();toast(valid.length+" question(s) importée(s).");
 }catch(e){toast(e.message||"Fichier JSON invalide.");}
}

function categoryUI(){
 $("#category-list").innerHTML=[...new Set([...CATEGORIES,...customQuestions.map(q=>q.category)])].sort((a,b)=>a.localeCompare(b,"fr")).map((c,i)=>'<label class="category-chip"><input type="checkbox" value="'+escapeHtml(c)+'" '+(i<8?'checked':'')+'><span>'+escapeHtml(c)+'</span></label>').join("");
}
function sessionSave(s){state.session=s;sessionStorage.setItem("tsnt-quiz-session",JSON.stringify(s));}
function stopPolling(){if(state.poll)clearInterval(state.poll);if(state.clock)clearInterval(state.clock);state.poll=null;state.clock=null;}
function startPolling(){stopPolling();if(state.session?.localMode){state.clock=setInterval(renderTimer,500);renderRoom();return;}poll();state.poll=setInterval(poll,2300);state.clock=setInterval(renderTimer,500);}
async function poll(){if(!state.session||state.session.localMode)return;try{const snap=await api("snapshot",{roomId:state.session.roomId});const old=state.snapshot?.room?.buzzerTeamId;state.snapshot=snap;renderRoom();if(snap.room.buzzerTeamId&&snap.room.buzzerTeamId!==old)playTone(980,.24);}catch(e){if(!state.snapshot)toast(e.message);}}
function renderTeams(teams){
 return (teams||[]).map(t=>'<div class="team-card" style="--team:'+t.color+'"><strong>'+escapeHtml(t.name)+'</strong><small>'+Number(t.score||0)+' points</small></div>').join("");
}
function renderLobby(s){
 $("#start-panel").classList.toggle("hidden",state.session.role!=="organizer");
 const local=Boolean(state.session.localMode);
 $("#start-game").disabled=local?false:(s.players.length<1||s.players.some(p=>!p.teamId));
 $("#start-game").textContent=local?"🚀 Lancer le quiz sur ce téléphone":s.players.length<1?"En attente du premier joueur":s.players.some(p=>!p.teamId)?"Affecte tous les joueurs aux équipes":"🚀 Lancer la Quiz Battle";
 const host=state.session.role==="organizer";
 $("#lobby-players").parentElement.classList.toggle("hidden",local);
 $("#lobby-players").parentElement.previousElementSibling?.classList.toggle("hidden",local);
 $("#lobby-panel .invite-panel").classList.toggle("hidden",local);
 $("#room-code").textContent=local?"MODE LOCAL":s.room.code;
 $("#manual-hint").classList.toggle("hidden",!host||state.session.teamMode!=="manual");
 $("#lobby-teams").innerHTML=host?s.teams.map(t=>'<div class="team-card team-edit" style="--team:'+t.color+'"><input data-team-name="'+t.id+'" aria-label="Nom de l’équipe" value="'+escapeHtml(t.name)+'"><div class="team-edit-bottom"><small>'+Number(t.score||0)+' points</small><select data-team-color="'+t.id+'" aria-label="Couleur de l’équipe">'+colors.map(c=>'<option value="'+c+'" '+(c===t.color?'selected':'')+'>'+c+'</option>').join("")+'</select></div></div>').join(""):renderTeams(s.teams);
 $("#lobby-teams").querySelectorAll("[data-team-name]").forEach(input=>input.addEventListener("change",async()=>{
  const team=s.teams.find(t=>t.id===input.dataset.teamName);if(state.session.localMode){team.name=input.value;renderRoom();return;}try{await api("team_update",{roomId:s.room.id,teamId:team.id,name:input.value,color:team.color});await poll();}catch(e){toast(e.message);}
 }));
 $("#lobby-teams").querySelectorAll("[data-team-color]").forEach(sel=>sel.addEventListener("change",async()=>{
  const team=s.teams.find(t=>t.id===sel.dataset.teamColor);if(state.session.localMode){team.color=sel.value;renderRoom();return;}try{await api("team_update",{roomId:s.room.id,teamId:team.id,name:team.name,color:sel.value});await poll();}catch(e){toast(e.message);}
 }));
 $("#player-total").textContent=s.players.length+" joueur"+(s.players.length>1?"s":"");
 $("#lobby-players").innerHTML=local?'<p class="form-note">Toutes les équipes jouent ensemble. L’animateur utilise ce téléphone pour afficher les questions et gérer les points.</p>':s.players.map(p=>{
  const team=s.teams.find(t=>t.id===p.teamId);
  const control=host?'<select data-player="'+p.id+'" aria-label="Équipe de '+escapeHtml(p.name)+'">'+(p.teamId?"":'<option value="" selected>À affecter</option>')+s.teams.map(t=>'<option value="'+t.id+'" '+(t.id===p.teamId?'selected':'')+'>'+escapeHtml(t.name)+'</option>').join("")+'</select>':'<small>'+escapeHtml(team?.name||"Équipe à définir")+'</small>';
  return '<div class="player-row"><span><b>'+escapeHtml(p.name)+'</b><small>'+(p.online?"🟢 Connecté":"⚪ Absent")+'</small></span>'+control+'</div>';
 }).join("")||'<p class="form-note">En attente des joueurs…</p>';
 $("#lobby-players").querySelectorAll("select[data-player]").forEach(sel=>sel.addEventListener("change",async()=>{
  try{await api("assign",{roomId:s.room.id,assignments:[{playerId:sel.dataset.player,teamId:sel.value}]});await poll();}catch(e){toast(e.message);}
 }));
}
function scoreBoard(s){
 return '<div class="scoreboard">'+s.teams.slice().sort((a,b)=>b.score-a.score).map(t=>'<div class="score-card" style="--team:'+t.color+'"><small>'+escapeHtml(t.name)+'</small><strong>'+Number(t.score||0)+' pts</strong></div>').join("")+'</div>';
}
function renderRoom(){
 const s=state.snapshot;if(!s)return;
 $("#room-name").textContent=s.room.name;$("#room-code").textContent=s.room.code;
 $("#lobby-panel").classList.toggle("hidden",s.room.status!=="lobby");
 $("#game-panel").classList.toggle("hidden",!["running","paused"].includes(s.room.status));
 $("#finished-panel").classList.toggle("hidden",s.room.status!=="finished");
 if(s.room.status==="lobby")renderLobby(s);
 if(["running","paused"].includes(s.room.status))renderGame(s);
 if(s.room.status==="finished")renderFinished(s);
}
function renderGame(s){
 const host=state.session.role==="organizer",q=s.question;
 $("#scoreboard").innerHTML=scoreBoard(s);
 $("#host-controls").classList.toggle("hidden",!host);$("#player-controls").classList.toggle("hidden",host);
 if(!q){$("#question-text").textContent="La prochaine question arrive…";return;}
 $("#round-type").textContent=typeLabels[q.type]||"MANCHE";
 $("#question-category").textContent=q.category.toUpperCase();
 $("#question-progress").textContent=(q.position+1)+" / "+s.questionCount;
 $("#question-text").textContent=q.prompt;
 $("#hints").innerHTML=(q.hints||[]).slice(0,state.session.localMode?(s.room.hintsShown||0):(q.hints||[]).length).map((h,i)=>'<div class="hint">💡 Indice '+(i+1)+' : '+escapeHtml(h)+'</div>').join("");
 $("#answer-feedback").textContent="";
 const teamId=s.me?.teamId;
 const answered=(s.answers||[]).some(a=>a.teamId===teamId);
 if(state.session.localMode){
  const teams=s.teams.slice(0,2);
  $("#game-panel").classList.add("single-device-game");
  $("#scoreboard").classList.add("hidden");
  $("#host-controls").classList.add("hidden");
  $("#player-controls").classList.add("hidden");
  $("#round-type").textContent=typeLabels[q.type]||"QUESTION";
  $("#question-category").textContent=q.category.toUpperCase();
  $("#question-progress").textContent=(q.position+1)+" / "+s.questionCount;
  $("#question-text").textContent=q.prompt;
  $("#hints").innerHTML="";
  const opts=q.options||[];
  const attempted=state.localAttemptedTeams||[];
  const duelCards=teams.map((team,index)=>{
   const done=attempted.includes(team.id);
   const disabled=done||s.room.revealed||s.room.status!=="running";
   return '<section class="duel-side '+(index===0?'duel-top':'duel-bottom')+'" style="--team:'+team.color+'">'+
    '<div class="duel-team-head"><strong>'+escapeHtml(team.name)+'</strong><span>'+team.score+' pts</span></div>'+
    '<div class="duel-timer" data-duel-timer>--</div>'+
    '<div class="duel-question">'+escapeHtml(q.prompt)+'</div>'+
    '<div class="duel-answers">'+opts.map((o,i)=>'<button class="duel-answer" data-duel-team="'+team.id+'" data-duel-answer="'+escapeHtml(o)+'" '+(disabled?'disabled':'')+'><b>'+String.fromCharCode(65+i)+'</b><span>'+escapeHtml(o)+'</span></button>').join("")+'</div>'+
    (done&&!s.room.revealed?'<p class="duel-status">Réponse déjà tentée</p>':'')+
   '</section>';
  }).join("");
  $("#answer-options").innerHTML='<div class="duel-board">'+duelCards+'</div>';
  $("#answer-options").querySelectorAll("[data-duel-answer]").forEach(btn=>btn.addEventListener("click",()=>{
   const teamId=btn.dataset.duelTeam,team=teams.find(t=>t.id===teamId);
   if(!team||s.room.revealed||attempted.includes(teamId))return;
   if(btn.dataset.duelAnswer===q.correctAnswer){
    team.score+=Number(q.points)||10;s.room.revealed=true;s.room.questionDeadline=null;
    $("#answer-feedback").textContent="🏆 "+team.name+" gagne "+(Number(q.points)||10)+" points !";
    playTone(880,.2);
   }else{
    state.localAttemptedTeams.push(teamId);
    $("#answer-feedback").textContent="Pas tout à fait pour "+team.name+" ! L’autre équipe peut tenter sa chance.";
    if(teams.every(t=>state.localAttemptedTeams.includes(t.id))){s.room.revealed=true;s.room.questionDeadline=null;$("#answer-feedback").textContent="Aucune équipe n’a trouvé ! Réponse : "+q.correctAnswer;}
    playTone(220,.2);
   }
   renderRoom();
  }));
  if(s.room.revealed&&q.correctAnswer)$("#answer-feedback").textContent+=(q.explanation?" — "+q.explanation:"");
 }else{
  $("#game-panel").classList.remove("single-device-game");
  $("#scoreboard").classList.remove("hidden");
  $("#host-controls").classList.toggle("hidden",!host);
  $("#player-controls").classList.toggle("hidden",host);
  if(q.type==="buzzer"){
   $("#answer-options").innerHTML="";
   if(host){
    const team=s.teams.find(t=>t.id===s.room.buzzerTeamId);
    $("#buzzer-controls").classList.toggle("hidden",!team||s.room.revealed);
    $("#buzzer-team").textContent=team?"🔔 "+team.name+" a buzzé en premier !":"En attente du buzzer…";
   }else{
    const claimed=Boolean(s.room.buzzerTeamId)||s.room.revealed||s.room.status!=="running";
    $("#answer-options").innerHTML='<button id="player-buzz" class="player-buzzer" '+(claimed?'disabled':'')+'>'+(claimed?"BUZZER BLOQUÉ":"🔔 BUZZER !")+'</button>';
    $("#player-buzz")?.addEventListener("click",async()=>{try{await api("buzz",{roomId:s.room.id});playTone(880,.2);await poll();}catch(e){toast(e.message);}});
   }
  }else{
   $("#buzzer-controls").classList.add("hidden");
   if(q.options?.length){
    $("#answer-options").innerHTML=q.options.map((o,i)=>'<button class="answer-btn" data-answer="'+escapeHtml(o)+'" '+(answered||s.room.revealed||s.room.status!=="running"?'disabled':'')+'><span>'+String.fromCharCode(65+i)+'</span>'+escapeHtml(o)+'</button>').join("");
    $("#answer-options").querySelectorAll("[data-answer]").forEach(btn=>btn.addEventListener("click",async()=>{try{await api("answer",{roomId:s.room.id,answer:btn.dataset.answer});btn.classList.add("selected");$("#answer-feedback").textContent="Réponse envoyée à l'animateur !";playTone(560,.1);await poll();}catch(e){toast(e.message);}}));
   }else $("#answer-options").innerHTML='<p class="form-note">Répondez oralement, l’animateur validera votre réponse.</p>';
   if(answered&&!s.room.revealed)$("#answer-feedback").textContent="✓ Votre équipe a répondu. Patientez jusqu'à la révélation.";
  }
  if(s.room.revealed&&q.correctAnswer){
   $("#answer-feedback").textContent="Bonne réponse : "+q.correctAnswer+(q.explanation?" — "+q.explanation:"");
   $("#answer-options").querySelectorAll("[data-answer]").forEach(btn=>{btn.disabled=true;if(btn.dataset.answer===q.correctAnswer)btn.classList.add("correct");});
  }
  if(host){
   $("#host-status").textContent=s.room.status==="paused"?"⏸ Partie en pause":s.room.revealed?"Réponse révélée. Prêt pour la suite ?":"Question en cours · surveille le chronomètre.";
   $("#reveal-hint").classList.toggle("hidden",q.type!=="mystery"||s.room.revealed||(q.hints||[]).length===0);
   $("#reveal-answer").classList.toggle("hidden",q.type==="buzzer"||s.room.revealed);
   $("#pause-game").classList.toggle("hidden",s.room.revealed);
   $("#pause-game").textContent=s.room.status==="paused"?"▶ Reprendre":"⏸ Mettre en pause";
   $("#next-question").classList.toggle("hidden",!s.room.revealed);
   $("#score-team").innerHTML=s.teams.map(t=>'<option value="'+t.id+'">'+escapeHtml(t.name)+'</option>').join("");
  }else{
   const team=s.teams.find(t=>t.id===teamId);$("#player-team").textContent=team?"Tu joues avec "+team.name:"Ton équipe";
  }
 }}else if(q.type==="buzzer"){
  $("#answer-options").innerHTML="";
  if(host){
   const team=s.teams.find(t=>t.id===s.room.buzzerTeamId);
   $("#buzzer-controls").classList.toggle("hidden",!team||s.room.revealed);
   $("#buzzer-team").textContent=team?"🔔 "+team.name+" a buzzé en premier !":"En attente du buzzer…";
  }else{
   const claimed=Boolean(s.room.buzzerTeamId)||s.room.revealed||s.room.status!=="running";
   $("#answer-options").innerHTML='<button id="player-buzz" class="player-buzzer" '+(claimed?'disabled':'')+'>'+(claimed?"BUZZER BLOQUÉ":"🔔 BUZZER !")+'</button>';
   $("#player-buzz")?.addEventListener("click",async()=>{try{await api("buzz",{roomId:s.room.id});playTone(880,.2);await poll();}catch(e){toast(e.message);}});
  }
 }else{
  $("#buzzer-controls").classList.add("hidden");
  if(q.options?.length){
   $("#answer-options").innerHTML=q.options.map((o,i)=>'<button class="answer-btn" data-answer="'+escapeHtml(o)+'" '+(answered||s.room.revealed||s.room.status!=="running"?'disabled':'')+'><span>'+String.fromCharCode(65+i)+'</span>'+escapeHtml(o)+'</button>').join("");
   $("#answer-options").querySelectorAll("[data-answer]").forEach(btn=>btn.addEventListener("click",async()=>{try{await api("answer",{roomId:s.room.id,answer:btn.dataset.answer});btn.classList.add("selected");$("#answer-feedback").textContent="Réponse envoyée à l'animateur !";playTone(560,.1);await poll();}catch(e){toast(e.message);}}));
  }else $("#answer-options").innerHTML='<p class="form-note">Répondez oralement, l’animateur validera votre réponse.</p>';
  if(answered&&!s.room.revealed)$("#answer-feedback").textContent="✓ Votre équipe a répondu. Patientez jusqu'à la révélation.";
 }
 if(s.room.revealed&&q.correctAnswer){
  $("#answer-feedback").textContent="Bonne réponse : "+q.correctAnswer+(q.explanation?" — "+q.explanation:"");
  $("#answer-options").querySelectorAll("[data-answer]").forEach(btn=>{btn.disabled=true;if(btn.dataset.answer===q.correctAnswer)btn.classList.add("correct");});
 }
 if(host){
  $("#host-status").textContent=s.room.status==="paused"?"⏸ Partie en pause":s.room.revealed?"Réponse révélée. Prêt pour la suite ?":"Question en cours · surveille le chronomètre.";
  $("#reveal-hint").classList.toggle("hidden",q.type!=="mystery"||s.room.revealed||(q.hints||[]).length===0);
  $("#reveal-answer").classList.toggle("hidden",q.type==="buzzer"||s.room.revealed);
  $("#pause-game").classList.toggle("hidden",s.room.revealed);
  $("#pause-game").textContent=s.room.status==="paused"?"▶ Reprendre":"⏸ Mettre en pause";
  $("#next-question").classList.toggle("hidden",!s.room.revealed);
  $("#score-team").innerHTML=s.teams.map(t=>'<option value="'+t.id+'">'+escapeHtml(t.name)+'</option>').join("");
 }else{
  const team=s.teams.find(t=>t.id===teamId);$("#player-team").textContent=team?"Tu joues avec "+team.name:"Ton équipe";
 }
 renderTimer();
}
function renderTimer(){
 const s=state.snapshot;if(!s?.room)return;
 let seconds=0;
 if(s.room.status==="paused")seconds=Math.ceil(Number(s.room.pausedRemainingMs||0)/1000);
 else if(s.room.questionDeadline)seconds=Math.max(0,Math.ceil((new Date(s.room.questionDeadline).getTime()-Date.now())/1000));
 $("#timer").textContent=seconds;$("#timer").classList.toggle("danger",seconds<=5);document.querySelectorAll("[data-duel-timer]").forEach(el=>{el.textContent=seconds;el.classList.toggle("danger",seconds<=5);});
 const q=s.question;
 if(seconds===0&&state.session?.role==="organizer"&&s.room.status==="running"&&!s.room.revealed&&q&&state.autoRevealFor!==q.id&&!(q.type==="buzzer"&&s.room.buzzerTeamId)){state.autoRevealFor=q.id;action("reveal");}
}
function renderFinished(s){
 const sorted=s.teams.slice().sort((a,b)=>b.score-a.score);
 const winner=sorted[0];
 const tied=sorted.length>1&&sorted[0].score===sorted[1].score;
 $("#winner-title").textContent=tied?"🤝 Égalité parfaite !":winner?"🏆 "+winner.name+" remporte la partie !":"Partie terminée";
 $("#winner-subtitle").textContent=tied?"Plusieurs équipes terminent avec "+winner.score+" points.":"Avec "+(winner?.score||0)+" points. Bravo à toutes les équipes !";
 $("#final-ranking").innerHTML=sorted.map((t,i)=>'<div class="rank-row"><span>'+(i===0?"🥇":i===1?"🥈":i===2?"🥉":(i+1)+".")+' '+escapeHtml(t.name)+'</span><span>'+t.score+' pts</span></div>').join("");
 playTone(740,.2);setTimeout(()=>playTone(980,.25),180);
}
async function action(name,body={}){
 if(state.session?.localMode){
  const s=state.snapshot,r=s.room;
  if(name==="start"){state.localIndex=0;state.localBuzzTeamId=null;state.localAttemptedTeams=[];r.status="running";r.revealed=false;r.hintsShown=0;s.question={...state.localQuestions[0],position:0};r.questionDeadline=new Date(Date.now()+Number(r.secondsPerQuestion)*1000).toISOString();}
  else if(name==="reveal"){r.revealed=true;r.questionDeadline=null;}
  else if(name==="reveal_hint"){r.hintsShown=Math.min((s.question?.hints||[]).length,(r.hintsShown||0)+1);}
  else if(name==="pause"){r.pausedRemainingMs=Math.max(0,new Date(r.questionDeadline).getTime()-Date.now());r.status="paused";r.questionDeadline=null;}
  else if(name==="resume"){r.status="running";r.questionDeadline=new Date(Date.now()+Number(r.pausedRemainingMs||0)).toISOString();}
  else if(name==="next"){
   state.localBuzzTeamId=null;state.localAttemptedTeams=[];
   if(state.localIndex>=state.localQuestions.length-1){r.status="finished";r.revealed=true;r.questionDeadline=null;}
   else{state.localIndex++;s.question={...state.localQuestions[state.localIndex],position:state.localIndex};r.revealed=false;r.hintsShown=0;r.buzzerTeamId=null;r.questionDeadline=new Date(Date.now()+Number(r.secondsPerQuestion)*1000).toISOString();}
  }else if(name==="score_adjust"){const t=s.teams.find(x=>x.id===body.teamId);if(t)t.score+=Number(body.points)||0;}
  else if(name==="resolve_buzzer"){const t=s.teams.find(x=>x.id===state.localBuzzTeamId);if(body.correct){if(t)t.score+=Number(body.points)||10;r.revealed=true;r.questionDeadline=null;}else{if(state.localBuzzTeamId)state.localAttemptedTeams.push(state.localBuzzTeamId);state.localBuzzTeamId=null;}}
  renderRoom();return;
 }
 try{await api(name,{roomId:state.session.roomId,...body});await poll();}catch(e){toast(e.message);}
}
function makeInvite(){
 const link=location.origin+location.pathname+"?code="+state.session.code;
 const publicLink=location.origin+location.pathname+"?public="+state.session.code;
 $("#public-link").href=publicLink;$("#show-public").href=publicLink;
 $("#invite-qr").innerHTML="";
 if(window.QRCode)new QRCode($("#invite-qr"),{text:link,width:118,height:118,colorDark:"#26344a",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});
}
async function createGame(e){
 e.preventDefault();
 const teamCount=Number($("#team-count").value),categories=[...$("#category-list").querySelectorAll("input:checked")].map(x=>x.value);
 if(!categories.length){toast("Choisis au moins un thème.");return;}
 const questions=buildQuestions(categories,Number($("#question-count").value),customQuestions,$("#difficulty").value);
 if(!questions.length){toast("Aucune question ne correspond à ces thèmes et à cette difficulté.");return;}
 const teams=Array.from({length:teamCount},(_,i)=>({name:i===0?"Les Rouges":i===1?"Les Bleus":"Équipe "+(i+1),color:colors[i]}));
 const playMode=$("#play-mode").value;
 const settings={secondsPerQuestion:Number($("#question-time").value),teamMode:$("#team-mode").value,maxPlayers:Number($("#max-players").value),playMode};
 if(playMode==="single"){
  state.localQuestions=questions.map((q,i)=>({...q,position:i}));
  state.localIndex=0;
  sessionSave({role:"organizer",roomId:"local-"+Date.now(),code:"LOCAL",teamMode:settings.teamMode,localMode:true});
  state.snapshot={room:{id:state.session.roomId,name:$("#game-name").value,code:"LOCAL",status:"lobby",revealed:false,buzzerTeamId:null,secondsPerQuestion:settings.secondsPerQuestion,questionDeadline:null,hintsShown:0},teams:teams.map((t,i)=>({...t,id:"local-team-"+i,score:0})),players:[],questionCount:questions.length,question:null,answers:[]};
  enterRoom();toast("Mode un seul téléphone prêt !");return;
 }
 try{
  const result=await api("create",{name:$("#game-name").value,settings,teams,questions},null);
  sessionSave({role:"organizer",roomId:result.roomId,code:result.code,organizerToken:result.organizerToken,teamMode:settings.teamMode});
  enterRoom();toast("Salon créé ! Partage le code aux joueurs.");
 }catch(err){toast(err.message);}
}
async function joinGame(e){
 e.preventDefault();const code=$("#join-code").value.trim().toUpperCase(),name=$("#player-name").value.trim();
 try{
  const result=await api("join",{code,name},null);
  sessionSave({role:"player",roomId:result.roomId,code:result.code,playerToken:result.playerToken,playerId:result.player.id});
  enterRoom();toast("Bienvenue dans "+(result.player.name||"la partie")+" !");
 }catch(err){toast(err.message);}
}
function enterRoom(){showScreen("room-screen");if(state.session?.localMode){$("#room-code").textContent="MODE LOCAL";$("#copy-code").classList.add("hidden");}else{$("#copy-code").classList.remove("hidden");makeInvite();}startPolling();}
function initPublic(code){
 state.publicMode=true;state.publicCode=code;showScreen("public-screen");
 const pollPublic=async()=>{try{const s=await api("public_snapshot",{code},null);state.snapshot=s;$("#public-scores").innerHTML=scoreBoard(s);const q=s.question;if(q){$("#public-question").innerHTML='<span>'+escapeHtml(typeLabels[q.type]||"MANCHE")+' · '+escapeHtml(q.category)+'</span><h1>'+escapeHtml(q.prompt)+'</h1>'+(s.room.revealed&&q.correctAnswer?'<p>Bonne réponse : <b>'+escapeHtml(q.correctAnswer)+'</b></p>':"")+(q.options?.length?'<div class="answer-options">'+q.options.map((o,i)=>'<div class="answer-btn"><span>'+String.fromCharCode(65+i)+'</span>'+escapeHtml(o)+'</div>').join("")+'</div>':"");}else $("#public-question").innerHTML='<span>EN ATTENTE DE LA PROCHAINE QUESTION</span><h1>Que la meilleure équipe gagne !</h1>';const left=s.room.questionDeadline?Math.max(0,Math.ceil((new Date(s.room.questionDeadline).getTime()-Date.now())/1000)):0;$("#public-timer").textContent=s.room.status==="paused"?"PAUSE":s.room.status==="finished"?"FIN DE PARTIE":left+" s";}catch(e){$("#public-question").textContent=e.message;}};
 pollPublic();state.poll=setInterval(pollPublic,2200);
}
$("#create-form").addEventListener("submit",createGame);
$("#custom-add").addEventListener("click",addCustomQuestion);
$("#custom-export").addEventListener("click",exportCustomQuestions);
$("#custom-import").addEventListener("change",e=>{if(e.target.files?.[0])importCustomQuestions(e.target.files[0]);e.target.value="";});
$("#join-form").addEventListener("submit",joinGame);
$("#sound-toggle").addEventListener("click",()=>{state.sound=!state.sound;$("#sound-toggle").textContent=state.sound?"🔊":"🔇";if(state.sound)playTone();});
$("#copy-code").addEventListener("click",()=>navigator.clipboard?.writeText(state.session?.code||"").then(()=>toast("Code copié !")));
$("#copy-invite").addEventListener("click",()=>navigator.clipboard?.writeText(location.origin+location.pathname+"?code="+state.session.code).then(()=>toast("Lien d'invitation copié !")));
$("#start-game").addEventListener("click",()=>action("start"));
$("#reveal-answer").addEventListener("click",()=>action("reveal"));
$("#reveal-hint").addEventListener("click",()=>action("reveal_hint"));
$("#next-question").addEventListener("click",()=>action("next"));
$("#pause-game").addEventListener("click",()=>action(state.snapshot?.room.status==="paused"?"resume":"pause"));
$("#buzzer-correct").addEventListener("click",()=>action("resolve_buzzer",{correct:true,points:10}));
$("#buzzer-wrong").addEventListener("click",()=>action("resolve_buzzer",{correct:false,penalty:0}));
$("#apply-score").addEventListener("click",()=>action("score_adjust",{teamId:$("#score-team").value,points:Number($("#score-points").value),reason:"Correction animateur"}));
$("#back-home").addEventListener("click",()=>{stopPolling();sessionStorage.removeItem("tsnt-quiz-session");state.session=null;state.snapshot=null;state.localQuestions=[];showScreen("home-screen");});
$("#play-mode").addEventListener("change",()=>{
 const local=$("#play-mode").value==="single";
 $("#play-mode-help").textContent=local?"Un seul téléphone : pas de code, pas de connexion joueur. Les équipes répondent à voix haute et l’animateur pilote la partie.":"Les joueurs rejoignent avec le code et répondent depuis leur téléphone.";
 $("#join-form").closest(".join-card").classList.toggle("hidden",local);
 $("#team-mode").disabled=local;
});
categoryUI();
const params=new URLSearchParams(location.search);
if(params.has("public"))initPublic(params.get("public").toUpperCase());
else{
 const saved=sessionStorage.getItem("tsnt-quiz-session");
 if(saved){try{state.session=JSON.parse(saved);enterRoom();}catch{sessionStorage.removeItem("tsnt-quiz-session");}}
 else if(params.has("code")){$("#join-code").value=params.get("code").toUpperCase();showScreen("home-screen");$("#player-name").focus();}
}

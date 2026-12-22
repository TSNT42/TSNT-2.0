import test from "node:test";
import assert from "node:assert/strict";

const url = "https://btitquxwtprlpngzclnx.supabase.co";
const key = "sb_publishable_xLCKTso6eMPaMRrHlnAoRQ_29t_3CyG";
const endpoint = url + "/functions/v1/cache-game-api";
async function call(action, body = {}, tokens = {}) {
  const headers = { "Content-Type":"application/json", apikey:key, Authorization:"Bearer "+key };
  if (tokens.organizerToken) headers["x-organizer-token"] = tokens.organizerToken;
  if (tokens.playerToken) headers["x-player-token"] = tokens.playerToken;
  const response = await fetch(endpoint, { method:"POST", headers, body:JSON.stringify({ action, ...body }) });
  const data = await response.json();
  return { response, data };
}

test("salon distant : création, accès privé, rôles, GPS et joueur trouvé", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test automatisé Cache-cache",
    mode:"classic", playStyle:"individual", polygon,
    settings:{ expectedPlayers:3, hunterCount:1, durationMinutes:15, preparationSeconds:0, graceSeconds:30 }
  });
  assert.equal(created.response.status, 200, JSON.stringify(created.data));
  const roomId = created.data.room.id;
  const roomCode = created.data.room.code;
  const host = { organizerToken:created.data.organizerToken };
  assert.equal(roomCode.length, 8);

  const joined = await Promise.all(["Chasseur test","Cachette A","Cachette B"].map(name => call("join", { code:roomCode, name })));
  joined.forEach(result => assert.equal(result.response.status, 200, JSON.stringify(result.data)));
  const [hunter, hiderA, hiderB] = joined.map(result => ({ playerToken:result.data.playerToken, playerId:result.data.player.id }));
  const overCapacity = await call("join", { code:roomCode, name:"Joueur en trop" });
  assert.equal(overCapacity.response.status, 409, "Le salon doit refuser les inscriptions au-delà du nombre prévu.");

  const denied = await call("poll", { roomId });
  assert.equal(denied.response.status, 403, "Un visiteur sans jeton ne doit pas lire le salon.");

  const assignments = [
    { id:hunter.playerId, role:"hunter", team:null },
    { id:hiderA.playerId, role:"hider", team:null },
    { id:hiderB.playerId, role:"hider", team:null },
  ];
  const assigned = await call("assign", { roomId, assignments }, host);
  assert.equal(assigned.response.status, 200, JSON.stringify(assigned.data));

  for (const token of [hunter,hiderA,hiderB]) {
    const location = await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:6 }, token);
    assert.equal(location.response.status, 200, JSON.stringify(location.data));
    const ready = await call("ready", { roomId, ready:true }, token);
    assert.equal(ready.response.status, 200, JSON.stringify(ready.data));
  }
  const started = await call("start", { roomId }, host);
  assert.equal(started.response.status, 200, JSON.stringify(started.data));

  const hiddenView = await call("poll", { roomId }, hiderA);
  assert.equal(hiddenView.response.status, 200);
  assert.equal(hiddenView.data.me.role, "hider");
  assert.equal(hiddenView.data.players.find(p => p.id === hiderB.playerId).role, "unassigned");
  assert.equal(hiddenView.data.players.find(p => p.id === hiderB.playerId).location, undefined,
    "Un joueur caché ne doit pas recevoir la position d'un autre joueur.");

  const hunterView = await call("poll", { roomId }, hunter);
  assert.equal(hunterView.response.status, 200);
  assert.equal(hunterView.data.players.find(p => p.id === hiderA.playerId).location, undefined,
    "Le chasseur ne doit pas recevoir de position avant le premier indice de trois minutes.");
  const organizerView = await call("poll", { roomId }, host);
  assert.ok(organizerView.data.players.find(p => p.id === hiderA.playerId).location,
    "L'organisateur conserve la vue de supervision en direct.");

  const found = await call("found", { roomId, playerId:hiderA.playerId }, hunter);
  assert.equal(found.response.status, 200, JSON.stringify(found.data));
  const duplicate = await call("found", { roomId, playerId:hiderA.playerId }, hunter);
  assert.equal(duplicate.response.status, 400, "Un joueur ne doit pas être trouvé deux fois.");

  const directRead = await fetch(url + "/rest/v1/cache_players?select=id", {
    headers:{ apikey:key, Authorization:"Bearer "+key }
  });
  assert.ok([401,403,404].includes(directRead.status),
    "Les tables de localisation ne doivent pas être lisibles directement depuis le navigateur.");

  await call("finish", { roomId }, host);
});

test("mode infecté : contamination et victoire des infectés", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test API infecté",
    mode:"infected", playStyle:"individual", polygon,
    settings:{ initialInfected:1, durationMinutes:15, preparationSeconds:0, graceSeconds:30 }
  });
  assert.equal(created.response.status, 200, JSON.stringify(created.data));
  const roomId = created.data.room.id;
  const host = { organizerToken:created.data.organizerToken };
  const joined = await Promise.all(["Patient zéro","Survivant A","Survivant B"].map(name => call("join", { code:created.data.room.code, name })));
  joined.forEach(result => assert.equal(result.response.status, 200, JSON.stringify(result.data)));
  const [infected, survivorA, survivorB] = joined.map(result => ({ playerToken:result.data.playerToken, playerId:result.data.player.id }));
  const assigned = await call("assign", { roomId, assignments:[
    { id:infected.playerId, role:"infected" },
    { id:survivorA.playerId, role:"survivor" },
    { id:survivorB.playerId, role:"survivor" },
  ] }, host);
  assert.equal(assigned.response.status, 200);
  for (const token of [infected,survivorA,survivorB]) {
    const location = await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:5 }, token);
    assert.equal(location.response.status, 200);
    const ready = await call("ready", { roomId, ready:true }, token);
    assert.equal(ready.response.status, 200);
  }
  const started = await call("start", { roomId }, host);
  assert.equal(started.response.status, 200, JSON.stringify(started.data));
  const contagion = await call("found", { roomId, playerId:survivorA.playerId }, infected);
  assert.equal(contagion.response.status, 200, JSON.stringify(contagion.data));
  assert.equal(contagion.data.infected, true);
  const updatedPlayer = await call("poll", { roomId }, survivorA);
  assert.equal(updatedPlayer.data.me.role, "infected");
  assert.ok(updatedPlayer.data.me.foundAt);
  const infectSecond = await call("found", { roomId, playerId:survivorB.playerId }, infected);
  assert.equal(infectSecond.response.status, 200);
  const finished = await call("poll", { roomId }, host);
  assert.equal(finished.data.room.status, "finished");
  assert.equal(finished.data.winner, "infected");
});

test("mode équipes : noms personnalisés et affectation manuelle", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test API équipes manuelles",
    mode:"classic", playStyle:"teams", polygon,
    settings:{ teamCount:2, hunterCount:1, durationMinutes:15, preparationSeconds:0 }
  });
  assert.equal(created.response.status, 200);
  const roomId = created.data.room.id;
  const host = { organizerToken:created.data.organizerToken };
  const joined = await Promise.all(["Rouge 1","Rouge 2","Bleu 1","Bleu 2"].map(name => call("join", { code:created.data.room.code, name })));
  joined.forEach(result => assert.equal(result.response.status, 200));
  const players = joined.map(result => result.data.player);
  const invalid = await call("assign", { roomId, assignments:players.map((p,index) => ({
    id:p.id, role:index < 2 ? "hunter" : "hider", team:index < 2 ? "Les rouges" : null
  })) }, host);
  assert.equal(invalid.response.status, 400, "Un joueur ne doit pas rester sans équipe.");
  const assigned = await call("assign", { roomId, assignments:players.map((p,index) => ({
    id:p.id, role:index < 2 ? "hunter" : "hider", team:index < 2 ? "Les rouges" : "Les bleus"
  })) }, host);
  assert.equal(assigned.response.status, 200);
  const roster = await call("poll", { roomId }, host);
  assert.equal(roster.data.players.filter(p => p.team === "Les rouges" && p.role === "hunter").length, 2);
  assert.equal(roster.data.players.filter(p => p.team === "Les bleus" && p.role === "hider").length, 2);
  await call("finish", { roomId }, host);
});

test("sortie de zone : tolérance, retour et alerte organisateur", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test API géofence",
    mode:"classic", playStyle:"individual", polygon,
    settings:{ hunterCount:1, durationMinutes:15, preparationSeconds:0, graceSeconds:10 }
  });
  assert.equal(created.response.status, 200);
  const roomId = created.data.room.id;
  const host = { organizerToken:created.data.organizerToken };
  const joined = await Promise.all(["Gardien zone","Sortie test","Retour test"].map(name => call("join", { code:created.data.room.code, name })));
  joined.forEach(result => assert.equal(result.response.status, 200));
  const [hunter, hiderA, hiderB] = joined.map(result => ({ playerToken:result.data.playerToken, playerId:result.data.player.id }));
  const assigned = await call("assign", { roomId, assignments:[
    { id:hunter.playerId, role:"hunter" },
    { id:hiderA.playerId, role:"hider" },
    { id:hiderB.playerId, role:"hider" },
  ] }, host);
  assert.equal(assigned.response.status, 200);
  for (const token of [hunter,hiderA,hiderB]) {
    assert.equal((await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:5 }, token)).response.status, 200);
    assert.equal((await call("ready", { roomId, ready:true }, token)).response.status, 200);
  }
  assert.equal((await call("start", { roomId }, host)).response.status, 200);
  const firstExit = await call("location", { roomId, latitude:46.05, longitude:4.2, accuracy:5 }, hiderA);
  assert.equal(firstExit.data.outsideWarning, true);
  const secondExit = await call("location", { roomId, latitude:46.05, longitude:4.2, accuracy:5 }, hiderB);
  assert.equal(secondExit.data.outsideWarning, true);
  const returned = await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:5 }, hiderB);
  assert.equal(returned.data.outsideWarning, false);
  await new Promise(resolve => setTimeout(resolve, 10500));
  const expired = await call("location", { roomId, latitude:46.05, longitude:4.2, accuracy:5 }, hiderA);
  assert.equal(expired.data.found, true);
  const hostView = await call("poll", { roomId }, host);
  assert.ok(hostView.data.events.some(item => item.event_type === "player_outside_zone" && item.player_id === hiderA.playerId));
  assert.ok(hostView.data.events.some(item => item.event_type === "player_returned_zone" && item.player_id === hiderB.playerId));
  assert.ok(hostView.data.events.some(item => item.event_type === "player_found" && item.player_id === hiderA.playerId));
  await call("finish", { roomId }, host);
});

test("pause et reprise : le serveur conserve le temps écoulé", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test API pause",
    mode:"classic", playStyle:"individual", polygon,
    settings:{ hunterCount:1, durationMinutes:15, preparationSeconds:0 }
  });
  assert.equal(created.response.status, 200);
  const roomId = created.data.room.id;
  const host = { organizerToken:created.data.organizerToken };
  const joined = await Promise.all(["Pause chasseur","Pause caché A","Pause caché B"].map(name => call("join", { code:created.data.room.code, name })));
  joined.forEach(result => assert.equal(result.response.status, 200));
  const players = joined.map(result => ({ playerToken:result.data.playerToken, playerId:result.data.player.id }));
  await call("assign", { roomId, assignments:players.map((p,index) => ({ id:p.playerId, role:index ? "hider" : "hunter" })) }, host);
  for (const player of players) {
    await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:5 }, player);
    await call("ready", { roomId, ready:true }, player);
  }
  assert.equal((await call("start", { roomId }, host)).response.status, 200);
  assert.equal((await call("pause", { roomId }, host)).response.status, 200);
  const paused = await call("poll", { roomId }, host);
  assert.equal(paused.data.room.status, "paused");
  assert.ok(paused.data.room.pausedAt);
  await new Promise(resolve => setTimeout(resolve, 1200));
  const pausedAgain = await call("poll", { roomId }, host);
  assert.equal(pausedAgain.data.room.pausedAt, paused.data.room.pausedAt);
  assert.equal((await call("resume", { roomId }, host)).response.status, 200);
  const resumed = await call("poll", { roomId }, host);
  assert.equal(resumed.data.room.status, "running");
  assert.equal(resumed.data.room.pausedAt, null);
  assert.ok(Number(resumed.data.room.pausedTotalMs) >= 1000);
  await call("finish", { roomId }, host);
});


test("l'organisateur joue aussi et une partie à deux peut démarrer", async () => {
  const polygon = [[4,46],[4.1,46],[4.1,46.1],[4,46.1]];
  const created = await call("create", {
    name:"Test organisateur joueur",
    organizerName:"Organisateur test",
    mode:"classic", playStyle:"individual", polygon,
    settings:{ expectedPlayers:2, hunterCount:1, durationMinutes:15, preparationSeconds:0, graceSeconds:30 }
  });
  assert.equal(created.response.status, 200, JSON.stringify(created.data));
  assert.ok(created.data.playerToken);
  assert.equal(created.data.player.name, "Organisateur test");
  const roomId = created.data.room.id;
  const host = { organizerToken:created.data.organizerToken, playerToken:created.data.playerToken };
  const joined = await call("join", { code:created.data.room.code, name:"Deuxième joueur" });
  assert.equal(joined.response.status, 200, JSON.stringify(joined.data));
  const guest = { playerToken:joined.data.playerToken };
  const roster = await call("poll", { roomId }, host);
  assert.equal(roster.data.players.length, 2);
  assert.equal(roster.data.me.id, created.data.player.id);
  const assigned = await call("assign", { roomId, assignments:[
    { id:created.data.player.id, role:"hunter", team:null },
    { id:joined.data.player.id, role:"hider", team:null },
  ] }, host);
  assert.equal(assigned.response.status, 200, JSON.stringify(assigned.data));
  for (const token of [host, guest]) {
    const location = await call("location", { roomId, latitude:46.05, longitude:4.05, accuracy:6 }, token);
    assert.equal(location.response.status, 200, JSON.stringify(location.data));
    const ready = await call("ready", { roomId, ready:true }, token);
    assert.equal(ready.response.status, 200, JSON.stringify(ready.data));
  }
  const started = await call("start", { roomId }, host);
  assert.equal(started.response.status, 200, JSON.stringify(started.data));
  await call("finish", { roomId }, host);
});

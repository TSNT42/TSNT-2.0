import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-organizer-token, x-player-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const secretMap = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const secretKey = secretMap.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!secretKey) throw new Error("Supabase secret key missing");
const db = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const fail = (message: string, status = 400) => json({ error: message }, status);
const nowIso = () => new Date().toISOString();
const randomToken = (bytes = 32) => {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, b => b.toString(16).padStart(2, "0")).join("");
};
async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function roomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, b => CODE_CHARS[b % CODE_CHARS.length]).join("");
}
function validPolygon(polygon: unknown): polygon is number[][] {
  return Array.isArray(polygon) && polygon.length >= 3 && polygon.length <= 150 &&
    polygon.every(p => Array.isArray(p) && p.length === 2 &&
      Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
}
function inside(point: [number, number], polygon: number[][]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if (((yi > point[1]) !== (yj > point[1])) &&
      point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || 1e-12) + xi) result = !result;
  }
  return result;
}
function distanceToSegmentMeters(point: [number, number], a: number[], b: number[]) {
  const lat = point[1] * Math.PI / 180;
  const scaleX = 111320 * Math.cos(lat), scaleY = 110540;
  const px = point[0] * scaleX, py = point[1] * scaleY;
  const ax = a[0] * scaleX, ay = a[1] * scaleY, bx = b[0] * scaleX, by = b[1] * scaleY;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function nearBoundary(point: [number, number], polygon: number[][], margin: number) {
  return polygon.some((a, i) => distanceToSegmentMeters(point, a, polygon[(i + 1) % polygon.length]) <= margin);
}
async function allowAttempt(req: Request, action: "create" | "join", limit: number, windowMs: number) {
  const forwarded = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "unknown";
  const ipHash = await hash(forwarded.trim());
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await db.from("cache_api_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).eq("action", action).gte("created_at", since);
  if (error) throw error;
  if ((count || 0) >= limit) return false;
  const { error: insertError } = await db.from("cache_api_attempts").insert({ ip_hash: ipHash, action });
  if (insertError) throw insertError;
  return true;
}
async function event(roomId: string, type: string, playerId: string | null = null, payload = {}) {
  await db.from("cache_events").insert({ room_id: roomId, player_id: playerId, event_type: type, payload });
}
async function roomById(roomId: string) {
  const { data, error } = await db.from("cache_rooms").select("*").eq("id", roomId).maybeSingle();
  if (error || !data || new Date(data.expires_at).getTime() < Date.now()) return null;
  return data;
}
async function authorize(req: Request, roomId: string) {
  const room = await roomById(roomId);
  if (!room) return { error: "Partie introuvable ou expirée." };
  const hostToken = req.headers.get("x-organizer-token") || "";
  const isOrganizer = Boolean(hostToken && await hash(hostToken) === room.organizer_token_hash);
  const playerToken = req.headers.get("x-player-token") || "";
  if (playerToken) {
    const { data: player } = await db.from("cache_players").select("*").eq("room_id", roomId).eq("token_hash", await hash(playerToken)).maybeSingle();
    if (player && player.status !== "left") return { room, actor: isOrganizer ? "organizer" : "player", player };
  }
  if (isOrganizer) return { room, actor: "organizer", player: null };
  return { error: "Accès refusé. Rejoignez à nouveau la partie." };
}
function publicPlayer(p: any, revealLocation = false) {
  const result: Record<string, unknown> = {
    id: p.id, name: p.name, team: p.team, role: p.role, status: p.status,
    ready: p.ready, locationAllowed: p.location_allowed,
    locationUpdatedAt: p.location_updated_at, accuracyM: p.accuracy_m,
    lastSeenAt: p.last_seen_at, online: Date.now() - new Date(p.last_seen_at).getTime() < 20000, foundAt: p.found_at, foundReason: p.found_reason,
  };
  if (revealLocation && p.location && p.status === "connected") result.location = p.location;
  return result;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Méthode non autorisée.", 405);
  let body: any;
  try { body = await req.json(); } catch { return fail("Corps JSON invalide."); }
  const action = String(body.action || "");

  try {
    if (action === "create") {
      if (!await allowAttempt(req, "create", 50, 60 * 60 * 1000)) return fail("Trop de créations depuis cet appareil. Réessayez dans un moment.", 429);
      await db.from("cache_rooms").delete().lt("expires_at", nowIso());
      await db.from("cache_api_attempts").delete().lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      const name = String(body.name || "Cache-cache TSNT").trim().slice(0, 50);
      const organizerName = String(body.organizerName || "").trim().slice(0, 30);
      const mode = body.mode === "infected" ? "infected" : "classic";
      const playStyle = body.playStyle === "teams" ? "teams" : "individual";
      if (!validPolygon(body.polygon)) return fail("Le périmètre doit contenir au moins trois points GPS valides.");
      const settings = body.settings && typeof body.settings === "object" ? body.settings : {};
      const expectedPlayers = Number(settings.expectedPlayers || 0);
      if (expectedPlayers && (expectedPlayers < 2 || expectedPlayers > 40 || !Number.isInteger(expectedPlayers))) return fail("Le nombre total de joueurs, organisateur compris, doit être compris entre 2 et 40.");
      const organizerToken = randomToken();
      let created: any = null;
      for (let attempt = 0; attempt < 5 && !created; attempt++) {
        const { data, error } = await db.from("cache_rooms").insert({
          code: roomCode(), name, mode, play_style: playStyle,
          settings,
          polygon: body.polygon, organizer_token_hash: await hash(organizerToken),
        }).select("id,code,name,status,mode,play_style,created_at").single();
        if (!error) created = data;
        else if (error.code !== "23505") throw error;
      }
      if (!created) throw new Error("Impossible de générer un code de partie.");
      let playerToken: string | null = null;
      let organizerPlayer: any = null;
      if (organizerName) {
        playerToken = randomToken();
        const { data, error: playerError } = await db.from("cache_players").insert({
          room_id: created.id, name: organizerName, token_hash: await hash(playerToken),
        }).select("id,name,role,status,ready").single();
        if (playerError) throw playerError;
        organizerPlayer = data;
      }
      await event(created.id, "room_created");
      if (organizerPlayer) await event(created.id, "player_joined", organizerPlayer.id, { name: organizerName, organizer: true });
      return json({ room: created, organizerToken, playerToken, player: organizerPlayer });
    }

    if (action === "join") {
      if (!await allowAttempt(req, "join", 100, 10 * 60 * 1000)) return fail("Trop de tentatives de connexion. Attendez quelques minutes.", 429);
      const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      const name = String(body.name || "").trim().slice(0, 30);
      if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code) || !name) return fail("Code ou prénom invalide.");
      const { data: room } = await db.from("cache_rooms").select("id,code,name,status,mode,play_style,settings").eq("code", code).maybeSingle();
      if (!room || room.status !== "lobby") return fail("Cette partie n'existe pas ou a déjà commencé.", 404);
      const { count } = await db.from("cache_players").select("id", { count: "exact", head: true }).eq("room_id", room.id).eq("status", "connected");
      const expectedPlayers = Math.min(40, Number(room.settings?.expectedPlayers || 40));
      if ((count || 0) >= expectedPlayers) return fail("Cette partie est complète : le nombre de joueurs prévu est atteint.", 409);
      const playerToken = randomToken();
      const { data: player, error } = await db.from("cache_players").insert({
        room_id: room.id, name, token_hash: await hash(playerToken),
      }).select("id,name,role,status,ready").single();
      if (error) return fail(error.code === "23505" ? "Ce prénom est déjà utilisé." : "Impossible de rejoindre la partie.", 409);
      await event(room.id, "player_joined", player.id, { name });
      return json({ room, player, playerToken });
    }

    const roomId = String(body.roomId || "");
    if (!roomId) return fail("Identifiant de partie manquant.");
    const auth = await authorize(req, roomId);
    if ("error" in auth) return fail(auth.error, 403);
    const { room, actor, player } = auth as any;

    if (action === "roster" || action === "poll") {
      if (actor === "player") {
        await db.from("cache_players").update({ last_seen_at: nowIso() }).eq("id", player.id);
      }
      let currentRoom = room;
      if (room.status === "running" && room.starts_at) {
        const elapsed = Date.now() - new Date(room.starts_at).getTime() - Number(room.paused_total_ms || 0);
        const calculatedHint = elapsed < 0 ? 0 : Math.floor(elapsed / 180000);
        if (calculatedHint > Number(room.hint_number || 0)) {
          const nextHint = new Date(new Date(room.starts_at).getTime() + Number(room.paused_total_ms || 0) + (calculatedHint + 1) * 180000);
          const { data } = await db.from("cache_rooms").update({
            hint_number: calculatedHint, next_hint_at: nextHint.toISOString(),
          }).eq("id", roomId).lt("hint_number", calculatedHint).select("*").maybeSingle();
          if (data) {
            currentRoom = data;
            await db.from("cache_players").update({
              hint_location: null, hint_accuracy_m: null, hint_location_updated_at: null, hint_number: calculatedHint,
            }).eq("room_id", roomId);
            const { data: hiddenTargets = [], error: targetError } = await db.from("cache_players")
              .select("id,location,accuracy_m,location_updated_at")
              .eq("room_id", roomId).eq("status", "connected").in("role", ["hider","survivor"]);
            if (targetError) throw targetError;
            for (const target of hiddenTargets) {
              if (!target.location) continue;
              const { error: snapshotError } = await db.from("cache_players").update({
                hint_location: target.location, hint_accuracy_m: target.accuracy_m,
                hint_location_updated_at: target.location_updated_at, hint_number: calculatedHint,
              }).eq("id", target.id);
              if (snapshotError) throw snapshotError;
            }
            await event(roomId, "gps_hint", null, { hintNumber: calculatedHint, sentAt: nowIso() });
          } else currentRoom = await roomById(roomId) || room;
        }
      }
      let { data: players = [] } = await db.from("cache_players").select("*").eq("room_id", roomId).order("created_at");
      if (currentRoom.status === "running") {
        const durationMs = Math.max(1, Number(currentRoom.settings?.durationMinutes || 15)) * 60000;
        const elapsedMs = currentRoom.starts_at ? Date.now() - new Date(currentRoom.starts_at).getTime() - Number(currentRoom.paused_total_ms || 0) : 0;
        const targetsRemain = players.some((p: any) => p.status === "connected" && (currentRoom.mode === "infected" ? p.role === "survivor" : p.role === "hider"));
        if (!targetsRemain || elapsedMs >= durationMs) {
          const reason = !targetsRemain ? "all_found" : "time";
          const { data: finished } = await db.from("cache_rooms").update({ status: "finished", finished_reason: reason }).eq("id", roomId).eq("status", "running").select("*").maybeSingle();
          if (finished) {
            currentRoom = finished;
            await db.from("cache_players").update({ location: null, location_updated_at: null, accuracy_m: null, outside_since: null, hint_location: null, hint_accuracy_m: null, hint_location_updated_at: null, hint_number: 0 }).eq("room_id", roomId);
            await event(roomId, "game_finished", null, { reason });
          }
        }
      }
      const canSeeAll = actor === "organizer";
      const canHunt = actor === "player" && ["hunter", "infected"].includes(player.role);
      const visible = players.map((p: any) => {
        const isHiddenTarget = ["hider","survivor"].includes(p.role) && p.status === "connected";
        const liveLocation = canSeeAll && p.location && p.status === "connected" ? p.location : null;
        const hintLocation = canHunt && isHiddenTarget && currentRoom.hint_number > 0 &&
          Number(p.hint_number) === Number(currentRoom.hint_number) ? p.hint_location : null;
        const safe = publicPlayer(p, false);
        if (liveLocation) safe.location = liveLocation;
        else if (hintLocation) {
          safe.location = hintLocation;
          safe.accuracyM = p.hint_accuracy_m;
          safe.locationUpdatedAt = p.hint_location_updated_at;
        }
        if (canHunt && isHiddenTarget) {
          safe.accuracyM = hintLocation ? p.hint_accuracy_m : null;
          safe.locationUpdatedAt = hintLocation ? p.hint_location_updated_at : null;
        }
        if (actor === "player" && !canHunt && p.id !== player.id) {
          safe.role = "unassigned";
          safe.accuracyM = null;
          safe.locationUpdatedAt = null;
        }
        return safe;
      });
      let { data: events = [] } = await db.from("cache_events").select("id,event_type,payload,created_at,player_id").eq("room_id", roomId).order("id", { ascending: false }).limit(30);
      if (actor !== "organizer") events = events.filter((item: any) => !["player_outside_zone","player_returned_zone"].includes(item.event_type));
      const winner = currentRoom.finished_reason === "time"
        ? (currentRoom.mode === "infected" ? "survivors" : "hiders")
        : currentRoom.finished_reason === "all_found"
          ? (currentRoom.mode === "infected" ? "infected" : "hunters") : null;
      return json({
        serverNow: nowIso(), winner, room: {
          id: currentRoom.id, code: currentRoom.code, name: currentRoom.name, status: currentRoom.status,
          mode: currentRoom.mode, playStyle: currentRoom.play_style, settings: currentRoom.settings,
          polygon: currentRoom.polygon, startsAt: currentRoom.starts_at, nextHintAt: currentRoom.next_hint_at,
          hintNumber: currentRoom.hint_number, expiresAt: currentRoom.expires_at, finishedReason: currentRoom.finished_reason,
          pausedAt: currentRoom.paused_at, pausedTotalMs: currentRoom.paused_total_ms,
        },
        me: player ? publicPlayer(player) : null,
        players: visible, events,
      });
    }

    if (action === "location") {
      if (actor !== "player" && !(actor === "organizer" && player)) return fail("Action réservée aux joueurs.", 403);
      if (room.status === "finished") return fail("La partie est terminée : le GPS est arrêté.", 409);
      const lat = Number(body.latitude), lng = Number(body.longitude), accuracy = Number(body.accuracy);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180 || accuracy < 0 || accuracy > 10000) return fail("Position GPS invalide.");
      const point: [number, number] = [lng, lat];
      const accurate = accuracy <= 25;
      const outside = room.status === "running" && accurate && !inside(point, room.polygon) && !nearBoundary(point, room.polygon, Math.max(15, accuracy + 10));
      const stamp = nowIso();
      const patch: any = {
        location: { latitude: lat, longitude: lng }, accuracy_m: accuracy,
        location_updated_at: stamp, location_allowed: true, last_seen_at: stamp,
        outside_since: room.status === "running" && outside ? (player.outside_since || stamp) : null,
      };
      let updatedRole = player.role, updatedStatus = player.status, reason = null;
      const grace = Math.max(10, Math.min(180, Number(room.settings?.graceSeconds || 30)));
      if (outside && player.outside_since && Date.now() - new Date(player.outside_since).getTime() >= grace * 1000 &&
        ["hider", "survivor"].includes(player.role) && room.status === "running") {
        reason = "Sortie de la zone de jeu";
        if (room.mode === "infected") updatedRole = "infected";
        else updatedStatus = "found";
        patch.role = updatedRole; patch.status = updatedStatus; patch.found_at = stamp; patch.found_reason = reason; patch.outside_since = null; patch.hint_location = null; patch.hint_accuracy_m = null; patch.hint_location_updated_at = null; if (updatedStatus === "found") { patch.location = null; patch.location_updated_at = null; patch.accuracy_m = null; }
      }
      const { error } = await db.from("cache_players").update(patch).eq("id", player.id);
      if (error) throw error;
      if (room.status === "running" && outside && !player.outside_since) await event(roomId, "player_outside_zone", player.id, { accuracyM: accuracy, startedAt: stamp });
      if (room.status === "running" && !outside && player.outside_since) await event(roomId, "player_returned_zone", player.id);
      if (reason) await event(roomId, room.mode === "infected" ? "player_infected" : "player_found", player.id, { reason });
      return json({ ok: true, outsideWarning: outside, found: Boolean(reason), reason, serverNow: stamp });
    }

    if (action === "ready") {
      if (actor !== "player" && !(actor === "organizer" && player)) return fail("Action réservée aux joueurs.", 403);
      const { data: fresh } = await db.from("cache_players").select("location_updated_at,location_allowed").eq("id", player.id).single();
      if (!fresh?.location_allowed || !fresh.location_updated_at || Date.now() - new Date(fresh.location_updated_at).getTime() > 120000) {
        return fail("Activez la localisation et attendez une position GPS récente avant de vous déclarer prêt.");
      }
      const { error } = await db.from("cache_players").update({ ready: Boolean(body.ready), last_seen_at: nowIso() }).eq("id", player.id);
      if (error) throw error;
      await event(roomId, body.ready ? "player_ready" : "player_not_ready", player.id);
      return json({ ok: true });
    }

    if (action === "assign") {
      if (actor !== "organizer" || room.status !== "lobby") return fail("Répartition réservée à l'organisateur avant le départ.", 403);
      if (!Array.isArray(body.assignments)) return fail("Répartition invalide.");
      const { data: players = [] } = await db.from("cache_players").select("id").eq("room_id", roomId);
      if (body.assignments.length !== players.length || new Set(body.assignments.map((a: any) => a.id)).size !== players.length ||
        body.assignments.some((a: any) => !players.some((p: any) => p.id === a.id))) return fail("La répartition doit contenir chaque joueur exactement une fois.");
      const allowed = room.mode === "infected" ? ["infected", "survivor"] : ["hunter", "hider"];
      if (body.assignments.some((assignment: any) => !allowed.includes(assignment.role))) return fail("Rôle invalide pour ce mode.");
      if (room.play_style === "teams" && body.assignments.some((assignment: any) => !String(assignment.team || "").trim())) {
        return fail("Chaque joueur doit être affecté à une équipe.");
      }
      for (const assignment of body.assignments) {
        const { error } = await db.from("cache_players").update({
          role: assignment.role, team: assignment.team ? String(assignment.team).trim().slice(0, 30) : null, ready: false,
        }).eq("id", assignment.id).eq("room_id", roomId);
        if (error) throw error;
      }
      await event(roomId, "roles_assigned");
      return json({ ok: true });
    }

    if (action === "start") {
      if (actor !== "organizer" || room.status !== "lobby") return fail("Seul l'organisateur peut lancer la partie.", 403);
      const { data: players = [] } = await db.from("cache_players").select("id,role,ready,location_allowed,location_updated_at,last_seen_at,accuracy_m").eq("room_id", roomId).eq("status", "connected");
      const expectedPlayers = Number(room.settings?.expectedPlayers || 0);
      if (players.length < 2 || (expectedPlayers > 0 && players.length !== expectedPlayers) || players.some((p: any) => !p.ready || !p.location_allowed ||
        !p.location_updated_at || Date.now() - new Date(p.location_updated_at).getTime() > 120000 || !p.last_seen_at || Date.now() - new Date(p.last_seen_at).getTime() > 30000 || Number(p.accuracy_m) > 35 ||
        !["hunter", "hider", "infected", "survivor"].includes(p.role))) {
        return fail(expectedPlayers > 0 && players.length !== expectedPlayers ? "Tous les joueurs prévus doivent avoir rejoint la partie." : "Tous les joueurs doivent avoir un rôle, autoriser le GPS et être prêts.");
      }
      const hunters = players.filter((p: any) => ["hunter", "infected"].includes(p.role)).length;
      const hiders = players.filter((p: any) => ["hider", "survivor"].includes(p.role)).length;
      if (!hunters || !hiders) return fail("Il faut au moins un chasseur et un joueur caché.");
      const prep = Math.max(0, Math.min(600, Number(room.settings?.preparationSeconds ?? 60)));
      const startAt = new Date(Date.now() + prep * 1000);
      const { error } = await db.from("cache_rooms").update({
        status: "running", starts_at: startAt.toISOString(),
        next_hint_at: new Date(startAt.getTime() + 180000).toISOString(), hint_number: 0,
      }).eq("id", roomId);
      if (error) throw error;
      await event(roomId, "game_started", null, { startsAt: startAt.toISOString() });
      return json({ ok: true, startsAt: startAt.toISOString() });
    }

    if (action === "found") {
      if (room.status !== "running") return fail("La partie n’est pas en cours.");
      if (actor !== "organizer" && !(actor === "player" && ["hunter", "infected"].includes(player.role))) return fail("Seuls les chasseurs ou l'organisateur peuvent trouver un joueur.", 403);
      const targetId = String(body.playerId || "");
      const { data: target } = await db.from("cache_players").select("id,role,status,name").eq("id", targetId).eq("room_id", roomId).maybeSingle();
      if (!target || target.status !== "connected" || !["hider", "survivor"].includes(target.role)) return fail("Ce joueur n'est plus à trouver.");
      const infected = room.mode === "infected";
      const patch = infected ? { role: "infected", found_at: nowIso(), found_reason: "Attrapé par un infecté" } :
        { status: "found", found_at: nowIso(), found_reason: "Trouvé par un chasseur" };
      const { data: updated, error } = await db.from("cache_players").update(patch).eq("id", targetId).eq("status", "connected").eq("role", target.role).select("id").maybeSingle();
      if (error) throw error;
      if (!updated) return fail("Ce joueur a déjà été trouvé.");
      await event(roomId, infected ? "player_infected" : "player_found", targetId, { reason: patch.found_reason });
      return json({ ok: true, infected, message: infected ? target.name + " est maintenant infecté !" : target.name + " a été trouvé." });
    }

    if (action === "pause" || action === "resume" || action === "finish") {
      if (actor !== "organizer") return fail("Action réservée à l'organisateur.", 403);
      const stamp = Date.now();
      if (action === "pause" && room.status === "running") {
        await db.from("cache_rooms").update({ status: "paused", paused_at: nowIso() }).eq("id", roomId);
      } else if (action === "resume" && room.status === "paused" && room.paused_at) {
        const pauseMs = stamp - new Date(room.paused_at).getTime();
        await db.from("cache_rooms").update({
          status: "running", paused_at: null, paused_total_ms: Number(room.paused_total_ms || 0) + pauseMs,
          next_hint_at: room.next_hint_at ? new Date(new Date(room.next_hint_at).getTime() + pauseMs).toISOString() : null,
        }).eq("id", roomId);
      } else if (action === "finish") {
        await db.from("cache_rooms").update({ status: "finished", finished_reason: "manual" }).eq("id", roomId);
      await db.from("cache_players").update({ location: null, location_updated_at: null, accuracy_m: null, outside_since: null, hint_location: null, hint_accuracy_m: null, hint_location_updated_at: null, hint_number: 0 }).eq("room_id", roomId);
      } else return fail("Transition de partie impossible.");
      await event(roomId, "game_" + action);
      return json({ ok: true });
    }

    if (action === "leave") {
      if (actor !== "player" && !(actor === "organizer" && player)) return fail("Action réservée aux joueurs.", 403);
      await db.from("cache_players").update({ status: "left", token_hash: randomToken(), location: null, hint_location: null, hint_accuracy_m: null, hint_location_updated_at: null, hint_number: 0 }).eq("id", player.id);
      await event(roomId, "player_left", player.id);
      return json({ ok: true });
    }

    return fail("Action inconnue.");
  } catch (error) {
    console.error("cache-game-api", error);
    return fail("Erreur temporaire du service. Réessayez.", 500);
  }
});

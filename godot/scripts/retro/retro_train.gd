extends Node3D
## Treno della demo retro: gira su un anello chiuso (doppio binario sui ponti, curve a goccia ai capolinea) e si ferma
## alle stazioni delle tre isole. Se la mappa non ha l'anello (vecchie mappe) fa la spola tra A e B.
## Si ferma qualche secondo in stazione: con E si sale (la telecamera segue il treno) e alla stazione successiva con E si scende.
## Ai passaggi a livello le sbarre bianche e rosse si abbassano e le luci lampeggiano quando arriva il treno: le auto si fermano.

const SPEED := 13.0
const WAIT := 7.0
const CARS := 3
const CLOSE_DIST := 34.0          # distanza del treno a cui le sbarre si chiudono

var main: Node
var game: Node
var pts: Array[Vector3] = []
var cum: Array[float] = []
var s_a := 0.0
var s_b := 0.0
var s := 0.0
var dir := 1.0
var wait := 2.0
var cars: Array[AnimatableBody3D] = []
var car_len := 9.0
var riding := false
var _hint := false
var loop := false
var total := 0.0
var stops: Array[float] = []              # fermate lungo l'anello (anche due per stazione, una per binario)
var next_stop := 0
var crossings: Array[Dictionary] = []     # {pos, dir (strada), closed, arms: [Node3D], lights: [MeshInstance3D], angle}
var _blink := 0.0

var line := 0                              # linea ferroviaria (le mappe dell'editor possono averne più d'una, ognuna col suo treno)
var sfx := ""                              # suffisso delle sue stazioni: "" per la prima linea, "2", "3"... per le altre

func setup(m: Node, g: Node, li := 0) -> void:
	main = m; game = g; line = li; sfx = str(li + 1) if li > 0 else ""
	var rail: Array = main.city.rails[li] if main.city.has("rails") else main.city.rail
	for q in rail: pts.append(Vector3(q[0], 0.5, q[1]))
	loop = main.city.get("rail_loop", false)
	if loop: pts.append(pts[0])                                     # anello: si richiude sul primo punto
	cum.append(0.0)
	for i in range(1, pts.size()): cum.append(cum[i - 1] + pts[i].distance_to(pts[i - 1]))
	total = cum[cum.size() - 1]
	s_a = _nearest_s(main.city.markers["station_A" + sfx]); s_b = _nearest_s(main.city.markers["station_B" + sfx])
	s = s_a
	if loop:
		for k in ["station_A" + sfx, "station_B" + sfx, "station_C" + sfx]:
			if main.city.markers.has(k): _add_stops(main.city.markers[k])
		stops.sort()
		s = stops[0] if not stops.is_empty() else 0.0; next_stop = 1 % max(1, stops.size())
	for k in CARS:
		var body := AnimatableBody3D.new(); body.sync_to_physics = false; add_child(body)
		var model: Node3D = main.load_lod("res://assets/models/train_car_%d.glb" % (0 if k == 0 else 1), 30.0)
		var a: AABB = main._aabb(model)
		var holder := Node3D.new(); body.add_child(holder); holder.add_child(model)
		if a.size.x > a.size.z: holder.rotation.y = PI / 2.0; car_len = a.size.x
		else: car_len = a.size.z
		model.position = Vector3(-a.get_center().x, -a.position.y, -a.get_center().z)
		var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = Vector3(min(a.size.x, a.size.z), a.size.y, car_len); cs.shape = sh; cs.position.y = a.size.y / 2.0; body.add_child(cs)
		cars.append(body)
	for c in main.city.get("crossings", []): if int(c.get("line", 0)) == line: _make_crossing(c)
	_place()

func _nearest_s(mk: Dictionary) -> float:
	var p := Vector3(mk.x, 0.5, mk.z); var best := 0.0; var bd := 1e9
	for i in range(1, pts.size()):
		var a := pts[i - 1]; var b := pts[i]; var ab := b - a
		var t: float = clamp((p - a).dot(ab) / ab.length_squared(), 0.0, 1.0)
		var d := (a + ab * t).distance_to(p)
		if d < bd: bd = d; best = cum[i - 1] + ab.length() * t
	return best

## tutte le fermate di una stazione: i punti dell'anello più vicini al marciapiede (uno per binario che ci passa accanto)
func _add_stops(mk: Dictionary) -> void:
	var p := Vector3(mk.x, 0.5, mk.z)
	var cand: Array = []
	var d := 0.0
	while d < total:
		var q: Vector3 = _at(d)[0]
		var dist := Vector2(q.x - p.x, q.z - p.z).length()
		if dist < 10.0: cand.append([d, dist])
		d += 1.0
	cand.sort_custom(func(x, y): return x[1] < y[1])
	var mine: Array[float] = []
	for c in cand:
		var ok := true
		for m in mine: if abs(c[0] - m) < 40.0 and total - abs(c[0] - m) > 40.0: ok = false
		if ok: mine.append(c[0])
	stops.append_array(mine)

func _at(d: float) -> Array:
	if loop: d = fposmod(d, total)
	d = clamp(d, 0.0, cum[cum.size() - 1])
	for i in range(1, pts.size()):
		if d <= cum[i] or i == pts.size() - 1:
			var l: float = cum[i] - cum[i - 1]
			var t: float = (d - cum[i - 1]) / max(l, 0.001)
			return [pts[i - 1].lerp(pts[i], t), (pts[i] - pts[i - 1]).normalized()]
	return [pts[0], Vector3.FORWARD]

func _physics_process(dt: float) -> void:
	if pts.size() < 2: return
	if wait > 0.0:
		wait -= dt
		if wait <= 0.0 and riding: game.show_msg("Si parte!")
	elif loop:
		var goal: float = stops[next_stop] if not stops.is_empty() else s + 100.0
		var left: float = fposmod(goal - s, total)
		var v: float = SPEED * clamp(left / 18.0, 0.18, 1.0)
		if _blocked(cars[0]): v = 0.0
		s = fposmod(s + min(v * dt, left), total)
		if left - v * dt < 0.05:
			next_stop = (next_stop + 1) % stops.size(); wait = WAIT; _hint = false
			if riding: game.show_msg("Stazione! E per scendere")
	else:
		var goal := s_b if dir > 0.0 else s_a
		var left: float = abs(goal - s)
		var v: float = SPEED * clamp(left / 18.0, 0.18, 1.0)
		if _blocked(cars[0] if dir > 0.0 else cars[cars.size() - 1], dir): v = 0.0
		s = move_toward(s, goal, v * dt)
		if abs(goal - s) < 0.05:
			dir = -dir; wait = WAIT; _hint = false
			if riding: game.show_msg("Stazione! E per scendere")
	_place()
	if riding: main.player.global_position = cars[1].global_position + Vector3.UP * 0.3
	elif wait > 0.0 and not _hint and main.player.car == null and _near_train(): _hint = true; game.show_msg("E: sali sul treno")
	_update_crossings(dt)

## c'è un'auto ferma sul passaggio a livello davanti? Il treno frena e aspetta che si liberi
func _blocked(head: Node3D, sgn := 1.0) -> bool:
	var f: Vector3 = head.global_transform.basis.z * sgn
	for cr in crossings:
		var to: Vector3 = cr.pos - head.global_position; to.y = 0.0
		var ahead := to.dot(f)
		var over := _train_at(cr.pos, 2.0)                                # treno già sul passaggio: si ferma anche lui se un'auto è rimasta sui binari
		if not over and (ahead < 0.0 or ahead > car_len * 0.5 + 20.0 or absf(to.dot(Vector3(-f.z, 0, f.x))) > 5.0): continue
		for v in get_tree().get_nodes_in_group("vehicle"):
			var vp: Vector3 = (v as Node3D).global_position
			if Vector2(vp.x - cr.pos.x, vp.z - cr.pos.z).length() < float(cr.back): return true
	return false

func _train_at(p: Vector3, r: float) -> bool:
	for c in cars: if Vector2(c.global_position.x - p.x, c.global_position.z - p.z).length() < r + car_len * 0.5: return true
	return false

func _place() -> void:
	for k in cars.size():
		var d: float = s - k * (car_len + 0.6)
		var at := _at(d)
		var p: Vector3 = at[0]; var f: Vector3 = at[1]
		cars[k].global_transform = Transform3D(Basis.looking_at(-f, Vector3.UP), p + Vector3.UP * 0.25)

# ---------------------------------------------------------------- salire e scendere
func _near_train() -> bool:
	for c in cars: if c.global_position.distance_to(main.player.global_position) < car_len * 0.5 + 6.0: return true
	return false

func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed("interact"): return
	var p: CharacterBody3D = main.player
	if riding:
		get_viewport().set_input_as_handled()
		if wait > 0.0: _get_off()
		else: game.show_msg("Il treno è in corsa: scendi in stazione")
	elif p.car == null and wait > 0.0 and _near_train():
		get_viewport().set_input_as_handled()
		riding = true
		p.process_mode = Node.PROCESS_MODE_DISABLED; p.rig.visible = false; p.col.disabled = true; p.velocity = Vector3.ZERO
		game.show_msg("Sei sul treno")

func _get_off() -> void:
	var p: CharacterBody3D = main.player
	var mk: Dictionary = main.city.markers["station_A" + sfx]
	var bd := 1e9
	for k in ["station_A" + sfx, "station_B" + sfx, "station_C" + sfx]:                # la stazione più vicina al treno
		if not main.city.markers.has(k): continue
		var m: Dictionary = main.city.markers[k]
		var dd := Vector2(m.x - cars[1].global_position.x, m.z - cars[1].global_position.z).length()
		if dd < bd: bd = dd; mk = m
	riding = false
	p.global_position = Vector3(mk.x, mk.y + 0.4, mk.z)
	p.process_mode = Node.PROCESS_MODE_INHERIT; p.rig.visible = true; p.col.disabled = false; p.velocity = Vector3.ZERO

# ---------------------------------------------------------------- passaggi a livello
func _mat(col: Color, glow := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.albedo_color = col; m.roughness = 1.0
	if glow: m.emission_enabled = true; m.emission = col; m.emission_energy_multiplier = 0.0
	return m

func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = size; mi.mesh = bm; mi.material_override = mat; mi.position = pos; parent.add_child(mi); return mi

func _make_crossing(c: Dictionary) -> void:
	var center := Vector3(c.x, 0.5, c.z)
	var d := Vector3(sin(c.r), 0, cos(c.r))
	var rail := Vector3(sin(c.rr), 0, cos(c.rr))
	var cr := {"pos": center, "dir": d, "closed": false, "arms": [], "lights": [], "angle": 1.35, "back": 4.6 + (2.6 if c.get("double", false) else 0.0)}
	var grey := _mat(Color("#7a7f88")); var white := _mat(Color("#f4f4f0")); var red := _mat(Color("#d8302a"))
	var nrm := Vector3(-rail.z, 0, rail.x)                              # perpendicolare ai binari
	var back0: float = 4.6 + (2.6 if c.get("double", false) else 0.0)
	for sd in [-1.0, 1.0]:
		var fwd: Vector3 = d * sd                                      # chi arriva da questo lato va verso "fwd"
		var right := Vector3(-fwd.z, 0, fwd.x)
		var n2 := nrm if fwd.dot(nrm) > 0.0 else -nrm
		var f: float = max(0.35, fwd.dot(n2))
		# palo sul bordo destro della strada (o sinistro, se a destra c'è un'altra strada), con palo e punta della sbarra
		# entrambi ad almeno back0 dai binari anche quando la strada li taglia di sbieco
		var pos := Vector3.ZERO; var side := 1.0
		for extra in [0.0, 1.0, 2.0, 3.0, 4.5, 6.0]:
			var found := false
			for sg in [1.0, -1.0]:
				var rn: float = (right * sg).dot(n2)
				var sdist: float = (back0 + max(0.0, 5.0 * rn)) / f + extra
				var rp := _along_road(center, fwd, sdist)                 # punto della strada (anche in curva) e sua direzione
				var rt: Vector3 = rp[1]; var rright := Vector3(-rt.z, 0, rt.x)
				var q: Vector3 = (rp[0] as Vector3) + rright * sg * 5.0
				if not _on_other_road(q, center): pos = q; side = sg; right = rright; found = true; break
			if found: break
		if pos == Vector3.ZERO: continue
		var post := Node3D.new(); add_child(post)
		post.global_position = pos
		post.rotation.y = atan2(fwd.x, fwd.z)
		_box(post, Vector3(0.18, 1.5, 0.18), Vector3(0, 0.75, 0), grey)
		var cross := Node3D.new(); post.add_child(cross); cross.position = Vector3(0, 1.75, 0)        # croce di S. Andrea, rivolta a chi arriva
		var b1 := _box(cross, Vector3(0.9, 0.12, 0.06), Vector3.ZERO, white); b1.rotation.z = PI / 4.0
		var b2 := _box(cross, Vector3(0.9, 0.12, 0.06), Vector3.ZERO, white); b2.rotation.z = -PI / 4.0
		for k in [-0.22, 0.22]: cr.lights.append(_box(post, Vector3(0.16, 0.16, 0.1), Vector3(k, 1.25, 0.06), _mat(Color("#ff3020"), true)))
		var t := -right * side                                          # la sbarra si allunga verso il centro della strada
		var holder := Node3D.new(); add_child(holder); holder.global_position = pos + Vector3.UP * 1.0; holder.rotation.y = atan2(-t.z, t.x)
		var arm := Node3D.new(); holder.add_child(arm)
		for i in 9: _box(arm, Vector3(0.5, 0.1, 0.1), Vector3(0.25 + i * 0.5, 0, 0), red if i % 2 == 0 else white)
		arm.rotation.z = 1.35
		cr.arms.append(arm)
	crossings.append(cr)

## la strada del passaggio a livello: [punti, indice del tratto che passa dal centro]
func _own_road(center: Vector3) -> Array:
	var best: Array = []; var bd := 3.0
	for e in main.city.road_graph.edges:
		var pts: Array = e[2]
		for i in pts.size() - 1:
			var d := Geometry2D.get_closest_point_to_segment(Vector2(center.x, center.z), Vector2(pts[i][0], pts[i][1]), Vector2(pts[i + 1][0], pts[i + 1][1])).distance_to(Vector2(center.x, center.z))
			if d < bd: bd = d; best = [pts, i]
	return best

## punto della strada a "dist" metri prima del passaggio (venendo verso fwd), seguendo le curve: [punto, direzione verso fwd]
func _along_road(center: Vector3, fwd: Vector3, dist: float) -> Array:
	var own := _own_road(center)
	if own.is_empty(): return [center - fwd * dist, fwd]
	var pts: Array = own[0]; var i: int = own[1]
	var a := Vector2(pts[i][0], pts[i][1]); var b := Vector2(pts[i + 1][0], pts[i + 1][1])
	var cur := Geometry2D.get_closest_point_to_segment(Vector2(center.x, center.z), a, b)
	var step := -1 if (b - a).dot(Vector2(fwd.x, fwd.z)) > 0.0 else 1          # si cammina all'indietro rispetto a fwd
	var k := i if step == -1 else i + 1                                       # prossimo vertice verso cui andare
	var left := dist
	while true:
		if k < 0 or k >= pts.size():
			var dd := Vector2(fwd.x, fwd.z)
			var p2 := cur - dd * left; return [Vector3(p2.x, center.y, p2.y), fwd]
		var nx := Vector2(pts[k][0], pts[k][1]); var seg := cur.distance_to(nx)
		if seg >= left:
			var dir := (cur - nx).normalized() if seg > 0.0001 else Vector2(fwd.x, fwd.z)
			var p2 := cur + (nx - cur).normalized() * left if seg > 0.0001 else cur
			return [Vector3(p2.x, center.y, p2.y), Vector3(dir.x, 0, dir.y)]
		left -= seg; cur = nx; k += step
	return [center, fwd]

## punto sull'asfalto di un'altra strada (non quella del passaggio a livello)
func _on_other_road(q: Vector3, center: Vector3) -> bool:
	var own := _own_road(center)
	for e in main.city.road_graph.edges:
		var pts: Array = e[2]
		if not own.is_empty() and pts == own[0]: continue
		for i in pts.size() - 1:
			var a := Vector2(pts[i][0], pts[i][1]); var b := Vector2(pts[i + 1][0], pts[i + 1][1])
			if Geometry2D.get_closest_point_to_segment(Vector2(q.x, q.z), a, b).distance_to(Vector2(q.x, q.z)) < 4.7: return true
	return false

func _update_crossings(dt: float) -> void:
	_blink += dt
	for cr in crossings:
		var near := false
		for c in cars:                                                  # chiuse se il treno arriva (non mentre aspetta in stazione) o se è sopra il passaggio
			var dd := Vector2(c.global_position.x - cr.pos.x, c.global_position.z - cr.pos.z).length()
			if dd < 9.0 or (dd < CLOSE_DIST and wait < 4.0): near = true; break      # anche 4 s prima di ripartire dalla stazione
		cr.closed = near
		cr.angle = move_toward(cr.angle, 0.0 if near else 1.35, dt * 1.4)
		for a in cr.arms: (a as Node3D).rotation.z = cr.angle
		for i in cr.lights.size():
			var on: bool = near and (int(_blink * 2.5) + i) % 2 == 0
			((cr.lights[i] as MeshInstance3D).material_override as StandardMaterial3D).emission_energy_multiplier = 3.0 if on else 0.0

## distanza da un passaggio a livello chiuso davanti all'auto (99 se nessuno)
func crossing_ahead(car: Node3D, any := false) -> float:
	var f: Vector3 = car.global_transform.basis.z
	var best := 99.0
	for cr in crossings:
		if not any and not cr.closed and cr.angle > 1.0: continue
		var to: Vector3 = cr.pos - car.global_position; to.y = 0.0
		var ahead := to.dot(f)
		if ahead < 0.0 or ahead > 20.0: continue
		if abs(to.dot(Vector3(-f.z, 0, f.x))) > 6.0: continue
		var hl: float = car.get("half_length") if car.get("half_length") != null else 2.0
		if ahead < float(cr.back) - 3.0 + hl and not _train_at(cr.pos, 10.0): continue      # muso già sui binari (e il treno non passa ora): deve proseguire e liberarli
		best = min(best, max(0.0, ahead - float(cr.back)))                # oltre la linea ma prima dei binari: si ferma subito
	return best

## punto sopra (o quasi) un passaggio a livello?
func on_crossing(p: Vector3) -> bool:
	for cr in crossings: if Vector2(p.x - cr.pos.x, p.z - cr.pos.z).length() < float(cr.back) + 1.5: return true
	return false

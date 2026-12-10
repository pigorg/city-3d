extends Node3D
## Traffico della demo retro: auto fisiche (ArcadeCar) guidate da un "cervello" che segue la corsia di destra,
## rallenta dietro gli ostacoli e prenota gli incroci. Se un'auto viene urtata e finisce fuori strada resta lì (rottame o ferma).

const LANE := 1.75
const STOP := 7.2
const KINDS := ["sedan_red", "van_white", "sedan_teal", "taxi", "pickup_cream", "sedan_white", "jeep_red", "sedan_dark", "sport_red", "suv_black", "van_white", "taxi", "pickup_cream", "sedan_red"]

var main: Node
var game: Node
var nodes: Array[Vector3] = []
var nbr: Array = []
var locks := {}
var lock_time := {}
var poly := {}                     # "a_b" -> punti della strada da a a b (le curve)
var _lanes := {}
var signals := {}                  # nodo -> {"mats": [asse X, asse Z] -> [rosso, giallo, verde]}
var bumps: Array[Vector3] = []
var sig_t := 0.0
var segs := []
var mine: Array[ArcadeCar] = []
const SIG_GREEN := 9.0
const SIG_YELLOW := 2.0

static func right_of(d: Vector3) -> Vector3: return Vector3(-d.z, 0, d.x)

func setup(m: Node, g: Node, count: int) -> void:
	main = m; game = g
	var rg: Dictionary = main.city.road_graph                          # incroci e tratti di strada dalla mappa (anche curve e ponte)
	for n in rg.nodes: nodes.append(Vector3(n[0], n[1], n[2])); nbr.append([])
	for e in rg.edges:
		var a := int(e[0]); var b := int(e[1])
		(nbr[a] as Array).append(b); (nbr[b] as Array).append(a)
		var pts: Array[Vector3] = []
		if e.size() > 2: for q in e[2]: pts.append(Vector3(q[0], q[2] if q.size() > 2 else nodes[a].y, q[1]))   # sopraelevata: la quota è nel punto
		else: pts = [nodes[a], nodes[b]]
		poly["%d_%d" % [a, b]] = pts
		var rev: Array[Vector3] = pts.duplicate(); rev.reverse(); poly["%d_%d" % [b, a]] = rev
	for bp in main.city.get("bumps", []): bumps.append(Vector3(bp.x, main.ground_y(bp.x, bp.z), bp.z))
	for n in main.city.get("signals", []): _make_signal(int(n))
	for a in nodes.size(): for b in nbr[a]: segs.append([a, b])
	segs.shuffle()
	for k in min(count, segs.size()):
		var s: Array = segs[k]
		var ln := lane(s[0], s[1])
		if ln.size() < 3: continue
		var i := randi_range(0, ln.size() - 2)
		mine.append(spawn_car(KINDS[k % KINDS.size()], ln[i], (ln[i + 1] - ln[i]).normalized(), s[0], s[1]))

## corsia di destra da a verso b: i punti della strada spostati a destra, senza i tratti dentro gli incroci
func lane(a: int, b: int) -> Array[Vector3]:
	var key := "%d_%d" % [a, b]
	if _lanes.has(key): return _lanes[key]
	var p: Array[Vector3] = poly[key]
	var cum: Array[float] = [0.0]
	for i in range(1, p.size()): cum.append(cum[i - 1] + p[i].distance_to(p[i - 1]))
	var total: float = cum[cum.size() - 1]
	var s0 := stop_at(a); var s1 := total - stop_at(b)
	var out: Array[Vector3] = []
	if s1 - s0 < 1.0: s0 = total * 0.5 - 0.5; s1 = total * 0.5 + 0.5
	var n := int(max(2.0, ceil((s1 - s0) / 2.5)))
	var j := 1
	for k in n + 1:
		var d: float = s0 + (s1 - s0) * k / n
		while j < p.size() - 1 and cum[j] < d: j += 1
		var t: float = (d - cum[j - 1]) / max(0.001, cum[j] - cum[j - 1])
		var dir := (p[j] - p[j - 1]).normalized()
		out.append(p[j - 1].lerp(p[j], t) + right_of(dir) * LANE)
	_lanes[key] = out
	return out

## semaforo: un palo per ogni strada che arriva, con le tre luci; le due direzioni (asse X / asse Z) si alternano
func _make_signal(n: int) -> void:
	var mats := [[], []]
	for ax in 2:
		for c in [Color("#ff2a1a"), Color("#ffc21a"), Color("#2aff5a")]:
			var m := StandardMaterial3D.new(); m.albedo_color = c.darkened(0.75); m.emission = c; m.emission_energy_multiplier = 0.0
			mats[ax].append(m)
	for o in nbr[n]:
		var din := dir_in(o, n)
		var ax := axis_of(din)
		var root := Node3D.new(); add_child(root)
		root.position = nodes[n] - din * (STOP - 0.6) + right_of(din) * 4.9
		root.rotation.y = atan2(din.x, din.z) + PI
		var pole := MeshInstance3D.new(); var pm := BoxMesh.new(); pm.size = Vector3(0.16, 3.2, 0.16); pole.mesh = pm; pole.position.y = 1.6
		var gm := StandardMaterial3D.new(); gm.albedo_color = Color("#2a2b33"); pm.material = gm; root.add_child(pole)
		var head := MeshInstance3D.new(); var hm := BoxMesh.new(); hm.size = Vector3(0.42, 1.15, 0.3); hm.material = gm; head.mesh = hm; head.position.y = 3.3; root.add_child(head)
		for k in 3:
			var l := MeshInstance3D.new(); var lm := BoxMesh.new(); lm.size = Vector3(0.26, 0.26, 0.06); l.mesh = lm
			l.material_override = mats[ax][k]; l.position = Vector3(0, 3.66 - k * 0.36, 0.17); root.add_child(l)
	signals[n] = {"mats": mats}

static func axis_of(d: Vector3) -> int: return 0 if abs(d.x) > abs(d.z) else 1

## stato del semaforo per chi arriva lungo un asse: 0 verde, 1 giallo, 2 rosso
func signal_state(n: int, ax: int) -> int:
	var cyc := 2.0 * (SIG_GREEN + SIG_YELLOW)
	var t := fmod(sig_t + n * 3.7, cyc)
	var green_ax := 0 if t < SIG_GREEN + SIG_YELLOW else 1
	var tt := fmod(t, SIG_GREEN + SIG_YELLOW)
	if ax != green_ax: return 2
	return 0 if tt < SIG_GREEN else 1

func _process(dt: float) -> void:
	sig_t += dt
	for n in signals:
		for ax in 2:
			var st := signal_state(n, ax)
			var mats: Array = signals[n].mats[ax]
			for k in 3: (mats[k] as StandardMaterial3D).emission_energy_multiplier = 2.2 if k == 2 - st else 0.0

## riciclo: un'auto del traffico finita lontanissima ricompare fuori dall'inquadratura, a 60-110 m dal giocatore.
## Le auto rovinate, in fiamme o rimaste senza strada spariscono appena escono dallo schermo (75 m) e ne arriva una nuova.
func _physics_process(_dt: float) -> void:
	if Engine.get_physics_frames() % 20 != 0 or game == null: return
	var tp: Vector3 = game.target().global_position
	for ci in mine.size():
		var car: ArcadeCar = mine[ci]
		if not is_instance_valid(car) or car.driven or car == main.player.car: continue
		var broken: bool = car.dead or car.burning > 0.0 or car.brain == null or car.damage > 40.0
		if not broken and not (car.brain is LaneBrain): continue
		if Vector2(car.global_position.x - tp.x, car.global_position.z - tp.z).length() < (75.0 if broken else 140.0): continue
		for tries in 12:
			var sg: Array = segs.pick_random()
			var ln := lane(sg[0], sg[1])
			if ln.size() < 3: continue
			var i := randi_range(0, ln.size() - 2)
			var d := Vector2(ln[i].x - tp.x, ln[i].z - tp.z).length()
			if d < 60.0 or d > 110.0 or not game._free(ln[i] + Vector3.UP * 1.0, Vector3(2.4, 1.2, 5.0)): continue
			var dir := (ln[i + 1] - ln[i]).normalized()
			if broken:                                             # al posto del rottame un'auto nuova
				var kind := car.kind; car.queue_free()
				mine[ci] = spawn_car(kind, ln[i], dir, sg[0], sg[1])
			else:
				car.global_transform = Transform3D(Basis.looking_at(-dir, Vector3.UP), ln[i] + Vector3.UP * 0.15)
				car.linear_velocity = Vector3.ZERO; car.angular_velocity = Vector3.ZERO; car.grace = 1.5
				var br := LaneBrain.new(); br.tr = self; br.a = sg[0]; br.b = sg[1]; br.start_segment(); car.brain = br
			break
		break                                                        # una per volta

## auto uscita di strada: la rimette sulla corsia più vicina (entro 14 m), altrimenti false
func relane(car: ArcadeCar) -> bool:
	var p := car.global_position; var f := car.global_transform.basis.z
	var best := 14.0; var bs: Array = []
	for sg in segs:
		var ln := lane(sg[0], sg[1])
		for i in ln.size() - 1:
			var d := Vector2(ln[i].x - p.x, ln[i].z - p.z).length()
			if d >= best: continue
			if (ln[i + 1] - ln[i]).normalized().dot(f) < -0.2: continue          # corsia nel senso giusto
			best = d; bs = sg
	if bs.is_empty(): return false
	var br := LaneBrain.new(); br.tr = self; br.a = bs[0]; br.b = bs[1]; br.start_segment(); car.brain = br
	return true

## dosso entro qualche metro davanti?
func bump_ahead(car: ArcadeCar) -> bool:
	var f := car.global_transform.basis.z; var p := car.global_position
	for b in bumps:
		var d := b - p; d.y = 0.0
		var ahead := d.dot(f)
		if ahead > -1.0 and ahead < 9.0 and (d - f * ahead).length() < 3.0: return true
	return false

func dir_in(a: int, b: int) -> Vector3:
	var p: Array[Vector3] = poly["%d_%d" % [a, b]]; return (p[p.size() - 1] - p[p.size() - 2]).normalized()

func dir_out(b: int, n: int) -> Vector3:
	var p: Array[Vector3] = poly["%d_%d" % [b, n]]; return (p[1] - p[0]).normalized()

func spawn_car(kind: String, pos: Vector3, dir: Vector3, a: int, b: int) -> ArcadeCar:
	var car := ArcadeCar.new(); add_child(car); car.setup(main, game, kind)
	car.global_transform = Transform3D(Basis.looking_at(-dir, Vector3.UP), pos + Vector3.UP * 0.15)
	var br := LaneBrain.new(); br.tr = self; br.a = a; br.b = b; br.start_segment(); car.brain = br
	return car

## quanto prima dell'incrocio finisce la corsia: agli incroci veri 7 m, nelle semplici curve meno
func stop_at(n: int) -> float: return STOP if (nbr[n] as Array).size() > 2 else 4.0

## distanza dal primo ostacolo davanti al muso, guardando verso dove l'auto sta andando (anche in curva):
## auto e persone sì, pali e alberi no. Le auto che arrivano di fronte contano solo se sono proprio sulla nostra traiettoria.
func gap_ahead(car: ArcadeCar, length := 11.0, look := Vector3.ZERO, ignore_cross := false) -> float:
	var st := car.get_world_3d().direct_space_state
	var f := car.global_transform.basis.z
	var d := look if look != Vector3.ZERO else f
	var side := Vector3(-d.z, 0, d.x)
	var best := 99.0
	for off in [-0.75, 0.0, 0.75]:
		var o: Vector3 = car.global_position + Vector3.UP * 0.75 + f * (car.half_length + 0.1) + side * off
		var q := PhysicsRayQueryParameters3D.create(o, o + d * length); q.exclude = [car.get_rid()]
		q.collision_mask = 1 | 4
		var hit := st.intersect_ray(q)
		if hit:
			var c: Object = hit.collider
			if c is StaticBody3D: continue
			if c is ArcadeCar:
				var oc := c as ArcadeCar
				var lat: float = absf((oc.global_position - car.global_position).dot(side))
				if oc.global_transform.basis.z.dot(d) < -0.3 and lat > 1.7: continue       # di fronte ma nell'altra corsia
				if ignore_cross and oc.global_transform.basis.z.dot(f) < 0.5: continue   # fermi da un po' davanti a un'auto di traverso: si passa piano
			best = min(best, o.distance_to(hit.position))
	return best

## guida lungo le corsie: punta un punto qualche metro più avanti sul percorso
class LaneBrain:
	var tr: Node
	var a: int
	var b: int
	var next := -1
	var turning := false
	var pts: Array[Vector3] = []
	var idx := 0
	var wait := 0.0
	var lost := 0.0
	var synced := false
	var why := ""
	var stuck := 0.0
	static func right_of(d: Vector3) -> Vector3: return Vector3(-d.z, 0, d.x)

	func start_segment() -> void:
		pts.clear(); pts.assign(tr.lane(a, b))
		turning = false; idx = 0; next = -1

	func start_turn() -> void:
		var din: Vector3 = tr.dir_in(a, b)
		var dout: Vector3 = tr.dir_out(b, next)
		var p0: Vector3 = pts[pts.size() - 1]
		var p2: Vector3 = (tr.lane(b, next) as Array)[0]
		var p1: Vector3 = tr.nodes[b] + right_of(din) * LANE + (right_of(dout) * LANE if abs(din.dot(dout)) < 0.5 else Vector3.ZERO)
		pts.clear(); for i in 9: var u := i / 8.0; pts.append(p0.lerp(p1, u).lerp(p1.lerp(p2, u), u))
		turning = true; idx = 0

	func drive(car: ArcadeCar, dt: float) -> void:
		var pos := car.global_position
		if not synced:                                                  # prima volta: parte dal punto della corsia più vicino, non dal primo
			synced = true; var bd := 1e9
			for i in pts.size():
				var dd := Vector2(pts[i].x - pos.x, pts[i].z - pos.z).length()
				if dd < bd: bd = dd; idx = i
		while idx < pts.size() - 1 and Vector2(pts[idx].x - pos.x, pts[idx].z - pos.z).length() < 4.0: idx += 1
		var near := Vector2(pts[idx].x - pos.x, pts[idx].z - pos.z).length()
		lost = lost + dt if near > 9.0 else 0.0
		if lost > 2.0:
			if tr.game.tlog: print("TLOST %s pos=%s near=%.1f turning=%s idx=%d/%d" % [car.kind, car.global_position.snapped(Vector3.ONE*0.1), near, turning, idx, pts.size()])
			car.brain = null
			if not tr.relane(car): return
			return                       # spinta fuori strada: resta lì
		var want := 7.0 if turning else 13.5
		var at_end := idx >= pts.size() - 1 and near < 4.5
		if not turning and idx >= pts.size() - 3:
			if next == -1:
				var opts: Array = (tr.nbr[b] as Array).filter(func(n): return n != a)
				next = opts.pick_random() if not opts.is_empty() else a
			var holder = tr.locks.get(b, car)
			if holder != car and (not is_instance_valid(holder) or Time.get_ticks_msec() / 1000.0 - float(tr.lock_time.get(b, 0.0)) > 5.0): tr.locks.erase(b); holder = car
			var free: bool = (tr.nbr[b] as Array).size() <= 2 or holder == car or (wait > 6.0 and tr.gap_ahead(car, 14.0) > 13.0)
			if tr.signals.has(b):                                         # semaforo: col rosso (o giallo vicino) si ferma, il resto lo regola la luce
				var stt: int = tr.signal_state(b, tr.axis_of(tr.dir_in(a, b)))
				free = stt == 0 or (stt == 1 and near < 6.0 and idx >= pts.size() - 2)
			if not free:                                                  # mai fermi sui binari ad aspettare il verde
				for trn in tr.game.trains: if trn.on_crossing(pos): free = true
			if not free: want = 0.0; wait += dt; why = "incrocio/semaforo n%d" % b
			elif at_end:
				if (tr.nbr[b] as Array).size() > 2 and not tr.signals.has(b): tr.locks[b] = car; tr.lock_time[b] = Time.get_ticks_msec() / 1000.0
				wait = 0.0; start_turn(); return
			else: want = 6.0
		elif turning and at_end:
			if tr.locks.get(b) == car: tr.locks.erase(b)
			a = b; b = next; start_segment(); return
		if tr.bump_ahead(car): want = min(want, 4.5)                       # dosso: piano
		var look := Vector3(pts[idx].x - pos.x, 0, pts[idx].z - pos.z)
		look = look.normalized() if look.length() > 1.0 else Vector3.ZERO
		var gap: float = tr.gap_ahead(car, 12.0, look, stuck > 3.0)
		if gap < 12.0: want = min(want, max(0.0, (gap - 3.0) * 1.3)); why = "gap %.1f" % gap
		if stuck > 3.0 and gap > 2.5: want = max(want, 3.0)
		var spd := car.linear_velocity.length()
		stuck = stuck + dt if spd < 0.5 and gap < 12.0 else (0.0 if spd > 2.0 else stuck)
		for trn in tr.game.trains:                                           # ogni linea ferroviaria ha i suoi passaggi a livello
			var cross: float = trn.crossing_ahead(car)                              # passaggio a livello chiuso
			if cross < 16.0: want = min(want, max(0.0, (cross - 2.5) * 1.2)) if cross > 0.0 else 0.0; why = "sbarre"
			var any: float = trn.crossing_ahead(car, true)                          # mai fermi sui binari: se dopo il passaggio c'è coda, si aspetta prima
			if any > 0.5 and any < 14.0 and tr.gap_ahead(car, any + 9.0) < any + 7.0: want = min(want, max(0.0, (any - 2.5) * 1.2)); why = "coda dopo binari"
		var sp := car.linear_velocity.dot(car.global_transform.basis.z)
		car.throttle = clamp((want - sp) * 0.4, -1.0, 1.0)
		if want < 0.5 and sp < 0.5: car.throttle = 0.0
		var loc: Vector3 = car.global_transform.affine_inverse() * pts[idx]
		car.steer = clamp(atan2(loc.x, loc.z) * 2.0, -1.0, 1.0)
		car.handbrake = want < 0.5 and sp < 1.0

## polizia: punta Marc (o la sua auto) prevedendone il movimento, sperona; se resta incastrata fa retromarcia
class PoliceBrain:
	var game: Node
	var stuck := 0.0
	var reverse := 0.0
	func drive(car: ArcadeCar, dt: float) -> void:
		var tgt: Node3D = game.target()
		var tv: Vector3 = tgt.linear_velocity if tgt is RigidBody3D else Vector3.ZERO
		var aim := tgt.global_position + tv * 0.3
		var loc: Vector3 = car.global_transform.affine_inverse() * aim
		var dist := loc.length()
		var sp := car.linear_velocity.dot(car.global_transform.basis.z)
		if reverse > 0.0:
			reverse -= dt; car.throttle = -1.0; car.steer = -sign(loc.x); car.handbrake = false; return
		if abs(sp) < 1.0 and dist > 6.0: stuck += dt
		else: stuck = 0.0
		if stuck > 1.5: stuck = 0.0; reverse = 1.2
		var ang := atan2(loc.x, loc.z)
		car.steer = clamp(ang * 2.2, -1.0, 1.0)
		var want := 30.0 if dist > 25.0 else (15.0 if dist > 8.0 else 7.0)     # inseguono senza speronare a tutta velocità
		if game.player_on_foot() and dist < 7.0: want = 0.0
		if car.has_meta("unloaded") and dist < 28.0: want = 0.0                 # i colleghi sono scesi: l'auto resta lì
		car.throttle = clamp((want - sp) * 0.3, -1.0, 1.0)
		car.handbrake = abs(ang) > 1.2 and sp > 8.0              # curva stretta: freno a mano e derapata

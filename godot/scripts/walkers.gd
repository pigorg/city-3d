extends Node3D
## Passanti: camminano sui marciapiedi intorno agli isolati, con braccia e gambe animate.
## Hanno un corpo solido (Marc ci sbatte contro) e si fermano un attimo se Marc è davanti.
## Con la demo retro (game impostato) reagiscono: schivano le auto, scappano con le mani alzate, vengono investiti e si rialzano.

const OFF := 4.1            # distanza del percorso dall'asse della strada (marciapiede 3,5–6 m)
const LOOKS := ["walker1", "walker2", "walker3", "walker4", "cop", "danny"]
enum { WALK, FLEE, FLY, DOWN, FREE_RUN, COP }

var main: Node
var game: Node = null
var people: Array = []
var panic := 0.0             # secondi di panico generale dopo un reato

class Walker:
	var body: AnimatableBody3D
	var rig: PersonRig
	var path: Array[Vector3] = []
	var s := 0.0
	var total := 0.0
	var speed := 1.3
	var cur := 0.0
	var wait := 0.0
	var state := 0
	var off := Vector3.ZERO      # spostamento dal percorso (schivata, dopo una caduta)
	var vel := Vector3.ZERO      # in volo / in fuga libera
	var pos := Vector3.ZERO
	var t := 0.0
	var dir_sign := 1.0
	var hands_up := 0.0
	var hp := 14.0
	var cop := false
	var cool := 1.5               # poliziotto: attesa prima del primo colpo
	var still_t := 0.0            # quanto Marc è rimasto fermo accanto
	var gun: MeshInstance3D

func setup(m: Node, count: int) -> void:
	main = m
	var rx: Array = main.city.roads.x; var rz: Array = main.city.roads.z; var g: float = main.city.roads.ground
	var loops := []
	if main.city.has("walk_loops"):                                   # isole: anelli intorno agli isolati dati dalla mappa
		for lp in main.city.walk_loops:
			var pts: Array[Vector3] = []
			for q in lp: pts.append(Vector3(q[0], main.ground_y(q[0], q[1]), q[1]))
			loops.append(pts)
	else:
		for i in rx.size() - 1: for j in rz.size() - 1:
			loops.append([Vector3(rx[i] + OFF, g, rz[j] + OFF), Vector3(rx[i + 1] - OFF, g, rz[j] + OFF), Vector3(rx[i + 1] - OFF, g, rz[j + 1] - OFF), Vector3(rx[i] + OFF, g, rz[j + 1] - OFF)])
	for k in count:
		var pts: Array[Vector3] = []
		pts.assign(loops[k % loops.size()])
		if k % 2 == 1: pts.reverse()
		var look: String = LOOKS[k % 4] if k < 16 else LOOKS[k % LOOKS.size()]
		var w := _make(look)
		w.path = pts
		for i in pts.size(): w.total += pts[i].distance_to(pts[(i + 1) % pts.size()])
		w.s = randf() * w.total
		w.speed = randf_range(1.0, 1.6)

func _make(look: String) -> Walker:
	var w := Walker.new()
	var body := AnimatableBody3D.new(); body.sync_to_physics = false
	var cs := CollisionShape3D.new(); var cap := CapsuleShape3D.new(); cap.radius = 0.28; cap.height = 1.75
	cs.shape = cap; cs.position.y = 0.875; body.add_child(cs)
	if game: body.collision_layer = 4                  # demo retro: le auto li attraversano (l'urto lo gestiamo noi)
	w.rig = PersonRig.new(); body.add_child(w.rig); w.rig.build(main, look)
	body.add_to_group("walker")
	add_child(body); w.body = body
	people.append(w)
	return w

## poliziotto che scende dall'auto: corre verso Marc, gli intima di fermarsi, se scappa spara
func spawn_cop(p: Vector3, car: Node3D) -> void:
	var w := _make("cop")
	w.cop = true; w.state = COP; w.pos = Vector3(p.x, main.ground_y(p.x, p.z), p.z); w.body.global_position = w.pos; w.hp = 20.0
	w.body.add_to_group("cop"); w.body.remove_from_group("walker")
	w.gun = MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.09, 0.11, 0.32); w.gun.mesh = bm
	var m := StandardMaterial3D.new(); m.albedo_color = Color("#1b1c20"); w.gun.material_override = m; w.rig.add_child(w.gun); w.gun.position = Vector3(-0.3, 1.18, 0.38)
	w.cool = randf_range(1.6, 2.4)

func clear_cops() -> void:
	for w in people.duplicate():
		if w.cop: w.body.queue_free(); people.erase(w)

func _cop(w: Walker, dt: float) -> void:
	if game.wanted == 0:                                         # niente più stelle: tornano via
		w.state = FREE_RUN; w.t = 5.0; var away: Vector3 = w.pos - game.target().global_position; away.y = 0
		w.vel = away.normalized() * 3.0 if away.length() > 0.1 else Vector3.RIGHT * 3.0; w.hands_up = 0.0; return
	var tgt: Node3D = game.target()
	var tp: Vector3 = tgt.global_position
	var to := tp - w.pos; to.y = 0.0
	var d := to.length()
	var tv: Vector3 = tgt.linear_velocity if tgt is RigidBody3D else (tgt.velocity if tgt is CharacterBody3D else Vector3.ZERO)
	var moving := tv.length() > 1.2 or main.player.car != null
	w.rig.rotation.y = lerp_angle(w.rig.rotation.y, atan2(to.x, to.z), min(1.0, 10.0 * dt))
	var sp := 0.0
	if d > (9.0 if moving else 2.2):                              # corre verso di lui
		var step: Vector3 = to / max(d, 0.01) * 4.6 * dt
		var q := PhysicsRayQueryParameters3D.create(w.pos + Vector3.UP * 0.9, w.pos + Vector3.UP * 0.9 + step.normalized() * 0.8); q.collision_mask = 1
		if get_world_3d().direct_space_state.intersect_ray(q): step = step.rotated(Vector3.UP, 1.2)   # ostacolo: aggira
		w.pos += step; w.pos.y = main.ground_y(w.pos.x, w.pos.z); sp = 4.6
	w.body.global_position = w.pos
	w.rig.animate(dt, sp)
	if sp == 0.0: w.rig.arms[0].rotation.x = PI / 2.0                          # fermo: pistola puntata
	# fermo accanto al poliziotto: arresto. Se scappa (o resta in auto): spara
	if not moving and d < 2.6 and main.player.car == null:
		w.still_t += dt
		if w.still_t > 1.0: w.still_t = 0.0; game._arrest(); return
	else: w.still_t = 0.0
	w.cool -= dt
	if moving and d < 16.0 and w.cool <= 0.0 and game.wanted >= 2:                 # a una stella intimano l'alt, sparano solo dalle due stelle
		w.cool = randf_range(1.8, 3.0)
		var from: Vector3 = w.pos + Vector3.UP * 1.2 + to / max(d, 0.01) * 0.5
		game.cop_fire(from, tp + Vector3.UP * 0.9 + tv * 0.15, w.body)

## colpito da un'arma: perde punti vita; a zero cade a terra e resta giù più a lungo
func shoot(body: Object, dmg: float, dir: Vector3) -> void:
	for w in people:
		if w.body == body:
			w.hp -= dmg; panic = 8.0
			if w.hp <= 0.0 and w.state != FLY and w.state != DOWN: _launch(w, dir * 2.5 + Vector3.UP * 2.5); w.hp = 14.0
			return

## il conducente scende da un'auto rubata e scappa
func spawn_fleeing(p: Vector3, look: String) -> void:
	var w := _make(look)
	w.state = FREE_RUN; w.pos = Vector3(p.x, main.ground_y(p.x, p.z), p.z); w.t = 6.0; w.hands_up = 1.0
	var away: Vector3 = w.pos - main.player.global_position; away.y = 0
	w.vel = away.normalized() * 4.5 if away.length() > 0.1 else Vector3.RIGHT * 4.5

## esplosione: chi è vicino vola via
func blast(p: Vector3, r: float) -> void:
	for w in people:
		var bp: Vector3 = w.body.global_position
		var d := bp - p; d.y = 0
		if d.length() < r and w.state != FLY and w.state != DOWN:
			_launch(w, d.normalized() * (r - d.length()) * 1.6 + Vector3.UP * 5.0)
	panic = 8.0

func _launch(w: Walker, v: Vector3) -> void:
	w.pos = w.body.global_position; w.vel = v; w.state = FLY; w.t = 0.0

func _path_at(w: Walker, s: float) -> Array:
	if w.path.is_empty(): return [w.pos, Vector3.FORWARD]
	s = fposmod(s, w.total)
	var n := w.path.size()
	for i in n:
		var a: Vector3 = w.path[i]; var b: Vector3 = w.path[(i + 1) % n]; var l := a.distance_to(b)
		if s <= l: return [a.lerp(b, s / l), (b - a).normalized()]
		s -= l
	return [w.path[0], Vector3.FORWARD]

func _physics_process(dt: float) -> void:
	var pp: Vector3 = main.player.global_position if main.player else Vector3(1e6, 0, 0)
	panic = max(0.0, panic - dt)
	var cars: Array = []
	if game:                                                     # solo le auto in movimento possono investire o spaventare
		for c in get_tree().get_nodes_in_group("vehicle"): if (c as RigidBody3D).linear_velocity.length_squared() > 9.0: cars.append(c)
	var g: float = main.city.roads.ground
	var cp: Vector3 = game.target().global_position if game else pp
	var tick := Engine.get_physics_frames()
	for w in people:
		if w.state == WALK and Vector2(w.pos.x - cp.x, w.pos.z - cp.z).length_squared() > 75.0 * 75.0:
			w.s += w.speed * dt                                      # lontano dalla vista: cammina "a risparmio" (niente animazione né controlli)
			if (tick + int(w.speed * 997.0)) % 15 == 0: w.pos = (_path_at(w, w.s)[0] as Vector3) + w.off; w.body.global_position = w.pos
			continue
		match w.state:
			FLY:
				w.vel.y -= 18.0 * dt; w.pos += w.vel * dt; w.t += dt
				w.rig.rotation.x += dt * 9.0
				var gy: float = main.ground_y(w.pos.x, w.pos.z)
				if w.pos.y <= gy and w.vel.y < 0.0:
					w.pos.y = gy; w.state = DOWN; w.t = 0.0; w.rig.rotation.x = -PI / 2.0; w.rig.position.y = 0.15
				w.body.global_position = w.pos
				w.rig.animate(dt, 0.0, false)
				continue
			COP:
				_cop(w, dt); _check_hit(w, cars)
				continue
			DOWN:
				w.t += dt
				if w.t > 8.0:                                        # si rialza e torna verso il marciapiede
					w.rig.rotation.x = 0.0; w.rig.position.y = 0.0
					if w.cop: w.state = COP; w.cool = 1.5
					elif w.path.is_empty(): w.state = FREE_RUN; w.t = 4.0
					else: w.state = WALK; w.off = w.pos - (_path_at(w, w.s)[0] as Vector3); w.off.y = 0
				continue
			FREE_RUN:
				w.t -= dt; w.pos += w.vel * dt; w.pos.y = main.ground_y(w.pos.x, w.pos.z); w.body.global_position = w.pos
				w.rig.rotation.y = atan2(w.vel.x, w.vel.z)
				w.rig.animate(dt, w.vel.length()); _hands(w, dt, 1.0)
				if w.t <= 0.0: w.body.queue_free(); people.erase(w); break
				_check_hit(w, cars)
				continue
		# --- sul percorso (WALK / FLEE)
		var cur := _path_at(w, w.s)
		var dir: Vector3 = cur[1]
		var here: Vector3 = cur[0] + w.off
		var to_p := pp - here; to_p.y = 0
		var want: float = w.speed * w.dir_sign
		var scared := 0.0
		if game:
			if panic > 0.0 and to_p.length() < 28.0: scared = 1.0
			var dodge := _danger(here, cars)
			if dodge != Vector3.ZERO: w.off += dodge * dt * 7.0; scared = 1.0
		if scared > 0.0:
			if w.state != FLEE: w.dir_sign = -1.0 if to_p.dot(dir) > 0.0 else 1.0
			w.state = FLEE; w.t = 3.0
		elif w.state == FLEE:
			w.t -= dt
			if w.t <= 0.0: w.state = WALK; w.dir_sign = 1.0
		if w.state == FLEE: want = 5.2 * w.dir_sign
		else:
			var blocked := to_p.length() < 1.3 and to_p.dot(dir) > 0.0
			if blocked: want = 0.0
		w.cur = move_toward(w.cur, want, dt * (8.0 if w.state == FLEE else 3.0))
		w.s += w.cur * dt
		if w.state == WALK: w.off = w.off.move_toward(Vector3.ZERO, dt * 1.2)
		w.off = w.off.limit_length(6.0)
		var nxt := _path_at(w, w.s)
		w.pos = nxt[0] + w.off
		w.body.global_position = w.pos
		# girata morbida agli angoli: guarda un po' più avanti sul percorso
		var ahead: Array = _path_at(w, w.s + 0.8 * sign(w.cur if w.cur != 0.0 else 1.0))
		var look: Vector3 = (ahead[0] - nxt[0])
		if look.length() > 0.05: w.rig.rotation.y = lerp_angle(w.rig.rotation.y, atan2(look.x, look.z), min(1.0, 8.0 * dt))
		w.rig.animate(dt, abs(w.cur))
		_hands(w, dt, 1.0 if w.state == FLEE else 0.0)
		if game: _check_hit(w, cars)

## mani alzate mentre scappa
func _hands(w: Walker, dt: float, target: float) -> void:
	w.hands_up = move_toward(w.hands_up, target, dt * 4.0)
	if w.hands_up <= 0.01: return
	var wave := sin(Time.get_ticks_msec() / 90.0) * 0.25
	for i in 2:
		w.rig.arms[i].rotation.x = lerp(w.rig.arms[i].rotation.x, PI * 0.92 + wave * (1 if i == 0 else -1), w.hands_up)
		w.rig.arms[i].rotation.z = lerp(w.rig.arms[i].rotation.z, 0.35 * (-1 if i == 0 else 1), w.hands_up)

## auto che arriva addosso: verso dove saltare (zero = nessun pericolo)
func _danger(p: Vector3, cars: Array) -> Vector3:
	for c in cars:
		var car := c as RigidBody3D
		var v := car.linear_velocity; v.y = 0
		if v.length() < 4.0: continue
		var d := p - car.global_position; d.y = 0
		if d.length() > 16.0: continue
		var vn := v.normalized()
		var ahead := d.dot(vn); var side := d - vn * ahead
		if ahead > 0.0 and ahead / v.length() < 1.3 and side.length() < 2.2:
			return side.normalized() if side.length() > 0.05 else Vector3(-vn.z, 0, vn.x)
	return Vector3.ZERO

## investito: vola via e cade
func _check_hit(w: Walker, cars: Array) -> void:
	for c in cars:
		var car := c as ArcadeCar
		if car == null: continue
		var v := car.linear_velocity
		if v.length() < 3.5: continue
		var loc: Vector3 = car.global_transform.affine_inverse() * (w.pos + Vector3.UP * 0.6)
		if abs(loc.x) < car.half_width + 0.3 and abs(loc.z) < car.half_length + 0.3 and loc.y < 1.8:
			_launch(w, v * 0.75 + Vector3.UP * (3.0 + v.length() * 0.25))
			car.linear_velocity *= 0.93
			game.puff(w.pos + Vector3.UP * 0.8, Color(0.95, 0.95, 0.95), 0.4)
			game.on_pedestrian_hit(car)
			panic = 6.0
			return

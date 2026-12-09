extends Node3D
## Idrovolanti della demo retro: due per isola, ormeggiato accanto a un pontile ("IDROVOLANTE").
## Al pontile, a piedi, E per salire. W/S gas e freno, A/D virata, Spazio sale, Shift scende.
## Decolla sopra i 72 km/h, ammara solo sull'acqua (scendendo piano), E per scendere fermo vicino a un pontile.
## Se tocca terra o un palazzo in volo si schianta.

const WATER := -0.62               # quota del fondo dei galleggianti quando galleggia
const TAKEOFF := 20.0
const STALL := 16.0
const MAX_SPEED := 44.0
const MAX_ALT := 45.0

var main: Node
var game: Node
var planes: Array[Dictionary] = []
var riding: Dictionary = {}
var _hint := false
var _docks: Array[Vector3] = []

func setup(m: Node, g: Node) -> void:
	main = m; game = g
	var keys: Array[String] = []
	for L in "ABCDEFGHIJ": keys.append(L); keys.append(L + "2")    # due idrovolanti per isola (le mappe dell'editor possono avere più isole)
	for k in keys:
		if main.city.markers.has("seaplane_dock_" + k): var d: Dictionary = main.city.markers["seaplane_dock_" + k]; _docks.append(Vector3(d.x, 0.5, d.z))
		if not main.city.markers.has("seaplane_" + k): continue
		var mk: Dictionary = main.city.markers["seaplane_" + k]
		var path := "res://assets/models/seaplane_%s.glb" % ({"A2": "B", "B2": "C", "C2": "A"}.get(k, k))     # il secondo ha i colori di un'altra isola
		if not ResourceLoader.exists(path): continue
		var holder := Node3D.new(); add_child(holder)
		var inner := Node3D.new(); inner.rotation.y = -PI / 2.0; holder.add_child(inner)       # nel modello il muso è verso +x
		var model: Node3D = main.load_lod(path, 30.0); inner.add_child(model)
		var a: AABB = main._aabb(model)
		for mi in model.find_children("*", "MeshInstance3D", true, false):       # il modello arriva senza normali: le calcoliamo (facce piatte)
			var m3 := mi as MeshInstance3D; var mats := []
			for si in m3.mesh.get_surface_count(): mats.append(m3.get_surface_override_material(si))
			var am := ArrayMesh.new()
			for si in m3.mesh.get_surface_count():
				var st := SurfaceTool.new(); st.create_from(m3.mesh, si); st.deindex(); st.generate_normals(); st.commit(am)
			m3.mesh = am
			for si in mats.size(): m3.set_surface_override_material(si, mats[si])
		model.position = Vector3(-a.get_center().x, -a.position.y, -a.get_center().z)
		var body := AnimatableBody3D.new(); body.sync_to_physics = false; holder.add_child(body)
		var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = Vector3(a.size.z * 0.35, a.size.y * 0.7, a.size.x * 0.9); cs.shape = sh; cs.position.y = a.size.y * 0.45; body.add_child(cs)
		var prop := MeshInstance3D.new(); var pm := BoxMesh.new(); pm.size = Vector3(0.1, 2.6, 0.1); prop.mesh = pm
		var mat := StandardMaterial3D.new(); mat.albedo_color = Color("#2a2b33"); prop.material_override = mat
		prop.position = Vector3(0, a.size.y * 0.5, a.size.x * 0.5 + 0.12); holder.add_child(prop)
		var p := {"node": holder, "prop": prop, "yaw": float(mk.rot), "speed": 0.0, "alt": 0.0, "vy": 0.0, "air": false,
			"home": Vector3(mk.x, 0, mk.z), "home_yaw": float(mk.rot), "len": a.size.x, "wake": 0.0, "dead": 0.0, "roll": 0.0}
		planes.append(p)
		_place(p)

func _place(p: Dictionary) -> void:
	var n: Node3D = p.node
	var pos := Vector3(n.global_position.x, WATER + p.alt, n.global_position.z) if n.is_inside_tree() and p.has("placed") else Vector3(p.home.x, WATER, p.home.z)
	p.placed = true
	n.global_transform = Transform3D(Basis.from_euler(Vector3(-p.vy * 0.04, p.yaw, p.roll)), pos)

func _near(p: Dictionary) -> bool:
	var pp: Vector3 = main.player.global_position; var q: Vector3 = (p.node as Node3D).global_position
	return Vector2(pp.x - q.x, pp.z - q.z).length() < p.len * 0.5 + 4.0

func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed("interact"): return
	if not riding.is_empty():
		get_viewport().set_input_as_handled()
		if riding.air or riding.speed > 3.0: game.show_msg("Prima ammara e fermati"); return
		var best := Vector3.ZERO; var bd := 1e9
		for d in _docks:
			var dd := d.distance_to(Vector3((riding.node as Node3D).global_position.x, 0.5, (riding.node as Node3D).global_position.z))
			if dd < bd: bd = dd; best = d
		if bd > 30.0: game.show_msg("Avvicinati a un pontile per scendere"); return
		_get_off(best + Vector3.UP * 0.4)
		return
	if main.player.car != null: return
	for p in planes:
		if p.dead <= 0.0 and not p.air and _near(p):
			get_viewport().set_input_as_handled()
			riding = p
			var pl: CharacterBody3D = main.player
			pl.process_mode = Node.PROCESS_MODE_DISABLED; pl.rig.visible = false; pl.col.disabled = true; pl.velocity = Vector3.ZERO
			game.vehicle_override = p.node
			game.show_msg("Idrovolante: W gas · Spazio sali · Shift scendi")
			return

func _get_off(at: Vector3) -> void:
	var pl: CharacterBody3D = main.player
	pl.global_position = at
	pl.process_mode = Node.PROCESS_MODE_INHERIT; pl.rig.visible = true; pl.col.disabled = false; pl.velocity = Vector3.ZERO
	riding = {}; game.vehicle_override = null; game.zoom = 1.0

## usato quando Marc finisce all'ospedale
func force_exit() -> void:
	if riding.is_empty(): return
	var p := riding
	_get_off(main.player.global_position)
	p.speed = 0.0

func _physics_process(dt: float) -> void:
	for p in planes:
		if p.dead > 0.0:                                          # dopo lo schianto torna al suo pontile
			p.dead -= dt
			if p.dead <= 0.0: p.alt = 0.0; p.vy = 0.0; p.speed = 0.0; p.air = false; p.yaw = p.home_yaw; p.roll = 0.0; (p.node as Node3D).visible = true; p.erase("placed")
			_place(p); continue
		var mine: bool = not riding.is_empty() and riding.node == p.node
		if mine: _fly(p, dt)
		else: p.speed = move_toward(p.speed, 0.0, dt * 4.0)
		(p.prop as Node3D).rotation.z += dt * (6.0 + p.speed * 1.5) if mine else 0.0
		_place(p)
		var n: Node3D = p.node
		n.set_meta("vel", Vector3(sin(p.yaw), 0, cos(p.yaw)) * p.speed + Vector3.UP * p.vy)
		if not p.air and p.speed > 6.0:                           # scia bianca sull'acqua
			p.wake -= dt
			if p.wake <= 0.0: p.wake = 0.08; game.puff(n.global_position - Vector3(sin(p.yaw), 0, cos(p.yaw)) * p.len * 0.45 + Vector3.UP * 0.1, Color("#eaf8ff"), 0.5, 0.2, 0.7)
	if not riding.is_empty():
		main.player.global_position = (riding.node as Node3D).global_position + Vector3.UP * 0.5
		game.zoom = lerp(game.zoom, 1.0 + clamp(riding.alt / 40.0, 0.0, 1.0) * 0.7, min(1.0, dt * 1.5))
	elif main.player.car == null:
		var near := false
		for p in planes: if p.dead <= 0.0 and _near(p): near = true
		if near and not _hint: _hint = true; game.show_msg("E: sali sull'idrovolante")
		if not near: _hint = false

func _fly(p: Dictionary, dt: float) -> void:
	var thr := Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
	var steer := Input.get_action_strength("move_left") - Input.get_action_strength("move_right")
	var climb := Input.is_action_pressed("jump"); var dive := Input.is_action_pressed("run")
	# velocità
	if thr > 0.0: p.speed = min(MAX_SPEED, p.speed + 11.0 * thr * dt)
	elif thr < 0.0: p.speed = max(-3.0 if not p.air else 0.0, p.speed - 14.0 * dt)
	elif p.air: p.speed = move_toward(p.speed, 26.0, 3.0 * dt)
	else: p.speed = move_toward(p.speed, 0.0, 3.0 * dt)
	# virata
	var turn: float = (0.9 if p.air else 1.1 * clamp(abs(p.speed) / 6.0, 0.15, 1.0))
	p.yaw += steer * turn * dt * (1.0 if p.speed >= 0.0 else -1.0)
	p.roll = lerp(float(p.roll), -steer * 0.45 if p.air else 0.0, min(1.0, 4.0 * dt))
	# quota
	if not p.air:
		if climb and p.speed >= TAKEOFF: p.air = true; p.vy = 3.5; game.show_msg("Decollo!")
	else:
		var want := 0.0
		if climb: want = 6.0
		elif dive: want = -6.0
		if p.speed < STALL: want = -5.0                            # troppo piano: perde quota
		p.vy = move_toward(p.vy, want, 10.0 * dt)
		if p.alt >= MAX_ALT and p.vy > 0.0: p.vy = 0.0
	var fwd := Vector3(sin(p.yaw), 0, cos(p.yaw))
	var n: Node3D = p.node
	var pos: Vector3 = n.global_position + fwd * p.speed * dt
	var st := get_world_3d().direct_space_state
	# davanti: palazzi, pontili, rive
	var q := PhysicsRayQueryParameters3D.create(n.global_position + Vector3.UP * 1.2, n.global_position + Vector3.UP * 1.2 + fwd * (p.len * 0.5 + abs(p.speed) * dt + 0.5))
	q.collision_mask = 1; q.exclude = [(n.get_child(1) as CollisionObject3D).get_rid()]
	var hit := st.intersect_ray(q)
	if hit and not (hit.collider is ArcadeCar):
		if p.air or abs(p.speed) > 9.0: _crash(p); return
		p.speed = 0.0; pos = n.global_position
	p.alt += p.vy * dt
	if p.air:
		var down := PhysicsRayQueryParameters3D.create(Vector3(pos.x, WATER + p.alt + 0.5, pos.z), Vector3(pos.x, -2.0, pos.z)); down.collision_mask = 1
		down.exclude = q.exclude
		var g := st.intersect_ray(down)
		var floor_y: float = g.position.y if g else WATER
		if WATER + p.alt <= floor_y + 0.05:
			if g or p.vy < -7.0: _crash(p); return                   # terra o tuffo troppo ripido
			p.alt = 0.0; p.vy = 0.0; p.air = false; game.show_msg("Ammarato")
	n.global_position = Vector3(pos.x, n.global_position.y, pos.z)

func _crash(p: Dictionary) -> void:
	var n: Node3D = p.node
	var at := n.global_position + Vector3.UP
	for k in 22: game.puff(at + Vector3(randf_range(-2, 2), randf_range(0, 1.5), randf_range(-2, 2)), [Color("#ffe14a"), Color("#ff8a1e"), Color("#e2401a"), Color("#2a2a2e")][k % 4], randf_range(0.6, 1.2), randf_range(2.0, 4.0), randf_range(0.6, 1.4))
	game.debris(at, Color("#f4f4f0"), 10)
	if not riding.is_empty() and riding.node == n:
		_get_off(Vector3(at.x, max(at.y - 1.0, 0.8), at.z))
		game.show_msg("Schianto!"); game.hurt(55.0)
	n.visible = false; p.dead = 6.0; p.speed = 0.0; p.air = false; p.alt = 0.0; p.vy = 0.0

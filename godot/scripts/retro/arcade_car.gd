class_name ArcadeCar
extends RigidBody3D
## Auto "arcade" della demo retro: sospensioni a raggi, gomme con aderenza laterale limitata (derapate e sgommate),
## danni a tappe (fumo, fuoco, rottame), pezzi che volano negli urti. La guida il giocatore o un "cervello" (traffico, polizia).

var main: Node
var game: Node
var kind := "sedan_red"
var half_width := 0.9
var half_length := 2.1
var driven := false
var brain: Object = null           # oggetto con drive(car, dt): imposta throttle / steer / handbrake
var throttle := 0.0
var steer := 0.0
var handbrake := false
var mounts: Array[Vector3] = []
var wheel_nodes: Array[Node3D] = []
var R := 0.34
var spin := 0.0
var steer_angle := 0.0
var damage := 0.0
var dead := false
var burning := 0.0                  # >0: in fiamme, esplode quando arriva a 4 s
var parts_lost := 0
var engine := 9500.0
var top_speed := 30.0
var slip := 0.0                     # quanto sta scivolando il retro (per sgommate e fumo delle gomme)
var last_hit: Node = null
var last_hit_t := 0.0
var _prev_v := Vector3.ZERO
var _smoke: CPUParticles3D
var _fire: CPUParticles3D
var _flip_t := 0.0
var _ray: PhysicsRayQueryParameters3D
var _was_ground := 4
var body_color := Color.WHITE
var grace := 1.5                    # appena creata o spostata: niente danni (si assesta sulle ruote)
const REST := 0.22

func setup(m: Node, g: Node, k: String) -> void:
	main = m; game = g; kind = k
	var meta: Dictionary = main.city.cars[kind]
	half_width = meta.W / 2.0; half_length = meta.L / 2.0; R = meta.R
	mass = 1650.0 if kind in ["suv_black", "jeep_red", "pickup_cream"] else (2100.0 if kind in ["van_white", "police_van"] else 1250.0)
	# velocità massima per tipo di mezzo (m/s): sportiva la più veloce, furgoni i più lenti
	match kind:
		"sport_red": engine = 17000.0; top_speed = 54.0
		"police": engine = 16000.0; top_speed = 48.0
		"police_van": engine = 19000.0; top_speed = 40.0
		"suv_black": engine = 14000.0; top_speed = 36.0
		"jeep_red": engine = 14500.0; top_speed = 38.0
		"pickup_cream": engine = 14000.0; top_speed = 37.0
		"van_white": engine = 16000.0; top_speed = 33.0
		"taxi": engine = 12000.0; top_speed = 38.0
		_: engine = 12000.0; top_speed = 37.0
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0, 0.28, 0)
	angular_damp = 1.2
	var pm := PhysicsMaterial.new(); pm.friction = 0.35; pm.bounce = 0.12; physics_material_override = pm
	contact_monitor = true; max_contacts_reported = 4
	body_entered.connect(_on_body_entered)
	add_child(CarKit.body_visual(main, kind))
	CarKit.add_shapes(self, main, kind, 0.32)
	for p in CarKit.wheel_spots(main, kind):
		mounts.append(Vector3(p.x, R + REST, p.z))
		var w := CarKit.wheel_visual(main, meta.wheel); w.position = p; add_child(w); wheel_nodes.append(w)
	add_to_group("drivable"); add_to_group("vehicle")

func _on_body_entered(b: Node) -> void:
	last_hit = b; last_hit_t = Time.get_ticks_msec() / 1000.0
	var v := _prev_v if _prev_v != Vector3.ZERO else linear_velocity
	if b is RigidBody3D and b.is_in_group("prop"):            # bidoni, coni, cassette: volano via
		var rb := b as RigidBody3D
		var push := v * 1.05 + Vector3.UP * (2.2 + v.length() * 0.18)
		rb.apply_central_impulse(push * rb.mass); rb.apply_torque_impulse(Vector3(randf() - 0.5, randf() - 0.5, randf() - 0.5) * rb.mass * 3.0)
	elif b.is_in_group("building") and game and v.length() > 6.0:
		game.hit_house(b, self, v.length())

func set_driver(on: bool) -> void:
	driven = on; sleeping = false
	if on and game: game.on_car_taken(self)
	if on: brain = null
	if not on: throttle = 0.0; steer = 0.0; handbrake = true

func speed() -> float: return linear_velocity.length()

## portiera che si apre verso chi sale/scende e si richiude
var _door: Node3D
func swing_door(toward: Vector3) -> void:
	var loc := to_local(toward)
	var side := 1.0 if loc.x >= 0.0 else -1.0
	if _door: _door.queue_free()
	_door = Node3D.new(); add_child(_door)
	_door.position = Vector3(side * (half_width + 0.02), 0.0, half_length * 0.22)              # cerniera davanti
	var col: Color = game.car_color(kind) if game else Color.WHITE
	for part in [[Vector3(0, 0.62, -0.55), Vector3(0.07, 0.5, 1.05), col], [Vector3(0, 1.02, -0.55), Vector3(0.05, 0.3, 0.9), Color("#1c2236")]]:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = part[1]; mi.mesh = bm; mi.position = part[0]
		var m := StandardMaterial3D.new(); m.albedo_color = part[2]; mi.material_override = m; _door.add_child(mi)
	var d := _door
	var tw := create_tween()
	tw.tween_property(d, "rotation:y", side * -1.15, 0.16).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_interval(0.35)
	tw.tween_property(d, "rotation:y", 0.0, 0.18).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	tw.tween_callback(func() -> void: if is_instance_valid(d): d.queue_free())

func _physics_process(dt: float) -> void:
	if driven and not dead:
		throttle = Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
		steer = Input.get_action_strength("move_left") - Input.get_action_strength("move_right")
		handbrake = Input.is_action_pressed("jump")
	elif brain and not dead: brain.drive(self, dt)
	elif not driven: throttle = 0.0; steer = 0.0; handbrake = true
	if dead: throttle = 0.0; steer = 0.0; handbrake = true
	grace -= dt
	if sleeping and throttle == 0.0: _prev_v = Vector3.ZERO; return
	var st := get_world_3d().direct_space_state
	if _ray == null: _ray = PhysicsRayQueryParameters3D.new(); _ray.exclude = [get_rid()]; _ray.collision_mask = 1
	var b := global_transform.basis
	var up := b.y; var fwd := b.z
	var sf := linear_velocity.dot(fwd)
	var max_steer: float = lerp(0.62, 0.2, clamp(abs(sf) / top_speed, 0.0, 1.0))
	steer_angle = move_toward(steer_angle, steer * max_steer, dt * 4.0)
	slip = 0.0
	var on_ground := 0
	for i in 4:
		var mp: Vector3 = global_transform * mounts[i]
		_ray.from = mp; _ray.to = mp - up * (REST + R + 0.15)
		var hit := st.intersect_ray(_ray)
		var dist := REST
		if hit:
			dist = mp.distance_to(hit.position) - R
			if dist < REST:
				on_ground += 1
				var r: Vector3 = mp - global_position
				var pv := linear_velocity + angular_velocity.cross(r)
				var k := mass * 9.8 / 4.0 / 0.08
				var c := 2.0 * sqrt(k * mass / 4.0) * 0.5
				var fs: float = max(0.0, k * (REST - dist) - c * pv.dot(up))
				apply_force(up * fs, r)
				var wf := fwd.rotated(up, steer_angle) if i < 2 else fwd
				var side := up.cross(wf).normalized()
				var lat := pv.dot(side); var lon := pv.dot(wf)
				var rear := i >= 2
				var mu: float = 1.35 if not rear else (0.55 if handbrake else 1.15)
				var maxf := fs * mu
				var f_lat := -lat * mass / 4.0 * (9.0 if not rear else (2.0 if handbrake else 7.0))
				var f_lon := -lon * 18.0
				if rear and throttle > 0.0: f_lon += throttle * engine / 2.0 * clamp(1.0 - lon / top_speed, 0.0, 1.0)
				if rear and throttle < 0.0 and lon < 1.5: f_lon += throttle * engine / 2.0 * 0.6 * clamp(1.0 + lon / 9.0, 0.0, 1.0)
				if throttle < 0.0 and lon > 1.5: f_lon -= min(lon * mass / 4.0 * 5.0, 2600.0)                      # freno
				if throttle > 0.0 and lon < -1.5: f_lon += min(-lon * mass / 4.0 * 5.0, 2600.0)
				if rear and handbrake: f_lon = -sign(lon) * min(abs(lon) * mass / 4.0 * 2.0, maxf * 0.5)
				var tot := Vector2(f_lat, f_lon)
				if tot.length() > maxf: tot = tot.normalized() * maxf
				if rear: slip = max(slip, abs(lat))
				apply_force(side * tot.x + wf * tot.y, hit.position - global_position)
		var wn := wheel_nodes[i]
		wn.position = Vector3(mounts[i].x, mounts[i].y - min(dist, REST), mounts[i].z)
		wn.rotation = Vector3(spin, steer_angle if i < 2 else 0.0, 0.0)
	# saltello arcade: se tutte le ruote si staccano mentre l'auto sta salendo (cresta di una duna, dosso, rampa), una spinta in più
	if on_ground == 0 and _was_ground >= 2 and linear_velocity.y > 1.2 and abs(sf) > 6.0:
		apply_central_impulse(Vector3.UP * mass * min(linear_velocity.y * 0.35, 1.8))
	_was_ground = on_ground
	spin += sf * dt / R
	if on_ground >= 2 and slip > 3.0 and game: game.skid(self)
	# urti: brusca variazione di velocità = danno
	var jolt := (linear_velocity - _prev_v).length()
	if _prev_v != Vector3.ZERO and jolt > 3.2 and game: game.on_crash(self, jolt)
	_prev_v = linear_velocity
	# capottata: dopo qualche secondo si rimette in piedi (solo se qualcuno la guida)
	if up.y < 0.3 and (driven or brain) and not dead:
		_flip_t += dt
		if _flip_t > 2.5: _flip_t = 0.0; global_transform = Transform3D(Basis(Vector3.UP, atan2(fwd.x, fwd.z)), global_position + Vector3.UP * 1.2); linear_velocity = Vector3.ZERO; angular_velocity = Vector3.ZERO
	else: _flip_t = 0.0

## punti vita: 100 di danno = in fiamme, poi esplode. Con tanto danno fuma, va più piano e perde pezzi.
func add_damage(d: float) -> void:
	if dead or d <= 0.0: return
	damage += d
	if damage > 40.0 and _smoke == null:
		_smoke = game.make_smoke(self, false); engine *= 0.6; top_speed *= 0.7
	for th in [30.0, 55.0, 80.0]:
		if damage >= th and parts_lost < [30.0, 55.0, 80.0].find(th) + 1:
			parts_lost += 1; game.detach_part(self, parts_lost)
	if damage >= 100.0: ignite()

func ignite() -> void:
	if dead or burning > 0.0: return
	burning = 0.01
	if _fire == null: _fire = game.make_smoke(self, true)

func _process(dt: float) -> void:
	if burning > 0.0 and not dead:
		burning += dt
		if burning > 4.0: _die()

func _die() -> void:
	dead = true; brain = null
	game.explode(global_position + Vector3.UP * 0.8, self)
	for mi in find_children("*", "MeshInstance3D", true, false):
		if mi.get_parent() is CPUParticles3D or mi is CPUParticles3D: continue
		(mi as MeshInstance3D).material_override = game.burnt_mat

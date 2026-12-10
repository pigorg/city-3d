extends CharacterBody3D
## Marc a piedi: camminata/corsa relativa alla telecamera, salita automatica di gradini e marciapiedi, salto,
## braccia e gambe animate (PersonRig), telecamera in terza persona; E per salire/scendere dalle auto.

const STEP := 0.38                      # gradino massimo superato senza saltare (marciapiede = 0,25 m)
var walk_speed := 4.0
var run_speed := 7.6
var gravity := 20.0
var main: Node
var rig: PersonRig
var col: CollisionShape3D
var cam_pivot: Node3D
var cam_arm: SpringArm3D
var camera: Camera3D
var yaw := 0.0
var pitch := -0.3
var _override := false
var _step_off := 0.0                    # scarto visivo dopo un gradino, recuperato dolcemente
var _cam_y := 0.0
var car: Node = null                    # auto guidata in questo momento
var _mouse_t := 10.0                    # secondi dall'ultimo movimento del mouse: dopo un attimo la telecamera torna dietro
var _ref_yaw := 0.0                     # direzione di riferimento dei tasti, fissata quando si inizia a premere
var _last_inp := Vector2.ZERO
var pose := ""                        # interni: "sit" | "desk" | "lie" (seduto, alla scrivania, sdraiato)
var pose_pos := Vector3.ZERO
var pose_yaw := 0.0
var pose_y := 0.45
var fixed_view := false               # demo retro: la telecamera è della demo (vista dall'alto fissa), i tasti sono relativi allo schermo

func setup(m: Node, look: String) -> void:
	main = m
	col = CollisionShape3D.new(); var cap := CapsuleShape3D.new(); cap.radius = 0.3; cap.height = 1.75
	col.shape = cap; col.position.y = 0.875; add_child(col)
	floor_snap_length = 0.45
	floor_max_angle = deg_to_rad(50)
	safe_margin = 0.02
	rig = PersonRig.new(); add_child(rig); rig.build(m, look)
	_cam_y = global_position.y
	if fixed_view: yaw = 0.0; collision_mask |= 4; return
	cam_pivot = Node3D.new(); cam_pivot.top_level = true; add_child(cam_pivot)
	cam_arm = SpringArm3D.new(); cam_arm.spring_length = 6.6; cam_arm.margin = 0.3; cam_arm.add_excluded_object(get_rid()); cam_pivot.add_child(cam_arm)
	camera = Camera3D.new(); camera.fov = 64; camera.far = 140.0; cam_arm.add_child(camera); camera.current = true
	_cam_y = global_position.y

func set_facing(r: float) -> void:
	rig.rotation.y = r
	if not fixed_view: yaw = r + PI

func cam_override(pos: Vector3, look_at_pt: Vector3) -> void:
	_override = true
	cam_arm.spring_length = 0.0
	cam_pivot.global_position = pos
	camera.look_at_from_position(pos, look_at_pt)

func _unhandled_input(event: InputEvent) -> void:
	if fixed_view:
		if event.is_action_pressed("interact"):
			var ig = main.retro_game.get("interiors") if main.retro_game else null
			if ig and ig.on_interact(): return
			if pose != "": return
			if car: _exit_car()
			else: _try_enter_car()
		return
	if event is InputEventMouseButton and event.pressed: Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	if event is InputEventKey and event.pressed and event.physical_keycode == KEY_ESCAPE: Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		yaw -= event.relative.x * 0.004
		pitch = clamp(pitch - event.relative.y * 0.003, -1.2, 0.25)
		_mouse_t = 0.0
	if event.is_action_pressed("interact"):
		if car: _exit_car()
		else: _try_enter_car()

# ---------------------------------------------------------------- auto
func _try_enter_car() -> void:
	var best: Node = null; var bd := 3.4
	for c in get_tree().get_nodes_in_group("drivable"):
		var d: float = (c.global_position - global_position).length()
		if d < bd: bd = d; best = c
	if best == null: return
	car = best
	col.disabled = true; rig.visible = false; velocity = Vector3.ZERO
	if cam_arm: cam_arm.add_excluded_object(car.get_rid())
	if car.has_method("swing_door"): car.swing_door(global_position)
	car.set_driver(true)

func _exit_car() -> void:
	var b: Basis = car.global_transform.basis
	var half: float = car.half_width + 0.75
	var flat := Vector3(car.global_position.x, car.global_position.y + 0.35, car.global_position.z)
	var spots := [flat + b.x * half, flat - b.x * half, flat - b.z * (car.half_length + 0.9), flat + b.z * (car.half_length + 0.9)]
	var spot: Vector3 = spots[0]
	col.disabled = false
	add_collision_exception_with(car)                       # niente spinte all'auto mentre si scende
	for s in spots:
		if not test_move(Transform3D(Basis(), s), Vector3.UP * 0.01): spot = s; break
	if car.has_method("swing_door"): car.swing_door(spot)
	car.set_driver(false)
	var c: PhysicsBody3D = car
	c.linear_velocity = c.linear_velocity * Vector3(1, 0, 1); c.angular_velocity = Vector3.ZERO
	if cam_arm: cam_arm.remove_excluded_object(car.get_rid())
	global_position = spot; velocity = Vector3.ZERO
	rig.rotation.y = atan2(spot.x - c.global_position.x, spot.z - c.global_position.z)
	car = null
	rig.visible = true
	get_tree().create_timer(0.8).timeout.connect(func() -> void: if is_instance_valid(c): remove_collision_exception_with(c))

# ---------------------------------------------------------------- sedersi / sdraiarsi (interni)
func sit_at(kind: String, pos: Vector3, yaw: float, seat_y: float) -> void:
	pose = kind; pose_pos = pos; pose_yaw = yaw; pose_y = seat_y
	col.disabled = true; velocity = Vector3.ZERO; global_position = pos

func stand_up(at: Vector3) -> void:
	pose = ""; rig.reset_pose(); col.disabled = false
	global_position = at; velocity = Vector3.ZERO

# ---------------------------------------------------------------- movimento
func _physics_process(dt: float) -> void:
	_mouse_t += dt
	if car:
		global_position = car.global_position
		_update_camera(dt)
		return
	if pose != "":                                       # seduto o sdraiato: fermo; i tasti di movimento lo fanno alzare
		global_position = pose_pos; velocity = Vector3.ZERO; rig.rotation.y = pose_yaw
		var ig = main.retro_game.get("interiors") if main.retro_game else null
		rig.pose(pose, pose_y, dt, ig != null and ig.typing())
		if Input.get_vector("move_left", "move_right", "move_forward", "move_back").length() > 0.5 and ig: ig.stand_if_moved()
		_update_camera(dt)
		return
	var inp := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	# i tasti si riferiscono alla vista del momento in cui li premi: così la telecamera può girare dietro Marc senza farlo girare in tondo
	if inp.length() < 0.1 or _last_inp.length() < 0.1 or inp.normalized().dot(_last_inp.normalized()) < 0.9 or _mouse_t < 0.3: _ref_yaw = yaw
	_last_inp = inp
	var dir := Vector3(inp.x, 0, inp.y).rotated(Vector3.UP, _ref_yaw)
	var spd := run_speed if Input.is_action_pressed("run") else walk_speed
	var target := dir * spd
	var on_floor := is_on_floor()
	# accelerazione morbida, frenata più rapida, poco controllo in aria
	var hv := Vector3(velocity.x, 0, velocity.z)
	var acc: float = (9.0 if target.length() > hv.length() else 14.0) if on_floor else 2.0
	hv = hv.move_toward(target, acc * spd * dt * 0.5 + acc * dt)
	velocity.x = hv.x; velocity.z = hv.z
	if not on_floor: velocity.y -= gravity * dt
	elif Input.is_action_just_pressed("jump"): velocity.y = 6.2; on_floor = false
	if on_floor and hv.length() > 0.2: _step_up(hv * dt)
	move_and_slide()
	for i in get_slide_collision_count():                 # a piedi: bidoni e coni si spingono / si calciano via
		var col := get_slide_collision(i)
		var rb := col.get_collider() as RigidBody3D
		if rb and rb.is_in_group("prop") and rb.linear_velocity.length() < 2.0:
			var push := -col.get_normal(); push.y = 0.0
			rb.apply_central_impulse((push.normalized() * (3.0 + hv.length()) + Vector3.UP * 1.5) * rb.mass * 0.35)
	# il personaggio si gira dolcemente verso la direzione di marcia
	var hs := Vector2(velocity.x, velocity.z).length()
	if hs > 0.3: rig.rotation.y = lerp_angle(rig.rotation.y, atan2(velocity.x, velocity.z), min(1.0, 10.0 * dt))
	_step_off = move_toward(_step_off, 0.0, dt * 2.2)
	rig.animate(dt, hs, is_on_floor())
	rig.position.y += _step_off
	_update_camera(dt)

## se davanti c'è un gradino basso (marciapiede, scalino) e sopra è libero, Marc ci sale senza saltare
func _step_up(motion: Vector3) -> void:
	var probe: Vector3 = motion.normalized() * max(motion.length(), 0.12)
	var gt := global_transform
	if not test_move(gt, probe): return
	if test_move(gt, Vector3.UP * STEP): return
	var up := gt.translated(Vector3.UP * STEP)
	if test_move(up, probe): return
	# trova l'altezza esatta del gradino scendendo dall'alto
	var kc := KinematicCollision3D.new()
	var moved := up.translated(probe)
	var h := STEP
	if test_move(moved, Vector3.DOWN * STEP, kc): h = STEP - kc.get_travel().length()
	if h <= 0.02: return
	global_position.y += h + 0.01
	_step_off -= h

func _update_camera(dt: float) -> void:
	if _override or fixed_view: return
	var target_y: float = global_position.y
	_cam_y = lerp(_cam_y, target_y, min(1.0, 8.0 * dt)) if abs(_cam_y - target_y) < 3.0 else target_y
	if car:
		# in auto: telecamera più lontana e alta, torna dietro l'auto se il mouse è fermo
		var f: Vector3 = car.global_transform.basis.z
		var behind := atan2(f.x, f.z) + PI
		if _mouse_t > 1.2 and car.linear_velocity.length() > 1.0:
			yaw = lerp_angle(yaw, behind, min(1.0, 2.5 * dt))
			pitch = lerp(pitch, -0.24, min(1.0, 2.0 * dt))
		cam_arm.spring_length = lerp(cam_arm.spring_length, 8.5, min(1.0, 3.0 * dt))
		cam_pivot.global_position = Vector3(car.global_position.x, _cam_y + 1.7, car.global_position.z)
	else:
		# a piedi: la telecamera torna sempre alle spalle di Marc (il mouse serve solo per un'occhiata)
		var hs := Vector2(velocity.x, velocity.z).length()
		if _mouse_t > 1.0:
			yaw = lerp_angle(yaw, rig.rotation.y + PI, min(1.0, (3.0 if hs > 0.5 else 1.5) * dt))
			pitch = lerp(pitch, -0.3, min(1.0, 2.0 * dt))
		cam_arm.spring_length = lerp(cam_arm.spring_length, 6.6, min(1.0, 3.0 * dt))
		cam_pivot.global_position = Vector3(global_position.x, _cam_y + 1.8, global_position.z)
	cam_pivot.rotation = Vector3(pitch, yaw, 0)

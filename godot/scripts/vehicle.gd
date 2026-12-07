extends VehicleBody3D
## Auto guidabile (anticipo della tappa B): sospensioni vere, sobbalza sui marciapiedi, sgomma con il freno a mano.
## W/S gas e freno-retro, A/D sterzo, Spazio freno a mano, E per scendere.

var kind := "sedan_red"
var half_width := 0.9
var half_length := 2.1
var driven := false
var wheels: Array[VehicleWheel3D] = []
var max_force := 4200.0
var top_speed := 30.0

func setup(main: Node, k: String) -> void:
	kind = k
	var meta: Dictionary = main.city.cars[kind]
	half_width = meta.W / 2.0; half_length = meta.L / 2.0
	mass = 1500.0 if kind == "suv_black" else 1150.0
	if kind == "sport_red": max_force = 5600.0; top_speed = 38.0
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0, 0.35, 0.1)
	can_sleep = true
	add_child(CarKit.body_visual(main, kind))
	CarKit.add_shapes(self, main, kind)
	var spots := CarKit.wheel_spots(main, kind)
	for i in 4:
		var w := VehicleWheel3D.new()
		w.position = spots[i] + Vector3(0, 0.12, 0)
		w.wheel_radius = meta.R
		w.wheel_rest_length = 0.16
		w.suspension_travel = 0.3
		w.suspension_stiffness = 45.0
		w.suspension_max_force = 16000.0
		w.damping_compression = 0.9
		w.damping_relaxation = 1.1
		w.wheel_friction_slip = 3.2
		w.wheel_roll_influence = 0.15
		w.use_as_steering = i < 2
		w.use_as_traction = i >= 2
		w.add_child(CarKit.wheel_visual(main, main.city.cars[kind].wheel))
		add_child(w); wheels.append(w)
	add_to_group("drivable")
	add_to_group("vehicle")

func set_driver(on: bool) -> void:
	driven = on
	sleeping = false
	if not on:
		engine_force = 0.0; steering = 0.0
		for w in wheels: w.brake = 6.0

func _physics_process(dt: float) -> void:
	if not driven: return
	var fwd := global_transform.basis.z
	var v := linear_velocity.dot(fwd)
	var throttle := Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
	var steer_in := Input.get_action_strength("move_left") - Input.get_action_strength("move_right")
	var hand := Input.is_action_pressed("jump")
	# sterzo: più ampio da fermo, più dolce in velocità
	var max_steer: float = lerp(0.55, 0.16, clamp(abs(v) / top_speed, 0.0, 1.0))
	steering = move_toward(steering, steer_in * max_steer, dt * 2.6)
	var brake_v := 0.0
	var force := 0.0
	if throttle > 0.0:
		if v < -1.0: brake_v = 30.0                         # sta andando indietro: prima frena
		else: force = max_force * throttle * clamp(1.0 - v / top_speed, 0.0, 1.0)
	elif throttle < 0.0:
		if v > 1.0: brake_v = 30.0 * -throttle              # freno
		else: force = max_force * 0.55 * throttle * clamp(1.0 + v / 10.0, 0.0, 1.0)   # retromarcia lenta
	else:
		brake_v = 1.2                                        # freno motore
	engine_force = force
	for i in 4:
		var w := wheels[i]
		w.brake = brake_v
		if i >= 2:
			# freno a mano: blocca e fa scivolare il posteriore (sgommata)
			w.wheel_friction_slip = 1.1 if hand else 3.2
			if hand: w.brake = max(w.brake, 18.0)

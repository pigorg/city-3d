class_name PersonRig
extends Node3D
## Personaggio voxel: busto (con testa), due braccia e due gambe su perni. Animazione di camminata e corsa condivisa da Marc e dai passanti.

const S := 0.0625
const HIP := 0.875
var torso: Node3D
var legs: Array[Node3D] = []
var arms: Array[Node3D] = []
var phase := randf() * TAU
var _t := randf() * 10.0

func build(main: Node, look: String) -> void:
	torso = Node3D.new(); add_child(torso)
	var body: Node3D = main.load_lod("res://assets/models/person_%s_body.glb" % look)
	body.position = Vector3(-6 * S, HIP, -3 * S); torso.add_child(body)
	for ax in [-0.5, 11.5]:                                    # spalle
		var piv := Node3D.new(); piv.position = Vector3((ax - 6.0) * S, HIP + 10 * S, 0); torso.add_child(piv)
		var arm: Node3D = main.load_lod("res://assets/models/person_%s_arm.glb" % look)
		arm.position = Vector3(-0.5 * S, -10 * S, -3 * S); piv.add_child(arm)
		arms.append(piv)
	for lx in [1.5, 6.5]:                                      # anche
		var piv := Node3D.new(); piv.position = Vector3((lx - 6 + 2) * S, HIP, 0); add_child(piv)
		var leg: Node3D = main.load_lod("res://assets/models/person_%s_leg.glb" % look)
		leg.position = Vector3(-2 * S, 0, -2 * S); piv.add_child(leg)
		legs.append(piv)

## speed in m/s orizzontali; grounded = con i piedi a terra
func animate(dt: float, speed: float, grounded: bool = true) -> void:
	_t += dt
	var amp: float = clamp(speed / 1.8, 0.0, 1.0)
	var run_k: float = clamp((speed - 4.5) / 3.0, 0.0, 1.0)
	if speed > 0.15: phase += dt * (5.2 + speed * 1.05)
	var s := sin(phase)
	var leg_sw: float = (0.5 + 0.5 * run_k) * amp
	var arm_sw: float = (0.4 + 0.55 * run_k) * amp
	if grounded:
		legs[0].rotation.x = s * leg_sw; legs[1].rotation.x = -s * leg_sw
		arms[0].rotation.x = -s * arm_sw; arms[1].rotation.x = s * arm_sw
		arms[0].rotation.z = -0.06 - 0.1 * run_k; arms[1].rotation.z = 0.06 + 0.1 * run_k
		torso.rotation.x = 0.16 * run_k * amp                            # in corsa il busto si piega in avanti
		torso.rotation.y = s * 0.09 * amp                                  # e le spalle ruotano in controfase
		position.y = abs(s) * (0.035 + 0.05 * run_k) * amp                  # molleggio del passo
		if amp < 0.05:                                                     # fermo: respiro e braccia rilassate
			torso.rotation.x = sin(_t * 1.6) * 0.015
			arms[0].rotation.x = sin(_t * 1.1) * 0.04; arms[1].rotation.x = sin(_t * 1.3 + 1.0) * 0.04
	else:                                                                  # in aria: gambe raccolte, braccia larghe
		legs[0].rotation.x = -0.6; legs[1].rotation.x = 0.35
		arms[0].rotation.x = -0.9; arms[1].rotation.x = -0.6
		arms[0].rotation.z = -0.35; arms[1].rotation.z = 0.35
		torso.rotation.x = 0.05; position.y = 0.0

## interni: seduto (gambe in avanti, sedere sulla seduta), alla scrivania (braccia sulla tastiera), sdraiato (sul letto, a pancia in su)
func pose(kind: String, seat_y: float, dt: float, typing := false) -> void:
	_t += dt
	if kind == "lie":
		rotation.x = -PI / 2.0; position = Vector3(0, seat_y + 0.2 * scale.y, 0) + Vector3(sin(rotation.y), 0, cos(rotation.y)) * 0.85 * scale.y
		for l in legs: l.rotation.x = 0.0
		for a in arms: a.rotation.x = 0.0; a.rotation.z = 0.0
		torso.rotation = Vector3(sin(_t * 1.2) * 0.02, 0, 0)
		return
	rotation.x = 0.0
	position = Vector3(0, seat_y - HIP * scale.y + 0.04, 0)
	for l in legs: l.rotation.x = -1.4
	torso.rotation = Vector3(-0.04, 0, 0)
	if kind == "desk":
		arms[0].rotation.x = -1.15 + (sin(_t * 22.0) * 0.12 if typing else 0.0); arms[1].rotation.x = -1.15 + (sin(_t * 19.0 + 1.0) * 0.12 if typing else 0.0)
		arms[0].rotation.z = -0.15; arms[1].rotation.z = 0.15
	else:
		arms[0].rotation.x = -0.45 + sin(_t * 1.1) * 0.03; arms[1].rotation.x = -0.45 + sin(_t * 1.3) * 0.03
		arms[0].rotation.z = -0.12; arms[1].rotation.z = 0.12

func reset_pose() -> void:
	rotation.x = 0.0; position = Vector3.ZERO; torso.rotation = Vector3.ZERO
	for l in legs: l.rotation = Vector3.ZERO
	for a in arms: a.rotation = Vector3.ZERO

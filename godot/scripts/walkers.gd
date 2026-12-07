extends Node3D
## Passanti: camminano sui marciapiedi intorno agli isolati, con braccia e gambe animate.
## Hanno un corpo solido (Marc ci sbatte contro) e si fermano un attimo se Marc è davanti.

const OFF := 4.1            # distanza del percorso dall'asse della strada (marciapiede 3,5–6 m)
const LOOKS := ["walker1", "walker2", "walker3", "walker4", "cop", "danny"]

var main: Node
var people: Array = []

class Walker:
	var body: AnimatableBody3D
	var rig: PersonRig
	var path: Array[Vector3] = []
	var s := 0.0
	var total := 0.0
	var speed := 1.3
	var cur := 0.0
	var wait := 0.0

func setup(m: Node, count: int) -> void:
	main = m
	var rx: Array = main.city.roads.x; var rz: Array = main.city.roads.z; var g: float = main.city.roads.ground
	var blocks := []
	for i in rx.size() - 1: for j in rz.size() - 1:
		blocks.append([rx[i] + OFF, rx[i + 1] - OFF, rz[j] + OFF, rz[j + 1] - OFF])
	for k in count:
		var bl: Array = blocks[k % blocks.size()]
		var w := Walker.new()
		var pts: Array[Vector3] = [Vector3(bl[0], g, bl[2]), Vector3(bl[1], g, bl[2]), Vector3(bl[1], g, bl[3]), Vector3(bl[0], g, bl[3])]
		if k % 2 == 1: pts.reverse()
		w.path = pts
		for i in 4: w.total += pts[i].distance_to(pts[(i + 1) % 4])
		w.s = randf() * w.total
		w.speed = randf_range(1.0, 1.6)
		var look: String = LOOKS[k % 4] if k < 16 else LOOKS[k % LOOKS.size()]
		var body := AnimatableBody3D.new(); body.sync_to_physics = false
		var cs := CollisionShape3D.new(); var cap := CapsuleShape3D.new(); cap.radius = 0.28; cap.height = 1.75
		cs.shape = cap; cs.position.y = 0.875; body.add_child(cs)
		w.rig = PersonRig.new(); body.add_child(w.rig); w.rig.build(main, look)
		body.add_to_group("walker")
		add_child(body); w.body = body
		people.append(w)

func _at(w: Walker, s: float) -> Array:
	s = fposmod(s, w.total)
	for i in 4:
		var a: Vector3 = w.path[i]; var b: Vector3 = w.path[(i + 1) % 4]; var l := a.distance_to(b)
		if s <= l: return [a.lerp(b, s / l), (b - a).normalized()]
		s -= l
	return [w.path[0], Vector3.FORWARD]

func _physics_process(dt: float) -> void:
	var pp: Vector3 = main.player.global_position if main.player else Vector3(1e6, 0, 0)
	for w in people:
		var cur := _at(w, w.s)
		var pos: Vector3 = cur[0]; var dir: Vector3 = cur[1]
		var to_p := pp - pos; to_p.y = 0
		var blocked := to_p.length() < 1.3 and to_p.dot(dir) > 0.0
		var want: float = 0.0 if blocked else w.speed
		w.cur = move_toward(w.cur, want, dt * 3.0)
		w.s += w.cur * dt
		var nxt := _at(w, w.s)
		w.body.global_position = nxt[0]
		# girata morbida agli angoli: guarda un po' più avanti sul percorso
		var ahead: Array = _at(w, w.s + 0.8)
		var look: Vector3 = (ahead[0] - nxt[0])
		if look.length() > 0.05: w.rig.rotation.y = lerp_angle(w.rig.rotation.y, atan2(look.x, look.z), min(1.0, 6.0 * dt))
		w.rig.animate(dt, w.cur)

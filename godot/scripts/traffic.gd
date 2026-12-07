extends Node3D
## Traffico: auto guidate dal gioco sulla rete di strade (incroci RX × RZ), corsia di destra,
## distanza di sicurezza da auto, persone e Marc, un'auto alla volta dentro ogni incrocio.

const LANE := 1.75
const STOP := 7.2            # distanza della linea di arresto dal centro dell'incrocio
const CRUISE := 8.5
const TURN_V := 4.5
const ROAD_Y := 0.25
const KINDS := ["sedan_red", "sedan_teal", "taxi", "sedan_white", "sedan_dark", "sport_red", "suv_black", "sedan_teal", "taxi", "sedan_white"]

var main: Node
var nodes: Array[Vector3] = []
var nbr: Array = []
var locks := {}
var cars: Array = []

class TCar:
	var body: AnimatableBody3D
	var wheels: Array[Node3D] = []
	var a: int
	var b: int
	var t := 0.0              # metri percorsi nel tratto corrente
	var turning := false
	var next := -1
	var p0: Vector3
	var p1: Vector3
	var p2: Vector3
	var seg_len := 1.0
	var speed := 0.0
	var spin := 0.0

func setup(m: Node, count: int) -> void:
	main = m
	var rx: Array = main.city.roads.x; var rz: Array = main.city.roads.z
	for z in rz: for x in rx: nodes.append(Vector3(x, ROAD_Y, z))
	for j in rz.size():
		for i in rx.size():
			var l: Array[int] = []
			if i > 0: l.append(j * rx.size() + i - 1)
			if i < rx.size() - 1: l.append(j * rx.size() + i + 1)
			if j > 0: l.append((j - 1) * rx.size() + i)
			if j < rz.size() - 1: l.append((j + 1) * rx.size() + i)
			nbr.append(l)
	var segs := []
	for a in nodes.size(): for b in nbr[a]: segs.append([a, b])
	segs.shuffle()
	for k in min(count, segs.size()):
		var c := TCar.new()
		c.a = segs[k][0]; c.b = segs[k][1]
		_make_body(c, KINDS[k % KINDS.size()])
		_start_segment(c)
		c.t = c.seg_len * randf_range(0.1, 0.6)
		cars.append(c)

func _make_body(c: TCar, kind: String) -> void:
	var body := AnimatableBody3D.new(); body.sync_to_physics = false
	body.add_child(CarKit.body_visual(main, kind))
	CarKit.add_shapes(body, main, kind, 0.2)
	for p in CarKit.wheel_spots(main, kind):
		var w := CarKit.wheel_visual(main, main.city.cars[kind].wheel); w.position = p; body.add_child(w); c.wheels.append(w)
	body.add_to_group("vehicle")
	add_child(body); c.body = body

static func _right(d: Vector3) -> Vector3: return Vector3(-d.z, 0, d.x)

func _start_segment(c: TCar) -> void:
	var d := (nodes[c.b] - nodes[c.a]).normalized()
	c.turning = false
	c.p0 = nodes[c.a] + d * STOP + _right(d) * LANE
	c.p2 = nodes[c.b] - d * STOP + _right(d) * LANE
	c.seg_len = c.p0.distance_to(c.p2); c.t = 0.0
	c.next = -1

func _start_turn(c: TCar) -> void:
	var din := (nodes[c.b] - nodes[c.a]).normalized()
	var dout := (nodes[c.next] - nodes[c.b]).normalized()
	c.turning = true
	c.p0 = nodes[c.b] - din * STOP + _right(din) * LANE
	c.p2 = nodes[c.b] + dout * STOP + _right(dout) * LANE
	c.p1 = nodes[c.b] + _right(din) * LANE + (_right(dout) * LANE if abs(din.dot(dout)) < 0.5 else Vector3.ZERO)
	c.seg_len = _bez_len(c.p0, c.p1, c.p2); c.t = 0.0

static func _bez(p0: Vector3, p1: Vector3, p2: Vector3, u: float) -> Vector3:
	return p0.lerp(p1, u).lerp(p1.lerp(p2, u), u)

static func _bez_len(p0: Vector3, p1: Vector3, p2: Vector3) -> float:
	var l := 0.0; var prev := p0
	for i in range(1, 11):
		var p := _bez(p0, p1, p2, i / 10.0); l += prev.distance_to(p); prev = p
	return l

func _pose(c: TCar) -> Array:
	var u: float = clamp(c.t / c.seg_len, 0.0, 1.0)
	if c.turning:
		var p := _bez(c.p0, c.p1, c.p2, u)
		var q := _bez(c.p0, c.p1, c.p2, min(1.0, u + 0.02))
		var tan := (q - p) if u < 0.98 else (c.p2 - _bez(c.p0, c.p1, c.p2, 0.96))
		return [p, tan.normalized()]
	return [c.p0.lerp(c.p2, u), (c.p2 - c.p0).normalized()]

## distanza dal primo ostacolo davanti (auto, persone, Marc) entro 9 m nella corsia
func _gap(c: TCar, pos: Vector3, fwd: Vector3) -> float:
	var best := [99.0]
	var check := func(p: Vector3, r: float) -> void:
		var d := p - pos; d.y = 0
		var ahead := d.dot(fwd)
		if ahead <= 0.5 or ahead > 10.0: return
		var lat: float = abs(d.dot(_right(fwd)))
		if lat < 1.2 + r: best[0] = min(best[0], ahead - r)
	for o in cars:
		if o != c: check.call(o.body.global_position, 2.2)
	for v in get_tree().get_nodes_in_group("drivable"): check.call(v.global_position, 2.2)
	for p in get_tree().get_nodes_in_group("walker"): check.call(p.global_position, 0.4)
	if main.player and main.player.car == null: check.call(main.player.global_position, 0.5)
	return best[0]

func _physics_process(dt: float) -> void:
	for c in cars:
		var pose := _pose(c)
		var pos: Vector3 = pose[0]; var fwd: Vector3 = pose[1]
		var want: float = TURN_V if c.turning else CRUISE
		if not c.turning and c.seg_len - c.t < 9.0: want = min(want, max(TURN_V, (c.seg_len - c.t) * 0.9))
		var gap := _gap(c, pos, fwd)
		if gap < 9.0: want = min(want, max(0.0, (gap - 2.6) * 1.4))
		# all'arrivo alla linea di arresto: prenota l'incrocio, se è occupato aspetta
		if not c.turning and c.seg_len - c.t < 0.6:
			if c.next == -1:
				var opts: Array = (nbr[c.b] as Array).filter(func(n): return n != c.a)
				c.next = opts.pick_random()
			if locks.get(c.b, c) != c: want = 0.0
			else:
				locks[c.b] = c; _start_turn(c)
		c.speed = move_toward(c.speed, want, dt * (7.0 if want < c.speed else 3.0))
		c.t += c.speed * dt
		if c.t >= c.seg_len:
			if c.turning:
				if locks.get(c.b) == c: locks.erase(c.b)
				c.a = c.b; c.b = c.next; _start_segment(c)
			elif locks.get(c.b, c) == c:
				locks[c.b] = c; _start_turn(c)
			else: c.t = c.seg_len
		pose = _pose(c)
		var basis := Basis.looking_at(-pose[1], Vector3.UP)    # muso (+Z) nella direzione di marcia
		c.body.global_transform = Transform3D(basis, pose[0])
		c.spin += c.speed * dt / 0.375
		for w in c.wheels: w.rotation.x = c.spin

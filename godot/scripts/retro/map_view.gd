extends Control
## Mappa delle tre isole (tasto M): strade, ferrovia, pista da rally, luoghi utili (armeria, polizia, ospedale,
## stazioni, idrovolanti), la posizione di Marc con la direzione e le auto della polizia.

var main: Node
var game: Node
var _min := Vector2.ZERO
var _max := Vector2.ZERO
var _blink := 0.0

const PLACES := {
	"armory": ["ARMERIA", Color("#ff5a4a"), "A"],
	"police_door": ["POLIZIA", Color("#3a7aff"), "P"],
	"hospital_door": ["OSPEDALE", Color("#ffffff"), "+"],
	"bar_door": ["BAR", Color("#ff4fd8"), "B"],
	"hotel_door": ["MOTEL", Color("#ffb04a"), "M"],
	"station_A": ["STAZIONE", Color("#ffe14a"), "T"],
	"station_B": ["STAZIONE EST", Color("#ffe14a"), "T"],
	"station_C": ["STAZIONE OVEST", Color("#ffe14a"), "T"],
	"seaplane_dock_A": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"seaplane_dock_B": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"seaplane_dock_C": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"seaplane_dock_A2": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"seaplane_dock_B2": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"seaplane_dock_C2": ["IDROVOLANTE", Color("#8fd0e8"), "I"],
	"rally": ["PISTA RALLY", Color("#f2a23a"), "R"],
}

var _places: Dictionary = {}

func setup(m: Node, g: Node) -> void:
	main = m; game = g
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_IGNORE; visible = false
	_min = Vector2(1e9, 1e9); _max = Vector2(-1e9, -1e9)
	for poly in main.city.get("islands", []):
		for q in poly: _min = _min.min(Vector2(q[0], q[1])); _max = _max.max(Vector2(q[0], q[1]))
	_places = PLACES.duplicate(true)                         # stazioni di tutte le linee, col nome scritto sulla stazione
	for key in main.city.markers:
		if not (key as String).begins_with("station_"): continue
		var mk: Dictionary = main.city.markers[key]; var nm := "STAZIONE"; var bd := 15.0
		for lb in main.city.labels: if (lb.text as String).begins_with("STAZIONE") and Vector2(lb.x - mk.x, lb.z - mk.z).length() < bd: bd = Vector2(lb.x - mk.x, lb.z - mk.z).length(); nm = lb.text
		_places[key] = [nm, Color("#ffe14a"), "T"]
	for key in _places:                                     # anche gli idrovolanti ormeggiati al largo
		if main.city.markers.has(key): var mk: Dictionary = main.city.markers[key]; _min = _min.min(Vector2(mk.x, mk.z)); _max = _max.max(Vector2(mk.x, mk.z))
	_min -= Vector2(25, 15); _max += Vector2(25, 15)

func toggle() -> void:
	visible = not visible
	queue_redraw()

func _process(dt: float) -> void:
	if visible: _blink += dt; queue_redraw()

## dal mondo (x, z) allo schermo, con il nord in alto
func _to(x: float, z: float) -> Vector2:
	var r := _rect()
	var k: float = min(r.size.x / (_max.x - _min.x), r.size.y / (_max.y - _min.y))
	var off := r.position + (r.size - (_max - _min) * k) / 2.0
	return off + (Vector2(x, z) - _min) * k

func _scale() -> float:
	var r := _rect(); return min(r.size.x / (_max.x - _min.x), r.size.y / (_max.y - _min.y))

func _rect() -> Rect2:
	var s := size
	return Rect2(Vector2(40, 70), s - Vector2(80, 130))

func _draw() -> void:
	var font := get_theme_default_font()
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.05, 0.08, 0.12, 0.82))
	var r := _rect()
	draw_rect(r.grow(8), Color("#1d6f7c"))
	draw_rect(r.grow(8), Color("#f4ead2"), false, 3.0)
	var k := _scale()
	# isole: spiaggia e prato
	for poly in main.city.get("islands", []):
		var pts := PackedVector2Array()
		for q in poly: pts.append(_to(q[0], q[1]))
		if pts.size() < 3: continue
		draw_colored_polygon(pts, Color("#e8d6a4"))
		var inner := PackedVector2Array()
		var c := Vector2.ZERO
		for p in pts: c += p
		c /= pts.size()
		for p in pts: inner.append(p + (c - p).normalized() * 3.0 * k)
		draw_colored_polygon(inner, Color("#6aa84f"))
		pts.append(pts[0]); draw_polyline(pts, Color("#c9b47e"), 1.5)
	# pista da rally
	var tr: Array = main.city.get("track", [])
	if tr.size() > 2:
		var tp := PackedVector2Array()
		for q in tr: tp.append(_to(q[0], q[1]))
		tp.append(tp[0]); draw_polyline(tp, Color("#c89a62"), max(2.0, 9.0 * k))
	# strade
	var rg: Dictionary = main.city.road_graph
	for e in rg.edges:
		var line := PackedVector2Array()
		if e.size() > 2: for q in e[2]: line.append(_to(q[0], q[1]))
		else: line = PackedVector2Array([_to(rg.nodes[e[0]][0], rg.nodes[e[0]][2]), _to(rg.nodes[e[1]][0], rg.nodes[e[1]][2])])
		draw_polyline(line, Color("#3a3b45"), max(2.0, 8.0 * k))
	for e in rg.edges:
		if e.size() < 3: continue
		var line := PackedVector2Array()
		for q in e[2]: line.append(_to(q[0], q[1]))
		draw_polyline(line, Color("#8a8c96"), max(1.0, 1.2 * k))
	# ferrovia
	for rail in (main.city.rails if main.city.has("rails") else [main.city.get("rail", [])]):
		if rail.size() < 2: continue
		var rp := PackedVector2Array()
		for q in rail: rp.append(_to(q[0], q[1]))
		if main.city.get("rail_loop", false): rp.append(rp[0])
		draw_polyline(rp, Color("#6b4a32"), max(1.5, 2.2 * k))
		for i in range(0, rp.size() - 1, 2): draw_line(rp[i], rp[i + 1], Color("#d8c8a8"), 1.0)
	# treno
	for trn in game.trains:
		if trn.cars.is_empty(): continue
		var tc: Vector3 = trn.cars[0].global_position
		draw_circle(_to(tc.x, tc.z), 5.0, Color("#d8343a")); draw_circle(_to(tc.x, tc.z), 2.5, Color.WHITE)
	# luoghi
	var done: Array[Vector2] = []
	for key in _places:
		if not main.city.markers.has(key): continue
		var m: Dictionary = main.city.markers[key]; var info: Array = _places[key]
		var p := _to(m.x, m.z)
		draw_circle(p, 11.0, Color("#1b1626")); draw_circle(p, 9.0, info[1])
		var s: String = info[2]
		draw_string(font, p + Vector2(-5, 6), s, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color("#1b1626"))
		var name: String = info[0]
		var w := font.get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
		if p.x + 14 + w > r.end.x + 6: p.x -= 28 + w                     # vicino al bordo destro: scritta a sinistra
		var clash := false
		for q in done: if absf(q.y - p.y) < 14 and absf(q.x - p.x) < w + 20: clash = true
		if clash: continue
		done.append(p)
		draw_string_outline(font, p + Vector2(14, 5), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, 5, Color("#1b1626"))
		draw_string(font, p + Vector2(14, 5), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, info[1])
	# polizia
	for c in game.police:
		if not is_instance_valid(c): continue
		var cp := _to(c.global_position.x, c.global_position.z)
		draw_circle(cp, 5.0, Color("#ff2a2a") if int(_blink * 4.0) % 2 == 0 else Color("#2a6aff"))
	# Marc: freccia lampeggiante con la direzione
	var t: Node3D = game.target()
	var pp := _to(t.global_position.x, t.global_position.z)
	var f: Vector3 = t.global_transform.basis.z
	if t == main.player: f = Vector3(sin(main.player.rig.rotation.y), 0, cos(main.player.rig.rotation.y))
	elif game.seaplanes and not game.seaplanes.riding.is_empty() and t == game.seaplanes.riding.node:
		var yw: float = game.seaplanes.riding.yaw; f = Vector3(sin(yw), 0, cos(yw))
	var d := Vector2(f.x, f.z).normalized(); if d == Vector2.ZERO: d = Vector2.UP
	var sd := Vector2(-d.y, d.x)
	var tri := PackedVector2Array([pp + d * 14.0, pp - d * 8.0 + sd * 9.0, pp - d * 4.0, pp - d * 8.0 - sd * 9.0])
	draw_circle(pp, 16.0, Color(1, 1, 1, 0.18 + 0.12 * sin(_blink * 6.0)))
	draw_colored_polygon(tri, Color("#ffe14a")); tri.append(tri[0]); draw_polyline(tri, Color("#1b1626"), 2.0)
	# titolo e legenda
	draw_string_outline(font, Vector2(40, 48), "MAPPA", HORIZONTAL_ALIGNMENT_LEFT, -1, 30, 8, Color("#1b1626"))
	draw_string(font, Vector2(40, 48), "MAPPA", HORIZONTAL_ALIGNMENT_LEFT, -1, 30, Color("#ffe14a"))
	var leg := "▲ tu    ● polizia    ● treno    marrone: ferrovia    sabbia: pista rally    M chiudi"
	draw_string(font, Vector2(200, 46), leg, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color("#f4ead2"))

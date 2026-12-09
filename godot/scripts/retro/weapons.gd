extends Node3D
## Armi della demo retro: si comprano all'armeria (chiosco sul marciapiede, tasto E), si scelgono con 1-7 (0 = mani),
## si mira col mouse e si spara col tasto sinistro. Coltello e mazza colpiscono da vicino.

const LIST := [
	{"id": "knife",    "name": "Coltello",  "dmg": 5.0,  "rate": 2.9,  "range": 1.2, "pellets": 1, "spread": 0.0,  "price": 100,  "melee": true,  "tr": 0.00, "col": Color("#c8ccd4")},
	{"id": "smg",      "name": "Mitraglietta", "dmg": 2.5, "rate": 12.5, "range": 28.0, "pellets": 1, "spread": 0.06, "price": 900,  "melee": false, "tr": 0.08, "col": Color("#3a3d48")},
	{"id": "shotgun",  "name": "Fucile a pompa", "dmg": 7.0, "rate": 1.1, "range": 14.0, "pellets": 5, "spread": 0.16, "price": 1100, "melee": false, "tr": 0.08, "col": Color("#8a5a32")},
	{"id": "pistol",   "name": "Pistola",   "dmg": 7.0,  "rate": 3.6,  "range": 24.0, "pellets": 1, "spread": 0.02, "price": 400,  "melee": false, "tr": 0.09, "col": Color("#2a2c33")},
	{"id": "revolver", "name": "Revolver",  "dmg": 16.0, "rate": 1.7,  "range": 30.0, "pellets": 1, "spread": 0.01, "price": 650,  "melee": false, "tr": 0.11, "col": Color("#9aa0aa")},
	{"id": "rifle",    "name": "Fucile",    "dmg": 5.0,  "rate": 9.1,  "range": 60.0, "pellets": 1, "spread": 0.03, "price": 1500, "melee": false, "tr": 0.18, "col": Color("#2a2c33")},
	{"id": "bat",      "name": "Mazza",     "dmg": 9.0,  "rate": 1.8,  "range": 1.7,  "pellets": 1, "spread": 0.0,  "price": 150,  "melee": true,  "tr": 0.00, "col": Color("#8a5a32")},
]
const SHOP_POS := Vector3(-5.5, 0.5, -14.0)     # chiosco dell'armeria (marciapiede ovest, a nord dell'incrocio centrale)

var game: Node
var main: Node
var owned: Array[int] = []
var current := -1                                 # -1 = mani nude
var _cool := 0.0
var _gun: MeshInstance3D
var _shop_ui: Control
var _label: Label
var _near_shop := false
var shop_spot := SHOP_POS + Vector3(1.3, 0, 0)          # dove stare per comprare

func setup(g: Node) -> void:
	game = g; main = g.main
	if main.city.markers.has("armory"): var m: Dictionary = main.city.markers.armory; shop_spot = Vector3(m.x, m.y, m.z)   # negozio vero sulla mappa
	else: _build_shop()
	_gun = MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.1, 0.12, 0.5); _gun.mesh = bm; _gun.visible = false
	var mat := StandardMaterial3D.new(); mat.albedo_color = Color.BLACK; _gun.material_override = mat
	main.player.rig.add_child(_gun); _gun.position = Vector3(-0.32, 1.15, 0.35)
	_hud()

# ---------------------------------------------------------------- chiosco dell'armeria
func _build_shop() -> void:
	var body := StaticBody3D.new(); add_child(body); body.global_position = SHOP_POS
	var parts := [[Vector3(0, 1.3, 0), Vector3(1.0, 2.6, 2.4), Color("#3a4a5a")], [Vector3(0.15, 2.75, 0), Vector3(1.5, 0.3, 2.8), Color("#d83a2e")],
		[Vector3(0.51, 1.2, 0), Vector3(0.05, 1.0, 1.7), Color("#1c2236")], [Vector3(0.52, 2.2, 0), Vector3(0.06, 0.5, 2.3), Color("#ffe14a")]]
	for p in parts:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = p[1]; mi.mesh = bm; mi.position = p[0]
		var mat := StandardMaterial3D.new(); mat.albedo_color = p[2]; mi.material_override = mat; body.add_child(mi)
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = Vector3(1.0, 2.6, 2.4); cs.shape = sh; cs.position.y = 1.3; body.add_child(cs)
	var sign := Label3D.new(); sign.text = "ARMERIA"; sign.font_size = 96; sign.pixel_size = 0.006; sign.modulate = Color("#1b1626"); sign.outline_size = 0
	sign.position = Vector3(0.56, 2.2, 0); sign.rotation.y = PI / 2; body.add_child(sign)

func _process(dt: float) -> void:
	_cool -= dt
	var p: Node3D = main.player
	_near_shop = p.car == null and p.global_position.distance_to(shop_spot) < 2.6
	if _shop_ui.visible and not _near_shop: _shop_ui.visible = false
	_gun.visible = current >= 0 and p.car == null
	if current >= 0:
		var w: Dictionary = LIST[current]
		(_gun.material_override as StandardMaterial3D).albedo_color = w.col
		(_gun.mesh as BoxMesh).size = Vector3(0.12, 0.15, 1.0) if w.id == "rifle" else Vector3(0.08, 0.1, 0.7 if w.id in ["shotgun", "bat"] else 0.35)
		_gun.position = Vector3(-0.32, 1.15, 0.5 if w.id == "rifle" else 0.35)
	var txt := "Mani" if current < 0 else (LIST[current].name as String)
	_label.text = txt + ("   ·   E: armeria" if _near_shop and not _shop_ui.visible else "")
	if p.car == null and not _shop_ui.visible and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and current >= 0 and _cool <= 0.0: _fire()

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		var k: int = e.physical_keycode
		if k == KEY_0: current = -1
		elif k >= KEY_1 and k <= KEY_7:
			var i := k - KEY_1
			if i in owned: current = i
			else: game.show_msg("Non hai ancora: " + LIST[i].name)
		elif k == KEY_E and _near_shop:
			_open_shop(); get_viewport().set_input_as_handled()
		elif k == KEY_ESCAPE and _shop_ui.visible: _shop_ui.visible = false

## punto del terreno sotto il mouse (la vista è in un SubViewport rimpicciolito)
func aim_point() -> Vector3:
	var mp := get_viewport().get_mouse_position() / float(game.shrink)
	var o: Vector3 = game.cam.project_ray_origin(mp); var d: Vector3 = game.cam.project_ray_normal(mp)
	var y: float = main.player.global_position.y + 1.0
	if abs(d.y) < 0.001: return o
	return o + d * ((y - o.y) / d.y)

func _fire() -> void:
	var w: Dictionary = LIST[current]
	_cool = 1.0 / w.rate
	var p: Node3D = main.player
	var from: Vector3 = p.global_position + Vector3.UP * 1.15
	var dir := aim_point() - from; dir.y = 0; dir = dir.normalized()
	p.rig.rotation.y = atan2(dir.x, dir.z)
	if w.melee: _melee(from, dir, w); return
	game.puff(from + dir * 0.7, Color("#ffe14a"), 0.35, 0.2, 0.08)
	for k in int(w.pellets):
		var d := dir.rotated(Vector3.UP, randf_range(-w.spread, w.spread))
		var q := PhysicsRayQueryParameters3D.create(from, from + d * float(w.range)); q.collision_mask = 1 | 4; q.exclude = [p.get_rid()]
		var hit := get_world_3d().direct_space_state.intersect_ray(q)
		var end: Vector3 = hit.position if hit else from + d * float(w.range)
		game.tracer(from + d * 0.6, end, Color("#ffd84a"), float(w.tr))
		if hit: _hit(hit.collider, end, d, w.dmg)
	if game.wanted < 1: game.walkers.panic = 6.0

func _melee(from: Vector3, dir: Vector3, w: Dictionary) -> void:
	var c: Vector3 = from + dir * (w.range * 0.6)
	var q := PhysicsShapeQueryParameters3D.new(); var sh := SphereShape3D.new(); sh.radius = w.range * 0.6; q.shape = sh
	q.transform = Transform3D(Basis(), c); q.collision_mask = 1 | 4; q.exclude = [main.player.get_rid()]
	for r in get_world_3d().direct_space_state.intersect_shape(q, 6): _hit(r.collider, c, dir, w.dmg)

func _hit(col: Object, at: Vector3, dir: Vector3, dmg: float) -> void:
	if col is ArcadeCar:
		(col as ArcadeCar).add_damage(dmg * 1.3); game.puff(at, Color("#d8d8e0"), 0.25, 0.4, 0.3)
		if (col as ArcadeCar).kind == "police": game.crime(1, "")
	elif col is Node and (col as Node).is_in_group("cop"):
		game.walkers.shoot(col, dmg, dir); game.crime(1, "")
	elif col is Node and (col as Node).is_in_group("walker"):
		game.walkers.shoot(col, dmg, dir); game.crime(1, "")
	elif col is RigidBody3D:
		(col as RigidBody3D).apply_impulse(dir * dmg * 6.0, at - (col as RigidBody3D).global_position)
	else: game.puff(at, Color("#b8b0a0"), 0.18, 0.3, 0.25)

# ---------------------------------------------------------------- negozio: schede con danno, cadenza, gittata e prezzo
func _open_shop() -> void:
	for c in _shop_ui.get_child(0).get_children(): c.queue_free()
	var row: HBoxContainer = _shop_ui.get_child(0)
	for i in LIST.size(): row.add_child(_card(i))
	_shop_ui.visible = true

func _card(i: int) -> Control:
	var w: Dictionary = LIST[i]
	var card := PanelContainer.new(); card.custom_minimum_size = Vector2(170, 250)
	var sb := StyleBoxFlat.new(); sb.bg_color = Color("#f7f1e3"); sb.border_color = Color("#2a2433"); sb.set_border_width_all(3); sb.set_corner_radius_all(10); sb.set_content_margin_all(10)
	card.add_theme_stylebox_override("panel", sb)
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 4); card.add_child(v)
	var icon := ColorRect.new(); icon.custom_minimum_size = Vector2(150, 40); icon.color = Color("#e6dcc6"); v.add_child(icon)
	var g := ColorRect.new(); g.color = w.col; g.size = Vector2(110 if w.id in ["rifle", "shotgun", "bat", "smg"] else 60, 12); g.position = Vector2(20, 14); icon.add_child(g)
	var t := Label.new(); t.text = (w.name as String).to_upper(); t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; t.add_theme_font_size_override("font_size", 17); t.add_theme_color_override("font_color", Color("#2a2433")); v.add_child(t)
	_stat(v, "DANNO", ("%sx%d" % [str(w.dmg), w.pellets]) if w.pellets > 1 else str(w.dmg), w.dmg * w.pellets / 35.0, Color("#e8524a"))
	_stat(v, "CADENZA", "%s/s" % str(w.rate), w.rate / 13.0, Color("#f2b630"))
	_stat(v, "GITTATA", "%s m" % str(w.range), w.range / 80.0, Color("#2aa89a"))
	var b := Button.new(); b.text = "Già tua" if i in owned else "Compra  € %d" % w.price; b.disabled = i in owned or game.money < w.price
	b.pressed.connect(func() -> void:
		game.money -= w.price; owned.append(i); current = i; game.show_msg("Comprato: " + w.name); _open_shop())
	v.add_child(b)
	return card

func _stat(v: VBoxContainer, name: String, val: String, f: float, col: Color) -> void:
	var h := HBoxContainer.new(); v.add_child(h)
	var a := Label.new(); a.text = name; a.size_flags_horizontal = Control.SIZE_EXPAND_FILL; a.add_theme_font_size_override("font_size", 11); a.add_theme_color_override("font_color", Color("#2a2433")); h.add_child(a)
	var b := Label.new(); b.text = val; b.add_theme_font_size_override("font_size", 11); b.add_theme_color_override("font_color", Color("#2a2433")); h.add_child(b)
	var bar := ProgressBar.new(); bar.show_percentage = false; bar.custom_minimum_size = Vector2(150, 9); bar.value = clamp(f, 0.04, 1.0) * 100.0
	var bg := StyleBoxFlat.new(); bg.bg_color = Color("#e6dcc6"); bg.set_corner_radius_all(4); bar.add_theme_stylebox_override("background", bg)
	var fg := StyleBoxFlat.new(); fg.bg_color = col; fg.set_corner_radius_all(4); bar.add_theme_stylebox_override("fill", fg)
	v.add_child(bar)

func _hud() -> void:
	var layer := CanvasLayer.new(); layer.layer = 5; add_child(layer)
	_label = Label.new(); _label.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT); _label.position = Vector2(-420, -60); _label.size = Vector2(400, 40)
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; _label.add_theme_font_size_override("font_size", 26)
	_label.add_theme_color_override("font_outline_color", Color("#1b1626")); _label.add_theme_constant_override("outline_size", 10); layer.add_child(_label)
	_shop_ui = CenterContainer.new(); _shop_ui.set_anchors_preset(Control.PRESET_FULL_RECT); _shop_ui.visible = false; layer.add_child(_shop_ui)
	var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 10); _shop_ui.add_child(row)
	_shop_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE

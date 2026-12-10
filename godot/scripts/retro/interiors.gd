class_name Interiors
extends Node3D
## Interni: davanti alla porta di una casa, di un ufficio o di un bar, E fa entrare in una stanza a cubetti (costruita lontano dal mondo).
## Dentro: sedersi su sedie, divani e sgabelli, sdraiarsi sul letto, accendere TV, computer e stereo, fotocopiare, ordinare al bar, uscire.
## Stanze e mobili li prepara tools/vox/interiors.mjs (assets/interiors/).

const ORIGIN := Vector3(0.0, 0.0, 30000.0)      # le stanze stanno qui, lontano da tutto
const DIR := "res://assets/interiors/"
const NAMES := {"home": "in casa", "office": "in ufficio", "bar": "al bar"}
const MELODY := [0, 4, 7, 12, 7, 4, 2, 5, 9, 14, 9, 5, 0, 4, 7, 11, 12, 11, 7, 4, -1, 7, 5, 4]   # semitoni sopra il Do (-1 = pausa)

var main: Node
var game: Node
var data: Dictionary = {}
var doors: Array = []
var active := false
var room: Node3D
var R: Dictionary = {}
var door: Dictionary = {}
var seated: Dictionary = {}
var screens := {}                 # id → {mi, mat, on, kind, lines, t}
var music_on := false
var _music_pos := Vector3.ZERO
var _near: Dictionary = {}
var _hint: Label
var _fade: ColorRect
var _old_zoom := 1.0
const INSIDE_SCALE := 0.78                                       # proporzioni giuste rispetto ai mobili
var _cam: Node3D
var _busy := false
var _player_audio: AudioStreamPlayer
var _gen: AudioStreamGeneratorPlayback
var _phase := 0.0
var _note_t := 0.0
var _note_i := 0
var _notes_t := 0.0
var _scan := 0
var _copies: Array = []

func setup(m: Node, g: Node) -> void:
	main = m; game = g
	if FileAccess.file_exists(DIR + "interiors.json"): data = JSON.parse_string(FileAccess.get_file_as_string(DIR + "interiors.json"))
	doors = main.city.get("doors", [])
	var layer := CanvasLayer.new(); layer.layer = 6; add_child(layer)
	_hint = Label.new(); _hint.set_anchors_preset(Control.PRESET_CENTER_BOTTOM); _hint.position = Vector2(-400, -110); _hint.size = Vector2(800, 40)
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; _hint.add_theme_font_size_override("font_size", 28)
	_hint.add_theme_color_override("font_color", Color("#fff6d8")); _hint.add_theme_color_override("font_outline_color", Color("#1b1626")); _hint.add_theme_constant_override("outline_size", 10)
	layer.add_child(_hint)
	_fade = ColorRect.new(); _fade.color = Color(0.05, 0.04, 0.07, 0.0); _fade.set_anchors_preset(Control.PRESET_FULL_RECT); _fade.mouse_filter = Control.MOUSE_FILTER_IGNORE; layer.add_child(_fade)

# ---------------------------------------------------------------- tasto E (lo chiama il giocatore): true = gestito qui
func on_interact() -> bool:
	if _busy: return true
	if not active:
		if _near.get("k", "") == "door" and main.player.car == null: enter(_near.door); return true
		return false
	if not seated.is_empty():
		var sc: String = seated.get("screen", "")
		if seated.k == "desk" or (sc != "" and seated.k == "sit"): _toggle_screen(sc); return true
		_stand(); return true
	match _near.get("k", ""):
		"exit": leave()
		"sit", "desk", "lie": _sit(_near.spot)
		"tv": _toggle_screen(_near.spot.screen)
		"stereo": _toggle_music(_near.spot)
		"copier": _copy(_near.spot)
		"use": game.show_msg(_near.spot.msg); game.health = min(100.0, game.health + float(_near.spot.get("heal", 0)))
		"order":
			var cost := int(_near.spot.get("cost", 0))
			if game.money < cost: game.show_msg("Non hai abbastanza soldi")
			else: game.money -= cost; game.show_msg(_near.spot.msg); game.health = min(100.0, game.health + float(_near.spot.get("heal", 0)))
		_: return true
	return true

# ---------------------------------------------------------------- entrare e uscire
func enter(d: Dictionary) -> void:
	var key := "%s_%d" % [d.type, int(d.get("v", 0))]
	if not data.has("rooms") or not data.rooms.has(key): return
	_busy = true; door = d
	main.stream_center_override = Vector3(float(d.x), 0.0, float(d.z))   # il mondo intorno alla porta resta caricato
	await _fade_to(1.0)
	_build(key)
	active = true
	var p: CharacterBody3D = main.player
	p.global_position = _w(R.exit.x, 0.05, R.exit.z - 0.4); p.velocity = Vector3.ZERO; p.rig.rotation.y = PI
	p.rig.scale = Vector3.ONE * INSIDE_SCALE; game.set_sharp(true)   # dentro: omino più piccolo, immagine nitida
	_old_zoom = game.zoom
	var W: float = R.W; var D: float = R.D                         # telecamera ferma sul centro della stanza, che si vede tutta
	var tall := (D * cos(deg_to_rad(20.0)) + W * sin(deg_to_rad(20.0))) * sin(deg_to_rad(35.0)) + 2.4
	var wide := W * cos(deg_to_rad(20.0)) + D * sin(deg_to_rad(20.0))
	game.zoom = max(tall * 1.2, wide * 1.15 / 1.78) / 38.0
	_cam = Node3D.new(); room.add_child(_cam); _cam.position = Vector3(0, 0.8, 0.3); game.vehicle_override = _cam
	game.cam_pos = _cam.global_position
	for n in [game.traffic, game.walkers]: if n: n.process_mode = Node.PROCESS_MODE_DISABLED
	await _fade_to(0.0)
	_busy = false

func leave() -> void:
	_busy = true
	if not seated.is_empty(): _stand()
	await _fade_to(1.0)
	_music(false)
	game.vehicle_override = null
	if room: room.queue_free(); room = null
	screens.clear(); _copies.clear()
	active = false
	var p: CharacterBody3D = main.player
	var f := Vector3(sin(float(door.rot)), 0.0, cos(float(door.rot)))
	p.global_position = Vector3(float(door.x), float(door.y) + 0.1, float(door.z)) + f * 0.8; p.velocity = Vector3.ZERO; p.rig.rotation.y = float(door.rot)
	p.rig.scale = Vector3.ONE; game.set_sharp(false)
	game.vehicle_override = null; game.zoom = _old_zoom; game.cam_pos = p.global_position
	main.stream_center_override = null
	for n in [game.traffic, game.walkers]: if n: n.process_mode = Node.PROCESS_MODE_INHERIT
	await _fade_to(0.0)
	_busy = false

func _fade_to(a: float) -> void:
	var tw := create_tween(); tw.tween_property(_fade, "color:a", a, 0.22); await tw.finished

func _w(x: float, y: float, z: float) -> Vector3: return ORIGIN + Vector3(x, y, z)

# ---------------------------------------------------------------- costruzione della stanza
func _build(key: String) -> void:
	R = data.rooms[key]
	room = Node3D.new(); room.name = "Interior"; add_child(room); room.global_position = ORIGIN
	_model(R.shell, Vector3.ZERO, 0.0)
	var body := StaticBody3D.new(); room.add_child(body)
	var W: float = R.W; var D: float = R.D
	_box(body, Vector3(0, -0.5, 0), Vector3(W + 2, 1.0, D + 2), 0.0)                      # pavimento
	_box(body, Vector3(0, 1.5, -D / 2 - 0.15), Vector3(W + 1, 3.0, 0.3), 0.0)               # pareti (anche quelle basse: non si esce scavalcando)
	_box(body, Vector3(0, 1.5, D / 2 + 0.15), Vector3(W + 1, 3.0, 0.3), 0.0)
	_box(body, Vector3(-W / 2 - 0.15, 1.5, 0), Vector3(0.3, 3.0, D + 1), 0.0)
	_box(body, Vector3(W / 2 + 0.15, 1.5, 0), Vector3(0.3, 3.0, D + 1), 0.0)
	var under := MeshInstance3D.new(); var pm := PlaneMesh.new(); pm.size = Vector2(500, 500); under.mesh = pm   # buio intorno alla stanza
	var um := StandardMaterial3D.new(); um.albedo_color = Color(0.07, 0.06, 0.09); um.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; under.material_override = um
	under.position = Vector3(0, -0.4, 0); under.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; room.add_child(under)
	for it in R.items:
		_model(it.m, Vector3(it.x, it.y, it.z), it.r)
		if it.col and data.boxes.has(it.m):
			var bx: Array = data.boxes[it.m]
			var c := Vector3((bx[0] + bx[3]) / 2.0, (bx[1] + bx[4]) / 2.0, (bx[2] + bx[5]) / 2.0)
			_box(body, Vector3(it.x, it.y, it.z) + c.rotated(Vector3.UP, it.r), Vector3(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) * 0.92, it.r)
	for l in R.lights:
		var o := OmniLight3D.new(); o.position = Vector3(l.x, l.y, l.z); o.light_color = Color("#ffd9a0"); o.light_energy = 0.9; o.omni_range = 6.5; o.shadow_enabled = false; room.add_child(o)
	for s in R.screens:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(s.w, s.h, 0.012); mi.mesh = bm
		var mat := StandardMaterial3D.new(); mat.albedo_color = Color(0.08, 0.09, 0.11); mat.roughness = 0.3; mi.material_override = mat
		mi.position = Vector3(s.x, s.y, s.z); mi.rotation.y = s.r; room.add_child(mi)
		var lines := Node3D.new(); mi.add_child(lines); lines.visible = false
		for k in (6 if s.kind == "pc" else 0):
			var ln := MeshInstance3D.new(); var lb := BoxMesh.new(); lb.size = Vector3(1, 0.022, 0.004); ln.mesh = lb
			var lm := StandardMaterial3D.new(); lm.albedo_color = Color("#e8f4ff"); lm.emission_enabled = true; lm.emission = Color("#bfe0ff"); lm.emission_energy_multiplier = 1.2; ln.material_override = lm
			ln.position = Vector3(0, s.h / 2 - 0.05 - k * 0.042, 0.008); lines.add_child(ln)
		screens[s.id] = {"mi": mi, "mat": mat, "on": false, "kind": s.kind, "lines": lines, "t": 0.0, "w": s.w}
	for pp in R.people:
		var rig := PersonRig.new(); room.add_child(rig); rig.build(main, pp.look); rig.position = Vector3(pp.x, 0, pp.z); rig.rotation.y = pp.r

func _model(m: String, pos: Vector3, r: float) -> void:
	var path: String = DIR + m + ".glb"
	if not ResourceLoader.exists(path): return
	var n: Node3D = (load(path) as PackedScene).instantiate(); room.add_child(n); main.apply_vox_materials(n)
	n.position = pos; n.rotation.y = r

func _box(body: StaticBody3D, c: Vector3, size: Vector3, r: float) -> void:
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = size.max(Vector3(0.05, 0.05, 0.05)); cs.shape = sh
	cs.position = c; cs.rotation.y = r; body.add_child(cs)

# ---------------------------------------------------------------- cosa c'è vicino e suggerimento sullo schermo
func _process(dt: float) -> void:
	if main == null or main.player == null: return
	var p: CharacterBody3D = main.player
	_near = {}
	var txt := ""
	if not active:
		if p.car == null:
			var best := 1.7
			for d in doors:
				var dx: float = p.global_position.x - float(d.x); var dz: float = p.global_position.z - float(d.z)
				if abs(dx) > best or abs(dz) > best: continue
				var dd := sqrt(dx * dx + dz * dz)
				if dd < best and abs(p.global_position.y - float(d.y)) < 1.6: best = dd; _near = {"k": "door", "door": d}
			if not _near.is_empty(): txt = "E  Entra " + NAMES.get(_near.door.type, "")
	else:
		var lp := p.global_position - ORIGIN
		if not seated.is_empty():
			var sc: String = seated.get("screen", "")
			if seated.k == "desk": txt = ("E  Spegni il computer" if screens[sc].on else "E  Accendi il computer") + "   ·   WASD  alzati"
			elif sc != "" and seated.k == "sit": txt = ("E  Spegni la TV" if screens[sc].on else "E  Accendi la TV") + "   ·   WASD  alzati"
			else: txt = "E o WASD  alzati"
		else:
			var best := 1.15
			if Vector2(lp.x - R.exit.x, lp.z - R.exit.z).length() < 1.2: _near = {"k": "exit"}; best = 0.0
			for s in R.spots:
				var dd := Vector2(lp.x - s.x, lp.z - s.z).length()
				if dd < best: best = dd; _near = {"k": s.k, "spot": s}
			match _near.get("k", ""):
				"exit": txt = "E  Esci"
				"sit": txt = "E  Siediti"
				"desk": txt = "E  Siediti alla scrivania"
				"lie": txt = "E  Sdraiati"
				"tv": txt = ("E  Spegni " if screens[_near.spot.screen].on else "E  Accendi ") + _near.spot.label
				"stereo": txt = ("E  Spegni " if music_on else "E  Accendi ") + _near.spot.label
				"copier", "use", "order": txt = "E  " + _near.spot.label
	_hint.text = txt
	if active: _animate(dt)

func _animate(dt: float) -> void:
	for id in screens:
		var s: Dictionary = screens[id]
		if not s.on: continue
		s.t += dt
		if s.kind == "tv" and s.t > 0.4:                                 # TV: inquadrature che cambiano
			s.t = 0.0; var c := Color.from_hsv(randf(), randf_range(0.35, 0.7), randf_range(0.6, 1.0)); s.mat.albedo_color = c; s.mat.emission = c
		elif s.kind == "pc" and s.t > 0.22:                              # computer: righe di testo che si scrivono
			s.t = 0.0
			for ln in (s.lines as Node3D).get_children(): (ln as MeshInstance3D).scale.x = randf_range(0.15, 0.85) * float(s.w); ln.position.x = -float(s.w) / 2.0 + 0.04 + ln.scale.x / 2.0
	if music_on:
		_fill_music()
		_notes_t -= dt
		if _notes_t <= 0.0:
			_notes_t = 0.45
			var lb := Label3D.new(); lb.text = ["♪", "♫"][randi() % 2]; lb.font_size = 64; lb.pixel_size = 0.006; lb.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			lb.modulate = Color.from_hsv(randf(), 0.6, 1.0); lb.outline_size = 10; lb.position = _music_pos + Vector3(randf_range(-0.4, 0.4), 1.3, 0.2); room.add_child(lb)
			var tw := lb.create_tween(); tw.set_parallel(); tw.tween_property(lb, "position:y", lb.position.y + 1.2, 1.6); tw.tween_property(lb, "modulate:a", 0.0, 1.6); tw.chain().tween_callback(lb.queue_free)

# ---------------------------------------------------------------- sedersi, sdraiarsi, alzarsi
func _sit(s: Dictionary) -> void:
	seated = s
	var p: CharacterBody3D = main.player
	p.sit_at("lie" if s.k == "lie" else ("desk" if s.k == "desk" else "sit"), _w(s.x, 0.0, s.z), float(s.r), float(s.get("y", 0.45)))

func _stand() -> void:
	var s := seated; seated = {}
	var cands: Array[Vector3] = []
	if s.has("sx"): cands.append(Vector3(s.sx, 0.05, s.sz))
	var f := Vector3(sin(float(s.r)), 0, cos(float(s.r))); var rt := Vector3(f.z, 0, -f.x)
	for o in [f * 0.8, -f * 0.75, rt * 0.75, -rt * 0.75, f * 1.3, rt * 1.2, -rt * 1.2]: cands.append(Vector3(s.x, 0.05, s.z) + o)
	var q := PhysicsShapeQueryParameters3D.new(); var sp := SphereShape3D.new(); sp.radius = 0.3; q.shape = sp
	var at: Vector3 = cands[0]
	for c in cands:
		q.transform = Transform3D(Basis(), ORIGIN + c + Vector3.UP * 0.9)
		if get_world_3d().direct_space_state.intersect_shape(q, 1).is_empty(): at = c; break
	main.player.stand_up(ORIGIN + at)

func stand_if_moved() -> void:                                         # lo chiama il giocatore quando si muove da seduto
	if not seated.is_empty(): _stand()

func typing() -> bool: return not seated.is_empty() and seated.k == "desk" and screens.has(seated.get("screen", "")) and screens[seated.screen].on

# ---------------------------------------------------------------- TV, computer, stereo, fotocopiatrice
func _toggle_screen(id: String) -> void:
	if not screens.has(id): return
	var s: Dictionary = screens[id]; s.on = not s.on
	var m: StandardMaterial3D = s.mat
	m.emission_enabled = s.on
	if s.on:
		var c := Color("#2a6fd8") if s.kind == "pc" else Color("#6ad0ff"); m.albedo_color = c; m.emission = c; m.emission_energy_multiplier = 1.4
		game.show_msg("Computer acceso" if s.kind == "pc" else "TV accesa")
	else: m.albedo_color = Color(0.08, 0.09, 0.11)
	(s.lines as Node3D).visible = s.on

func _toggle_music(s: Dictionary) -> void:
	_music_pos = Vector3(s.x, 0, s.z) + Vector3(sin(float(s.r)), 0, cos(float(s.r))) * 0.8
	_music(not music_on)

func _music(on: bool) -> void:
	music_on = on
	if on:
		if _player_audio == null:
			_player_audio = AudioStreamPlayer.new(); var g := AudioStreamGenerator.new(); g.mix_rate = 22050.0; g.buffer_length = 0.25; _player_audio.stream = g; _player_audio.volume_db = -14.0; add_child(_player_audio)
		_player_audio.play(); _gen = _player_audio.get_stream_playback(); _note_i = 0; _note_t = 0.0
		game.show_msg("♪ Musica!")
	elif _player_audio: _player_audio.stop(); _gen = null

func _fill_music() -> void:                                             # musichetta a onda quadra, generata al volo
	if _gen == null: return
	var n := _gen.get_frames_available()
	for i in n:
		_note_t += 1.0 / 22050.0
		if _note_t > 0.18: _note_t = 0.0; _note_i = (_note_i + 1) % MELODY.size()
		var semi: int = MELODY[_note_i]
		var v := 0.0
		if semi >= 0:
			var fr := 261.63 * pow(2.0, semi / 12.0)
			_phase = fmod(_phase + fr / 22050.0, 1.0)
			v = (0.22 if _phase < 0.5 else -0.22) * clamp(1.0 - _note_t / 0.18 * 0.7, 0.0, 1.0)
		_gen.push_frame(Vector2(v, v))

func _copy(s: Dictionary) -> void:
	_busy = true
	var base := Vector3(s.x, 0, s.z) + Vector3(sin(float(s.r)), 0, cos(float(s.r))) * 0.85   # la fotocopiatrice è davanti al punto in cui stai
	var flash := OmniLight3D.new(); flash.light_color = Color("#bfffe0"); flash.light_energy = 0.0; flash.omni_range = 2.5; flash.position = base + Vector3(0, 1.1, 0); room.add_child(flash)
	var tw := create_tween(); for k in 3: tw.tween_property(flash, "light_energy", 3.0, 0.12); tw.tween_property(flash, "light_energy", 0.0, 0.12)
	await tw.finished; flash.queue_free()
	var paper := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.21, 0.01, 0.29); paper.mesh = bm
	var pm := StandardMaterial3D.new(); pm.albedo_color = Color("#fafaf6"); paper.material_override = pm
	var r := float(s.r); var side := Vector3(cos(r + PI), 0, -sin(r + PI))
	paper.position = base + Vector3(0, 0.67 + _copies.size() * 0.012, 0) + side * 0.45; paper.rotation.y = r; room.add_child(paper); _copies.append(paper)
	var t2 := create_tween(); t2.tween_property(paper, "position", paper.position + side * 0.12, 0.35); await t2.finished
	game.show_msg("Fotocopia pronta! (%d)" % _copies.size())
	_busy = false

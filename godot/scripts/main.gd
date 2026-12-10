extends Node3D
## Scena principale: carica la città voxel (generata da tools/vox/city.mjs), luci, collisioni, insegne tradotte, Marc e la telecamera.

var CITY_DIR := "res://assets/city/"
var LOD_DIST := 30.0        # fino a qui i cubetti fini
var MID_DIST := 62.0        # poi cubetti doppi, oltre cubetti quadrupli
var FAR_DIST := 110.0
const Player := preload("res://scripts/player.gd")
const Vehicle := preload("res://scripts/vehicle.gd")
const Traffic := preload("res://scripts/traffic.gd")
const Walkers := preload("res://scripts/walkers.gd")
## auto parcheggiate guidabili: [tipo, x, z, rotazione]
const PARKED := [["sedan_teal", 27.0, 8.6, PI / 2], ["sport_red", 52.4, 45.5, PI], ["sedan_red", -50.5, -20.0, 0.0], ["suv_black", 30.0, -46.5, PI / 2]]

var city: Dictionary
var mat_vox: StandardMaterial3D
var mat_glow: StandardMaterial3D
var player: CharacterBody3D
var env: Environment
var sky_mat: ShaderMaterial
var moon: DirectionalLight3D
var lang := "it"
var shot_path := ""
var shot_view := ""
var frames := 0
var no_life := false
var no_sky := false
var no_lod := false
var fps_label: Label
var map_name := ""
var terr := {}                 # rilievi (montagne e blocchi delle mappe dell'editor): quota per metro
var terr_h := PackedFloat32Array()
@export var retro := false  # demo "retro": vista dall'alto a pixel, guida arcade, polizia (scenes/retro.tscn o --retro)
var retro_game: Node

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="): shot_path = a.substr(7)
		elif a.begins_with("--view="): shot_view = a.substr(7)
		elif a.begins_with("--lang="): lang = a.substr(7)
		elif a == "--nolife": no_life = true
		elif a == "--nosky": no_sky = true
		elif a == "--nolod": no_lod = true
		elif a == "--retro": retro = true
		elif a.begins_with("--map="): map_name = a.substr(6); retro = true
	if retro: CITY_DIR = "res://assets/island/"                         # demo retro: isole in stile costa
	if map_name != "": CITY_DIR = "res://assets/maps/%s/" % map_name     # mappa disegnata con l'editor (tools/editor)
	if retro: LOD_DIST = 0.0; MID_DIST = 320.0; FAR_DIST = 320.0     # dall'alto e a bassa risoluzione bastano i cubetti doppi
	TranslationServer.set_locale(lang)
	_setup_input()
	city = JSON.parse_string(FileAccess.get_file_as_string(CITY_DIR + "city.json"))
	_make_materials()
	_make_environment()
	_load_chunks()
	_make_water()
	_make_colliders()
	_make_lights()
	_place_signs()
	_spawn_player()
	if retro:
		retro_game = load("res://scripts/retro/retro_game.gd").new(); retro_game.name = "RetroGame"; add_child(retro_game); retro_game.setup(self)
	elif not no_life: _spawn_world_life()
	_make_hud()

# ---------------------------------------------------------------- comandi
func _setup_input() -> void:
	var keys := {
		"move_forward": [KEY_W, KEY_UP], "move_back": [KEY_S, KEY_DOWN], "move_left": [KEY_A, KEY_LEFT], "move_right": [KEY_D, KEY_RIGHT],
		"run": [KEY_SHIFT, KEY_CTRL], "jump": [KEY_SPACE], "interact": [KEY_E], "toggle_night": [KEY_N], "toggle_lang": [KEY_L], "map": [KEY_M],
	}
	for action in keys:
		if not InputMap.has_action(action): InputMap.add_action(action)
		for k in keys[action]:
			var ev := InputEventKey.new(); ev.physical_keycode = k; InputMap.action_add_event(action, ev)

func _unhandled_input(event: InputEvent) -> void:
	if retro and event.is_action_pressed("toggle_night"): return
	if event.is_action_pressed("toggle_night"): _set_night(env.background_color.v > 0.3)
	if event.is_action_pressed("toggle_lang"):
		lang = "en" if lang == "it" else "it"; TranslationServer.set_locale(lang); _place_signs()

# ---------------------------------------------------------------- materiali: colori nei vertici, parti luminose senza luce
var mat_cut: ShaderMaterial
func _make_materials() -> void:
	mat_vox = StandardMaterial3D.new()
	mat_vox.vertex_color_use_as_albedo = true
	mat_vox.roughness = 1.0
	mat_vox.metallic_specular = 0.15

	mat_glow = StandardMaterial3D.new()
	mat_glow.vertex_color_use_as_albedo = true
	mat_glow.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat_glow.albedo_color = Color(1.6, 1.6, 1.6)

## carica un modello con la sua versione semplificata (_lod) per la distanza
func load_lod(path: String, near_end := 22.0) -> Node3D:
	var root := Node3D.new()
	var a: Node3D = (load(path) as PackedScene).instantiate(); root.add_child(a); apply_vox_materials(a)
	var lp := path.replace(".glb", "_lod.glb")
	if ResourceLoader.exists(lp):
		var b: Node3D = (load(lp) as PackedScene).instantiate(); root.add_child(b); apply_vox_materials(b)
		for n in a.find_children("*", "MeshInstance3D", true, false): n.visibility_range_end = near_end; n.visibility_range_end_margin = 1.0
		for n in b.find_children("*", "MeshInstance3D", true, false): n.visibility_range_begin = near_end; n.visibility_range_begin_margin = 1.0; n.visibility_range_end = FAR_DIST
	return root

func apply_vox_materials(root: Node) -> void:
	for n in root.find_children("*", "MeshInstance3D", true, false):
		var mi := n as MeshInstance3D
		for i in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(i)
			mi.set_surface_override_material(i, mat_glow if m and m.resource_name == "glow" else (mat_cut if mat_cut and root.name == "City" or (mat_cut and root.get_parent() and root.get_parent().name == "City") else mat_vox))

# ---------------------------------------------------------------- cielo, nebbia, luna, alone sulle luci
func _make_environment() -> void:
	env = Environment.new()
	sky_mat = ShaderMaterial.new(); sky_mat.shader = load("res://scripts/sky.gdshader")
	var sky := Sky.new(); sky.sky_material = sky_mat; sky.radiance_size = Sky.RADIANCE_SIZE_32; sky.process_mode = Sky.PROCESS_MODE_QUALITY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	env.sky = sky; env.background_mode = Environment.BG_COLOR if no_sky else Environment.BG_SKY
	env.fog_sky_affect = 0.25
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.fog_enabled = true
	env.glow_enabled = true
	env.glow_intensity = 0.7
	env.glow_bloom = 0.05
	env.glow_hdr_threshold = 1.0
	var we := WorldEnvironment.new(); we.environment = env; add_child(we)
	moon = DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-55, -35, 0)
	moon.shadow_enabled = true
	moon.directional_shadow_max_distance = 55.0
	moon.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	moon.shadow_bias = 0.08
	moon.shadow_normal_bias = 2.5
	add_child(moon)
	var md := moon.global_transform.basis.z; md.y = 0.0; md = md.normalized(); md.y = 0.42
	sky_mat.set_shader_parameter("moon_dir", md.normalized())
	_set_night(true)

func _set_night(on: bool) -> void:
	if on:
		env.background_color = Color("#141a28"); env.ambient_light_color = Color("#9aaee0"); env.ambient_light_energy = 0.42
		env.fog_light_color = Color("#1a2132"); env.fog_density = 0.016; env.tonemap_exposure = 1.15
		moon.light_color = Color("#9fb4ff"); moon.light_energy = 0.75; env.glow_intensity = 0.7
	else:
		env.background_color = Color("#9fc8ef"); env.ambient_light_color = Color("#dfeaff"); env.ambient_light_energy = 0.9
		env.fog_light_color = Color("#b8d4ee"); env.fog_density = 0.006; env.tonemap_exposure = 1.0
		moon.light_color = Color("#fff2dc"); moon.light_energy = 2.2; env.glow_intensity = 0.2
	sky_mat.set_shader_parameter("day", 0.0 if on else 1.0)
	for l in get_tree().get_nodes_in_group("street_light"): l.visible = on

# ---------------------------------------------------------------- città
func _load_chunks() -> void:
	var holder := Node3D.new(); holder.name = "City"; add_child(holder)
	_city_holder = holder
	if retro and not no_lod:                                         # vista dall'alto: si caricano solo i blocchi vicini (vedi _stream_chunks)
		for c in city.chunks:
			var p := (c as String).split("_")
			if p.size() == 3: _stream_all[c] = Vector2((float(p[1]) + 0.5) * 32.0, (float(p[2]) + 0.5) * 32.0)
			else: _add_chunk(c, load(CITY_DIR + c + ".glb"))
		var sp: Dictionary = city.markers.spawn
		_stream_chunks(Vector2(sp.x, sp.z), true)
		return
	for c in city.chunks: _add_chunk(c, load(CITY_DIR + c + ".glb"))

func _add_chunk(c: String, scn: PackedScene) -> Node:
		var inst := scn.instantiate(); _city_holder.add_child(inst)
		apply_vox_materials(inst)
		for n in inst.find_children("*", "MeshInstance3D", true, false):
			var mi := n as MeshInstance3D
			# livello di dettaglio: da vicino i blocchi "near" (cubetti fini), da lontano i "far" (cubetti doppi); oltre la nebbia niente
			if no_lod:
				if not c.begins_with("near_") and not c.begins_with("chunk_") and not c.begins_with("ground_"): mi.visible = false
			elif c.begins_with("near_"):
				mi.visibility_range_end = LOD_DIST; mi.visibility_range_end_margin = 2.0
				if retro: mi.visible = false                     # vista a pixel: i cubetti fini non si vedrebbero
			elif retro and c.begins_with("far_"): mi.visible = false
			elif retro and c.begins_with("far2_"): mi.visibility_range_end = MID_DIST     # vista retro: cubetti da 25 cm, colori medi (pareti pulite, niente puntinato)
			elif c.begins_with("far_"): mi.visibility_range_begin = LOD_DIST; mi.visibility_range_begin_margin = 2.0; mi.visibility_range_end = MID_DIST; mi.visibility_range_end_margin = 3.0
			elif c.begins_with("far2_"): mi.visibility_range_begin = MID_DIST; mi.visibility_range_begin_margin = 3.0; mi.visibility_range_end = FAR_DIST; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			else: mi.visibility_range_end = FAR_DIST
			if c.begins_with("ground_"): mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		return inst

# ---------------------------------------------------------------- caricamento a blocchi: solo quelli vicini a chi guarda, gli altri si tolgono
var _city_holder: Node3D
var _stream_all := {}          # nome del blocco → centro (x, z)
var _stream_live := {}         # blocchi caricati → nodo
var _stream_wait := {}         # blocchi in caricamento (in un altro thread)
var _stream_t := 0.0
var stream_center_override = null   # interni: si tiene caricato il mondo intorno alla porta

func _stream_radius() -> float:
	var z: float = retro_game.zoom if retro_game else 1.0
	return 70.0 * max(z, 1.0) + 45.0

func _stream_chunks(center: Vector2, now := false) -> void:
	var rad := _stream_radius()
	for c in _stream_all:
		var d: float = (_stream_all[c] as Vector2).distance_to(center)
		if d < rad and not _stream_live.has(c) and not _stream_wait.has(c):
			if now: _stream_live[c] = _add_chunk(c, load(CITY_DIR + c + ".glb"))
			else: ResourceLoader.load_threaded_request(CITY_DIR + c + ".glb"); _stream_wait[c] = true
		elif d > rad + 40.0 and _stream_live.has(c):
			(_stream_live[c] as Node).queue_free(); _stream_live.erase(c)
	for c in _stream_wait.keys():
		var st := ResourceLoader.load_threaded_get_status(CITY_DIR + c + ".glb")
		if st == ResourceLoader.THREAD_LOAD_LOADED:
			_stream_wait.erase(c)
			var scn: PackedScene = ResourceLoader.load_threaded_get(CITY_DIR + c + ".glb")
			if (_stream_all[c] as Vector2).distance_to(center) < rad + 40.0: _stream_live[c] = _add_chunk(c, scn)
		elif st != ResourceLoader.THREAD_LOAD_IN_PROGRESS: _stream_wait.erase(c)

func _stream_tick(dt: float) -> void:
	if _stream_all.is_empty(): return
	_stream_t -= dt
	if _stream_t > 0.0 and _stream_wait.is_empty(): return
	_stream_t = 0.25
	var p: Vector3
	if stream_center_override != null: p = stream_center_override
	elif retro_game and retro_game.cam: p = retro_game.cam_pos
	elif player: p = player.global_position
	else: return
	_stream_chunks(Vector2(p.x, p.z))

## mare intorno alla città: un grande piano con lo shader dell'acqua, mezzo metro sotto la banchina
func _make_water() -> void:
	var mi := MeshInstance3D.new(); var pm := PlaneMesh.new(); pm.size = Vector2(1600, 1600); mi.mesh = pm
	var sm := ShaderMaterial.new(); sm.shader = load("res://scripts/water.gdshader"); mi.material_override = sm
	mi.position = Vector3(150 if retro else 0, -0.55, 0)
	if city.has("surface"):                                          # mare centrato sul mondo, grande abbastanza per qualsiasi mappa
		var sf: Dictionary = city.surface
		mi.position = Vector3(float(sf.x0) + float(sf.w) / 2.0, -0.55, float(sf.z0) + float(sf.h) / 2.0); pm.size = Vector2(max(1600.0, float(sf.w) + 900.0), max(1600.0, float(sf.h) + 900.0))
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; mi.name = "Water"
	add_child(mi)

func _make_colliders() -> void:
	var body := StaticBody3D.new(); body.name = "CityCollision"; add_child(body)
	for b in city.colliders:
		var cs := CollisionShape3D.new(); var sh := BoxShape3D.new()
		sh.size = Vector3(max(b.sx, 0.05), max(b.sy, 0.05), max(b.sz, 0.05)); cs.shape = sh
		cs.position = Vector3(b.x, b.y, b.z); cs.rotation = Vector3(b.get("p", 0.0), b.get("r", 0.0), 0.0)
		if b.has("h"):                                   # edificio: corpo a parte, così l'auto sa contro cosa ha sbattuto (e la casa si rovina)
			var hb := StaticBody3D.new(); hb.add_to_group("building"); hb.set_meta("wall", Color.hex((int(b.h) << 8) | 0xff))
			hb.position = cs.position; hb.rotation = cs.rotation; cs.position = Vector3.ZERO; cs.rotation = Vector3.ZERO
			hb.set_meta("size", sh.size); hb.add_child(cs); body.add_child(hb)
		else: body.add_child(cs)
	var t = city.get("terrain")
	if t is Dictionary:                                  # rilievi: un'unica superficie di collisione a griglia (1 m)
		terr = t; terr_h.resize(int(t.w) * int(t.h))
		for i in terr_h.size(): terr_h[i] = float(t.d[i]) / 100.0
		var hs := HeightMapShape3D.new(); hs.map_width = int(t.w); hs.map_depth = int(t.h); hs.map_data = terr_h
		var tc := CollisionShape3D.new(); tc.shape = hs; tc.position = Vector3(float(t.x0) + (float(t.w) - 1.0) / 2.0, 0.0, float(t.z0) + (float(t.h) - 1.0) / 2.0)
		var tb := StaticBody3D.new(); tb.name = "TerrainCollision"; add_child(tb); tb.add_child(tc)   # corpo a parte: insieme alle scatole Jolt lo scarterebbe (troppe sotto-forme)

# quota del terreno (0.5 in piano; sui rilievi interpolata dalla griglia)
func ground_y(x: float, z: float) -> float:
	if terr.is_empty(): return 0.5
	var fx := x - float(terr.x0); var fz := z - float(terr.z0); var i := int(floor(fx)); var j := int(floor(fz)); var w := int(terr.w)
	if i < 0 or j < 0 or i >= w - 1 or j >= int(terr.h) - 1: return 0.5
	var u := fx - i; var v := fz - j; var k := i + j * w
	return max(0.5, terr_h[k] * (1 - u) * (1 - v) + terr_h[k + 1] * u * (1 - v) + terr_h[k + w] * (1 - u) * v + terr_h[k + w + 1] * u * v)

func _make_lights() -> void:
	for l in city.lights:
		var o := OmniLight3D.new()
		o.position = Vector3(l.x, l.y, l.z); o.light_color = Color(l.color); o.light_energy = l.energy; o.omni_range = l.range
		o.omni_attenuation = 1.6; o.distance_fade_enabled = true; o.distance_fade_begin = 60.0; o.distance_fade_length = 15.0
		o.add_to_group("street_light"); add_child(o)

var _signs_holder: Node3D
func _place_signs() -> void:
	if _signs_holder: _signs_holder.queue_free()
	_signs_holder = Node3D.new(); _signs_holder.name = "Signs"; add_child(_signs_holder)
	for s in city.signs:
		var path := "res://assets/signs/%s_%s.glb" % [s.key, lang]
		if not ResourceLoader.exists(path): path = "res://assets/signs/%s_it.glb" % s.key
		var inst: Node3D = (load(path) as PackedScene).instantiate()
		apply_vox_materials(inst)
		var pivot := Node3D.new(); pivot.position = Vector3(s.x, s.y, s.z); pivot.rotation.y = s.rot; _signs_holder.add_child(pivot)
		pivot.add_child(inst)
		var aabb := _aabb(inst)
		inst.position = Vector3(-aabb.get_center().x, -aabb.size.y * 0.5, 0.0)   # insegna centrata sul punto indicato

func _aabb(n: Node) -> AABB:
	var out := AABB(); var first := true
	for m in n.find_children("*", "MeshInstance3D", true, false):
		var a: AABB = (m as MeshInstance3D).get_aabb()
		if first: out = a; first = false
		else: out = out.merge(a)
	return out

# ---------------------------------------------------------------- Marc
func _spawn_player() -> void:
	player = Player.new(); player.name = "Marc"; add_child(player)
	player.fixed_view = retro
	player.setup(self, "marc")
	if retro: var sp: Dictionary = city.markers.spawn; player.global_position = Vector3(sp.x, sp.y + 0.1, sp.z); player.set_facing(0.0); return
	var m: Dictionary = city.markers.train_platform
	player.global_position = Vector3(m.x, m.y + 0.1, m.z)
	player.set_facing(m.rot)

# ---------------------------------------------------------------- vita in città: traffico, passanti, auto parcheggiate, bidoni
func _spawn_world_life() -> void:
	var tr_node := Traffic.new(); tr_node.name = "Traffic"; add_child(tr_node); tr_node.setup(self, 18)
	var wk := Walkers.new(); wk.name = "Walkers"; add_child(wk); wk.setup(self, 16)
	await get_tree().physics_frame
	for p in PARKED:
		var v: VehicleBody3D = Vehicle.new(); v.name = "Car_" + p[0]; add_child(v); v.setup(self, p[0])
		v.global_transform = Transform3D(Basis(Vector3.UP, p[3]), Vector3(p[1], _ground_at(p[1], p[2]) + 0.05, p[2]))
	for pr in city.props:
		if pr.kind != "bin": continue
		var rb := RigidBody3D.new(); rb.mass = 12.0; add_child(rb)
		var m: Node3D = (load("res://assets/models/bin.glb") as PackedScene).instantiate(); rb.add_child(m); apply_vox_materials(m)
		var a := _aabb(m); m.position = Vector3(-a.get_center().x, -a.position.y, -a.get_center().z)
		var cs := CollisionShape3D.new(); var bx := BoxShape3D.new(); bx.size = a.size; cs.shape = bx; cs.position.y = a.size.y / 2.0; rb.add_child(cs)
		rb.global_position = Vector3(pr.x, _ground_at(pr.x, pr.z) + 0.02, pr.z)

## quota del terreno in un punto (raggio verso il basso sulle collisioni della città)
func _ground_at(x: float, z: float) -> float:
	if not terr.is_empty(): return ground_y(x, z)
	var q := PhysicsRayQueryParameters3D.create(Vector3(x, 3.0, z), Vector3(x, -5, z))
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	return hit.position.y if hit else 0.5

# ---------------------------------------------------------------- barra di gioco minima (per ora: FPS e suggerimento comandi)
func _make_hud() -> void:
	var layer := CanvasLayer.new(); add_child(layer)
	fps_label = Label.new(); fps_label.position = Vector2(12, 10); fps_label.add_theme_font_size_override("font_size", 18); layer.add_child(fps_label)
	var hint := Label.new(); hint.text = tr("ui.hint.move") + "  ·  " + tr("ui.hint.car")
	if retro: hint.text = "WASD muovi · E sali/scendi · Spazio freno a mano · Shift corri · rotella zoom"
	hint.add_theme_color_override("font_outline_color", Color.BLACK); hint.add_theme_constant_override("outline_size", 6); hint.anchor_top = 1.0; hint.anchor_bottom = 1.0; hint.position = Vector2(12, -36)
	hint.add_theme_font_size_override("font_size", 16); layer.add_child(hint)

func _process(_dt: float) -> void:
	_stream_tick(_dt)
	frames += 1
	if fps_label and frames % 15 == 0:
		fps_label.text = "FPS %d · draw call %d" % [Engine.get_frames_per_second(), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)]
	if shot_path != "":
		if retro and frames % 60 == 0: print("FPS f=%d fps=%d prims=%d" % [frames, Engine.get_frames_per_second(), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)])
		if frames == 2 and not retro: _apply_shot_view()
		if shot_view in ["step", "drive", "rdrive", "rwanted", "rwalk", "rshop", "rchain", "rbridge", "rtrain", "rcross", "rcity", "rrally", "relev", "rhouse", "rbin", "rloop", "rpier", "rplane", "rcops", "rshow", "rdune", "rjump", "rmap", "rtraffic", "rbeach", "rgrass", "rsigns", "rfield", "rhill", "rinside", "rdoor"]: _run_test()
		var burst := _burst_n()
		if burst > 0 and frames % 4 == 0 and frames >= 90 and frames < 90 + burst * 4: _save_burst()
		if frames == {"rchain": 150, "rtrain": 330, "rcross": 250, "rrally": 330, "relev": 300, "rhouse": 340, "rbin": 260, "rloop": 1500, "rpier": 300, "rplane": 110, "rcops": 900, "rshow": 120, "rdune": 200, "rjump": 200, "rmap": 90, "rtraffic": 3000, "rbeach": 200, "rgrass": 170, "rsigns": 90, "rhill": 330, "rinside": 200, "rdoor": 140}.get(shot_view, 240): _take_shot()

func _apply_shot_view() -> void:
	match shot_view:
		"overview": player.cam_override(Vector3(-28, 30, 30), Vector3(0, 2, -2))
		"street": player.cam_override(Vector3(4.5, 2.4, -2.5), Vector3(12, 1.8, -9))
		"alley": player.cam_override(Vector3(-4.8, 2.3, 16.8), Vector3(-14, 1.5, 16.8))
		"platform": player.cam_override(Vector3(44.5, 9.5, 20), Vector3(48.5, 6.5, 34))
		"stairs": player.cam_override(Vector3(43.0, 3.0, 49.0), Vector3(49.5, 3.5, 38))
		"sea": player.cam_override(Vector3(-30, 9, 58), Vector3(-10, 0, 30))
		"nw": player.cam_override(Vector3(-30, 14, -10), Vector3(-60, 2, -45))
		"tower": player.cam_override(Vector3(-20, 34, -30), Vector3(27, 30, -12))
		"carfront": player.cam_override(Vector3(22.0, 1.4, 6.0), Vector3(27, 0.7, 8.6))
		"night_day": _set_night(false)

## prove automatiche: "step" = Marc sale sul marciapiede camminando; "drive" = sale in auto e accelera
func _run_test() -> void:
	if shot_view == "rdrive" or shot_view == "rwanted":
		if frames == 30:
			var best: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if best == null or c.global_position.distance_to(player.global_position) < best.global_position.distance_to(player.global_position): best = c
			player.global_position = best.global_position + Vector3.UP * 0.5; player._try_enter_car(); print("RDRIVE car=", player.car)
		if frames == 40: Input.action_press("move_forward")
		if frames == 120: Input.action_press("move_left"); Input.action_press("jump")
		if frames == 150: Input.action_release("jump")
		if frames == 170: Input.action_release("move_left")
		if shot_view == "rwanted" and frames == 10: retro_game.crime(3, "")
		if frames == 100:
			var cnt := {}
			for n in get_tree().root.find_children("*", "", true, false):
				var k: String = n.get_class() + ("/" + (n.get_script() as Script).resource_path.get_file() if n.get_script() else "")
				cnt[k] = cnt.get(k, 0) + 1
			var ks := cnt.keys(); ks.sort_custom(func(a, b): return cnt[a] > cnt[b])
			for k in ks.slice(0, 14): print("NODI ", k, " ", cnt[k])
		if player.car and frames % 20 == 0: print("RDRIVE f=%d pos=%s v=%.1f slip=%.1f police=%d" % [frames, player.car.global_position, player.car.linear_velocity.length(), player.car.slip, retro_game.police.size()])
	if shot_view == "rbridge":
		if frames == 30:
			var best: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if best == null or c.global_position.distance_to(player.global_position) < best.global_position.distance_to(player.global_position): best = c
			best.global_transform = Transform3D(Basis(Vector3.UP, PI / 2.0), Vector3(48, 0.9, 1.8)); (best as RigidBody3D).linear_velocity = Vector3.ZERO
			player.global_position = best.global_position + Vector3.UP * 0.5; player._try_enter_car()
		if frames == 40: Input.action_press("move_forward")
		if player.car and frames % 20 == 0: print("RBRIDGE f=%d pos=%s v=%.1f" % [frames, player.car.global_position, player.car.linear_velocity.length()])
	if shot_view == "rtrain":
		if frames == 20: var m: Dictionary = city.markers.station_A; player.global_position = Vector3(m.x, 0.9, m.z)
		if frames == 24 and not OS.get_cmdline_user_args().has("--noboard"):
			var ev := InputEventAction.new(); ev.action = "interact"; ev.pressed = true; Input.parse_input_event(ev)
		if frames % 30 == 0: print("RTRAIN f=%d riding=%s s=%.1f player=%s closed=%s" % [frames, retro_game.train.riding, retro_game.train.s, player.global_position, retro_game.train.crossings.map(func(c): return c.closed)])
	if shot_view == "rcross":
		if frames == 21 and OS.get_cmdline_user_args().has("--notrain"): retro_game.train.process_mode = Node.PROCESS_MODE_DISABLED
		if frames == 21 and OS.get_cmdline_user_args().has("--nohide"): for n in retro_game.train.cars: n.visible = false
		if frames == 20: var c: Dictionary = retro_game.train.crossings[0]; player.global_position = c.pos + Vector3(0, 0.4, 0) + (c.dir as Vector3).cross(Vector3.UP) * 7.0
		if frames % 30 == 0: print("RCROSS f=%d closed=%s angle=%.2f" % [frames, retro_game.train.crossings[0].closed, retro_game.train.crossings[0].angle])
	if shot_view in ["rcity", "rrally", "relev", "rhouse", "rbin"]:
		if frames == 30:
			var car: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if car == null or c.global_position.distance_to(player.global_position) < car.global_position.distance_to(player.global_position): car = c
			var at := Vector3(-185, 0.9, -40); var yaw := 0.0
			match shot_view:
				"rrally":
					var m: Dictionary = city.markers.rally; at = Vector3(m.x, 0.9, m.z); yaw = m.rot
					for c in get_tree().get_nodes_in_group("drivable"): if c.kind == "sport_red" and c.global_position.distance_to(at) < 30.0: car = c
				"relev": at = Vector3(-246, 0.9, -28.0 + 1.75); yaw = PI / 2.0
				"rhouse":                                  # il palazzo più vicino a un incrocio della città C: l'auto parte dall'incrocio e ci punta contro
					var bestd := 1e9; var tb: Node3D = null; var tn := Vector3.ZERO
					for b in get_tree().get_nodes_in_group("building"):
						if b.global_position.x > -150.0: continue
						for n in retro_game.traffic.nodes:
							var dd: float = Vector2(b.global_position.x - n.x, b.global_position.z - n.z).length()
							if dd > 12.0 and dd < bestd and n.z > b.global_position.z + 6.0 and abs(n.x - b.global_position.x) < 4.0: bestd = dd; tb = b; tn = n
					var dir := tb.global_position - tn; dir.y = 0.0; dir = dir.normalized()
					at = tn + Vector3.UP * 0.4; yaw = atan2(dir.x, dir.z)
					print("RHOUSE target=", tb.global_position, " size=", tb.get_meta("size"), " from=", tn)
					set_meta("house", tb)
				"rbin":
					var n0: Vector3 = retro_game.traffic.nodes[0]; var n1: Vector3 = retro_game.traffic.nodes[retro_game.traffic.nbr[0][0]]
					var dir := (n1 - n0); dir.y = 0.0; dir = dir.normalized()
					at = n0 + dir * 3.0 + Vector3.UP * 0.4; yaw = atan2(dir.x, dir.z)
					var bins := get_tree().get_nodes_in_group("prop")
					for k in 3: (bins[k] as RigidBody3D).global_position = at + dir * (14.0 + k * 3.0) + Vector3(dir.z, 0, -dir.x) * (k - 1) * 0.6
					set_meta("bins", bins.slice(0, 3))
			if shot_view == "rcity":
				player.global_position = at
				for k in city.cars: print("COLORE ", k, " modello=", retro_game.car_color(k).to_html(false), " vecchio=", retro_game.CAR_COLORS.get(k, Color.GRAY).to_html(false))
			else:
				car.global_transform = Transform3D(Basis(Vector3.UP, yaw), at); (car as RigidBody3D).linear_velocity = Vector3.ZERO
				player.global_position = car.global_position + Vector3.UP * 0.5; player._try_enter_car()
		if frames == 40 and shot_view != "rcity": Input.action_press("move_forward")
		if frames == 250 and shot_view == "rhouse": Input.action_release("move_forward"); Input.action_press("move_back")
		if shot_view == "rbin" and frames % 20 == 0 and has_meta("bins"): print("  bidoni ", get_meta("bins").map(func(b): return "%s v=%.1f" % [b.global_position, b.linear_velocity.length()]))
		if shot_view == "rhouse" and frames % 20 == 0 and has_meta("house"): print("  casa dmg=", get_meta("house").get_meta("dmg", 0))
		if player.car and frames % 20 == 0: print("%s f=%d pos=%s v=%.1f top=%.0f" % [shot_view.to_upper(), frames, player.car.global_position, player.car.linear_velocity.length(), player.car.top_speed])
	if shot_view == "rpier":                     # un pontile rivolto a nord: Marc parte da terra e ci cammina sopra fino in fondo
		if frames == 20:
			for b in city.colliders:
				if b.sx == 4 and b.sy == 0.5 and abs(sin(b.get("r", 0.0))) < 0.12:
					var o := Vector3(sin(b.r), 0, cos(b.r))
					player.global_position = Vector3(b.x, 1.0, b.z) - o * (b.sz / 2.0 + 2.0); set_meta("pier_n", o.z < 0.0); print("RPIER pier=", Vector3(b.x, b.y, b.z), " len=", b.sz); break
		if frames == 40: Input.action_press("move_forward" if get_meta("pier_n", true) else "move_back")
		if frames % 20 == 0: print("RPIER f=%d pos=%s" % [frames, player.global_position])
	if shot_view == "rtraffic":                  # traffico lasciato andare da solo: quante auto si rovinano o si perdono
		if frames == 5: retro_game.tlog = true
		if frames % 300 == 0:
			var dmg := 0; var dead := 0; var lost := 0; var off := 0; var moving := 0
			for c in retro_game.traffic.mine:
				if not is_instance_valid(c): continue
				if c.damage > 0.0: dmg += 1
				if c.dead or c.burning > 0.0: dead += 1
				if c.brain == null: lost += 1
				if c.linear_velocity.length() > 2.0: moving += 1
				elif frames % 900 == 0 and c.brain: print("  STOP %s pos=%s why=%s turning=%s" % [c.kind, c.global_position.snapped(Vector3.ONE*0.1), c.brain.why, c.brain.turning])
			print("RTRAFFIC f=%d cars=%d damaged=%d burning=%d lost=%d moving=%d" % [frames, retro_game.traffic.mine.size(), dmg, dead, lost, moving])
	if shot_view == "rbeach" and frames == 30:    # Marc cammina sulla spiaggia: impronte
		for r in 400:
			var q := player.global_position + Vector3(randf_range(-120, 120), 0, randf_range(-80, 80))
			if retro_game.surface_at(q) == 2 and retro_game.surface_at(q + Vector3(6, 0, 0)) == 2 and retro_game.surface_at(q + Vector3(-1, 0, 0)) == 2:
				player.global_position = Vector3(q.x, 1.0, q.z); break
	if shot_view == "rbeach" and frames == 45: Input.action_press("move_right")
	if shot_view == "rbeach" and frames == 120: Input.action_release("move_right"); Input.action_press("move_forward")
	if shot_view == "rgrass":                    # auto che taglia per un prato: scie sull'erba
		if frames == 30:
			var best: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if best == null or c.global_position.distance_to(player.global_position) < best.global_position.distance_to(player.global_position): best = c
			player.global_position = best.global_position + Vector3.UP * 0.5; player._try_enter_car()
		if frames == 34 and player.car:
			for r in 2000:
				var q := Vector3(randf_range(-380, -270), 0, randf_range(-140, 100))
				var ok := true
				for k in 14: if retro_game.surface_at(q + Vector3(0, 0, -k * 2.5)) != 1: ok = false
				if ok: player.car.global_transform = Transform3D(Basis(Vector3.UP, PI), Vector3(q.x, 1.2, q.z)); player.car.linear_velocity = Vector3.ZERO; break
		if frames == 40: Input.action_press("move_forward")
		if frames == 110: Input.action_press("move_left")
		if frames % 20 == 0 and player.car: print("RGRASS f=%d pos=%s v=%.1f surf=%d trails=%d" % [frames, player.car.global_position, player.car.linear_velocity.length(), retro_game.surface_at(player.car.global_position), retro_game._trail_i])
	if shot_view == "rfield":                    # Marc cammina in un prato aperto (nessuna ombra intorno): il colore deve restare uguale
		if frames == 30:
			for r in 4000:
				var q := Vector3(randf_range(-380, -270), 0, randf_range(-140, 100))
				var ok := true
				for k in 30: if retro_game.surface_at(q + Vector3(k * 1.0 - 15.0, 0, -10.0 + (k % 6) * 4.0)) != 1: ok = false
				if ok: player.global_position = Vector3(q.x - 12.0, 1.0, q.z); break
		if frames == 60: Input.action_press("move_right")
		if frames == 110: Input.action_press("move_forward")
	if shot_view == "rsigns" and frames == 30:    # davanti a un'insegna: --sign=NOME (ARMERIA se non indicata)
		var want := "ARMERIA"
		for a in OS.get_cmdline_user_args(): if a.begins_with("--sign="): want = a.substr(7)
		for lb in city.labels:
			if lb.text == want: player.global_position = Vector3(lb.x, 1.0, lb.z) + Vector3(sin(deg_to_rad(20.0)), 0, cos(deg_to_rad(20.0))) * 7.0; break
		for a in OS.get_cmdline_user_args():
			if a.begins_with("--at="): var xz := a.substr(5).split(","); player.global_position = Vector3(float(xz[0]), ground_y(float(xz[0]), float(xz[1])) + 1.5, float(xz[1]))
			if a.begins_with("--zoom="): retro_game.zoom = float(a.substr(7))
	if shot_view == "rsigns" and frames == 80: print("PLAYER ", player.global_position, " terreno ", ground_y(player.global_position.x, player.global_position.z))
	if shot_view == "rdoor":                     # porta vera: --type=home|office|bar; Marc davanti alla prima porta di quel tipo, poi E
		var want := "bar"
		for a in OS.get_cmdline_user_args(): if a.begins_with("--type="): want = a.substr(7)
		var ig: Interiors = retro_game.interiors
		if frames == 30:
			for d in ig.doors:
				if d.type == want: player.global_position = Vector3(d.x, d.y + 0.2, d.z) + Vector3(sin(d.rot), 0, cos(d.rot)) * 0.6; print("PORTA ", d); break
		if frames == 60: print("DAVANTI hint=", ig._hint.text); _take_shot_named("_fuori")
		if frames == 70: ig.on_interact()
		if frames == 130: print("DENTRO active=", ig.active, " hint=", ig._hint.text)
	if shot_view == "rinside":                   # interni: --room=home_0 (o office_1, bar_2...) --act=sit|desk|tv|lie|stereo|copier
		var room := "home_0"; var act := ""
		for a in OS.get_cmdline_user_args():
			if a.begins_with("--room="): room = a.substr(7)
			if a.begins_with("--act="): act = a.substr(6)
		var ig: Interiors = retro_game.interiors
		if frames == 30:
			var parts := room.split("_"); ig.enter({"type": parts[0], "v": int(parts[1]), "x": player.global_position.x, "y": player.global_position.y, "z": player.global_position.z, "rot": 0.0})
		if frames == 80 and act != "":
			for s in ig.R.spots:
				if s.k == act or (act == "sofa" and s.k == "sit" and s.has("screen")):
					player.global_position = Interiors.ORIGIN + Vector3(s.x, 0.1, s.z); break
		if frames == 90 and act != "": print("NEAR ", ig._near.get("k", ""), " hint=", ig._hint.text); ig.on_interact()
		if frames == 120 and act in ["desk", "sofa"]: ig.on_interact()
		if frames == 150: print("HINT ", ig._hint.text, " pose=", player.pose)
	if shot_view == "rhill":                     # rilievi: auto messa sulla strada più vicina a --at=x,z, guida in avanti (sale o scende)
		if frames == 30:
			var at := Vector2.ZERO
			for a in OS.get_cmdline_user_args(): if a.begins_with("--at="): var xz := a.substr(5).split(","); at = Vector2(float(xz[0]), float(xz[1]))
			var bp: Array = []; var bd := 1e9; var dir := Vector3.FORWARD
			for e in city.road_graph.edges:
				var pts: Array = e[2]
				for i in pts.size() - 1:
					var d := at.distance_to(Vector2(pts[i][0], pts[i][1]))
					if d < bd: bd = d; bp = pts[i]; dir = Vector3(pts[i + 1][0] - pts[i][0], 0, pts[i + 1][1] - pts[i][1]).normalized()
			var best: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if best == null or c.global_position.distance_to(player.global_position) < best.global_position.distance_to(player.global_position): best = c
			var y: float = bp[2] if bp.size() > 2 else 0.5
			best.global_transform = Transform3D(Basis(Vector3.UP, atan2(dir.x, dir.z)), Vector3(bp[0] + dir.z * 2.0, y + 0.8, bp[1] - dir.x * 2.0))
			player.global_position = best.global_position + Vector3.UP * 0.5; player._try_enter_car()
		if frames == 45: Input.action_press("move_forward")
		if frames == 150: Input.action_release("move_forward")
		if player.car and frames % 15 == 0: print("RHILL f=%d pos=%s terreno=%.2f v=%.1f" % [frames, player.car.global_position, ground_y(player.car.global_position.x, player.car.global_position.z), player.car.linear_velocity.length()])
	if shot_view == "rmap" and frames == 60: retro_game.map_view.toggle()
	if shot_view == "rplane":
		if frames == 20: var m: Dictionary = city.markers.seaplane_dock_A; player.global_position = Vector3(m.x, 0.9, m.z)
		if frames == 24: var ev := InputEventAction.new(); ev.action = "interact"; ev.pressed = true; Input.parse_input_event(ev)
		if frames == 30: Input.action_press("move_forward")
		if frames == 150: Input.action_press("jump")
		if frames == 300: Input.action_release("jump"); Input.action_press("move_left")
		if frames % 20 == 0 and not retro_game.seaplanes.riding.is_empty(): var r: Dictionary = retro_game.seaplanes.riding; print("RPLANE f=%d pos=%s speed=%.1f alt=%.1f air=%s" % [frames, (r.node as Node3D).global_position, r.speed, r.alt, r.air])
	if shot_view == "rcops":
		if frames == 30:
			var best: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"):
				if best == null or c.global_position.distance_to(player.global_position) < best.global_position.distance_to(player.global_position): best = c
			player.global_position = best.global_position + Vector3.UP * 0.5; player._try_enter_car(); retro_game.crime(2, "")
		if frames == 40: retro_game._spawn_police()
		if frames % 60 == 0: print("RCOPS f=%d health=%.0f wanted=%d police=%d cops=%d" % [frames, retro_game.health, retro_game.wanted, retro_game.police.size(), get_tree().get_nodes_in_group("cop").size()]); for c in retro_game.police: if is_instance_valid(c): print("   ", c.kind, " d=%.0f v=%.1f brain=%s unl=%s" % [c.global_position.distance_to(player.global_position), c.speed(), c.brain != null, c.has_meta("unloaded")])
	if shot_view == "rshow":
		if frames == 30:
			retro_game.zoom = 0.45
			var m: Dictionary = city.markers.rally
			var p0 := Vector3(m.x, 0.5, m.z) + Vector3(-14, 0, -4)
			player.global_position = p0 + Vector3(0, 0.4, 0)
			var k := 0
			for kind in ["van_white", "pickup_cream", "jeep_red", "police_van", "police"]:
				var c := ArcadeCar.new(); retro_game.add_child(c); c.setup(self, retro_game, kind); c.freeze = true
				c.global_transform = Transform3D(Basis(Vector3.UP, PI / 2.0 + 0.3), p0 + Vector3(-7.0 + (k % 3) * 6.5, 0.15, -6.0 + (k / 3) * 7.0)); k += 1
		if frames == 112: retro_game.wanted = 1; retro_game.walkers.spawn_cop(player.global_position + Vector3(5, 0, 3), null)
		if frames > 100 and frames % 6 == 0: retro_game.tracer(player.global_position + Vector3(1, 1.2, 1), player.global_position + Vector3(12, 1.2, 8))
	if shot_view in ["rdune", "rjump"]:          # auto sportiva lanciata sulle dunette (o sul salto) della pista
		if frames == 30:
			var hits: Array = city.colliders.filter(func(b): return b.get("p", 0.0) != 0.0 and (b.sx == 9.8 if shot_view == "rdune" else b.sx == 7.6))
			var b: Dictionary = hits[0]
			var f := Vector3(sin(b.r), 0, cos(b.r)) * (1.0 if b.p < 0.0 else -1.0)      # verso la salita
			var car: Node3D = null
			for c in get_tree().get_nodes_in_group("drivable"): if c.kind == "sport_red": car = c
			car.global_transform = Transform3D(Basis(Vector3.UP, atan2(f.x, f.z)), Vector3(b.x, 1.0, b.z) - f * (20.0 if shot_view == "rdune" else 45.0)); (car as RigidBody3D).linear_velocity = f * 22.0
			player.global_position = car.global_position + Vector3.UP; player._try_enter_car()
			set_meta("maxy", 0.0)
		if frames == 32: Input.action_press("move_forward")
		if player.car: set_meta("maxy", max(float(get_meta("maxy", 0.0)), player.car.global_position.y))
		if player.car and frames % 10 == 0: print("%s f=%d y=%.2f v=%.1f maxy=%.2f" % [shot_view.to_upper(), frames, player.car.global_position.y, player.car.linear_velocity.length(), get_meta("maxy")])
	if shot_view == "rloop":
		if frames % 60 == 0: print("RLOOP f=%d s=%.1f/%.0f next=%d wait=%.1f pos=%s stops=%s" % [frames, retro_game.train.s, retro_game.train.total, retro_game.train.next_stop, retro_game.train.wait, retro_game.train.cars[0].global_position, retro_game.train.stops])
		if frames > 20: player.global_position = retro_game.train.cars[0].global_position + Vector3.UP * 4.0
		if frames == 20: Engine.time_scale = 4.0
	if shot_view == "rshop":
		if frames == 20: player.global_position = retro_game.weapons.shop_spot + Vector3(0, 0.6, 1.0)
		if frames == 60: retro_game.weapons._open_shop()
	if shot_view == "rchain":
		if frames == 40:
			var cs: Array = get_tree().get_nodes_in_group("vehicle").filter(func(c): return c != player.car and c.global_position.distance_to(player.global_position) < 30.0)
			print("RCHAIN cars=", cs.size())
			retro_game.zoom = 0.6
			if cs.size() > 0:
				cs[0].add_damage(120.0); cs[0].burning = 3.2
				player.global_position = cs[0].global_position + Vector3(0, 0.2, -4.0)
		if frames % 30 == 0: for c in get_tree().get_nodes_in_group("vehicle"): if c.burning > 0.0 or c.dead: print("  car ", c.kind, " ", c.global_position, " burn=", c.burning, " dead=", c.dead, " player=", player.global_position)
		if frames > 60 and frames % 30 == 0: print("RCHAIN f=%d burning=%d dead=%d" % [frames, get_tree().get_nodes_in_group("vehicle").filter(func(c): return c.burning > 0.0).size(), get_tree().get_nodes_in_group("vehicle").filter(func(c): return c.dead).size()])
	if shot_view == "rwalk":
		if frames == 30: Input.action_press("move_forward"); Input.action_press("run")
	if shot_view == "step":
		if frames == 20: player.global_position = Vector3(30, 0.3, -2.9); player.set_facing(PI)
		if frames == 40: Input.action_press("move_forward")
		if frames > 40 and frames % 10 == 0 and frames < 160: print("STEP f=%d x=%.2f z=%.2f y=%.2f" % [frames, player.global_position.x, player.global_position.z, player.global_position.y])
		if frames == 160: Input.action_release("move_forward")
	if shot_view == "drive":
		if frames == 30: player.global_position = Vector3(27, 0.6, 6.8); player._try_enter_car(); print("DRIVE car=", player.car)
		if frames == 40: Input.action_press("move_forward")
		if frames == 110: Input.action_press("move_left")
		if frames % 20 == 0 and player.car: print("RGRASS f=%d pos=%s v=%.1f surf=%d trails=%d" % [frames, player.car.global_position, player.car.linear_velocity.length(), retro_game.surface_at(player.car.global_position), retro_game._trail_i])
		if frames == 150: Input.action_release("move_left")
		if player.car and frames % 15 == 0: print("DRIVE f=%d pos=%s v=%.1f fwd·v=%.1f" % [frames, player.car.global_position, player.car.linear_velocity.length(), player.car.linear_velocity.dot(player.car.global_transform.basis.z)])

## --burst=N: N fotogrammi (uno ogni 4) a partire dal 90°, salvati accanto allo shot con _b<frame>.png
func _burst_n() -> int:
	for a in OS.get_cmdline_user_args(): if a.begins_with("--burst="): return int(a.substr(8))
	return 0

func _save_burst() -> void:
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(shot_path.get_basename() + "_b%d.png" % frames)
	if retro_game and retro_game.cam:
		var t: Node3D = retro_game.target()
		var sp: Vector2 = retro_game.cam.unproject_position(t.global_position) * float(retro_game.shrink) + retro_game._vbox.position
		print("BURST f=%d screen=%d,%d" % [frames, int(sp.x), int(sp.y)])

func _take_shot_named(sfx: String) -> void:
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(shot_path.get_basename() + sfx + ".png")

func _take_shot() -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(shot_path)
	print("PERF proc=%.1fms phys=%.1fms objs=%d bodies=%d" % [Performance.get_monitor(Performance.TIME_PROCESS) * 1000.0, Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS) * 1000.0, Performance.get_monitor(Performance.OBJECT_NODE_COUNT), Performance.get_monitor(Performance.PHYSICS_3D_ACTIVE_OBJECTS)])
	print("SHOT fps=%d draws=%d prims=%d" % [Engine.get_frames_per_second(), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)])
	get_tree().quit()

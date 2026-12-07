extends Node3D
## Scena principale: carica la città voxel (generata da tools/vox/city.mjs), luci, collisioni, insegne tradotte, Marc e la telecamera.

const CITY_DIR := "res://assets/city/"
const LOD_DIST := 30.0      # fino a qui i cubetti fini
const MID_DIST := 62.0      # poi cubetti doppi, oltre cubetti quadrupli
const FAR_DIST := 110.0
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

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="): shot_path = a.substr(7)
		elif a.begins_with("--view="): shot_view = a.substr(7)
		elif a.begins_with("--lang="): lang = a.substr(7)
		elif a == "--nolife": no_life = true
		elif a == "--nosky": no_sky = true
		elif a == "--nolod": no_lod = true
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
	if not no_life: _spawn_world_life()
	_make_hud()

# ---------------------------------------------------------------- comandi
func _setup_input() -> void:
	var keys := {
		"move_forward": [KEY_W, KEY_UP], "move_back": [KEY_S, KEY_DOWN], "move_left": [KEY_A, KEY_LEFT], "move_right": [KEY_D, KEY_RIGHT],
		"run": [KEY_SHIFT, KEY_CTRL], "jump": [KEY_SPACE], "interact": [KEY_E], "toggle_night": [KEY_N], "toggle_lang": [KEY_L],
	}
	for action in keys:
		if not InputMap.has_action(action): InputMap.add_action(action)
		for k in keys[action]:
			var ev := InputEventKey.new(); ev.physical_keycode = k; InputMap.action_add_event(action, ev)

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("toggle_night"): _set_night(env.background_color.v > 0.3)
	if event.is_action_pressed("toggle_lang"):
		lang = "en" if lang == "it" else "it"; TranslationServer.set_locale(lang); _place_signs()

# ---------------------------------------------------------------- materiali: colori nei vertici, parti luminose senza luce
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
			mi.set_surface_override_material(i, mat_glow if m and m.resource_name == "glow" else mat_vox)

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
	for c in city.chunks:
		var scn: PackedScene = load(CITY_DIR + c + ".glb")
		var inst := scn.instantiate(); holder.add_child(inst)
		apply_vox_materials(inst)
		for n in inst.find_children("*", "MeshInstance3D", true, false):
			var mi := n as MeshInstance3D
			# livello di dettaglio: da vicino i blocchi "near" (cubetti fini), da lontano i "far" (cubetti doppi); oltre la nebbia niente
			if no_lod: if not c.begins_with("near_") and not c.begins_with("chunk_") and not c.begins_with("ground_"): mi.visible = false
			elif c.begins_with("near_"): mi.visibility_range_end = LOD_DIST; mi.visibility_range_end_margin = 2.0
			elif c.begins_with("far_"): mi.visibility_range_begin = LOD_DIST; mi.visibility_range_begin_margin = 2.0; mi.visibility_range_end = MID_DIST; mi.visibility_range_end_margin = 3.0
			elif c.begins_with("far2_"): mi.visibility_range_begin = MID_DIST; mi.visibility_range_begin_margin = 3.0; mi.visibility_range_end = FAR_DIST; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			else: mi.visibility_range_end = FAR_DIST
			if c.begins_with("ground_"): mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

## mare intorno alla città: un grande piano con lo shader dell'acqua, mezzo metro sotto la banchina
func _make_water() -> void:
	var mi := MeshInstance3D.new(); var pm := PlaneMesh.new(); pm.size = Vector2(800, 800); mi.mesh = pm
	var sm := ShaderMaterial.new(); sm.shader = load("res://scripts/water.gdshader"); mi.material_override = sm
	mi.position = Vector3(0, -0.55, 0); mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; mi.name = "Water"
	add_child(mi)

func _make_colliders() -> void:
	var body := StaticBody3D.new(); body.name = "CityCollision"; add_child(body)
	for b in city.colliders:
		var cs := CollisionShape3D.new(); var sh := BoxShape3D.new()
		sh.size = Vector3(max(b.sx, 0.05), max(b.sy, 0.05), max(b.sz, 0.05)); cs.shape = sh
		cs.position = Vector3(b.x, b.y, b.z); body.add_child(cs)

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
	player.setup(self, "marc")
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
	var q := PhysicsRayQueryParameters3D.create(Vector3(x, 3.0, z), Vector3(x, -5, z))
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	return hit.position.y if hit else 0.5

# ---------------------------------------------------------------- barra di gioco minima (per ora: FPS e suggerimento comandi)
func _make_hud() -> void:
	var layer := CanvasLayer.new(); add_child(layer)
	fps_label = Label.new(); fps_label.position = Vector2(12, 10); fps_label.add_theme_font_size_override("font_size", 18); layer.add_child(fps_label)
	var hint := Label.new(); hint.text = tr("ui.hint.move") + "  ·  " + tr("ui.hint.car"); hint.anchor_top = 1.0; hint.anchor_bottom = 1.0; hint.position = Vector2(12, -36)
	hint.add_theme_font_size_override("font_size", 16); layer.add_child(hint)

func _process(_dt: float) -> void:
	frames += 1
	if fps_label and frames % 15 == 0:
		fps_label.text = "FPS %d · draw call %d" % [Engine.get_frames_per_second(), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)]
	if shot_path != "":
		if frames == 2: _apply_shot_view()
		if shot_view in ["step", "drive"]: _run_test()
		if frames == 240: _take_shot()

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
	if shot_view == "step":
		if frames == 20: player.global_position = Vector3(30, 0.3, -2.9); player.set_facing(PI)
		if frames == 40: Input.action_press("move_forward")
		if frames > 40 and frames % 10 == 0 and frames < 160: print("STEP f=%d x=%.2f z=%.2f y=%.2f" % [frames, player.global_position.x, player.global_position.z, player.global_position.y])
		if frames == 160: Input.action_release("move_forward")
	if shot_view == "drive":
		if frames == 30: player.global_position = Vector3(27, 0.6, 6.8); player._try_enter_car(); print("DRIVE car=", player.car)
		if frames == 40: Input.action_press("move_forward")
		if frames == 110: Input.action_press("move_left")
		if frames == 150: Input.action_release("move_left")
		if player.car and frames % 15 == 0: print("DRIVE f=%d pos=%s v=%.1f fwd·v=%.1f" % [frames, player.car.global_position, player.car.linear_velocity.length(), player.car.linear_velocity.dot(player.car.global_transform.basis.z)])

func _take_shot() -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(shot_path)
	print("SHOT fps=%d draws=%d prims=%d" % [Engine.get_frames_per_second(), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)])
	get_tree().quit()

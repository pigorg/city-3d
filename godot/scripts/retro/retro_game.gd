extends Node3D
## DEMO "RETRO": la nostra città vista dall'alto con effetto pixel-art, guida arcade, traffico fisico, passanti che reagiscono,
## polizia con le stelle del ricercato, fumo, fuoco, pezzi che volano, sgommate, pali della luce e parcheggio.

const Traffic := preload("res://scripts/retro/retro_traffic.gd")
const Walkers := preload("res://scripts/walkers.gd")
const CAM_PITCH := 35.0
const CAM_SIZE := 38.0            # altezza inquadrata (m), telecamera ortogonale
const CAM_YAW := 20.0            # vista ruotata di 20°: niente facciate perfettamente frontali
const CAR_COLORS := {"sedan_red": Color("#e8302a"), "sedan_teal": Color("#22c6a6"), "sport_red": Color("#ff7a12"), "taxi": Color("#ffc21a"),
	"police": Color("#f4f4f6"), "suv_black": Color("#2a2d38"), "sedan_white": Color("#f2eee4"), "sedan_dark": Color("#2f62d8"),
	"van_white": Color("#f0ebdd"), "pickup_cream": Color("#f2e8cc"), "jeep_red": Color("#c8402a"), "police_van": Color("#1e2028")}
const Weapons := preload("res://scripts/retro/weapons.gd")

var main: Node
var traffic: Node3D
var walkers: Node3D
var cam: Camera3D
var view: SubViewport
var shrink := 3
var zoom := 1.0
var user_zoom := 1.0              # rotella del mouse / tasti + e -: il giocatore sceglie quanto vicino guardare
var _vk := 0.7                    # vicinanza della vista (a piedi più vicina, in auto si allarga con la velocità)
const VIEW_FOOT := 0.68
const VIEW_CAR := 0.84
var _vbox: SubViewportContainer
var _margin := 0
var _shrink0 := 3
var _water_t := 0.0
var train: Node3D
var trains: Array[Node3D] = []
var weapons: Node3D
var interiors: Interiors
var _sleepers: Array[Node3D] = []         # auto parcheggiate e oggetti: lontani dal giocatore si fermano e spariscono (più leggero)
var _sleep_t := 0.0
var cam_pos := Vector3.ZERO
var wanted := 0
var wanted_t := 0.0                # secondi senza polizia vicina
const LOSE_T := 15.0               # secondi lontano dalla polizia per perdere una stella
var money := 1250
var police: Array[ArcadeCar] = []
var burnt_mat: StandardMaterial3D
var _cube_mesh: BoxMesh
var _skids: MultiMeshInstance3D
var _skid_i := 0
var _skid_last := {}
var _puffs: Array[MeshInstance3D] = []
var _debris: Array[RigidBody3D] = []
var _crime_cd := 0.0
var _flash_t := 0.0
var stars: Array[Label] = []
var money_lbl: Label
var msg_lbl: Label
var _msg_t := 0.0
var health := 100.0
var health_lbl: Label
var vehicle_override: Node3D = null        # idrovolante pilotato: la telecamera segue lui
var seaplanes: Node3D
var map_view: Control
var tlog := false
var _gate: Dictionary = {}
var _hurt_t := 0.0

func setup(m: Node) -> void:
	main = m
	_daylight()
	_pixel_view()
	set_look("--look=base" not in OS.get_cmdline_user_args())
	burnt_mat = StandardMaterial3D.new(); burnt_mat.vertex_color_use_as_albedo = true; burnt_mat.albedo_color = Color(0.42, 0.38, 0.42); burnt_mat.roughness = 1.0
	_cube_mesh = BoxMesh.new(); _cube_mesh.size = Vector3.ONE
	_make_skids()
	_make_trails()
	await get_tree().physics_frame
	_power_lines()
	if main.no_life: _hud(); return
	_parking_lot()
	_street_props()
	traffic = Traffic.new(); traffic.name = "RetroTraffic"; add_child(traffic); traffic.setup(main, self, _arg_int("--ntraffic=", 22))
	walkers = Walkers.new(); walkers.name = "Walkers"; add_child(walkers); walkers.game = self; walkers.setup(main, _arg_int("--nwalkers=", 40))
	weapons = Weapons.new(); weapons.name = "Weapons"; add_child(weapons); weapons.setup(self)
	interiors = Interiors.new(); interiors.name = "Interiors"; add_child(interiors); interiors.setup(main, self)
	var nlines: int = main.city.rails.size() if main.city.has("rails") else (1 if main.city.get("rail", []).size() > 1 else 0)
	for li in nlines:                                            # un treno per linea (mappe senza ferrovia: nessuno)
		var sx := str(li + 1) if li > 0 else ""
		if not (main.city.markers.has("station_A" + sx) and main.city.markers.has("station_B" + sx)): continue
		var t: Node3D = load("res://scripts/retro/retro_train.gd").new(); add_child(t); t.setup(main, self, li); trains.append(t)
	if not trains.is_empty(): train = trains[0]
	seaplanes = load("res://scripts/retro/seaplane.gd").new(); seaplanes.name = "Seaplanes"; add_child(seaplanes); seaplanes.setup(main, self)
	_elevated()
	_rally_gate()
	_hud()
	var ml := CanvasLayer.new(); ml.layer = 5; add_child(ml)
	map_view = load("res://scripts/retro/map_view.gd").new(); ml.add_child(map_view); map_view.setup(main, self)

# ---------------------------------------------------------------- luce del giorno, colori saturi, ombre viola
## colore della carrozzeria letto dal modello (il colore più diffuso sulle facce rivolte in alto): portiere e pezzi
## che volano via hanno così lo stesso colore dell'auto
var _car_cols := {}
func car_color(kind: String) -> Color:
	if _car_cols.has(kind): return _car_cols[kind]
	var col: Color = CAR_COLORS.get(kind, Color.GRAY)
	var path := "res://assets/models/car_%s_lod.glb" % kind
	if not ResourceLoader.exists(path): path = "res://assets/models/car_%s.glb" % kind
	if ResourceLoader.exists(path):
		var n: Node = (load(path) as PackedScene).instantiate()
		var hist := {}
		for mi in n.find_children("*", "MeshInstance3D", true, false):
			var mesh: Mesh = (mi as MeshInstance3D).mesh
			for si in mesh.get_surface_count():
				var arr := mesh.surface_get_arrays(si)
				var cols = arr[Mesh.ARRAY_COLOR]; var nors = arr[Mesh.ARRAY_NORMAL]
				if cols == null or nors == null or (cols as PackedColorArray).is_empty(): continue
				for i in (cols as PackedColorArray).size():
					if (nors as PackedVector3Array)[i].y < 0.7: continue
					var c: Color = cols[i]; var key := c.to_rgba32()
					hist[key] = int(hist.get(key, 0)) + 1
		n.free()
		var best := -1; var bn := 0
		for k in hist: if hist[k] > bn: bn = hist[k]; best = k
		if best != -1: col = Color.hex(best).linear_to_srgb()
	_car_cols[kind] = col
	return col

func _arg_int(k: String, def: int) -> int:
	for a in OS.get_cmdline_user_args(): if a.begins_with(k): return int(a.substr(k.length()))
	return def

## look "nuovo": ombre negli angoli (occlusione ambientale), luce che rimbalza dai colori vicini, luci che brillano appena.
## Serve il disegno Forward+; con il disegno "mobile" resta il look di prima. F2 alterna i due look per confrontarli.
var look_hd := false
var _edges: MeshInstance3D
func set_look(on: bool) -> void:
	var env: Environment = main.env
	look_hd = on and RenderingServer.get_current_rendering_method() == "forward_plus"
	env.ssao_enabled = look_hd; env.ssao_radius = 2.5; env.ssao_intensity = 4.0; env.ssao_power = 2.0; env.ssao_detail = 1.0; env.ssao_horizon = 0.02; env.ssao_sharpness = 0.98; env.ssao_light_affect = 0.35; env.ssao_ao_channel_affect = 0.0
	env.ssil_enabled = false; env.glow_enabled = false
	env.ambient_light_energy = 0.62 if look_hd else 0.5
	if look_hd and _edges == null:                                  # passata finale a tutto schermo davanti alla telecamera
		_edges = MeshInstance3D.new(); var q := QuadMesh.new(); q.size = Vector2.ONE; _edges.mesh = q
		var m := ShaderMaterial.new(); m.shader = load("res://scripts/retro/edges.gdshader"); m.render_priority = 100; _edges.material_override = m
		_edges.extra_cull_margin = 16384.0; _edges.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		cam.add_child(_edges); _edges.position = Vector3(0, 0, -2)
	if _edges: _edges.visible = look_hd
	if _vbox: (_vbox.material as ShaderMaterial).set_shader_parameter("strength", 0.25 if look_hd else 0.55)   # i contorni ora li fa la profondità

func _daylight() -> void:
	var env: Environment = main.env
	main._set_night(false)
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR; env.tonemap_exposure = 1.0
	env.background_color = Color("#2f9aa6")
	env.ambient_light_color = Color("#8e98bc"); env.ambient_light_energy = 0.5      # un po' più scuro, ombre fresche
	env.fog_enabled = false; env.glow_enabled = false
	env.adjustment_enabled = true; env.adjustment_saturation = 1.14; env.adjustment_contrast = 1.1; env.adjustment_brightness = 0.9     # colori naturali, come un'illustrazione
	var sun: DirectionalLight3D = main.moon
	sun.look_at_from_position(Vector3.ZERO, Vector3(0.5, -0.78, -0.38).rotated(Vector3.UP, deg_to_rad(CAM_YAW)), Vector3.UP)   # sole alle spalle della telecamera: si vedono le facciate illuminate
	sun.light_color = Color("#fff0dc"); sun.light_energy = 1.7
	RenderingServer.directional_soft_shadow_filter_set_quality(RenderingServer.SHADOW_QUALITY_HARD)   # ombre nette, senza puntini
	sun.shadow_enabled = true; sun.directional_shadow_max_distance = 64.0; sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL     # una sola fascia: niente cambi di tono mentre le auto si spostano
	sun.shadow_bias = 0.18; sun.shadow_normal_bias = 2.6; sun.shadow_opacity = 0.85
	var water: MeshInstance3D = main.get_node("Water")
	var wm: ShaderMaterial = water.material_override
	wm.set_shader_parameter("box_foam", 0.0); wm.set_shader_parameter("sparkles", 0.35)
	wm.set_shader_parameter("deep", Color("#1d6f7c")); wm.set_shader_parameter("shallow", Color("#2f9598")); wm.set_shader_parameter("foam", Color("#e8fbff"))

# ---------------------------------------------------------------- vista dall'alto disegnata a bassa risoluzione
func _pixel_view() -> void:
	var layer := CanvasLayer.new(); layer.layer = -1; add_child(layer)
	_vbox = SubViewportContainer.new(); _vbox.set_anchors_preset(Control.PRESET_FULL_RECT); _vbox.stretch = true
	shrink = max(1, int(round(get_viewport().get_visible_rect().size.y / 450.0))); _vbox.stretch_shrink = shrink
	_margin = shrink * 2                                         # bordo extra per lo scorrimento di frazioni di pixel
	_vbox.offset_left = -_margin; _vbox.offset_top = -_margin; _vbox.offset_right = _margin; _vbox.offset_bottom = _margin
	_vbox.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	var sm := ShaderMaterial.new(); sm.shader = load("res://scripts/retro/pixel.gdshader"); _vbox.material = sm
	layer.add_child(_vbox)
	view = SubViewport.new(); view.msaa_3d = Viewport.MSAA_DISABLED; view.positional_shadow_atlas_size = 0; _vbox.add_child(view)
	cam = Camera3D.new(); cam.projection = Camera3D.PROJECTION_ORTHOGONAL; cam.size = CAM_SIZE; cam.near = 1.0; cam.far = 400.0; cam.current = true; view.add_child(cam)
	cam_pos = target().global_position
	_shrink0 = shrink

## dentro gli edifici: immagine a risoluzione piena (più definita); fuori torna la vista a pixel
func set_sharp(on: bool) -> void:
	shrink = 1 if on else _shrink0
	_vbox.stretch_shrink = shrink; _margin = shrink * 2
	_vbox.offset_left = -_margin; _vbox.offset_top = -_margin; _vbox.offset_right = _margin; _vbox.offset_bottom = _margin

func target() -> Node3D:
	if vehicle_override: return vehicle_override
	return main.player.car if main.player.car else main.player

func player_on_foot() -> bool: return main.player.car == null

func _unhandled_input(event: InputEvent) -> void:
	if map_view and event.is_action_pressed("map"): map_view.toggle()
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F2:
		set_look(not look_hd); show_msg("Look nuovo" if look_hd else ("Look di prima" if RenderingServer.get_current_rendering_method() == "forward_plus" else "Look nuovo: serve il disegno Forward+"))
	var dz := 0.0
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP: dz = -0.08
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN: dz = 0.08
	elif event is InputEventKey and event.pressed and not event.echo:
		if event.keycode in [KEY_EQUAL, KEY_PLUS, KEY_KP_ADD]: dz = -0.12
		elif event.keycode in [KEY_MINUS, KEY_KP_SUBTRACT]: dz = 0.12
	if dz != 0.0: user_zoom = clamp(user_zoom + dz, 0.7, 1.6)

func _process(dt: float) -> void:
	if cam == null: return
	var t := target()
	main.player.yaw = deg_to_rad(CAM_YAW)                        # i tasti seguono lo schermo anche con la vista ruotata
	var v: Vector3 = t.linear_velocity if t is RigidBody3D else (t.velocity if t is CharacterBody3D else Vector3(t.get_meta("vel", Vector3.ZERO)))
	var look := t.global_position + Vector3(v.x, 0, v.z) * 0.45
	cam_pos = cam_pos.lerp(look, min(1.0, 3.5 * dt))
	var hs := Vector2(v.x, v.z).length()
	var want: float = 1.0 if (interiors and interiors.active) else ((VIEW_FOOT if player_on_foot() else VIEW_CAR + clamp(hs / 40.0, 0.0, 1.0) * 0.18) * user_zoom)
	_vk = lerp(_vk, want, min(1.0, dt * (8.0 if want == 1.0 else 1.6)))
	cam.size = CAM_SIZE * zoom * _vk
	# telecamera ortogonale agganciata alla griglia dei pixel: la scena non "trema" mentre scorre;
	# la frazione di pixel che avanza la recupera spostando l'immagine intera (scorrimento morbido)
	var bs := Basis.from_euler(Vector3(-deg_to_rad(CAM_PITCH), deg_to_rad(CAM_YAW), 0.0))
	var pos := cam_pos + bs.z * 150.0
	var texel: float = cam.size / float(max(1, view.size.y))
	var l := bs.transposed() * pos
	var ls := Vector3(round(l.x / texel) * texel, round(l.y / texel) * texel, l.z)
	cam.global_transform = Transform3D(bs, bs * ls)
	var d := (l - ls) / texel * float(shrink)
	_vbox.position = Vector2(-_margin - d.x, -_margin + d.y)
	_update_hud(dt)
	_check_water(dt)
	_sleep_far(dt)

## auto parcheggiate e oggetti lontani: fermi e nascosti (niente fisica), si risvegliano quando ci si avvicina
func _sleep_far(dt: float) -> void:
	_sleep_t -= dt
	if _sleep_t > 0.0: return
	_sleep_t = 0.4
	var c: Vector3 = main.stream_center_override if main.stream_center_override != null else cam_pos
	var keep: Node = main.player.car
	_sleepers = _sleepers.filter(func(n): return is_instance_valid(n))
	for n in _sleepers:
		var d := Vector2(n.global_position.x - c.x, n.global_position.z - c.z).length()
		var asleep := n.process_mode == Node.PROCESS_MODE_DISABLED
		if asleep and (d < 115.0 or n == keep): n.process_mode = Node.PROCESS_MODE_INHERIT; n.visible = true
		elif not asleep and d > 145.0 and n != keep: n.process_mode = Node.PROCESS_MODE_DISABLED; n.visible = false

## caduto in acqua: si torna sulla strada più vicina (l'auto resta in fondo al mare)
func _check_water(dt: float) -> void:
	var p := main.player as Node3D
	var t := target()
	_water_t = _water_t + dt if t.global_position.y < -0.9 else 0.0
	if _water_t < 1.2: return
	_water_t = 0.0
	if main.player.car: (main.player.car as ArcadeCar).add_damage(200.0); main.player._exit_car()
	var best: Vector3 = traffic.nodes[0]
	for n in traffic.nodes: if (n as Vector3).distance_to(p.global_position) < best.distance_to(p.global_position): best = n
	p.global_position = best + Vector3(4.6, 0.3, 0.0)
	show_msg("Splash!")

# ---------------------------------------------------------------- sgommate (segni neri sull'asfalto) e fumo delle gomme
func _make_skids() -> void:
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D
	var bm := BoxMesh.new(); bm.size = Vector3(0.24, 0.01, 0.45); mm.mesh = bm; mm.instance_count = 900
	for i in mm.instance_count: mm.set_instance_transform(i, Transform3D(Basis(), Vector3(0, -50, 0)))
	_skids = MultiMeshInstance3D.new(); _skids.multimesh = mm
	var mat := StandardMaterial3D.new(); mat.albedo_color = Color(0.1, 0.1, 0.12); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_skids.material_override = mat; _skids.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(_skids)

func skid(car: ArcadeCar) -> void:
	for i in [2, 3]:
		var w: Node3D = car.wheel_nodes[i]
		var p := w.global_position - car.global_transform.basis.y * (car.R - 0.02)
		var key := str(car.get_instance_id()) + "_" + str(i)
		if _skid_last.has(key) and (_skid_last[key] as Vector3).distance_to(p) < 0.4: continue
		_skid_last[key] = p
		var bs := Basis.looking_at(-car.global_transform.basis.z, Vector3.UP)
		_skids.multimesh.set_instance_transform(_skid_i, Transform3D(bs, p + Vector3.UP * 0.005)); _skid_i = (_skid_i + 1) % _skids.multimesh.instance_count
		if randf() < 0.35: puff(p + Vector3.UP * 0.3, Color(0.92, 0.92, 0.95), 0.45)

## auto e persone non ricevono le ombre a pezzi (braccia, specchietti... facevano "cambiare colore" mentre si muovono):
## si guarda verso il sole dal loro centro e, se c'è un edificio in mezzo, si scuriscono tutte intere
var dyn_lit: StandardMaterial3D
var dyn_dark: StandardMaterial3D
func _dyn_shadows() -> void:
	if dyn_lit == null:
		dyn_lit = main.mat_vox.duplicate(); dyn_lit.disable_receive_shadows = true
		dyn_dark = dyn_lit.duplicate(); dyn_dark.albedo_color = Color(0.5, 0.53, 0.66)
	var to_sun: Vector3 = (main.moon as DirectionalLight3D).global_transform.basis.z
	var tp := target().global_position
	var space := get_world_3d().direct_space_state
	var list: Array = get_tree().get_nodes_in_group("vehicle") + get_tree().get_nodes_in_group("walker") + get_tree().get_nodes_in_group("cop")
	list.append(main.player)
	for n in list:
		var nd := n as Node3D
		if nd == null or nd.global_position.distance_to(tp) > 70.0: continue
		if not nd.has_meta("dyn"):
			var surf: Array = []
			for mi in nd.find_children("*", "MeshInstance3D", true, false):
				for i in (mi as MeshInstance3D).get_surface_override_material_count():
					if (mi as MeshInstance3D).get_surface_override_material(i) == main.mat_vox:
						(mi as MeshInstance3D).set_surface_override_material(i, dyn_lit); surf.append([mi, i])
			nd.set_meta("dyn", surf); nd.set_meta("dark", false)
		var dark := false
		var from := nd.global_position + Vector3.UP * (0.9 if nd is RigidBody3D else 1.1)
		var q := PhysicsRayQueryParameters3D.create(from, from + to_sun * 60.0)
		var ex: Array[RID] = []
		if nd is CollisionObject3D: ex.append((nd as CollisionObject3D).get_rid())
		for k in 4:
			q.exclude = ex
			var hit := space.intersect_ray(q)
			if hit.is_empty(): break
			if hit.collider is StaticBody3D: dark = true; break
			ex.append(hit.rid)
		if dark == bool(nd.get_meta("dark")): continue
		nd.set_meta("dark", dark)
		for e in nd.get_meta("dyn"):
			if is_instance_valid(e[0]): (e[0] as MeshInstance3D).set_surface_override_material(e[1], dyn_dark if dark else dyn_lit)

## rottami e auto della polizia abbandonate: spariscono quando sono fuori dallo schermo (oltre 80 m)
func _clear_wrecks() -> void:
	var tp: Vector3 = target().global_position
	for v in get_tree().get_nodes_in_group("vehicle"):
		var car := v as ArcadeCar
		if car == null or car.driven or car == main.player.car or (traffic and car in traffic.mine): continue
		var abandoned: bool = car.kind in ["police", "police_van"] and car.brain == null
		if not (car.dead or car.burning > 0.0 or car.damage > 30.0 or abandoned): continue
		if Vector2(car.global_position.x - tp.x, car.global_position.z - tp.z).length() < 80.0: continue
		police.erase(car); car.queue_free()

# ---------------------------------------------------------------- scie sul terreno morbido: ruote su erba, sabbia e terra, impronte sulla spiaggia
const TRAIL_LIFE := 5.0
const TRAIL_COLS := [Color(0, 0, 0, 0), Color(0.2, 0.31, 0.12, 0.85), Color(0.6, 0.47, 0.28, 0.9), Color(0.36, 0.24, 0.13, 0.9)]
var _surf := PackedByteArray()
var _surf_w := 0
var _surf_h := 0
var _surf_o := Vector2.ZERO
var _trails: MultiMeshInstance3D
var _trail_t: PackedFloat32Array
var _trail_c: PackedColorArray
var _trail_i := 0
var _trail_last := {}
var _foot_side := 1.0

func _make_trails() -> void:
	var sf: Dictionary = main.city.get("surface", {})
	if not sf.is_empty():
		_surf_w = int(sf.w); _surf_h = int(sf.h); _surf_o = Vector2(sf.x0, sf.z0); _surf.resize(_surf_w * _surf_h)
		var rows: PackedStringArray = (sf.rle as String).split("|")
		for z in rows.size():
			var x := 0
			for run in rows[z].split(","):
				var kv := run.split(":"); var v := int(kv[0]); var n := int(kv[1])
				if v != 0: for k in n: _surf[z * _surf_w + x + k] = v
				x += n
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true
	var bm := BoxMesh.new(); bm.size = Vector3(1, 0.01, 1); mm.mesh = bm; mm.instance_count = 1400
	_trail_t.resize(mm.instance_count); _trail_c.resize(mm.instance_count)
	for i in mm.instance_count: mm.set_instance_transform(i, Transform3D(Basis(), Vector3(0, -50, 0))); _trail_t[i] = -99.0
	_trails = MultiMeshInstance3D.new(); _trails.multimesh = mm
	var mat := StandardMaterial3D.new(); mat.vertex_color_use_as_albedo = true; mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_trails.material_override = mat; _trails.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(_trails)

## terreno sotto un punto: 0 strada o altro, 1 erba, 2 sabbia, 3 terra battuta
func surface_at(p: Vector3) -> int:
	if _surf_w == 0: return 0
	var x := int(floor(p.x - _surf_o.x)); var z := int(floor(p.z - _surf_o.y))
	if x < 0 or z < 0 or x >= _surf_w or z >= _surf_h: return 0
	return _surf[z * _surf_w + x]

func _trail(p: Vector3, fwd: Vector3, size: Vector2, kind: int) -> void:
	var mm := _trails.multimesh
	var bs := Basis.looking_at(-fwd, Vector3.UP).scaled(Vector3(size.x, 1, size.y))
	mm.set_instance_transform(_trail_i, Transform3D(bs, p + Vector3.UP * (0.012 + 0.0005 * (_trail_i % 8))))
	var c: Color = TRAIL_COLS[kind]; _trail_c[_trail_i] = c; mm.set_instance_color(_trail_i, c)
	_trail_t[_trail_i] = Time.get_ticks_msec() / 1000.0
	_trail_i = (_trail_i + 1) % mm.instance_count

func _update_trails() -> void:
	if _trails == null or _surf_w == 0: return
	var f := Engine.get_physics_frames()
	var tp: Vector3 = target().global_position
	if f % 2 == 0:
		for v in get_tree().get_nodes_in_group("vehicle"):
			var car := v as ArcadeCar
			if car == null or car.linear_velocity.length() < 1.5 or car.global_position.distance_to(tp) > 55.0: continue
			for i in 4:
				var w: Node3D = car.wheel_nodes[i]
				var p: Vector3 = w.global_position - car.global_transform.basis.y * car.R
				var kind := surface_at(p)
				if kind == 0 or w.position.y < car.mounts[i].y - ArcadeCar.REST + 0.01: continue      # ruota per aria: niente segno
				var key := car.get_instance_id() * 4 + i
				var last: Vector3 = _trail_last.get(key, Vector3(1e9, 0, 0))
				if last.distance_to(p) < 0.4: continue
				_trail_last[key] = p
				var fwd := car.linear_velocity; fwd.y = 0.0
				_trail(p, fwd.normalized(), Vector2(0.3, 0.5), kind)
		# impronte di Marc sulla sabbia
		var pl: CharacterBody3D = main.player
		if pl.car == null and pl.is_on_floor() and Vector2(pl.velocity.x, pl.velocity.z).length() > 0.8 and surface_at(pl.global_position) == 2:
			var last2: Vector3 = _trail_last.get(-1, Vector3(1e9, 0, 0))
			if last2.distance_to(pl.global_position) > 0.55:
				_trail_last[-1] = pl.global_position
				var d := Vector3(pl.velocity.x, 0, pl.velocity.z).normalized()
				_foot_side = -_foot_side
				_trail(pl.global_position + Vector3(-d.z, 0, d.x) * 0.13 * _foot_side, d, Vector2(0.18, 0.3), 2)
	if f % 6 == 0:                                                        # svaniscono dopo qualche secondo
		var now := Time.get_ticks_msec() / 1000.0; var mm := _trails.multimesh
		for i in mm.instance_count:
			var age := now - _trail_t[i]
			if age < 0.0 or age > TRAIL_LIFE + 1.0: continue
			var c := _trail_c[i]
			if age > TRAIL_LIFE: mm.set_instance_transform(i, Transform3D(Basis(), Vector3(0, -50, 0))); _trail_t[i] = -99.0; continue
			c.a *= clamp((TRAIL_LIFE - age) / 1.5, 0.0, 1.0); mm.set_instance_color(i, c)

## sbuffo di fumo/fuoco a cubetti che sale e si rimpicciolisce
func puff(p: Vector3, col: Color, size := 0.5, rise := 1.6, life := 0.9) -> void:
	var mi: MeshInstance3D
	if _puffs.size() > 140: mi = _puffs.pop_front(); mi.get_meta("tw").kill()
	else:
		mi = MeshInstance3D.new(); mi.mesh = _cube_mesh; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)
		var mat := StandardMaterial3D.new(); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; mi.material_override = mat
	(mi.material_override as StandardMaterial3D).albedo_color = col
	mi.global_position = p; mi.scale = Vector3.ONE * size; mi.rotation = Vector3(randf(), randf(), randf()); mi.visible = true
	var tw := create_tween(); tw.set_parallel(true)
	tw.tween_property(mi, "global_position", p + Vector3(randf_range(-0.4, 0.4), rise, randf_range(-0.4, 0.4)), life)
	tw.tween_property(mi, "scale", Vector3.ONE * 0.05, life)
	tw.chain().tween_callback(func() -> void: mi.visible = false)
	mi.set_meta("tw", tw); _puffs.append(mi)

## fumo (grigio) o fuoco (arancio + fumo nero) che esce dal cofano di un'auto danneggiata
func make_smoke(car: ArcadeCar, fire: bool) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	var bm := BoxMesh.new(); bm.size = Vector3.ONE * (0.35 if fire else 0.45)
	var mat := StandardMaterial3D.new(); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; mat.vertex_color_use_as_albedo = true; bm.material = mat
	p.mesh = bm; p.amount = 26 if fire else 18; p.lifetime = 0.8 if fire else 1.6
	p.direction = Vector3.UP; p.spread = 18.0; p.initial_velocity_min = 1.5; p.initial_velocity_max = 3.0; p.gravity = Vector3(0, 0.6, 0)
	p.scale_amount_min = 0.5; p.scale_amount_max = 1.0
	var curve := Curve.new(); curve.add_point(Vector2(0, 1)); curve.add_point(Vector2(1, 0.1)); p.scale_amount_curve = curve
	var g := Gradient.new()
	if fire: g.set_color(0, Color("#ffe14a")); g.set_color(1, Color("#e2401a")); g.add_point(0.6, Color("#ff8a1e"))
	else: g.set_color(0, Color("#9a9aa0")); g.set_color(1, Color("#3a3a40"))
	p.color_ramp = g
	p.position = Vector3(0, 0.95, car.half_length * 0.55)
	car.add_child(p)
	return p

# ---------------------------------------------------------------- urti, rottami, esplosioni, pezzi che volano
func on_crash(car: ArcadeCar, jolt: float) -> void:
	if car.grace > 0.0: return
	if tlog and not car.driven: print("TCRASH %s jolt=%.1f hit=%s(%s) pos=%s v=%.1f brain=%s turning=%s" % [car.kind, jolt, car.last_hit.name if is_instance_valid(car.last_hit) else "-", car.last_hit.get_class() if is_instance_valid(car.last_hit) else "", car.global_position.snapped(Vector3.ONE*0.1), car.linear_velocity.length(), car.brain != null, car.brain.turning if car.brain is Traffic.LaneBrain else "-"])
	var pl: Node = main.player.car
	var involved: bool = car == pl or (is_instance_valid(car.last_hit) and (car.last_hit == pl or car.last_hit == main.player))
	var dmg := (jolt - 3.0) * 7.0
	if not involved and not car.driven: dmg *= 0.2                          # auto del computer tra loro: urti lievi, incendi rarissimi
	car.add_damage(dmg)
	if jolt > 6.0 and (involved or jolt > 10.0): debris(car.global_position + Vector3.UP * 0.7, car_color(car.kind), int(clamp(jolt / 3.0, 2, 6)))
	if not is_instance_valid(car.last_hit): car.last_hit = null              # detrito già sparito
	var mine: bool = car == main.player.car or (car.last_hit != null and car.last_hit == main.player.car)
	var hit_police: bool = car.kind == "police" or (car.last_hit is ArcadeCar and (car.last_hit as ArcadeCar).kind == "police")
	if mine and hit_police and _crime_cd <= 0.0: crime(1, "")

## un'auto sbatte contro una casa: il muro si sbriciola (buco scuro, crepe, calcinacci, polvere)
func hit_house(body: Node3D, car: ArcadeCar, force: float) -> void:
	if not body.has_meta("size"): return
	var now := Time.get_ticks_msec() / 1000.0
	if now - float(body.get_meta("last", -9.0)) < 0.5: return
	body.set_meta("last", now)
	var size: Vector3 = body.get_meta("size"); var half := size / 2.0
	var wall: Color = body.get_meta("wall", Color("#d8d0c0"))
	var lp := body.to_local(car.global_position)
	# faccia colpita: quella verso cui l'auto è più "fuori"
	var nx: float = abs(lp.x) / max(half.x, 0.1); var nz: float = abs(lp.z) / max(half.z, 0.1)
	var n := Vector3(sign(lp.x), 0, 0) if nx > nz else Vector3(0, 0, sign(lp.z))
	var on := Vector3(clamp(lp.x, -half.x + 0.6, half.x - 0.6), 0, clamp(lp.z, -half.z + 0.6, half.z - 0.6))
	if n.x != 0.0: on.x = n.x * (half.x + 0.03)
	else: on.z = n.z * (half.z + 0.03)
	var dmg := int(body.get_meta("dmg", 0)) + 1; body.set_meta("dmg", dmg)
	var big: float = clamp(force / 9.0, 0.8, 1.8) * (1.25 + min(dmg, 4) * 0.2)
	var ground_y := 0.55 - body.global_position.y                # quota del marciapiede rispetto al centro del collider
	var holder := Node3D.new(); body.add_child(holder)
	holder.transform = Transform3D(Basis.looking_at(-n, Vector3.UP) if n != Vector3.UP else Basis(), on)
	var dark := Color("#2a2420"); var mid := wall.darkened(0.35)
	for k in 3 + int(big * 2):                                   # buco irregolare fatto di rettangoli
		var w := randf_range(0.5, 1.3) * big; var h := randf_range(0.4, 1.1) * big
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(w, h, 0.06); mi.mesh = bm
		var m := StandardMaterial3D.new(); m.albedo_color = dark if k < 2 else mid; m.roughness = 1.0; bm.material = m
		mi.position = Vector3(randf_range(-0.6, 0.6) * big, ground_y + 0.9 + randf_range(-0.3, 0.5) * big, 0.04 if k < 2 else 0.0); holder.add_child(mi)
	for k in 4:                                                  # crepe
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(randf_range(0.6, 1.4) * big, 0.06, 0.05); mi.mesh = bm
		var m := StandardMaterial3D.new(); m.albedo_color = dark; bm.material = m
		mi.position = Vector3(randf_range(-0.8, 0.8) * big, ground_y + randf_range(0.4, 2.2) * big, 0.05); mi.rotation.z = randf_range(-1.2, 1.2); holder.add_child(mi)
	var wp := body.to_global(on + Vector3(0, ground_y + 0.8, 0))
	debris(wp + n * 0.4, wall, int(4 + big * 4))
	for k in 6: puff(wp + Vector3(randf_range(-1, 1), randf_range(-0.5, 0.8), randf_range(-1, 1)), Color("#cfc6b4"), randf_range(0.5, 1.0), randf_range(0.6, 1.4), randf_range(0.8, 1.5))

func debris(p: Vector3, col: Color, n: int) -> void:
	for k in n:
		var rb := RigidBody3D.new(); rb.mass = 4.0
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); var s := randf_range(0.12, 0.3); bm.size = Vector3(s, s * 0.5, s * 1.4)
		var mat := StandardMaterial3D.new(); mat.albedo_color = col if randf() < 0.6 else Color(0.15, 0.15, 0.17); bm.material = mat; mi.mesh = bm; rb.add_child(mi)
		var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = bm.size; cs.shape = sh; rb.add_child(cs)
		add_child(rb); rb.global_position = p + Vector3(randf_range(-0.5, 0.5), randf_range(0, 0.5), randf_range(-0.5, 0.5))
		rb.linear_velocity = Vector3(randf_range(-5, 5), randf_range(3, 7), randf_range(-5, 5)); rb.angular_velocity = Vector3(randf(), randf(), randf()) * 12.0
		_debris.append(rb)
		get_tree().create_timer(6.0).timeout.connect(rb.queue_free)
	while _debris.size() > 70:
		var old = _debris.pop_front()
		if is_instance_valid(old): old.queue_free()

## un pezzo dell'auto si stacca e vola via (1 paraurti, 2 portiera, 3 cofano)
func detach_part(car: ArcadeCar, n: int) -> void:
	var b := car.global_transform.basis
	var col: Color = car_color(car.kind)
	var size := Vector3(car.half_width * 2.0, 0.22, 0.25); var at := Vector3(0, 0.45, -car.half_length); var c2 := Color("#2a2b33")
	if n == 2: size = Vector3(0.08, 0.55, 1.0); at = Vector3(car.half_width, 0.75, 0.2); c2 = col
	if n == 3: size = Vector3(car.half_width * 1.8, 0.08, 1.1); at = Vector3(0, 0.95, car.half_length - 0.7); c2 = col
	var rb := RigidBody3D.new(); rb.mass = 12.0
	var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = size; var mat := StandardMaterial3D.new(); mat.albedo_color = c2; bm.material = mat; mi.mesh = bm; rb.add_child(mi)
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = size; cs.shape = sh; rb.add_child(cs)
	add_child(rb); rb.global_transform = Transform3D(b, car.global_transform * at)
	rb.linear_velocity = car.linear_velocity * 0.7 + b * at.normalized() * 3.0 + Vector3.UP * 3.0; rb.angular_velocity = Vector3(randf() - 0.5, randf() - 0.5, randf() - 0.5) * 10.0
	rb.add_to_group("prop")
	get_tree().create_timer(25.0).timeout.connect(rb.queue_free)

func explode(p: Vector3, car: ArcadeCar) -> void:
	var l := OmniLight3D.new(); l.light_color = Color("#ffb040"); l.light_energy = 8.0; l.omni_range = 14.0; add_child(l); l.global_position = p + Vector3.UP
	create_tween().tween_property(l, "light_energy", 0.0, 0.6).finished.connect(l.queue_free)
	for k in 26: puff(p + Vector3(randf_range(-1.2, 1.2), randf_range(0, 1), randf_range(-1.2, 1.2)), [Color("#ffe14a"), Color("#ff8a1e"), Color("#e2401a"), Color("#2a2a2e")][k % 4], randf_range(0.5, 1.1), randf_range(2.0, 4.5), randf_range(0.6, 1.4))
	debris(p, car_color(car.kind), 8)
	for b in get_tree().get_nodes_in_group("vehicle"):
		if b is RigidBody3D and b != car:
			var d: Vector3 = (b as Node3D).global_position - p
			if d.length() < 8.0:
				(b as RigidBody3D).apply_central_impulse((d.normalized() + Vector3.UP * 0.6) * (8.0 - d.length()) * 700.0)
				if b is ArcadeCar:
					(b as ArcadeCar).add_damage((8.0 - d.length()) * 9.0)
					if d.length() < 4.5: (b as ArcadeCar).ignite()        # le fiamme passano all'auto accanto: reazione a catena
	for r in get_tree().get_nodes_in_group("prop"):
		var d2: Vector3 = (r as Node3D).global_position - p
		if d2.length() < 7.0: (r as RigidBody3D).apply_central_impulse((d2.normalized() + Vector3.UP) * (7.0 - d2.length()) * (r as RigidBody3D).mass * 1.5)
	car.apply_central_impulse(Vector3.UP * car.mass * 6.0); car.apply_torque_impulse(Vector3(randf() - 0.5, 0, randf() - 0.5) * car.mass * 6.0)
	walkers.blast(p, 9.0)
	if car == main.player.car or (is_instance_valid(car.last_hit) and car.last_hit == main.player.car): crime(1, "")

# ---------------------------------------------------------------- reati, stelle, polizia, arresto
func crime(n: int, why: String) -> void:
	if n == 1 and _crime_cd > 0.0 and wanted > 0: wanted_t = 0.0; return      # reati in fila (entro 6 s) non fanno salire subito altre stelle
	_crime_cd = 6.0
	var before := wanted
	wanted = clamp(wanted + n, 0, 3); wanted_t = 0.0
	if wanted > before: show_msg("Ricercato! " + "★".repeat(wanted))
	walkers.panic = 6.0

func on_car_taken(car: ArcadeCar) -> void:
	if car.brain != null: walkers.spawn_fleeing(car.global_position + car.global_transform.basis.x * (car.half_width + 0.6), "walker3")   # il conducente scappa
	if car.kind == "police": wanted = 3; wanted_t = 0.0; show_msg("Auto della polizia rubata! ★★★")
	elif car.brain != null: crime(1, "")

func on_pedestrian_hit(by: Node) -> void:
	if by == main.player.car: crime(1, "")

func _physics_process(dt: float) -> void:
	_crime_cd -= dt
	_update_trails()
	if Engine.get_physics_frames() % 60 == 30: _clear_wrecks()
	if Engine.get_physics_frames() % 4 == 0: _dyn_shadows()
	if interiors and interiors.active:                     # dentro un edificio: la polizia ti perde di vista, la vita torna
		if wanted > 0: wanted_t += dt; if wanted_t > LOSE_T: wanted -= 1; wanted_t = 0.0; if wanted == 0: show_msg("Seminati!")
		if wanted == 0: health = min(100.0, health + dt * 4.0)
		return
	# polizia: tante auto quante le stelle (1, 2, 3), una nuova ogni 4 s al massimo
	police = police.filter(func(c): return is_instance_valid(c))
	var want_n := wanted
	var alive := police.filter(func(c): return not c.dead and c.brain != null)
	if alive.size() < want_n and Engine.get_physics_frames() % 240 == 0: _spawn_police()
	if wanted == 0:
		for c in police: if c.brain is Traffic.PoliceBrain: c.brain = null
	# seminare: senza polizia entro 35 m le stelle calano (LOSE_T secondi per stella)
	var seen := false
	for c in alive: if c.global_position.distance_to(target().global_position) < 35.0: seen = true
	if wanted > 0:
		wanted_t = 0.0 if seen else wanted_t + dt
		if wanted_t > LOSE_T: wanted -= 1; wanted_t = 0.0; if wanted == 0: show_msg("Seminati!")
	# arresto: a piedi, con la polizia ferma accanto
	if wanted > 0 and player_on_foot():
		for c in alive:
			if c.global_position.distance_to(main.player.global_position) < 3.5 and c.speed() < 2.0: _arrest(); break
	for c in police: _siren(c)
	# i poliziotti scendono quando l'auto si ferma vicino a te
	if wanted > 0:
		for c in alive:
			if c.has_meta("unloaded"): continue
			var dd: float = c.global_position.distance_to(target().global_position)
			c.set_meta("slow_t", float(c.get_meta("slow_t", 0.0)) + dt if c.speed() < 2.0 else 0.0)
			if (dd < 16.0 and c.speed() < 4.0) or (dd < 32.0 and float(c.get_meta("slow_t")) > 2.0):   # vicino e fermo, o bloccato poco lontano
				c.set_meta("unloaded", true)
				var n := 4 if c.kind == "police_van" else 2
				for k in n:
					var side: float = 1.0 if k % 2 == 0 else -1.0
					walkers.spawn_cop(c.global_transform * Vector3(side * (c.half_width + 0.7), 0, (k / 2) * -1.6 + 0.4), c)
				if _crime_cd < 3.0: show_msg("Polizia! Fermati!")
	# vita: torna piano piano se nessuno ti cerca
	_hurt_t -= dt
	if wanted == 0: health = min(100.0, health + dt * 4.0)
	_update_gate(dt)

## un poliziotto spara verso un punto: scia, e se colpisce Marc (o la sua auto) fa danno
func cop_fire(from: Vector3, at: Vector3, shooter: Node) -> void:
	var d := at - from; d.y = 0.0
	d = d.normalized().rotated(Vector3.UP, randf_range(-0.16, 0.16))              # mira imprecisa: molti colpi vanno a vuoto
	var q := PhysicsRayQueryParameters3D.create(from, from + d * 30.0); q.collision_mask = 1 | 4
	if shooter is CollisionObject3D: q.exclude = [(shooter as CollisionObject3D).get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	var end: Vector3 = hit.position if hit else from + d * 30.0
	puff(from + d * 0.5, Color("#ffe14a"), 0.3, 0.2, 0.08)
	tracer(from + d * 0.5, end, Color("#ffd27a"))
	if not hit: return
	var col: Object = hit.collider
	if col == main.player: hurt(randf_range(4.0, 6.0))
	elif col is ArcadeCar:
		(col as ArcadeCar).add_damage(2.5); puff(end, Color("#d8d8e0"), 0.25, 0.4, 0.3)
		if col == main.player.car and randf() < 0.15: hurt(3.0)
	else: puff(end, Color("#b8b0a0"), 0.18, 0.3, 0.25)

func hurt(dmg: float) -> void:
	if health <= 0.0: return
	health -= dmg; _hurt_t = 0.25
	if health <= 0.0: _wasted()

## Marc va a terra: si risveglia all'ospedale, paga e le stelle si azzerano
func _wasted() -> void:
	if main.player.car: main.player._exit_car()
	if seaplanes: seaplanes.force_exit()
	var m: Dictionary = main.city.markers.get("hospital_door", main.city.markers.spawn)
	main.player.global_position = Vector3(m.x, m.y + 0.3, m.z) + Vector3(sin(m.rot), 0, cos(m.rot)) * 2.0
	money -= 1000; wanted = 0; health = 100.0
	for c in police: if is_instance_valid(c): c.queue_free()
	police.clear(); walkers.clear_cops()
	show_msg("Ricoverato! Spese € 1.000")

## scia dei proiettili: una striscia luminosa che corre fino al bersaglio e una riga che sbiadisce
func tracer(a: Vector3, b: Vector3, col := Color("#ffd84a"), w := 0.09) -> void:
	var l := a.distance_to(b)
	if l < 0.3: return
	var dir := (b - a) / l
	var line := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(w, w, l); line.mesh = bm
	var mat := StandardMaterial3D.new(); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = Color(col.r, col.g, col.b, 0.95); line.material_override = mat; line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(line); line.global_transform = Transform3D(Basis.looking_at(dir, Vector3.UP), (a + b) / 2.0)
	var tw := line.create_tween(); tw.set_parallel(true)
	tw.tween_property(mat, "albedo_color:a", 0.0, 0.3); tw.tween_property(line, "scale", Vector3(0.25, 0.25, 1.0), 0.3)
	tw.chain().tween_callback(line.queue_free)
	var head := MeshInstance3D.new(); var hm := BoxMesh.new(); hm.size = Vector3(w * 1.6, w * 1.6, min(1.5 + w * 10.0, l)); head.mesh = hm
	var m2 := StandardMaterial3D.new(); m2.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m2.albedo_color = Color(1, 1, 0.92); head.material_override = m2
	head.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(head); head.global_transform = Transform3D(Basis.looking_at(dir, Vector3.UP), a + dir * min(1.1, l * 0.5))
	var t2 := head.create_tween(); t2.tween_property(head, "global_position", b - dir * min(1.1, l * 0.5), l / 260.0); t2.tween_callback(head.queue_free)

# ---------------------------------------------------------------- sopraelevata liscia (rampe senza gradini), disegnata dai punti della mappa
func _elevated() -> void:
	var pts: Array = main.city.get("elevated", [])
	if pts.size() < 2: return
	var g: float = main.city.roads.ground
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var asph := Color("#4b4e57"); var edge := Color("#c8c4ba"); var side := Color("#9a968e"); var wall_top := Color("#e4e0d6"); var line := Color("#eeeae0")
	var acc := 0.0
	for i in pts.size() - 1:
		var a := Vector3(pts[i][0], pts[i][1], pts[i][2]); var b := Vector3(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2])
		if a.y - g < 0.015 and b.y - g < 0.015: acc += a.distance_to(b); continue
		a.y = max(a.y, g + 0.02); b.y = max(b.y, g + 0.02)
		var f := Vector3(b.x - a.x, 0, b.z - a.z).normalized(); var r := Vector3(-f.z, 0, f.x)
		var hw := 4.7
		_quad(st, a - r * hw, b - r * hw, b + r * hw, a + r * hw, asph)                        # carreggiata
		for sd in [-1.0, 1.0]:
			_quad(st, a + r * sd * hw, b + r * sd * hw, b + r * sd * (hw - 0.45) , a + r * sd * (hw - 0.45), edge, 0.005)
			var dn := Vector3(0, -0.45, 0)
			_quad(st, a + r * sd * hw + dn, b + r * sd * hw + dn, b + r * sd * hw, a + r * sd * hw, side, 0.0, r * sd)   # spessore della lastra
			var wh: float = clamp(min(a.y, b.y) - g, 0.0, 0.8)                                  # muretto: cresce con la rampa, nasce dal bordo
			if wh > 0.05:
				var o: Vector3 = r * sd * (hw - 0.12); var up := Vector3(0, wh, 0)
				_quad(st, a + o + r * sd * 0.12, b + o + r * sd * 0.12, b + o + r * sd * 0.12 + up, a + o + r * sd * 0.12 + up, edge, 0.0, r * sd)
				_quad(st, a + o - r * sd * 0.14, b + o - r * sd * 0.14, b + o - r * sd * 0.14 + up, a + o - r * sd * 0.14 + up, edge.darkened(0.06), 0.0, -r * sd)
				_quad(st, a + o - r * sd * 0.14 + up, b + o - r * sd * 0.14 + up, b + o + r * sd * 0.12 + up, a + o + r * sd * 0.12 + up, wall_top)
		_quad(st, a - r * hw + Vector3(0, -0.45, 0), a + r * hw + Vector3(0, -0.45, 0), b + r * hw + Vector3(0, -0.45, 0), b - r * hw + Vector3(0, -0.45, 0), side.darkened(0.3), 0.0, Vector3.DOWN)   # sotto
		var seg := a.distance_to(b)
		if fmod(acc, 4.0) < 2.0: _quad(st, a - r * 0.08, b - r * 0.08, b + r * 0.08, a + r * 0.08, line, 0.01)   # tratteggio centrale
		acc += seg
	var mi := MeshInstance3D.new(); mi.mesh = st.commit(); mi.name = "Sopraelevata"
	mi.material_override = _vc_mat(); add_child(mi)

## quadrilatero a,b,c,d rivolto verso "face" (giro orario visto da quel lato, come vuole Godot)
func _quad(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color, lift := 0.0, face := Vector3.UP) -> void:
	var up := Vector3(0, lift, 0)
	var n := (b - a).cross(c - a)
	var order := [a, b, c, a, c, d]
	if n.dot(face) > 0.0: order = [a, c, b, a, d, c]; n = -n
	st.set_color(col); st.set_normal(-n.normalized())
	for v in order: st.add_vertex(v + up)

# ---------------------------------------------------------------- cancello della pista: la sbarra si alza quando arriva qualcuno
func _rally_gate() -> void:
	if not main.city.markers.has("rally_gate"): return
	var m: Dictionary = main.city.markers.rally_gate
	var c := Vector3(m.x, m.y, m.z); var f := Vector3(sin(m.rot), 0, cos(m.rot)); var r := Vector3(f.z, 0, -f.x)
	var post := Node3D.new(); add_child(post); post.global_position = c - r * 4.6
	var grey := StandardMaterial3D.new(); grey.albedo_color = Color("#5a5e68")
	var pm := MeshInstance3D.new(); var pb := BoxMesh.new(); pb.size = Vector3(0.35, 1.2, 0.35); pb.material = grey; pm.mesh = pb; pm.position.y = 0.6; post.add_child(pm)
	var holder := Node3D.new(); post.add_child(holder); holder.position.y = 1.05; holder.rotation.y = atan2(-r.z, r.x)
	var arm := Node3D.new(); holder.add_child(arm)
	var red := StandardMaterial3D.new(); red.albedo_color = Color("#d8302a"); var white := StandardMaterial3D.new(); white.albedo_color = Color("#f4f4f0")
	for i in 9:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(1.0, 0.14, 0.14); bm.material = red if i % 2 == 0 else white; mi.mesh = bm; mi.position.x = 0.5 + i * 1.0; arm.add_child(mi)
	var body := StaticBody3D.new(); add_child(body)
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = Vector3(9.0, 1.0, 0.3); cs.shape = sh; body.add_child(cs)
	body.global_transform = Transform3D(Basis(Vector3.UP, m.rot), c + Vector3.UP * 0.9)
	_gate = {"arm": arm, "pos": c, "angle": 0.0, "shape": cs}

func _update_gate(dt: float) -> void:
	if _gate.is_empty(): return
	var near := false
	for v in get_tree().get_nodes_in_group("vehicle"):
		if (v as Node3D).global_position.distance_to(_gate.pos) < 13.0: near = true; break
	if main.player.global_position.distance_to(_gate.pos) < 13.0: near = true
	_gate.angle = move_toward(_gate.angle, 1.45 if near else 0.0, dt * 1.6)
	(_gate.arm as Node3D).rotation.z = _gate.angle
	(_gate.shape as CollisionShape3D).disabled = _gate.angle > 0.6

func _spawn_police() -> void:
	var tp := target().global_position
	var best := -1; var bd := 0.0
	for i in traffic.nodes.size():
		var d: float = traffic.nodes[i].distance_to(tp)
		if d > 45.0 and d < 95.0 and (best == -1 or abs(d - 60.0) < abs(bd - 60.0)): best = i; bd = d
	if best == -1: best = randi() % traffic.nodes.size()
	var p: Vector3 = traffic.nodes[best]
	var kind := "police_van" if wanted >= 3 and police.filter(func(c): return c.kind == "police_van").size() < 1 else "police"   # a tre stelle arriva anche un furgone
	var car: ArcadeCar = traffic.spawn_car(kind, p + Vector3(randf_range(-1, 1), 0, randf_range(-1, 1)), (tp - p).normalized(), 0, 1)
	var br := Traffic.PoliceBrain.new(); br.game = self; car.brain = br
	for k in 2:
		var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.5, 0.18, 0.3); mi.mesh = bm
		var mat := StandardMaterial3D.new(); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; mat.albedo_color = Color("#ff2a2a") if k == 0 else Color("#2a5aff"); mi.material_override = mat
		mi.position = Vector3(0.35 if k == 0 else -0.35, main.city.cars[kind].roofY + 0.04, 1.12 if kind == "police_van" else -0.1); mi.name = "Siren%d" % k; car.add_child(mi)
	police.append(car)

func _siren(c: ArcadeCar) -> void:
	if not c.has_node("Siren0"): return
	var on: bool = c.brain != null and not c.dead and (Time.get_ticks_msec() / 220) % 2 == 0
	(c.get_node("Siren0") as Node3D).visible = on or c.brain == null
	(c.get_node("Siren1") as Node3D).visible = not on and c.brain != null

func _arrest() -> void:
	money -= 1000
	wanted = 0
	var m: Dictionary = main.city.markers.get("police_door", main.city.markers.spawn)
	main.player.global_position = Vector3(m.x, m.y + 0.2, m.z - 1.5)
	show_msg("Arrestato! Pagati € 1.000" if money >= 0 else "Arrestato! Debito: € %d" % money)
	for c in police: if is_instance_valid(c): c.queue_free()
	police.clear(); walkers.clear_cops()

# ---------------------------------------------------------------- pali della luce con i fili, parcheggio, oggetti da travolgere
func _power_lines() -> void:
	var stool := SurfaceTool.new(); stool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var body := StaticBody3D.new(); body.name = "PowerPoles"; add_child(body)
	var poles: Array = []
	for line in main.city.poles:
		var row: Array[Vector3] = []
		for q in line: row.append(Vector3(q[0], main.ground_y(q[0], q[1]), q[1]))
		if row.size() > 1: poles.append(row)
	var wood := Color("#6b4a32"); var wire := Color("#1b1c20")
	for line in poles:
		for i in line.size():
			var p: Vector3 = line[i]
			_box(stool, p + Vector3(0, 3.9, 0), Vector3(0.22, 7.8, 0.22), wood)
			var along: Vector3 = ((line[min(i + 1, line.size() - 1)] as Vector3) - (line[max(i - 1, 0)] as Vector3)).normalized()
			var across := Vector3(-along.z, 0, along.x)
			_box(stool, p + Vector3(0, 7.3, 0), Vector3(0.14, 0.14, 0.14) + across.abs() * 1.6, wood)
			for s in [-0.7, 0.0, 0.7]: _box(stool, p + Vector3(0, 7.45, 0) + across * s, Vector3(0.08, 0.16, 0.08), Color("#d8e0e8"))
			var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = Vector3(0.24, 7.8, 0.24); cs.shape = sh; cs.position = p + Vector3(0, 3.9, 0); body.add_child(cs)
			if i + 1 < line.size():
				var q: Vector3 = line[i + 1]
				for s in [-0.7, 0.0, 0.7]:
					var a: Vector3 = p + Vector3(0, 7.5, 0) + across * s; var b: Vector3 = q + Vector3(0, 7.5, 0) + across * s
					for k in 8:
						var t0 := k / 8.0; var t1 := (k + 1) / 8.0
						var m0: Vector3 = a.lerp(b, t0) - Vector3.UP * sin(t0 * PI) * 0.7; var m1: Vector3 = a.lerp(b, t1) - Vector3.UP * sin(t1 * PI) * 0.7
						_seg(stool, m0, m1, 0.05, wire)
	var mesh := stool.commit()
	var mi := MeshInstance3D.new(); mi.mesh = mesh; mi.material_override = _vc_mat(); add_child(mi)

func _vc_mat() -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = 1.0; return m

func _box(st: SurfaceTool, c: Vector3, s: Vector3, col: Color) -> void:
	var h := s / 2.0
	var v := [Vector3(-h.x, -h.y, -h.z), Vector3(h.x, -h.y, -h.z), Vector3(h.x, h.y, -h.z), Vector3(-h.x, h.y, -h.z), Vector3(-h.x, -h.y, h.z), Vector3(h.x, -h.y, h.z), Vector3(h.x, h.y, h.z), Vector3(-h.x, h.y, h.z)]
	var f := [[0, 3, 2, 1, Vector3.FORWARD], [4, 5, 6, 7, Vector3.BACK], [0, 4, 7, 3, Vector3.LEFT], [1, 2, 6, 5, Vector3.RIGHT], [3, 7, 6, 2, Vector3.UP], [0, 1, 5, 4, Vector3.DOWN]]
	for q in f:
		var shade: float = 1.0 if q[4] == Vector3.UP else (0.8 if q[4].x != 0.0 else 0.9)
		st.set_color(Color(col.r * shade, col.g * shade, col.b * shade)); st.set_normal(q[4])
		for idx in [0, 1, 2, 0, 2, 3]: st.add_vertex(c + v[q[idx]])

func _seg(st: SurfaceTool, a: Vector3, b: Vector3, t: float, col: Color) -> void:
	var c := (a + b) / 2.0; var d := b - a
	var xf := Transform3D(Basis.looking_at(d.normalized(), Vector3.UP if abs(d.normalized().y) < 0.99 else Vector3.RIGHT), c)
	var h := Vector3(t / 2.0, t / 2.0, d.length() / 2.0)
	var v := [Vector3(-h.x, -h.y, -h.z), Vector3(h.x, -h.y, -h.z), Vector3(h.x, h.y, -h.z), Vector3(-h.x, h.y, -h.z), Vector3(-h.x, -h.y, h.z), Vector3(h.x, -h.y, h.z), Vector3(h.x, h.y, h.z), Vector3(-h.x, h.y, h.z)]
	st.set_color(col); st.set_normal(Vector3.UP)
	for q in [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]]:
		for idx in [0, 1, 2, 0, 2, 3]: st.add_vertex(xf * v[q[idx]])

## spazio libero? (nessuna collisione in una scatola)
func _free(c: Vector3, size: Vector3, rot := 0.0) -> bool:
	var q := PhysicsShapeQueryParameters3D.new(); var sh := BoxShape3D.new(); sh.size = size; q.shape = sh
	q.transform = Transform3D(Basis(Vector3.UP, rot), c)
	return get_world_3d().direct_space_state.intersect_shape(q, 1).is_empty()

func _parking_lot() -> void:
	var kinds := ["sedan_red", "sedan_teal", "taxi", "pickup_cream", "sedan_white", "jeep_red", "sedan_dark", "van_white", "suv_black", "sport_red"]
	var n := 0
	for sp in main.city.parking:
		if not sp.get("force", false) and randf() > (0.6 if sp.get("lot", false) else 0.8): continue
		var c := Vector3(sp.x, main.ground_y(sp.x, sp.z) + 0.1, sp.z)
		var car := ArcadeCar.new(); add_child(car); car.setup(main, self, sp.get("kind", kinds[n % kinds.size()])); n += 1
		car.global_transform = Transform3D(Basis(Vector3.UP, sp.rot + randf_range(-0.04, 0.04)), c)
		_sleepers.append(car)

func _street_props() -> void:
	for pr in main.city.props:
		var p := Vector3(pr.x, main.ground_y(pr.x, pr.z), pr.z)
		match pr.kind:
			"bin": _prop(p, Vector3(0.5, 0.9, 0.5), Color("#3f9a4a"), 14.0)
			"cone": _prop(p, Vector3(0.45, 0.7, 0.45), Color("#f08a2a"), 3.0)
			"box": _prop(p, Vector3(0.6, 1.1, 0.45), Color("#2f6fd6"), 20.0)
			"mailbox": _prop(p, Vector3(0.3, 1.1, 0.4), Color("#c8463a"), 8.0)
	for lb in main.city.labels:                                   # insegne sui negozi
		if lb.text in ["FARMACIA", "BANCA"]: continue                 # farmacia (croce verde) e banca (dollaro): solo il disegno, niente scritta
		var l := sign_label(lb.text, Color(lb.get("col", "#ffffff")), 0.85 * lb.get("size", 1.0))
		l.position = Vector3(lb.x, lb.y, lb.z); l.rotation.y = lb.rot; add_child(l)
	_roof_signs()

## insegna sul tetto per le attività con il nome su una facciata che dalla telecamera non si vede (girata verso nord)
## scritta delle insegne: carattere piccolo e nitido (1 punto del carattere ≈ 1 pixel dello schermo), senza sfumature,
## con un bordo scuro di 2 pixel: nella vista a pixel resta leggibile invece di impastarsi
var _sign_font: SystemFont
func sign_label(t: String, col: Color, em: float) -> Label3D:
	if _sign_font == null:
		_sign_font = SystemFont.new(); _sign_font.font_names = PackedStringArray(["Verdana", "Tahoma", "Arial", "Sans-Serif"])
		_sign_font.font_weight = 800; _sign_font.antialiasing = TextServer.FONT_ANTIALIASING_NONE
		_sign_font.hinting = TextServer.HINTING_NORMAL; _sign_font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	var l := Label3D.new(); l.text = t; l.font = _sign_font; l.font_size = 14; l.pixel_size = em / 14.0; l.outline_size = 4
	l.modulate = col; l.outline_modulate = Color("#14161e"); l.double_sided = false
	l.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST; l.alpha_cut = Label3D.ALPHA_CUT_DISCARD; l.shaded = false
	return l

## disegni a pixel delle insegne speciali ("." = vuoto)
const ICON_CROSS := ["...ddddd...", "...dGGGd...", "...dGGGd...", "ddddGGGdddd", "dGGGGGGGGGd", "dGGGGGGGGGd", "dGGGGGGGGGd", "ddddGGGdddd", "...dGGGd...", "...dGGGd...", "...ddddd..."]
const ICON_COCKTAIL := ["..........rr.", ".........r...", "pppppppppppp.", ".pccccccocp..", "..pcccccccp..", "...pcccccp...", "....pcccp....", ".....pcp.....", "......p......", "......p......", "......p......", "......p......", "....ppppp...."]
const ICON_PISTOL := ["...kkkkkkkkkkkkkkkkk", "...kssssssssssssssssk", "...kssssssssssssssssk", "...kkkkkkkkkkkkkkkkkk", "...kbbbbkk..k........", "..kbbbbk..kk.........", "..kbbbbk.............", ".kbbbbk..............", ".kbbbbk..............", "kbbbbk...............", "kkkkkk..............."]
const ICON_RCROSS := ["...RRR...", "...RRR...", "...RRR...", "RRRRRRRRR", "RRRRRRRRR", "RRRRRRRRR", "...RRR...", "...RRR...", "...RRR..."]
const ICON_BARBER := ["...hhhhhhh...", "..hhhhhhhhh..", ".hhhhhhhhhhh.", ".hhfffffffhh.", ".hfffffffffh.", "ffkkfffffkkff", ".fffffffffff.", ".fBBBBfBBBBf.",
	".BBBBBBBBBBB.", ".BBBBRRRBBBB.", ".BBBBBBBBBBB.", "..BBBBBBBBB..", "...BBBBBBB...", "....BBBBB....", ".....BBB....."]
const ICON_DOLLAR := ["....GG....", "..GGGGGG..", ".GG.GG.GG.", ".GG.GG....", "..GGGGG...", "....GGGG..", "....GG.GG.", ".GG.GG.GG.", "..GGGGGG..", "....GG...."]
const ICON_PAL := {"d": Color("#0f5a2a"), "G": Color("#2fe05a"), "p": Color("#ff4fd8"), "c": Color("#5ae6ff"), "o": Color("#6ac23a"), "r": Color("#ff3a3a"),
	"k": Color("#1b1c22"), "s": Color("#a8aeb8"), "b": Color("#8a5a32"), "w": Color("#f2ead6"), "R": Color("#c8302a"), "n": Color("#1b2236"),
	"h": Color("#3a2414"), "f": Color("#f0b98a"), "B": Color("#6b3e1f")}

## un disegno a pixel come blocchetti (piano XY, alto +y, davanti +z). frame = [riempimento, bordo]: cornice intorno al disegno
func _icon_mesh(rows: Array, cell: float, depth: float, glow: bool, frame := "") -> MeshInstance3D:
	var grid: Array = rows.duplicate()
	if frame != "":
		var w0 := 0
		for r in grid: w0 = max(w0, (r as String).length())
		var g2: Array = []
		g2.append(frame[1].repeat(w0 + 4)); g2.append(frame[1] + frame[0].repeat(w0 + 2) + frame[1])
		for r in grid: g2.append(frame[1] + frame[0] + (r as String).rpad(w0, ".").replace(".", frame[0]) + frame[0] + frame[1])
		g2.append(frame[1] + frame[0].repeat(w0 + 2) + frame[1]); g2.append(frame[1].repeat(w0 + 4))
		grid = g2
	var h := grid.size(); var w := 0
	for r in grid: w = max(w, (r as String).length())
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in h:
		var row: String = grid[j]
		for i in row.length():
			var ch := row[i]
			if ch == "." or not ICON_PAL.has(ch): continue
			var c := Vector3((i - w / 2.0 + 0.5) * cell, (h / 2.0 - j - 0.5) * cell, 0)
			_icon_box(st, c, Vector3(cell, cell, depth), ICON_PAL[ch])
	var mi := MeshInstance3D.new(); mi.mesh = st.commit()
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true
	if glow: m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	return mi

func _icon_box(st: SurfaceTool, c: Vector3, sz: Vector3, col: Color) -> void:
	var hs := sz / 2.0
	for f in [[Vector3.RIGHT, Vector3.UP, Vector3.BACK], [Vector3.LEFT, Vector3.BACK, Vector3.UP], [Vector3.UP, Vector3.BACK, Vector3.RIGHT],
			[Vector3.DOWN, Vector3.RIGHT, Vector3.BACK], [Vector3.BACK, Vector3.RIGHT, Vector3.UP], [Vector3.FORWARD, Vector3.UP, Vector3.RIGHT]]:
		var n: Vector3 = f[0]; var u: Vector3 = f[1]; var v: Vector3 = f[2]
		var hn: float = absf(n.dot(hs)); var hu: float = absf(u.dot(hs)); var hv: float = absf(v.dot(hs))
		var o: Vector3 = c + n * hn - u * hu - v * hv
		var pu: Vector3 = u * hu * 2.0; var pv: Vector3 = v * hv * 2.0
		st.set_color(col); st.set_normal(n)
		for q in [o, o + pu + pv, o + pu, o, o + pv, o + pu + pv]: st.add_vertex(q)

## edificio a cui appartiene un'insegna (la facciata su cui è appesa)
func _label_house(lb: Dictionary, houses: Array) -> StaticBody3D:
	var n := Vector3(sin(lb.rot), 0, cos(lb.rot))
	var lp := Vector3(lb.x, lb.y, lb.z) - n * 1.0
	var best: StaticBody3D = null; var bd := 2.0
	for h in houses:
		var hb := h as StaticBody3D
		var loc := hb.to_local(lp); var half: Vector3 = hb.get_meta("size") / 2.0
		var out := Vector3(max(abs(loc.x) - half.x, 0.0), 0, max(abs(loc.z) - half.z, 0.0)).length()
		if out < bd: bd = out; best = hb
	return best

## mezza larghezza di un edificio lungo una direzione orizzontale
func _half_along(hb: StaticBody3D, d: Vector3) -> float:
	var half: Vector3 = hb.get_meta("size") / 2.0; var b := hb.global_transform.basis
	return absf(d.dot(b.x.normalized())) * half.x + absf(d.dot(b.z.normalized())) * half.z

func _roof_signs() -> void:
	var yaw := deg_to_rad(CAM_YAW)
	var to_cam := Vector3(sin(yaw), 0, cos(yaw))
	var houses := get_tree().get_nodes_in_group("building")
	var done := {}
	for lb in main.city.labels:
		var t: String = lb.text
		if t in ["TRIBUNA", "PISTA RALLY", "IDROVOLANTE", "SALTO", "RALLY"] or t.begins_with("BOX"): continue
		var n := Vector3(sin(lb.rot), 0, cos(lb.rot))
		var special := t in ["FARMACIA", "BAR", "ARMERIA", "BANCA", "OSPEDALE", "BARBIERE"]
		if not special and n.dot(to_cam) > 0.3: continue                  # facciata visibile: basta l'insegna normale
		var best := _label_house(lb, houses)
		if best == null or done.has(best): continue
		done[best] = true
		var size: Vector3 = best.get_meta("size")
		var top := best.global_position.y + size.y / 2.0
		var c := best.global_position
		match t:
			"FARMACIA":                                                  # croce verde luminosa su un palo, sul tetto
				_roof_icon(c, top, yaw, _icon_mesh(ICON_CROSS, 0.24, 0.3, true), Color("#2fe05a"))
			"OSPEDALE":                                                  # croce rossa su fondo bianco, sul tetto
				_roof_icon(c, top, yaw, _icon_mesh(ICON_RCROSS, 0.26, 0.3, true, "wR"), Color("#ff6a5a"))
			"BAR":                                                       # bicchiere da cocktail al neon su un palo, di fianco al locale
				_side_sign(best, n, to_cam, yaw, _icon_mesh(ICON_COCKTAIL, 0.22, 0.2, true, "nn"), Color("#ff4fd8"))
			"ARMERIA":                                                   # pistola su un cartello, di fianco al negozio
				_side_sign(best, n, to_cam, yaw, _icon_mesh(ICON_PISTOL, 0.17, 0.2, false, "wR"), Color("#ffd8a0"))
			"BARBIERE":                                                  # uomo con la barba e palo a strisce bianche, rosse e blu
				var root := _side_sign(best, n, to_cam, yaw, _icon_mesh(ICON_BARBER, 0.2, 0.2, false, "wn"), Color.TRANSPARENT)
				for k in 14:
					var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.3, 0.3, 0.3); mi.mesh = bm; mi.position = Vector3(0, 0.15 + k * 0.3, 0)
					var m := StandardMaterial3D.new(); m.albedo_color = [Color("#f2ead6"), Color("#d23a32"), Color("#f2ead6"), Color("#2f5fc8")][k % 4]; mi.material_override = m; root.add_child(mi)
			"BANCA":                                                     # grande dollaro verde in piedi sul tetto
				var root := Node3D.new(); add_child(root); root.global_position = Vector3(c.x, top, c.z); root.rotation.y = yaw
				var dol := _icon_mesh(ICON_DOLLAR, 0.32, 0.3, false, "wd"); dol.position.y = 2.6; root.add_child(dol)
				for sx in [-1.0, 1.0]:
					var pole := MeshInstance3D.new(); var pm := BoxMesh.new(); pm.size = Vector3(0.16, 1.2, 0.16); pole.mesh = pm; pole.position = Vector3(sx * 1.2, 0.6, 0); root.add_child(pole)
			_:
				var w: float = clamp(t.length() * 1.1 + 1.0, 3.0, 13.0)
				var root := Node3D.new(); add_child(root)
				root.global_position = Vector3(c.x, top, c.z)
				root.rotation.y = yaw
				var col := Color(lb.get("col", "#ffffff"))
				var panel := Color("#232634") if col.v > 0.6 else Color("#f2ead6")
				for part in [[Vector3(-w * 0.35, 0.55, 0), Vector3(0.14, 1.1, 0.14), Color("#4a4c55")], [Vector3(w * 0.35, 0.55, 0), Vector3(0.14, 1.1, 0.14), Color("#4a4c55")],
						[Vector3(0, 1.8, 0), Vector3(w, 1.6, 0.22), panel], [Vector3(0, 2.65, 0), Vector3(w + 0.1, 0.12, 0.3), col.darkened(0.2)]]:
					var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = part[1]; mi.mesh = bm; mi.position = part[0]
					var m := StandardMaterial3D.new(); m.albedo_color = part[2]; mi.material_override = m; root.add_child(mi)
				var l := sign_label(t, col if col.v > 0.6 else Color("#1b1626"), 1.45); l.position = Vector3(0, 1.8, 0.13); root.add_child(l)

## disegno luminoso su un palo, in mezzo al tetto
func _roof_icon(c: Vector3, top: float, yaw: float, icon: MeshInstance3D, light: Color) -> Node3D:
	var root := Node3D.new(); add_child(root); root.global_position = Vector3(c.x, top, c.z); root.rotation.y = yaw
	var pole := MeshInstance3D.new(); var pm := BoxMesh.new(); pm.size = Vector3(0.18, 1.6, 0.18); pole.mesh = pm; pole.position.y = 0.8; root.add_child(pole)
	var ab := icon.get_aabb(); icon.position.y = 1.6 + ab.size.y / 2.0; root.add_child(icon)
	var lt := OmniLight3D.new(); lt.light_color = light; lt.light_energy = 0.8; lt.omni_range = 5.0; lt.position = Vector3(0, 3.0, 1.0); root.add_child(lt)
	return root

## cartello su un palo alto di fianco all'edificio (dal lato che si vede), girato verso la telecamera
func _side_sign(best: StaticBody3D, n: Vector3, to_cam: Vector3, yaw: float, board: MeshInstance3D, light: Color) -> Node3D:
	var size: Vector3 = best.get_meta("size"); var c := best.global_position
	var tan := Vector3(n.z, 0, -n.x)
	if tan.dot(to_cam) < 0.0: tan = -tan
	var base := c + tan * (_half_along(best, tan) + 1.3) + n * (_half_along(best, n) - 1.2)
	var root := Node3D.new(); add_child(root); root.global_position = Vector3(base.x, c.y - size.y / 2.0, base.z); root.rotation.y = yaw
	var pole := MeshInstance3D.new(); var pm := BoxMesh.new(); pm.size = Vector3(0.2, 4.2, 0.2); pole.mesh = pm; pole.position.y = 2.1; root.add_child(pole)
	var ab := board.get_aabb(); board.position.y = 4.2 + ab.size.y / 2.0 - 0.1; root.add_child(board)
	if light.a > 0.0:
		var lt := OmniLight3D.new(); lt.light_color = light; lt.light_energy = 0.7; lt.omni_range = 5.0; lt.position = Vector3(0, 5.5, 1.0); root.add_child(lt)
	return root

func _prop(p: Vector3, s: Vector3, col: Color, m: float) -> void:
	var rb := RigidBody3D.new(); rb.mass = m
	var mi := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = s; var mat := StandardMaterial3D.new(); mat.albedo_color = col; bm.material = mat; mi.mesh = bm; mi.position.y = s.y / 2.0; rb.add_child(mi)
	var top := MeshInstance3D.new(); var tb := BoxMesh.new(); tb.size = Vector3(s.x * 1.1, 0.08, s.z * 1.1); var tm := StandardMaterial3D.new(); tm.albedo_color = col.darkened(0.3); tb.material = tm; top.mesh = tb; top.position.y = s.y; rb.add_child(top)
	var cs := CollisionShape3D.new(); var sh := BoxShape3D.new(); sh.size = s; cs.shape = sh; cs.position.y = s.y / 2.0; rb.add_child(cs)
	rb.add_to_group("prop"); add_child(rb); rb.global_position = p + Vector3.UP * 0.02
	_sleepers.append(rb)

# ---------------------------------------------------------------- stelle del ricercato, soldi, messaggi (stile pixel)
func _hud() -> void:
	var layer := CanvasLayer.new(); add_child(layer)
	var row := HBoxContainer.new(); row.set_anchors_preset(Control.PRESET_TOP_RIGHT); row.position = Vector2(-230, 12); row.add_theme_constant_override("separation", 4); layer.add_child(row)
	for i in 3:
		var l := Label.new(); l.text = "★"; l.add_theme_font_size_override("font_size", 46)
		l.add_theme_color_override("font_outline_color", Color("#1b1626")); l.add_theme_constant_override("outline_size", 12); row.add_child(l); stars.append(l)
	money_lbl = Label.new(); money_lbl.set_anchors_preset(Control.PRESET_TOP_RIGHT); money_lbl.position = Vector2(-230, 72)
	money_lbl.add_theme_font_size_override("font_size", 30); money_lbl.add_theme_color_override("font_color", Color("#7dff9a"))
	money_lbl.add_theme_color_override("font_outline_color", Color("#0f2a16")); money_lbl.add_theme_constant_override("outline_size", 10); layer.add_child(money_lbl)
	health_lbl = Label.new(); health_lbl.set_anchors_preset(Control.PRESET_TOP_RIGHT); health_lbl.position = Vector2(-230, 112)
	health_lbl.add_theme_font_size_override("font_size", 30); health_lbl.add_theme_color_override("font_outline_color", Color("#2a0f16")); health_lbl.add_theme_constant_override("outline_size", 10); layer.add_child(health_lbl)
	msg_lbl = Label.new(); msg_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP); msg_lbl.position = Vector2(-300, 110); msg_lbl.size = Vector2(600, 60)
	msg_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; msg_lbl.add_theme_font_size_override("font_size", 40)
	msg_lbl.add_theme_color_override("font_color", Color("#ffe14a")); msg_lbl.add_theme_color_override("font_outline_color", Color("#2a1a10")); msg_lbl.add_theme_constant_override("outline_size", 14)
	layer.add_child(msg_lbl)
	var hint := Label.new(); hint.text = "M  mappa"; hint.set_anchors_preset(Control.PRESET_TOP_RIGHT); hint.position = Vector2(-230, 152)
	hint.add_theme_font_size_override("font_size", 20); hint.add_theme_color_override("font_color", Color("#f4ead2"))
	hint.add_theme_color_override("font_outline_color", Color("#1b1626")); hint.add_theme_constant_override("outline_size", 8); layer.add_child(hint)

func show_msg(t: String) -> void:
	if msg_lbl: msg_lbl.text = t; _msg_t = 2.5

func _update_hud(dt: float) -> void:
	if stars.is_empty(): return
	var blink := wanted_t > 0.5 and (Time.get_ticks_msec() / 300) % 2 == 0
	for i in 3: stars[i].add_theme_color_override("font_color", Color("#ffd23a") if i < wanted and not blink else Color("#4a4458"))
	money_lbl.text = ("€ %d" % money) if money >= 0 else ("€ −%d" % -money)
	health_lbl.text = "♥ %d" % int(ceil(max(health, 0.0)))
	health_lbl.add_theme_color_override("font_color", Color("#ffffff") if _hurt_t > 0.0 else (Color("#ff5a5a") if health < 35.0 else Color("#ff8a9a")))
	_msg_t -= dt
	if _msg_t <= 0.0: msg_lbl.text = ""

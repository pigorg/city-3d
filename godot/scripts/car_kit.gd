class_name CarKit
## Costruisce la parte visibile delle auto voxel. Convenzione: muso verso +Z, ruote a terra a y = 0, centro dell'auto nell'origine.

const S := 0.03125          # cubetti di auto e ruote (3,125 cm)

static func body_visual(main: Node, kind: String) -> Node3D:
	var meta: Dictionary = main.city.cars[kind]
	var root := Node3D.new()
	var inner := Node3D.new(); inner.rotation.y = -PI / 2; root.add_child(inner)   # nel modello la lunghezza è lungo +X
	var m: Node3D = main.load_lod("res://assets/models/car_%s.glb" % kind, 26.0)
	m.position = Vector3(-meta.L / 2.0, 0, -meta.W / 2.0); inner.add_child(m)
	return root

static func wheel_visual(main: Node, kind := "wheel") -> Node3D:
	var root := Node3D.new()
	var inner := Node3D.new(); inner.rotation.y = PI / 2; root.add_child(inner)     # asse della ruota lungo X
	var w: Node3D = main.load_lod("res://assets/models/%s.glb" % kind, 18.0)
	w.position = Vector3(-0.5 * S, -0.5 * S, -4.0 * S); inner.add_child(w)
	return root

## posizioni dei centri ruota: [ant. sx, ant. dx, post. sx, post. dx]
static func wheel_spots(main: Node, kind: String) -> Array[Vector3]:
	var meta: Dictionary = main.city.cars[kind]
	var hx: float = meta.W / 2.0 - 0.12
	var zf: float = meta.wheelX[1] - meta.L / 2.0
	var zr: float = meta.wheelX[0] - meta.L / 2.0
	return [Vector3(hx, meta.R, zf), Vector3(-hx, meta.R, zf), Vector3(hx, meta.R, zr), Vector3(-hx, meta.R, zr)]

## due scatole di collisione: scocca (sollevata da terra, per salire sui marciapiedi) e abitacolo
static func add_shapes(body: CollisionObject3D, main: Node, kind: String, lift := 0.42) -> void:
	var meta: Dictionary = main.city.cars[kind]
	var low := BoxShape3D.new(); low.size = Vector3(meta.W - 0.04, 0.9 - lift + 0.19, meta.L - 0.1)
	var c1 := CollisionShape3D.new(); c1.shape = low; c1.position = Vector3(0, lift + low.size.y / 2.0, 0); body.add_child(c1)
	var top := BoxShape3D.new(); top.size = Vector3(meta.W - 0.35, meta.roofY - 0.9, meta.L * 0.5)
	var c2 := CollisionShape3D.new(); c2.shape = top; c2.position = Vector3(0, 0.9 + top.size.y / 2.0, -0.1); body.add_child(c2)

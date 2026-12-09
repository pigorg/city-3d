extends SceneTree
func _init() -> void:
	for path in ["res://assets/models/seaplane_A_lod.glb", "res://assets/models/car_van_white_lod.glb"]:
		var n: Node = (load(path) as PackedScene).instantiate()
		for mi in n.find_children("*", "MeshInstance3D", true, false):
			var mesh: Mesh = mi.mesh
			var up := 0; var dn := 0; var cols := {}
			for si in mesh.get_surface_count():
				var arr := mesh.surface_get_arrays(si)
				var nor: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]; var col: PackedColorArray = arr[Mesh.ARRAY_COLOR]
				for i in nor.size():
					if nor[i].y > 0.7: up += 1; var k := col[i].to_html(false); cols[k] = cols.get(k, 0) + 1
					if nor[i].y < -0.7: dn += 1
			var best := ""; var bn := 0
			for k in cols: if cols[k] > bn: bn = cols[k]; best = k
			print(path, " up=", up, " down=", dn, " top color=", best, " xform=", mi.transform)
	quit()

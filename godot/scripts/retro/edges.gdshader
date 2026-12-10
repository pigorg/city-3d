// Look "nuovo": contorni presi dalla profondità (sagome di case, auto, persone) e una luce sottile sugli spigoli
// (dove cambia la direzione delle facce). Lavora alla risoluzione bassa della vista a pixel: linee da 1 pixel.
// Serve il disegno Forward+ (per la texture delle normali).
shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, fog_disabled;

uniform sampler2D screen_tex : hint_screen_texture, filter_nearest;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform sampler2D normal_tex : hint_normal_roughness_texture, filter_nearest;
uniform float depth_edge = 0.35;     // salto di profondità (m) che fa contorno
uniform float outline_dark = 0.8;    // quanto scurisce il contorno
uniform float crease_light = 0.3;   // quanto schiarisce gli spigoli

void vertex() { POSITION = vec4(VERTEX.xy * 2.0, 1.0, 1.0); }

float lin_depth(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 v = inv_proj * vec4(uv * 2.0 - 1.0, d, 1.0);
	return -v.z / v.w;
}
vec3 nrm(vec2 uv) { return texture(normal_tex, uv).xyz * 2.0 - 1.0; }

void fragment() {
	vec2 px = 1.0 / VIEWPORT_SIZE;
	vec2 uv = SCREEN_UV;
	vec3 c = texture(screen_tex, uv).rgb;
	float d = lin_depth(uv, INV_PROJECTION_MATRIX);
	vec3 n = nrm(uv);
	vec2 o[4] = vec2[](vec2(px.x, 0.0), vec2(-px.x, 0.0), vec2(0.0, px.y), vec2(0.0, -px.y));
	float de = 0.0, ce = 0.0;
	for (int i = 0; i < 4; i++) {
		float dn = lin_depth(uv + o[i], INV_PROJECTION_MATRIX);
		de += clamp(dn - d - depth_edge, 0.0, 1.0);                // il vicino è molto più lontano: qui finisce la sagoma
		vec3 nn = nrm(uv + o[i]);
		float bend = 1.0 - dot(n, nn);
		// spigolo convesso: il vicino non è più vicino di noi e la nostra faccia guarda più verso l'alto/la luce
		ce += step(0.3, bend) * step(-0.08, dn - d) * step(0.05, n.y - nn.y + 0.5 * (n.z - nn.z));
	}
	float outline = clamp(de * 3.0, 0.0, 1.0);
	float crease = clamp(ce, 0.0, 1.0) * (1.0 - outline);
	c = mix(c, c * vec3(0.30, 0.28, 0.38), outline * outline_dark);
	c = c * (1.0 + crease * crease_light);
	ALBEDO = c;
}

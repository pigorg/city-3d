// Acqua intorno alla città: riquadri da 50 cm (stile voxel) con onde lente e riflessi chiari che scorrono.
shader_type spatial;
render_mode cull_disabled;

uniform vec3 deep : source_color = vec3(0.07, 0.20, 0.34);
uniform vec3 shallow : source_color = vec3(0.16, 0.42, 0.58);
uniform vec3 foam : source_color = vec3(0.75, 0.88, 0.95);
uniform float cell = 0.5;
uniform float box_foam = 1.0;
uniform float sparkles = 1.0;   // luccichii bianchi (la demo retro li riduce)   // schiuma lungo la banchina rettangolare della città (0 = no)

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void fragment() {
	vec2 c = floor(wpos.xz / cell);
	float t = TIME * 0.6;
	float w = sin(c.x * 0.35 + t) * 0.5 + sin(c.y * 0.27 - t * 0.8) * 0.5 + sin((c.x + c.y) * 0.18 + t * 1.3) * 0.4;
	w = floor(w * 2.5) / 2.5;                                   // sfumature a gradini, come i cubetti
	vec3 col = mix(deep, shallow, clamp(0.5 + w * 0.35, 0.0, 1.0));
	float sparkle = step(0.985, hash(c + floor(TIME * 1.5)));
	col = mix(col, foam, sparkle * 0.6 * sparkles);
	// vicino alla banchina l'acqua è più chiara (schiuma contro il muro)
	vec2 edge = abs(wpos.xz) - vec2(54.0, 50.0);
	float d = max(edge.x, edge.y);
	col = mix(col, foam, box_foam * step(d, 0.75) * step(0.0, d) * 0.35 * (0.6 + 0.4 * sin(TIME * 2.0 + c.x + c.y)));
	ALBEDO = col;
	ROUGHNESS = 0.12;
	SPECULAR = 0.7;
	METALLIC = 0.0;
}

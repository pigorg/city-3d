// Cielo notturno con stelle "a pixel" e luna a cubetti; di giorno sfumatura azzurra.
shader_type sky;

uniform vec3 night_top : source_color = vec3(0.035, 0.05, 0.11);
uniform vec3 night_hor : source_color = vec3(0.10, 0.13, 0.22);
uniform vec3 day_top : source_color = vec3(0.33, 0.58, 0.90);
uniform vec3 day_hor : source_color = vec3(0.72, 0.84, 0.95);
uniform float day = 0.0;
uniform vec3 moon_dir = vec3(-0.4, 0.55, -0.73);

float hash(vec3 p) {
	p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void sky() {
	vec3 d = normalize(EYEDIR);
	float h = clamp(d.y, 0.0, 1.0);
	vec3 col = mix(night_hor, night_top, pow(h, 0.55));
	// stelle: celle quadrate sulla volta, alcune più luminose, scintillio lento
	vec3 cell = floor(d * 170.0);
	float s = hash(cell);
	float star = step(0.9962, s) * smoothstep(0.02, 0.22, d.y);
	star *= 0.6 + 0.4 * fract(s * 913.0);
	col += vec3(0.9, 0.93, 1.0) * star * (1.0 + step(0.9993, s) * 1.5);
	// luna a cubetti con crateri e alone
	vec3 m = normalize(moon_dir);
	vec3 t1 = normalize(cross(m, vec3(0.0, 1.0, 0.0)));
	vec3 t2 = cross(t1, m);
	vec2 uv = vec2(dot(d, t1), dot(d, t2));
	float px = 0.0032;
	vec2 q = (floor(uv / px) + 0.5) * px;
	float r = length(q);
	float front = step(0.0, dot(d, m));
	float disc = step(r, 0.05) * front;
	float crater = hash(vec3(floor(uv / px * 0.34), 7.0));
	vec3 moonc = vec3(0.93, 0.94, 0.86) * (0.82 + 0.18 * step(0.35, crater)) * (1.0 - 0.18 * smoothstep(0.0, 0.05, length(q - vec2(-0.012, 0.012))));
	float halo = pow(max(dot(d, m), 0.0), 260.0) * 0.55 * front;
	col = mix(col, moonc * 1.5, disc) + vec3(0.5, 0.6, 0.85) * halo * (1.0 - disc);
	vec3 dayc = mix(day_hor, day_top, pow(h, 0.5));
	COLOR = mix(col, dayc, day);
}

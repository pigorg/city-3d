// Effetto pixel-art: l'immagine arriva già a bassa risoluzione (ingrandita a pixel netti);
// qui si aggiunge il contorno scuro sul lato più scuro dei bordi e una leggera riduzione dei colori.
shader_type canvas_item;

uniform float edge = 0.16;      // contorno solo sui salti di luce forti (sagome), non sui dettagli
uniform float strength = 0.55;
uniform float levels = 32.0;
uniform float vibrance = 0.12;

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void fragment() {
	vec2 px = TEXTURE_PIXEL_SIZE;
	vec3 c = texture(TEXTURE, UV).rgb;
	float l = lum(c);
	float m = max(max(lum(texture(TEXTURE, UV + vec2(px.x, 0.0)).rgb), lum(texture(TEXTURE, UV - vec2(px.x, 0.0)).rgb)),
	              max(lum(texture(TEXTURE, UV + vec2(0.0, px.y)).rgb), lum(texture(TEXTURE, UV - vec2(0.0, px.y)).rgb)));
	float g = lum(c);
	float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
	c = mix(vec3(g), c, 1.0 + vibrance * (1.0 - sat));   // colori più vivi (soprattutto quelli spenti)
	c = clamp(c, 0.0, 1.0);
	float outline = step(edge, m - l);
	c = mix(c, c * vec3(0.34, 0.33, 0.40), outline * strength);   // contorno scuro colorato (viola), non nero
	c = floor(c * levels + 0.5) / levels;
	COLOR = vec4(c, 1.0);
}

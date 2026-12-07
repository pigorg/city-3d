# Mini City — progetto Godot

Versione "vera" del gioco, in **Godot 4.7** con renderer **Mobile** e fisica **Jolt**, nello stile **voxel definito**.

## Avviare il gioco

1. Rigenera i modelli voxel. Serve solo la prima volta o dopo aver cambiato i file in `tools/vox/`:
   ```
   node tools/vox/city.mjs
   ```
   Il comando va lanciato dalla cartella principale del progetto e richiede circa 20 secondi.
2. Apri questa cartella (`godot/`) con Godot 4.7 e premi **F5**.
   In alternativa, da terminale: `godot --path godot`.

## Comandi (per ora)

| Tasto | Azione |
|---|---|
| WASD / frecce | muoversi |
| Shift o Ctrl | correre |
| Spazio | saltare (a piedi) · freno a mano (in auto) |
| E | salire / scendere da un'auto vicina |
| WASD in auto | gas, freno e retromarcia, sterzo |
| Mouse | guardarsi intorno (clic per catturare il mouse, Esc per liberarlo) |
| N | giorno / notte |
| L | cambia lingua (italiano / inglese), insegne comprese |

## Come è fatto

- `tools/vox/` (Node.js) costruisce tutti i modelli a cubetti con lo stesso motore della bozza `demo-voxel.html` e li salva in `godot/assets/`:
  - `city/near_*.glb`: palazzi da vicino (cubetti da 12,5 cm);
  - `city/far_*.glb`: palazzi da lontano (cubetti doppi, circa un quarto delle facce);
  - `city/ground_*.glb`: strade e marciapiedi;
  - `city/chunk_*.glb`: tutto il resto;
  - `city/city.json`: collisioni, luci, insegne e punti chiave della storia;
  - `models/`: personaggi, auto, ruote, treno, pacco;
  - `signs/`: insegne in italiano e in inglese.
- `scripts/main.gd` carica la città, le luci, la nebbia e l'alone, le collisioni e le insegne nella lingua scelta.
- `scripts/player.gd`: Marc a piedi (sale da solo su marciapiedi e gradini), la telecamera e l'ingresso nelle auto.
- `scripts/rig.gd`: animazione di braccia e gambe, usata da Marc e dai passanti.
- `scripts/vehicle.gd`: auto guidabili con sospensioni vere (VehicleBody3D).
- `scripts/traffic.gd`: traffico sulla rete di strade, con precedenza agli incroci e distanza di sicurezza.
- `scripts/walkers.gd`: passanti sui marciapiedi.
- `scripts/sky.gdshader`: cielo con stelle e luna.
- `i18n/strings.csv` contiene tutti i testi, con una colonna per lingua. Per aggiungere una lingua basta aggiungere una colonna.

## Screenshot automatici (per i controlli)

```
godot --path godot -- --shot=percorso/immagine.png --view=overview|street|alley|platform|stairs|carfront|step|drive --lang=it|en
```

Salva un'immagine dopo circa 4 secondi e scrive nel terminale FPS, draw call e numero di triangoli.

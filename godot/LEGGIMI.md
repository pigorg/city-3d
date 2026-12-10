# Mini City — progetto Godot

Versione "vera" del gioco, in **Godot 4.7** con renderer **Mobile** e fisica **Jolt**, nello stile **voxel definito**.

## Avviare il gioco

1. Rigenera i modelli voxel. Serve solo la prima volta o dopo aver cambiato i file in `tools/vox/`:
   ```
   node tools/vox/city.mjs
   ```
   Il comando va lanciato dalla cartella principale del progetto e richiede circa 20 secondi.
   Per la demo retro (le tre isole, circa 2-4 minuti) serve anche:
   ```
   node --max-old-space-size=8000 tools/vox/island.mjs
   ```
   Poi si avvia con `demo-retro.bat`.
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

## Editor delle mappe

`editor-mappe.bat` (nella cartella principale) apre l'editor nel browser (http://localhost:8765).
Dall'alto si disegnano isole, spiagge, strade (normali, con negozi, di città), la ferrovia (una linea: alle estremità nascono da sole le anse con le stazioni), la pista da rally,
e si posano gli edifici (ospedale, polizia, bar, armeria, motel, frutta, negozi col nome scelto, case, palazzi, stazione), alberi, bagnini, torri dell'acqua, auto e il punto di partenza.
Case, negozi, alberi, ombrelloni e barche si possono far riempire in automatico.

- **Salva** scrive `tools/maps/<nome>.json`
- **Costruisci** genera il mondo in `godot/assets/maps/<nome>/` (1-3 minuti) e lo importa in Godot
- **Gioca** avvia la demo con quella mappa (a mano: `--map=<nome>` dopo `--`)
- "Carica le isole attuali" porta nell'editor le isole A, B e C con strade, ferrovia, sopraelevata, rotonda, pista ed edifici speciali: si modificano trascinando i punti (clic su una linea = punto nuovo; con Ferrovia, partendo da un'estremità, si prolunga la linea)
- **Zona**: con Sposta, trascinando nel vuoto (o con Shift) si traccia un rettangolo; Canc o "Cancella tutto nella zona" toglie edifici, alberi, rilievi e i tratti di strade e ferrovie che ci passano
- **Montagna** e **Blocco** (con l'altezza in metri, modificabile anche dopo dal pannello "Selezionato"): la montagna sale dolce fino alla cima (oltre i 18 m c'è la neve, sui pendii ripidi la roccia),
  il blocco è un altopiano con pareti ripide. Le strade che li attraversano salgono al massimo del 16% e scavano o riempiono il terreno ai lati: con le serpentine si fanno le strade panoramiche.
  Incroci, ponti, passaggi a livello e pista rally restano in piano; sui pendii non si costruiscono case in automatico.

Mappa **isole-unite**: le isole di sempre più isola-ale-1 (spostata a est dell'isola B, collegata con due ponti stradali agli incroci di B). Costruzione lunga (~25 minuti).

## Mappe grandi: si carica solo quello che è vicino

Nella vista dall'alto i blocchi del mondo (32 × 32 m) si caricano in sottofondo solo entro ~115 m da chi guarda e si tolgono oltre ~155 m
(`_stream_chunks` in `main.gd`; dentro un edificio resta caricato il mondo intorno alla porta). Auto parcheggiate e oggetti (bidoni, coni...)
oltre ~145 m si fermano e spariscono, e si risvegliano a ~115 m (`_sleep_far` in `retro_game.gd`). Su isole-unite: da 5-7 a ~60 FPS.

## Interni

Davanti alla porta di una casa, di un palazzo (uffici) o di un bar compare "E Entra": si entra in una stanza vista in sezione (pareti davanti basse).
Dentro, con E: sedersi (sedie, sgabelli, divani, poltrone), sdraiarsi sul letto, accendere TV, computer (alla scrivania) e stereo/jukebox (con musichetta),
fare fotocopie, prendere un caffè o una bibita, ordinare al bancone del bar (€ 3), uscire dalla porta. Seduti: WASD per alzarsi.
Mobili e stanze (casa, ufficio, bar × 3 varianti) li genera `node tools/vox/interiors.mjs` in `assets/interiors/`; le porte le esporta il generatore delle isole (`doors` in city.json).
Prova: `--view=rinside --room=home_0|office_1|bar_2 --act=sofa|desk|lie|tv|stereo|copier`.

Senza `MAPFILE` il generatore (`tools/vox/island.mjs`) continua a produrre le isole di sempre in `assets/island/`.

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

### Prove automatiche della demo retro

```
godot --path godot -- --retro --shot=percorso/immagine.png --view=VISTA
```

| Vista | Cosa prova |
|---|---|
| `none` | solo la scena di partenza, con gli FPS |
| `rdrive`, `rwanted` | guida, e polizia con tre stelle |
| `rbridge` | attraversare il ponte in auto |
| `rtrain`, `rloop`, `rcross` | salire sul treno, giro completo dell'anello (A → B → A → C), sbarre del passaggio a livello |
| `rcity`, `relev` | città della terza isola, salita sulla sopraelevata |
| `rrally` | auto sportiva alla partenza della pista da rally |
| `rhouse`, `rbin` | auto contro un palazzo (muro rovinato), auto contro i bidoni |
| `rpier` | camminare su un pontile |
| `rshop`, `rchain` | negozio di armi, esplosioni a catena |
| `rplane` | salire sull'idrovolante al pontile, decollare e virare |
| `rcops` | inseguimento: i poliziotti scendono, se non ti fermi sparano (la vita scende) |
| `rshow` | vetrina dei mezzi nuovi (furgone, pickup, fuoristrada, furgone della polizia) e scie dei proiettili |
| `rdune`, `rjump` | auto sportiva sulle dunette e sul salto della pista |
| `rmap` | apre la mappa (tasto M) |
| `rtraffic` | traffico da solo per 50 s: conta auto rovinate, in fiamme o perse (devono restare 0) |
| `rbeach`, `rgrass` | impronte di Marc sulla sabbia, scie delle ruote su un prato |
| `rsigns` | davanti a un'insegna: `--sign=NOME` (ARMERIA, BARBIERE, OSPEDALE, BANCA...), oppure `--at=x,z` e `--zoom=0.5` per guardare un punto qualsiasi |
| `rfield` | Marc cammina in un prato aperto (colori stabili mentre si muove) |

Con `--burst=N` si salvano anche N fotogrammi (uno ogni 4, dal 90°) accanto allo screenshot, e nel log c'è la posizione sullo schermo di chi si segue.

Idrovolante (due per isola): al pontile con la scritta IDROVOLANTE premi E. W/S gas e freno, A/D virata, Spazio sale, Shift scende.
Decolla sopra i 72 km/h, ammara solo sull'acqua; per scendere fermati vicino a un pontile e premi E.

Mappa: tasto M apre e chiude la mappa delle tre isole (strade, ferrovia, pista rally, armeria, polizia, ospedale, stazioni, idrovolanti, tua posizione e polizia).

Opzioni di prova: `--ntraffic=N` e `--nwalkers=N` cambiano il numero di auto e di passanti.

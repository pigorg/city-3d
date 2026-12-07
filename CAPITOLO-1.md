# Capitolo 1 — "Il pacco"

Specifiche del primo livello. Le regole generali del gioco sono in `GAME-DESIGN.md`; qui ci sono solo i dettagli di questo capitolo.

Ultimo aggiornamento: 7 dicembre 2026

---

## 1. In breve

Marc arriva in città in treno per cercare lavoro. L'amico Danny gli procura un "lavoretto facile": ritirare un pacco nel vicolo dietro l'hotel e portarlo a Nora, la fruttivendola. Appena Marc prende il pacco, la banda di Big Lou cerca di investirlo e gli spara. Marc salta su un'auto e scappa per la città. Se esagera alla guida, si mette addosso anche la polizia.

Alla fine, seminati gli inseguitori, telefona a Danny, che è evasivo: si capisce che sapeva qualcosa. Poi chiama uno sconosciuto, Mr. Hale: "Tieni il pacco. Ti contatterò io." Fine del capitolo.

- **Durata stimata:** 10–15 minuti.
- **Cosa impara il giocatore:** camminare, seguire gli obiettivi, parlare, ordinare al bar, entrare in auto, guidare, scappare, la polizia.

---

## 2. Luoghi

| Luogo | Dove | Cosa serve |
|---|---|---|
| **Stazione Centro** | sopra la strada, lato est del centro | banchina, scale, biglietteria, treno che arriva |
| **Bar Centrale** | centro, lato nord | interno con bancone, Danny seduto a un tavolo, Rosie al bancone |
| **Vicolo dietro l'hotel** | tra il retro dell'hotel e il muro del parco | stretto e poco illuminato, cassonetti, una porta di servizio, un'uscita su ciascun lato |
| **Fruttivendolo di Nora** | centro, lato nord-ovest | destinazione originale del pacco (nel capitolo 1 non ci si arriva) |
| **Stazione di polizia e ospedale** | centro | necessari per arresto e ricovero (scena di uscita) |
| **Stanza di Marc** | sopra il Bar Centrale (in affitto da Rosie) | si sblocca alla fine del capitolo: punto di salvataggio e letto |

---

## 3. Personaggi del capitolo

| Nome | Ruolo nel capitolo |
|---|---|
| **Marc** | protagonista, giocabile |
| **Danny Ortega** | amico di Marc. Gli dà il lavoretto. **È coinvolto**: sa più di quanto dice (in questo capitolo solo indizi, niente rivelazioni) |
| **Rosie** | barista del Bar Centrale; offre il primo caffè e, alla fine, la stanza sopra il bar |
| **Big Lou** | capo della banda. Non si vede: si sente solo la sua voce alla radio dell'auto inseguitrice ("Prendetelo vivo, e anche il pacco!") |
| **Banda di Big Lou** | 2 uomini su un SUV nero: uno guida, l'altro spara dal finestrino |
| **Mr. Hale** | voce al telefono alla fine del capitolo |
| **Corriere misterioso** | nel vicolo consegna il pacco a Marc e se ne va di corsa |

Regola: i nomi dei personaggi sono **uguali in tutte le lingue**.

---

## 4. Svolgimento passo per passo

Ogni **tappa** è un checkpoint: se Marc viene arrestato o finisce in ospedale, riparte dall'ultima tappa raggiunta (vedi §6).

### Tappa 1 — Arrivo
- **Scena animata, notte:** il treno attraversa la città sul viadotto ed entra alla stazione Centro. Le porte si aprono e Marc scende con lo zaino. La telecamera parte larga e si avvicina.
- **Testo a schermo:** "Capitolo 1 — Il pacco".
- **Il telefono squilla.** Danny: "Marc! Sei arrivato? Raggiungimi al Bar Centrale, ti ho trovato un lavoretto."
- **Obiettivo:** *Scendi in strada e raggiungi il Bar Centrale.*
- **Segnali:** colonna di luce sul bar, punto sulla minimappa con il percorso.
- **Comandi insegnati:** muoversi (con la scritta "WASD / levetta per muoverti"), correre.

### Tappa 2 — Il bar
- Entrando nel bar l'obiettivo diventa *Parla con Danny.* Danny ha il **"!"** sopra la testa.
- **Dialogo** (E per avanzare):
  - Danny: "Eccoti! Allora, il lavoro… c'è da ritirare un pacco e portarlo a Nora, la fruttivendola. Facile. 500 euro."
  - Marc: "500 euro per un pacco? Cosa c'è dentro?"
  - Danny (distoglie lo sguardo): "Non fare domande, ok? Il pacco è nel vicolo dietro l'hotel. Vai adesso."
- **Facoltativo:** ordinare un caffè da Rosie (−€2, +10 energia). Insegna il menù del bar. Rosie: "Primo giorno in città? Il primo caffè lo offro io." In questo caso è gratis.
- **Obiettivo:** *Vai al vicolo dietro l'hotel.*

### Tappa 3 — Il ritiro
- Nel vicolo un uomo incappucciato aspetta vicino ai cassonetti. Avvicinandosi: "E — Ritira il pacco".
- **Animazione:** l'uomo dà il pacco a Marc ("Non aprirlo. E non fermarti.") e scappa dalla porta di servizio. Marc ha ora il **pacco in mano**, che si vede nel modello.
- **Obiettivo:** *Porta il pacco da Nora.*

### Tappa 4 — L'agguato
- **Scena animata breve**, appena Marc esce dal vicolo: un **SUV nero** sgomma da dietro l'angolo e punta dritto su Marc. Rallentatore di 1 secondo.
- **Il giocatore riprende il controllo** e deve **schivare**: l'auto tenta di investirlo. Uno dei due **spara dal finestrino**; i colpi scheggiano muri e auto parcheggiate.
- **Obiettivo:** *Sali su un'auto e scappa!* Un'auto parcheggiata vicina viene evidenziata.
- Big Lou alla radio del SUV, sentito ad alta voce: "Prendetelo vivo! E anche il pacco!"
- **Se Marc viene colpito** perde energia; a zero finisce in ospedale (§6).

### Tappa 5 — La fuga
- Marc guida per la città con il **SUV della banda all'inseguimento**: speronamenti, spari dal finestrino.
- **Obiettivo:** *Semina gli inseguitori* (misuratore di distanza nella barra).
- **Si semina** se Marc sta a più di **150 m** dal SUV per **10 secondi**, oppure se il SUV viene **distrutto** (4 urti, come gli altri mezzi).
- **Polizia:** valgono le regole generali (allerta di livello 1, 2 o 3; arresto se incrociato durante l'allerta). Durante la fuga è facile prendere un'allerta: è voluto, aggiunge tensione.
- **Comandi insegnati:** freno a mano / sgommata ("SPAZIO in curva"), cambio visuale.

### Tappa 6 — La telefonata
- Seminati gli inseguitori (e senza allerta polizia in corso), il telefono squilla.
  - Marc chiama Danny: "Mi hanno sparato, Danny! Chi erano?!"
  - Danny, nervoso: "Io… non lo so, Marc. Nasconditi. Non portare il pacco da Nora, non adesso. Ti richiamo." Riattacca.
- **Il telefono squilla di nuovo: numero sconosciuto.**
  - Mr. Hale, voce calma: "Hai qualcosa che mi appartiene, Marc. Tienilo al sicuro. Ti contatterò io."
- **Obiettivo:** *Torna al Bar Centrale.*

### Tappa 7 — Fine capitolo
- Al bar Rosie (che ha capito che qualcosa non va) gli offre la **stanza sopra il bar**: "Hai l'aria di uno che ha bisogno di un posto dove stare."
- Marc entra nella stanza e posa il pacco sotto il letto. **Salvataggio automatico.**
- **Schermata finale:** "Capitolo 1 completato · +€ 500". Danny ha pagato lo stesso, con un bonifico arrivato via telefono.
- **Si sblocca il mondo libero:** compaiono i primi lavoretti secondari (consegne, taxi) e i negozi (vedi §7).

---

## 5. Testi e traduzioni

- Tutti i testi stanno nei file di traduzione (italiano base, inglese), ognuno con la sua chiave.
- I nomi dei personaggi non si traducono.
- **Esempi di chiavi:**

| Chiave | Italiano | English |
|---|---|---|
| `ch1.title` | Capitolo 1 — Il pacco | Chapter 1 — The Package |
| `ch1.obj.goto_bar` | Scendi in strada e raggiungi il Bar Centrale | Get down to the street and reach the Central Bar |
| `ch1.obj.talk_danny` | Parla con Danny | Talk to Danny |
| `ch1.obj.goto_alley` | Vai al vicolo dietro l'hotel | Go to the alley behind the hotel |
| `ch1.obj.pickup` | Ritira il pacco | Pick up the package |
| `ch1.obj.get_car` | Sali su un'auto e scappa! | Get in a car and escape! |
| `ch1.obj.lose_them` | Semina gli inseguitori | Lose your pursuers |
| `ch1.obj.back_bar` | Torna al Bar Centrale | Go back to the Central Bar |
| `ch1.danny.1` | Eccoti! Allora, il lavoro… | There you are! So, the job… |
| `ui.jail.paid` | Rilasciato: pagati € 1.000 | Released: paid €1,000 |
| `ui.jail.debt` | Rilasciato — debito: € −1.000 | Released — debt: €−1,000 |

- **Insegne nel mondo:** tradotte (BAR, HOTEL, POLIZIA/POLICE, STAZIONE/STATION, FRUTTA/FRUIT…).

---

## 6. Regole attive nel capitolo

- **Polizia:**
  - 3 livelli di allerta: 1, 2 e 3 minuti di ricerca;
  - rubare un'auto della polizia porta subito al livello 3;
  - arresto se la polizia ti incrocia durante l'allerta.
- **Carcere:** uscita a € 1.000 pagati in automatico; senza soldi il saldo va a −1000. Scena di uscita dalla stazione di polizia. Si riprende dall'ultima tappa.
- **Ospedale:** quando l'energia finisce, stessa regola del carcere (€ 1.000 o −1000). Scena di uscita dall'ospedale. Si riprende dall'ultima tappa.
- **Ripresa dall'ultima tappa:**
  - si riprende **con il pacco**: la banda non riesce a prenderlo, è necessario alla storia;
  - se l'ultima tappa è la fuga, il SUV ricompare vicino all'uscita.
- **Saldo negativo:** non si compra niente finché non si torna sopra zero.
- **Passanti investiti:** restano storditi a terra; arriva un'ambulanza che li carica e li porta via.
- **Soldi iniziali:** € 50.
- **Energia:**
  - parte al 100%;
  - le perdite indicative: colpo di pistola −15, investimento −40, pugno −5;
  - cibo e bevande la ricaricano.

---

## 7. Prezzi iniziali (proposta approvata, da tarare giocando)

| Cosa | Prezzo | Effetto |
|---|---|---|
| Caffè | € 2 | +10 energia |
| Panino / hot dog | € 5 | +25 energia |
| Pasto al diner | € 12 | +60 energia |
| Kit pronto soccorso (farmacia) | € 50 | energia al 100% |
| Taglio dal barbiere | € 30 | nuovo taglio di capelli |
| Vestiti | € 50 – 300 | nuovo look |
| Pistola | € 800 | — |
| Fucile | € 2.500 | — |
| Auto usata | € 4.000 | auto propria |
| Auto sportiva | € 25.000 | auto propria |
| Missione principale | € 500 – 2.000 | ricompensa |
| Lavoretto secondario (consegna, corsa in taxi) | € 50 – 200 | ricompensa |

Più avanti la valuta diventerà $ con gli stessi importi.

---

## 8. Salvataggio e casa (proposta approvata)

- **Salvataggio automatico** a ogni tappa (checkpoint) e a fine missione.
- **Casa:** la **stanza sopra il Bar Centrale**, in affitto da Rosie, sbloccata a fine capitolo. Lì si può dormire (fa passare il tempo e salva). Le auto comprate si trovano nel parcheggio dietro il bar.

---

## 9. Cosa va costruito (sistemi)

1. **Città:** il centro in stile voxel definito (come `demo-voxel.html`), con stazione, bar, hotel con vicolo, fruttivendolo, polizia, ospedale.
2. **Marc a piedi:** camminata, corsa, interazione (E), schivata; il pacco tenuto in mano.
3. **Auto con fisica vera:** sospensioni, sgommate, freno a mano, marciapiedi, dossi, danni voxel; entrare e uscire.
4. **Missioni:** tappe, obiettivi, colonna di luce, segnale sulla minimappa e percorso, checkpoint.
5. **Dialoghi e telefonate:** riquadro con nome e testo, avanzamento con E.
6. **Scene animate:** arrivo del treno, consegna del pacco, agguato, uscita da carcere e ospedale.
7. **IA della banda:** il SUV insegue, sperona, spara dal finestrino.
8. **Polizia:** livelli di allerta, indicatore, sirene, inseguimento, arresto.
9. **Traffico e passanti** (base), con ambulanza per i passanti investiti.
10. **Barra di gioco (HUD):** energia, soldi, obiettivo, minimappa, allerta, telefono.
11. **Traduzioni:** italiano e inglese, con le chiavi.
12. **Salvataggio.**

---

## 10. Ordine di sviluppo (tappe di lavoro)

| # | Tappa di lavoro | Risultato da verificare |
|---|---|---|
| A ✅ | Progetto Godot, pipeline voxel, centro città | Si cammina nel centro voxel di notte, con luci e ombre. **Fatto il 7/12/2026:** 39–56 FPS sul PC di sviluppo grazie a facce fuse e livelli di dettaglio |
| B | Auto con fisica vera | Si guida con sgommate, marciapiedi, dossi e ammaccature |
| C | Missioni, dialoghi, HUD, traduzioni | Tappe 1–3 giocabili (treno → bar → pacco) |
| D | Agguato e fuga | Tappe 4–5 giocabili, con SUV che insegue e spara |
| E | Polizia, carcere, ospedale | Allerta, arresto, scene di uscita, ripresa dalla tappa |
| F | Finale, salvataggio, rifiniture | Capitolo completo dall'inizio alla fine |

---

## 11. Criteri per dire "il capitolo funziona"

- Si gioca dall'inizio alla fine senza bloccarsi, in italiano e in inglese.
- Il giocatore sa sempre dove andare, grazie a obiettivo, colonna di luce e minimappa.
- La fuga è divertente: le auto sgommano, saltano sui marciapiedi e si ammaccano.
- Arresto e ospedale funzionano e si riprende dalla tappa giusta.
- Gira fluido sul PC di sviluppo: obiettivo **30+ FPS** su una scheda grafica integrata di fascia bassa (Intel HD 520 / AMD R7 M360).

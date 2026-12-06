# Mini City — Documento base del gioco

Raccoglie tutte le decisioni prese finora. Serve come riferimento per realizzare il primo capitolo quando avremo completato le scelte ancora aperte (vedi in fondo).

Ultimo aggiornamento: 6 dicembre 2026

---

## 1. Visione

Un gioco d'azione e avventura **a mondo aperto, ispirato a GTA**:
- una città viva da esplorare a piedi e con i veicoli;
- una storia a capitoli con missioni;
- attività secondarie e luoghi in cui entrare.

- **Piattaforme:** prima PC (Windows), poi Android. I comandi vanno tenuti separati dalla logica del gioco, così si possono aggiungere i comandi touch.
- **Lingue del gioco:** **italiano** (lingua base) e **inglese**, con un sistema di traduzioni pronto per aggiungere altre lingue (§18).
- **Nomi dei personaggi in inglese** (deciso), anche nella versione italiana.

---

## 2. Tono e storia

- **Trama e tono realistici come GTA:** criminalità, tradimenti, polizia, inseguimenti, soldi sporchi. È una storia "da film d'azione", adulta nei temi.
- **Violenza stilizzata**, grazie alla grafica voxel:
  - chi viene colpito resta **a terra stordito**, non muore in modo esplicito;
  - **niente sangue realistico** (al massimo qualche cubetto colorato, o niente del tutto);
  - le esplosioni ci sono e sono spettacolari: i veicoli si scompongono in cubetti;
  - le scene dure si raccontano senza mostrarle in modo crudo.
- **Motivo:** è più adatto a un pubblico ampio e ottiene classificazioni d'età più basse sui negozi (Play Store, Steam).

---

## 3. Stile grafico: "voxel definito" (scelto il 6/12/2026)

Il riferimento visivo è **`demo-voxel.html`**, una bozza navigabile del centro città con pulsanti per giorno/notte e vista ravvicinata.

### Dimensione dei cubetti
| Cosa | Lato del cubetto |
|---|---|
| Edifici | 12,5 cm |
| Persone, veicoli, insegne | 6,25 cm |
| Arredo urbano, alberi, lampioni | 12,5 cm |
| Strade e marciapiedi | 25 cm |

### Resa dei cubetti
- Si disegnano solo le facce visibili.
- Gli angoli sono scuriti dall'occlusione ambientale (fattori 1 / 0,78 / 0,63 / 0,5).
- Ogni cubetto ha una lieve variazione di colore (0,92–1,04).
- Finestre accese, neon, fari e lampioni sono **cubetti luminosi** che non risentono delle luci, con un leggero alone (bloom).

### Edifici
- Piani alti 3 m (24 cubetti).
- Mattoni di 4×2 cubetti, ognuno con la sua tinta.
- Finestre di 8×12 cubetti con telaio, croce, davanzale e chiave di volta; tende se accese, riflessi se spente.
- Persiane a listelli, fioriere, balconi con ringhiera sottile.
- Cornicione con dentelli, tetto a falde con tegole, comignolo e grondaia.
- Portoni a pannelli con lanterna, vetrine con tenda a righe.

### Personaggi
- Alti circa 28 cubetti (1,75 m).
- Viso con occhi, sopracciglia, naso e bocca; capelli e accessori (berretti, giacche).
- Gambe separate per l'animazione della camminata.

### Luci
- **Notte:**
  - cielo #141a28 con nebbia azzurrata (#1a2132, densità 0,014);
  - luce ambientale #9aaee0 (0,75) e luna #9fb4ff (1,0) con ombre nitide;
  - lampioni caldi #ffc070.
- **Giorno:** cielo #9fc8ef, nebbia leggera, sole caldo #fff2dc.
- **Resa dell'immagine:** tone mapping ACES (esposizione 1,2) e bloom (intensità 0,55, soglia 0,9).

### Barra di gioco (HUD)
- Carattere pixel (VT323) con cornici dorate (#c9a24a).
- Contiene:
  - barre di vita, energia e resistenza;
  - livello e rispetto;
  - obiettivo della missione;
  - minimappa, ora, soldi;
  - riquadro oggetti e comandi.

---

## 4. Tecnologia

- **Prototipo attuale:** `index.html`, nel browser con three.js. Contiene già quasi tutte le meccaniche ed è la base di idee e contenuti. Nel browser però gira lento.
- **Motore scelto per la versione vera:** **Godot 4**, con il motore fisico **Jolt**.
  - **Perché:** è molto più veloce (disegna solo ciò che si vede, semplifica gli oggetti lontani, raggruppa gli oggetti uguali), ha una fisica vera dei veicoli e crea sia il programma Windows sia l'app Android.
- **Approccio:**
  - prima una **prova di 2–3 sessioni**: un pezzo di centro, l'inizio della storia e un'auto con fisica vera;
  - se convince, si porta tutto il resto.
- **Ancora da fare:** scaricare Godot 4, con il permesso dell'utente.

---

## 5. Fisica delle auto (requisiti)

| Requisito | Come |
|---|---|
| **Sgommate** | Aderenza reale delle gomme: slittano in accelerazione forte, con il freno a mano, in curva veloce. Segni neri sull'asfalto e fumo |
| **Freno a mano in curva** | Le ruote posteriori si bloccano e il retro dell'auto scivola (derapata) |
| **Salire sui marciapiedi** | Sospensione indipendente per ogni ruota: sale prima la ruota davanti, l'auto si inclina, poi segue la ruota dietro |
| **Dossi** | La sospensione si comprime e rimbalza; più si va veloci, più l'auto salta |
| **Danni** | Nel punto dell'urto i cubetti si spostano o si staccano: ammaccature vere, fari rotti, paraurti staccati, cofano aperto, vetri in frantumi, fumo, fino all'esplosione |
| **Mezzi diversi** | Peso e comportamento propri: sportive leggere e veloci, fuoristrada robusti (più urti prima di esplodere), camion pesanti e lenti |
| **Rocce e terreno** | Sulle rocce piccole si passa sopra (soprattutto in fuoristrada); sabbia ed erba fanno slittare e lasciano tracce e polvere |
| **Oggetti leggeri** | Bidoni, cestini, cartelli e pali vengono scaraventati via negli urti |

---

## 6. Il mondo

Tre isole collegate da strade, ponti e una **ferrovia ad anello**.

### Città (isola principale)
- **Quartieri:** centro, case a schiera, uffici, parchi, porto e lungomare, cantiere, stadio, chiese.
- **Edifici in cui si entra:**
  - case, alcune su due piani con scale;
  - uffici su 3 piani, con ascensore di cui si vede l'interno e impiegati alle scrivanie;
  - hotel;
  - stazione di polizia, con agente al bancone, celle con malviventi tatuati, macchinette;
  - bar con barista e menù;
  - fruttivendoli, distributore con cassa, area di servizio con market.
- **Città viva:**
  - traffico con semafori e passanti;
  - chioschi (hot dog, pizza, gelati, bibite, caffè);
  - cartelloni pubblicitari, lampioni, dossi.
- **Tangenziale** intorno alla città.

### Deserto (isola a nord)
- **Costruzioni:** fattorie, motel, diner (bar del deserto), distributore, deposito di legname, zona industriale, aeroporto con aerei pilotabili.
- **Night club "Moonlight":** pista luminosa, DJ, ballerine, bancone al neon.
- **Noleggio 4×4.**
- **Collegamento:** ponte basso, alla quota della strada.

### Isola di montagna (a est)
- **Strada e paesaggio:** strada ad anello intorno all'isola, montagne innevate, fiumi con ponticelli di legno, lago, bosco fitto.
- **Baite di montagna**, raggiungibili ognuna dalla strada e visitabili (camino acceso, ecc.).
- **Animali** (cervi, volpi, orsi, lepri) che ogni tanto attraversano la strada.

### Ferrovia ad anello
- Collega le tre isole e il treno gira sempre.
- **Tre stazioni:** Centro (in città, sopra la strada), Deserto, Montagna.
- Ogni stazione ha **scale** e **biglietteria**: serve il biglietto per salire.
- **Interno del treno:** si cammina e ci si siede.

---

## 7. Meccaniche già presenti nel prototipo

- **A piedi:** camminare, correre (Ctrl/Shift), saltare, **pugni** (combinazione jab + diretto).
- **Interazioni:** sedersi, sdraiarsi sul letto, suonare il pianoforte, prendere e rimettere i libri, ballare, sedersi alla scrivania e accendere il computer.
- **Negozi:** ordinare da baristi e cassieri tramite menù; mangiare e bere.
- **Veicoli:** rubare e guidare auto, furgoni, mezzi da cantiere e aerei.
- **Danni ai mezzi:** ammaccature progressive ed esplosioni.
- **Ambiente:** pedoni investibili, annegamento in acqua con ripartenza da riva, giorno/notte, minimappa e mappa con teletrasporto.

---

## 8. Come guidiamo il giocatore verso le missioni

1. **Obiettivo scritto** sempre visibile in alto, con frasi brevi ("Vai al Bar Centrale").
2. **Segnale sulla minimappa** e **colonna di luce** nel mondo, visibile da lontano (molto bella di notte in stile voxel).
3. **Percorso disegnato** sulla minimappa e frecce sull'asfalto quando si guida (tipo navigatore).
4. **Personaggi che chiamano**, con telefonate o saluti dal marciapiede. Chi ha una missione ha un **"!" giallo sopra la testa**.
5. **Il primo percorso insegna i comandi**, uno alla volta, dentro la storia, senza tutorial separati.
6. **Ricompense a ogni passo:** soldi, veicoli, nuove zone sbloccate.

Dopo l'inizio la mappa si "apre": compaiono più personaggi con il "!" e il giocatore sceglie dove andare.

---

## 9. Capitolo 1: bozza dell'inizio

**Idea dell'utente:** il gioco parte con il protagonista che **scende dal treno**.

| Passo | Cosa succede | Cosa impara il giocatore |
|---|---|---|
| 1 | Scena animata: il treno entra in città di notte, la telecamera si avvicina al protagonista che scende alla stazione Centro | — |
| 2 | Squilla il telefono: il suo amico **Danny** gli dice di raggiungerlo al Bar Centrale | camminare, leggere l'obiettivo |
| 3 | Scende le scale della stazione e segue la colonna di luce fino al bar | seguire minimappa e segnali |
| 4 | Al bar parla con Danny (c'è anche Rosie, la barista), che gli offre un caffè e un lavoretto | parlare (E), ordinare dal menù |
| 5 | Prima missione: deve **ritirare un pacco** (dove e per conto di chi: da decidere) | camminare, interagire |
| 6 | **Agguato** (deciso dall'utente): appena ritirato il pacco, un'auto cerca di investirlo e gli sparano addosso. Lui riesce a salire in un'auto | reagire, salire in auto (E) |
| 7 | **Fuga in auto** dagli aggressori per la città. Se passa col rosso o investe un passante scatta l'**allerta polizia** (vedi §12) | guidare, scappare, evitare la polizia |
| 8 | Seminati gli inseguitori, parte la trama vera: chi vuole il pacco e perché? Nessuno sa cosa contiene, nemmeno il protagonista | — (gancio della storia) |

**Protagonista: Marc**, un ragazzo che si trasferisce in città **per cercare lavoro**. Questo spiega l'inizio: arriva in treno senza soldi, l'amico gli procura un primo lavoretto (ritirare il pacco) e da lì finisce nei guai. Spiega anche perché il giocatore parte con pochi soldi e deve guadagnarli con le missioni. **Il pacco:** contenuto misterioso; subito dopo il ritiro qualcuno cerca di catturarlo.

Note sul tono dell'agguato: gli spari restano "da film d'azione", senza sangue. I proiettili scheggiano muri e auto (cubetti che saltano) e il protagonista, se colpito, perde energia.

### Cosa serve nel gioco per realizzarlo
- **Missioni:** obiettivi in sequenza, punti da raggiungere, condizioni di riuscita e fallimento.
- **Dialoghi a schermo:** nome del personaggio, testo, scelte se servono.
- **Telefonate** durante il gioco.
- **Scene animate brevi**, con telecamera guidata.
- **Segnali:** colonna di luce, segnale sulla minimappa, percorso.
- **Personaggi con missione**, con il "!".
- **Salvataggio dei progressi.**

---

## 10. Decisioni ancora aperte

- [x] **Protagonista:** **Marc**, un **ragazzo che cambia città per cercare lavoro** (deciso). Ancora da definire età indicativa e aspetto.
- [x] **Il pacco è un mistero** (deciso): né il giocatore né il protagonista sanno cosa contiene. Subito dopo il ritiro **qualcuno cerca di catturarlo** (e prendersi il pacco). Il contenuto si scoprirà più avanti nella storia.
- [x] **Cosa succede col pacco:** appena ritirato c'è un agguato (auto che cerca di investirlo, spari) e fuga in auto, poi eventuale allerta polizia (§9, §12).
- [ ] **Il pacco (per più avanti):** cosa contiene davvero e chi lo vuole. Per ora resta un mistero che spinge avanti la storia.
- [ ] **Chi tende l'agguato** (banda rivale? qualcuno legato a Danny? proposta: la banda di Big Lou).
- [x] **Carcere e ospedale:** 1000 € pagati in automatico; senza soldi si esce con saldo −1000 €. Una scena animata mostra l'uscita (§12, §13).
- [x] **Saldo negativo:** non si può comprare niente finché il saldo non torna sopra zero (§13).
- [x] **Missione fallita** (arresto o ospedale): si riparte dall'**ultimo punto della missione** (checkpoint) (§15).
- [x] **Armi:** anche pistole e fucili, comprati in armeria o presi ai malviventi (§16).
- [x] **Livelli di allerta:** tre livelli, di 1, 2 e 3 minuti; rubare un'auto della polizia porta subito al livello 3 (§12).
- [x] **Passanti investiti:** restano storditi, arriva l'ambulanza, li carica e li porta via (§12).
- [ ] **Prezzi indicativi:** guadagno di una missione, costo di un'auto, di un pasto, delle armi.
- [ ] **Salvataggio:** automatico a fine missione, o in posti precisi (casa, hotel)?
- [ ] **Casa del protagonista:** ne ha una dove dormire, salvare e tenere le auto?
- [x] **Nome del protagonista: Marc** (deciso).
- [x] **Nomi dei personaggi:** scelti da Claude su richiesta dell'utente (§20); l'amico si chiama **Danny**
- [ ] **Danny:** amico sincero o sapeva cosa c'era nel pacco? (si può decidere più avanti) e ruolo (amico sincero? coinvolto in qualcosa?).
- [x] **Insegne nel mondo:** cambiano con la lingua (§18).
- [x] **Valuta:** formato € 1.250; più avanti $ con gli stessi importi (§18).
- [ ] **Il cattivo o il problema principale** della storia.
- [ ] **Personaggi e fazioni** nei tre luoghi: città, deserto, montagna.
- [ ] **Finale** a grandi linee.
- [ ] **Scene desiderate** (inseguimenti, rapine, gare nel deserto, misteri sul treno…).
- [ ] **Via libera per Godot 4** e avvio della prova (centro città voxel + inizio storia + auto con fisica vera).

---

## 12. Polizia, allerta e carcere (deciso il 6/12/2026)

- **Cosa fa scattare l'allerta:** infrazioni viste dalla polizia o dai passanti, per esempio **passare col rosso** o **investire un passante**. Andranno aggiunti altri casi (furto d'auto, pugni a un passante, urto con un'auto della polizia…).
- **Cosa succede:** le auto della polizia vicine **accendono le sirene** (luci e suono) e **inseguono** il protagonista.
- **Tre livelli di allerta** (deciso):

  | Livello | Esempi di cosa lo fa scattare | Durata della ricerca |
  |---|---|---|
  | **1** | passare col rosso, piccole infrazioni | **1 minuto** |
  | **2** | investire un passante, rubare un'auto davanti a testimoni, pugni a un passante | **2 minuti** |
  | **3** | sparare, colpire un poliziotto, fuggire a un posto di blocco, **rubare un'auto della polizia (livello 3 subito)** | **3 minuti** |

  - Un'infrazione nuova durante l'allerta **alza il livello** e fa ripartire il conto.
  - Più alto è il livello, **più auto della polizia** inseguono, e più sono aggressive: speronamenti, posti di blocco (da tarare).
- **Indicatore di allerta** nella barra di gioco: badge con sirena lampeggiante, **1–3 tacche** per il livello e una barra (o conto alla rovescia) che si svuota. Se la polizia rivede il protagonista, il conto riparte da capo.
- **Arresto:** se entro quel minuto la polizia **incrocia di nuovo** la sua auto (o lo raggiunge a piedi), lo **arresta** e lo porta **in carcere**. In città c'è già la stazione di polizia con le celle.
- **Uscire dal carcere costa 1000 €** (deciso):
  - **se li ha, vengono pagati in automatico**;
  - **se non li ha, esce lo stesso senza pagare** e il saldo diventa **−1000 €** (debito). Il debito si azzera da solo man mano che guadagna, perché il saldo negativo risale.
- **Scena animata dell'uscita:** dissolvenza, poi il portone della stazione di polizia si apre, il protagonista esce sul marciapiede e la telecamera si allarga. Sullo schermo appare "Rilasciato: pagati 1000 €" oppure "Rilasciato — debito: −1000 €".
- **Fine dell'allerta:** se il tempo del livello passa senza essere visto, le sirene si spengono e la polizia torna normale.
- **Passanti investiti** (deciso): restano **a terra storditi**, poi **arriva un'ambulanza** a sirene spiegate, li carica e li porta via. Così niente morti esplicite: coerente con la violenza stilizzata.

---

## 13. Soldi, energia, negozi e ospedale (deciso il 6/12/2026)

### Soldi
- **Ogni missione dà soldi**, mostrati nella barra in basso a destra.
- Probabilmente anche le attività secondarie (taxi, consegne, gare), da definire.

### Cosa si compra
| Cosa | Dove (proposta) | Effetto |
|---|---|---|
| **Auto** | concessionario o garage | auto proprie, salvate e sempre disponibili |
| **Energia** | farmacia o distributori | ricarica l'energia |
| **Armi** | armeria (da creare) | armi per le missioni |
| **Vestiti** | negozio di abbigliamento (da creare) | cambia l'aspetto del protagonista |
| **Barbiere** | barbiere (da creare) | taglio e colore di capelli, barba |
| **Cibo e bevande** | bar, chioschi, fruttivendoli, diner, market del distributore (esistono già nel prototipo) | **danno energia** |

### Energia e ospedale
- L'**energia** scende quando il protagonista viene colpito: spari, investimenti, pugni, cadute, incidenti. È la barra verde.
- **Quando finisce l'energia, il protagonista finisce in ospedale** (da creare in città).
- **Uscire dall'ospedale costa 1000 €**, con la stessa regola del carcere (deciso):
  - **se li ha, vengono pagati in automatico**;
  - **se non li ha, esce senza pagare** e il saldo diventa **−1000 €** (debito).
- **Scena animata dell'uscita:** il protagonista esce dalla porta dell'ospedale, magari con un cerotto voxel sulla testa, e si ritrova sul marciapiede con l'energia ricaricata.
- **Regola generale dei soldi:** il saldo **può andare in negativo** (debito). **Con il saldo sotto zero non si può comprare niente** finché non si torna sopra zero (deciso).

---

## 15. Missioni fallite e checkpoint (deciso il 6/12/2026)

- Ogni missione è divisa in **tappe** (checkpoint): per esempio ritirare il pacco, sfuggire all'agguato, seminare gli inseguitori, consegnare.
- Se durante una missione il protagonista viene **arrestato** o finisce **in ospedale**:
  1. paga (o va in debito) come previsto (§12, §13);
  2. dopo la scena di uscita può **riprendere la missione dall'ultima tappa raggiunta**, senza ricominciarla da capo.

---

## 16. Armi (deciso il 6/12/2026)

- Il protagonista può usare **pistole e fucili**, oltre ai pugni e alle armi da mischia.
- Le armi si ottengono in due modi:
  - si **comprano all'armeria** (negozio da creare in città);
  - si **prendono ai malviventi** messi fuori combattimento, che lasciano cadere l'arma.
- Tono: spari "da film d'azione", senza sangue. I colpi fanno saltare cubetti da muri e auto; i nemici colpiti restano storditi a terra.
- Sparare in pubblico fa scattare l'allerta polizia di livello 3 (§12).

---

## 18. Lingue e traduzioni (deciso il 6/12/2026)

- **Lingua base: italiano.** Seconda lingua: **inglese.** Il sistema deve permettere di **aggiungere altre lingue** senza toccare il codice (spagnolo, francese, tedesco, portoghese…).
- **Nomi dei personaggi (regola fissa):** **non si traducono mai.** Marc, Danny, Rosie, Big Lou e tutti gli altri si chiamano **sempre allo stesso modo in tutte le lingue**. Nei file di traduzione i nomi dei personaggi non compaiono come testo da tradurre: sono valori fissi, uguali per tutti.
- **Nomi delle attività e dei luoghi:** si traducono solo se sono parole comuni (Bar Centrale → Central Bar). I nomi propri restano uguali ("Moonlight Club").
- **Come funziona:**
  - **Nessun testo scritto dentro il codice.** Ogni frase ha una **chiave**, per esempio `mission.ch1.goto_bar`, e il gioco mostra il testo nella lingua scelta.
  - **Tutti i testi stanno in file di traduzione**, una colonna per lingua (in Godot si usa il sistema di traduzione integrato, con file CSV o PO). Per aggiungere una lingua basta aggiungere una colonna o un file: un traduttore può lavorarci senza toccare il gioco.
  - **Cosa va tradotto:** obiettivi, dialoghi, telefonate, menù (bar, negozi, armeria, ascensore), messaggi a schermo ("Rilasciato: pagati 1000 €"), barra di gioco, impostazioni, nomi di oggetti e negozi.
  - **Scelta della lingua:** dal menù impostazioni. Al primo avvio si usa la lingua del sistema, se disponibile, altrimenti l'inglese.
  - **Lingua mancante:** se una frase non è ancora tradotta in una lingua, si mostra la versione inglese, poi quella italiana.
- **Insegne nel mondo** (deciso): anche le scritte voxel su edifici e veicoli **cambiano con la lingua**: POLIZIA/POLICE, STAZIONE/STATION, FRUTTA/FRUIT, BENZINA/GAS… Le insegne si generano dal testo tradotto, quindi il carattere voxel deve avere tutte le lettere necessarie. I nomi propri (Moonlight Club, Bar Centrale → "Central Bar" in inglese) seguono la stessa regola.
- **Testo e caratteri:**
  - le frasi tradotte possono essere più lunghe (il tedesco anche +30%), quindi riquadri e menù vanno fatti per allargarsi;
  - il carattere pixel deve avere accenti e lettere speciali (à, è, ñ, ü, ç…);
  - per lingue come russo, cinese e giapponese servirà un carattere pixel apposito.
- **Numeri e valuta** (deciso):
  - in italiano il formato è **€ 1.250** (simbolo davanti, punto per le migliaia);
  - più avanti la valuta diventerà il **dollaro ($)**, ma **gli importi restano identici** (1000 € diventano $1000, nessuna conversione);
  - il simbolo è un'impostazione unica del gioco, così cambiarlo è immediato;
  - il formato dei numeri segue la lingua (in inglese $1,250).

---

## 20. Personaggi (nomi scelti da Claude, modificabili)

I nomi sono inglesi in tutte le lingue. I ruoli tra parentesi quadre sono proposte, da confermare man mano che scriviamo la storia.

| Nome | Chi è | Dove si trova |
|---|---|---|
| **Marc** | Il protagonista: un ragazzo che si trasferisce in città per cercare lavoro | — |
| **Danny Ortega** | L'amico di Marc in città. Gli procura il primo lavoretto: ritirare il pacco. [Sincero o coinvolto? da decidere] | Bar Centrale |
| **Rosie** | La barista del Bar Centrale. Sa tutto di tutti e dà consigli e piccoli lavori | Bar Centrale |
| **Mr. Hale** | Il misterioso mittente del pacco. Non si fa mai vedere: solo telefonate e messaggi | sconosciuto |
| **Sergeant Diaz** | Il sergente al bancone della stazione di polizia. Severo ma onesto | Stazione di polizia |
| **Vince Moreau** | Il proprietario del Moonlight Club nel deserto. [Possibile legame con chi vuole il pacco] | Moonlight Club (deserto) |
| **Big Lou** | Il capo della banda che tende l'agguato e vuole catturare Marc. [Da confermare] | città, poi deserto |
| **Ivy** | Una ragazza che aiuta Marc durante la fuga o più avanti. [Possibile alleata] | da definire |
| **Old Gus** | Il vecchio della baita in montagna. Conosce segreti sul passato del pacco | Isola di montagna |
| **Nora** | La fruttivendola dove andava consegnato il pacco | Fruttivendolo |
| **Hank** | Il benzinaio del distributore del deserto | Distributore (deserto) |

---

## 21. File del progetto

| File | Cosa contiene |
|---|---|
| `index.html` | Prototipo giocabile nel browser, con tutte le meccaniche e il mondo attuale |
| `demo-voxel.html` | Bozza grafica dello stile scelto (voxel definito) |
| `demo-stili.html` | Confronto dei vecchi stili (realistico e cartone), solo storico |
| `GAME-DESIGN.md` | Questo documento |

# Alberi warp

Clicca e trascina: la linea diventa un albero di Natale ricavato da un'immagine e stirato lungo il tracciato (in stile BAO Boa).
Il tronco è già presente mentre disegni (è l'ultimo tratto della linea); quando rilasci il mouse l'albero cade come gomma. Le palline restano agganciate ai rami e dondolano per gravità. Mentre disegni compaiono i fili di lucine, appesi da un bordo all'altro della chioma (tra la stella e il tronco), che pendono e ondeggiano seguendo la fisica.

## Avvio con Visual Studio Code

Il progetto usa moduli ES e carica immagini, quindi va aperto tramite un server locale: con doppio clic su `index.html` non funziona.

1. Apri la cartella in VS Code (`File → Apri cartella…`).
2. Installa l'estensione **Live Server** (VS Code te la propone in automatico).
3. Fai clic destro su `index.html` e scegli **Open with Live Server**.

In alternativa, da terminale nella cartella: `npx serve .` oppure `python3 -m http.server`.

Non ci sono dipendenze né build: è WebGL2 puro.

## Tasti

| Tasto | Azione |
|---|---|
| C | pulisce la scena |
| G | gli alberi restano appesi alla punta (effetto ghirlanda) |
| F | attiva o disattiva il pavimento |
| D | debug: spina dorsale e larghezza della mesh |

## File

- `src/config.js`: **tutti i parametri** (fisica, larghezze, palline, immagini…)
- `src/tree.js`: spina dorsale, rimappatura UV continua, fisica (Verlet + shape matching), tronco
- `src/ornament.js`: palline (pendoli ancorati in coordinate texture)
- `src/lights.js`: fili di lucine (catene Verlet ancorate ai bordi della chioma)
- `src/textures.js`: analisi della silhouette, atlas delle palline, alberi in plastilina procedurali (alternativa)
- `src/renderer.js`: renderer WebGL2
- `src/main.js`: input, loop, disegno della mesh, anti-ripiegamento nelle curve
- `assets/trees/albero-foto.png`: l'albero, preparato con lo script qui sotto
- `tools/prepara_albero.py`: prepara nuovi PNG

Puoi anche modificare i parametri al volo dalla console del browser, ad esempio `app.CONFIG.shapeStiffness = 0.1`.

## Come funziona lo stretch

- Si usa **un'unica immagine** per albero, senza tagli.
- Finché la linea non supera `maxWidth`, l'albero mantiene le **proporzioni originali** e cresce mentre disegni. Oltre quel limite si allunga il centro della chioma secondo una curva morbida (`stretchProfile`): punta e base restano quasi intatte.
- Nelle curve strette, sul lato interno, la larghezza viene limitata al raggio di curvatura (`foldSafety`). Così l'immagine si comprime invece di ripiegarsi su se stessa.
- Il tronco (l'immagine da `trunkStart` in giù) occupa l'ultimo tratto della linea alle sue proporzioni naturali, già mentre disegni: l'albero finito è lungo esattamente quanto la linea.

## Fisica

Per la caduta "gommosa" lavorano insieme tre elementi:

- **Segmenti**: si allungano in modo elastico (`stiffness`) ma non si comprimono.
- **Shape matching**: ogni tratto dell'albero tende a tornare alla forma disegnata, libero di ruotare e spostarsi. È questo che lo fa inclinare e cadere senza accartocciarsi.
  - `shapeStiffness` basso → più molle
  - `shapeCluster` piccolo → più snodato
- **Collisione con il pavimento**: tiene conto di come è orientato l'albero (in piedi appoggia sul tronco, sdraiato sui rami).

## Aggiungere altre immagini di alberi

1. Usa un PNG con sfondo trasparente, verticale, punta in alto.
2. Preparalo con lo script, che ritaglia, pulisce l'alone bianco dei bordi, aggiunge il tronco e ridimensiona:

```bash
pip install pillow numpy scipy
python tools/prepara_albero.py mio-albero.png assets/trees/albero-02.png
```

Se l'immagine ha già il tronco, usa invece:

```bash
python tools/prepara_albero.py mio-albero.png assets/trees/albero-02.png --no-trunk --trunk-start 0.88
```

3. Lo script stampa la riga da incollare in `src/config.js`:

```js
treeImages: [
  { src: 'assets/trees/albero-foto.png', trunkStart: 0.9004 },
  { src: 'assets/trees/albero-02.png', trunkStart: 0.9011 },
],
```

Con più immagini, ogni albero ne sceglie una a caso. Le foto vengono mostrate così come sono, senza riluce. Se invece avete render 3D con la **normal map**, aggiungete `normal: '…'` e lo shader applica la luce dinamica.

Se `treeImages` è vuoto, si torna agli alberi in plastilina 3D generati in codice.

## Stella, palline, lucine e riavvolgimento

- **Stella:** il codice disegna una stella in plastilina sulla punta. È gialla o bianca, con forma, grandezza e inclinazione leggermente diverse per ogni albero. Resta rigida e sta sotto il suo albero: se ci ripassi sopra disegnando, la copri. Si regola con `starSize`, `starColors`, `starSizeJitter` e `starTilt` in `src/config.js`.
- **Palline:** sono rosse o fucsia (`ornamentColors`).
- **Lucine:** usano la palette dei regali (`lightsColors`).
- **Alberi appesi:** di default restano appesi al punto in cui hai iniziato a disegnare (`hangFromTip: true`). Il tasto G passa alla caduta libera.
- **Riavvolgimento:** dopo `lifeTime` secondi (10) l'albero si richiude dal tronco verso la punta e sparisce con il "pop" della stella.

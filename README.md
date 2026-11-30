# UPDRAFT

**▶ [shadymui.github.io/updraft](https://shadymui.github.io/updraft/)** — si gioca nel browser, niente installazione.

Un sandbox voxel in prima persona, in bianco, nero e rosso, dove **la gravità è solo tua**.

Due isole speculari sospese nel vuoto — una sopra, una sotto — separate da una fascia di nero. Tu sei l'unica cosa che può ribaltare il proprio verso: premi **Shift** e cadi verso l'alto, cammini sul soffitto dell'isola capovolta, mentre i nemici restano a terra, incapaci di seguirti. Da lassù li guardi, li conti e li colpisci.

Otto ondate, tre tipi di nemico, quattro tipi di monete, un moltiplicatore per chi non perde il ritmo.

![Combattimento](screenshots/2-combat.jpg)

## Il twist

Ogni regola del sandbox resta al suo posto — scavi, piazzi, la sabbia cade, il pericolo brucia — tranne una: **il campo gravitazionale non vale per te**. Il risultato è che il terreno buono non è più "in basso": è ovunque tu riesca a stare, e il combattimento diventa verticale. Il TNT piazzato sul soffitto esplode verso il basso; gli shard ti aspettano sotto; il vuoto non è un muro ma una scelta.

## Come si gioca

Sopravvivi a **otto ondate**. Ogni ondata è più grande della precedente e mescola tre tipi di nemico:

| Nemico | Colpi | Comportamento | Punti |
| --- | --- | --- | --- |
| **Shard** | 1 | Il cubo nero con l'occhio rosso, 3,2 unità/s | 100 |
| **Scattante** | 1 | Piccolo e veloce, 4,8 unità/s: arriva prima | 150 |
| **Bruto** | 2 | Grosso e lento, incassa il primo colpo e continua | 200 |

Uccidere in rapida successione (entro 2,4 s) alza il moltiplicatore fino a **×2**: è lì che si fa il punteggio.

I nemici lasciano cadere **monete**. Cadono con la gravità del mondo, si posano, girano, e vengono calamitate quando passi vicino.

| Moneta | Effetto |
| --- | --- |
| **Cura** (rossa) | +25 vita |
| **Munizioni** (bianca) | +24 colpi in riserva |
| **TNT** (nera, bordo rosso) | +1 carica |
| **Scudo** (bianca, bordo rosso) | assorbe il prossimo colpo |

Sotto i 35 di vita lo schermo si tinge di rosso ai bordi. Vita a zero o caduta nel vuoto: partita finita — `Invio` per ricominciare, `T` per tornare al titolo. Il record resta salvato nel browser.

## Comandi

| Tasto | Azione |
| --- | --- |
| `W` `A` `S` `D` | Muoviti |
| `Spazio` | Salta |
| `Shift` | **Inverti la gravità** (solo per te) |
| Mouse | Guarda intorno |
| Click sinistro | Spara, oppure scava con un blocco in mano |
| Click destro | Piazza il blocco scelto |
| `1` `2` `3` | Clay, slate, grit |
| `4` | TNT (si accende appena la piazzi) |
| `5` | Mitragliatrice |
| `R` | Ricarica |
| Rotella | Cambia slot |
| `P` / `Esc` | Pausa |
| `Invio` | Conferma nei menu |

![TNT e gravità invertita](screenshots/3-tnt.jpg)
![Vittoria](screenshots/4-fine.jpg)

## Giocare in locale

Serve un server HTTP: i moduli ES non si caricano aprendo il file direttamente.

```bash
node serve.mjs          # http://localhost:8080
PORT=3000 node serve.mjs
```

Nessuna dipendenza, nessuna build, nessun `npm install`: un Node 18+ e 53 righe di server statico che servono la cartella `game/`.

## Nel repository

```
updraft/
├── index.html          pagina di GitHub Pages: reindirizza al gioco
├── game/
│   ├── index.html      stage 1280×720, HUD e CSS
│   └── src/            13 moduli ES (3.455 righe)
├── screenshots/        quattro scatti 1280×720
├── serve.mjs           server statico per il gioco in locale
├── README.md
└── LICENSE             MIT
```

## Com'è fatto

- **WebGL2 puro**, zero dipendenze, zero asset: nessuna texture, nessun modello, nessun suono, nessuna richiesta di rete. Tutta la geometria è generata in codice.
- **13 moduli ES** sotto `game/src`, uno per responsabilità: `world` (volume 56×40×56, blocchi e sabbia che cade), `render` (un solo VBO, solo le facce visibili), `player` (corpo, gravità personale, coyote time, scalino automatico), `weapons` (DDA per i blocchi, slab test per i nemici), `enemies`, `pickups`, `hud`, `game` (regole e stato), `gravity`, `input`, `config`, `random`, `main`.
- **Un'idea visiva, tre colori**: facce piatte con shade fissa e spigolo nero — un diorama di carta sospeso nel buio — e il rosso riservato al pericolo, così colore e minaccia coincidono.
- **Luce a costo zero**: occlusione ambientale per vertice calcolata quando il mondo cambia, foschia di profondità verso il nero di fondo, bagliore additivo su ember, TNT e monete.
- **Determinismo**: `?seed=N` fissa mondo e ondate, quindi una partita si può rigiocare e condividere. Un solo passo fisso da 1/60 s.

## Pubblicare una modifica

Pages è configurato su *Deploy from a branch* → `main` / `/`. Basta un push: il sito si ricostruisce da solo in meno di un minuto.

```bash
git add -A && git commit -m "…" && git push
```

## Compatibilità e limiti

- Desktop, tastiera e mouse, Chrome / Edge / Firefox recenti con WebGL2. Nessun supporto touch.
- Nessun audio.
- Gli screenshot sono di una build precedente: mancano le monete e la riga delle ondate nell'HUD.

## Origine

Costruito con [Freebuff](https://freebuff.com/) — un agente AI — per la bounty make.fun *Make Minecraft (with a twist!)*. Design, scope, direzione artistica e revisione sono miei; il codice di gioco è scritto dall'agente sotto la mia guida.

## Licenza

MIT — © 2026 shadyMUI. Vedi [LICENSE](LICENSE).

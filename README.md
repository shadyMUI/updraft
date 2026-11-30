# UPDRAFT

**▶ [Gioca ora](https://shadymui.github.io/updraft/)** — nessuna installazione, si apre nel browser.

Un sandbox voxel in prima persona, in bianco, nero e rosso, dove **la gravità è solo tua**.

Due isole speculari sospese nel vuoto — una sopra, una sotto — separate da una fascia di nero. Tu sei l'unica cosa che può ribaltare il proprio verso: premi **Shift** e cadi verso l'alto, cammini sul soffitto dell'isola capovolta, mentre i nemici restano a terra, incapaci di seguirti. Da lassù li guardi, li conti e li colpisci.

Otto ondate, quattro tipi di monete, un moltiplicatore per chi non perde il ritmo.

![Schermata iniziale](screenshots/1-menu.jpg)
![Combattimento](screenshots/2-combat.jpg)

## Il twist

Ogni regola del sandbox resta al suo posto — scavi, piazzi, la sabbia cade, il pericolo brucia — tranne una: **il campo gravitazionale non vale per te**. Il risultato è che il terreno buono non è più "in basso": è ovunque tu riesca a stare, e il combattimento diventa verticale. Il TNT piazzato sul soffitto esplode verso il basso; gli shard ti aspettano sotto; il vuoto non è un muro ma una scelta.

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

## Come si gioca

Sopravvivi a **otto ondate**. Ogni ondata è più grande della precedente e mescola tre tipi di nemico:

| Nemico | Colpi | Comportamento | Punti |
| --- | --- | --- | --- |
| **Shard** | 1 | Il cubo nero con l'occhio rosso, 3,2 unità/s | 100 |
| **Scattante** | 1 | Piccolo e veloce, 4,8 unità/s: arriva prima | 150 |
| **Bruto** | 2 | Grosso, lento, incassa il primo colpo e continua | 200 |

Uccidere in rapida successione (entro 2,4 s) alza il moltiplicatore fino a **×2**: è lì che si fa il punteggio.

I nemici lasciano cadere **monete**: si raccolgono camminandoci vicino — sono calamitate — e servono tutte a restare vivo.

| Moneta | Effetto |
| --- | --- |
| **Cura** (rossa) | +25 vita |
| **Munizioni** (bianca) | +24 colpi in riserva |
| **TNT** (nera, bordo rosso) | +1 carica |
| **Scudo** (bianca, bordo rosso) | assorbe il prossimo colpo |

Sotto i 35 di vita lo schermo si tinge di rosso ai bordi. Se la vita arriva a zero o cadi nel vuoto, la partita finisce; `Invio` per ricominciare, `T` per tornare al titolo. Il record della sessione resta salvato nel browser.

## Giocare in locale

Serve un server HTTP: i moduli ES non si caricano aprendo il file direttamente.

```bash
node serve.mjs
# poi apri http://localhost:8080
```

Nessuna dipendenza, nessuna build, nessuna installazione: un solo Node 18+ e il file `serve.mjs` (53 righe) che serve la cartella `game/`.

## Pubblicarlo

È statico: **GitHub Pages** basta. Settings → Pages → *Deploy from a branch* → `main` / `/ (root)`. Il gioco finisce su `https://<utente>.github.io/<repo>/game/`.

Aggiungi `?seed=N` all'URL per fissare il mondo (es. `game/?seed=7`): entrambe le isole e la sequenza delle ondate diventano riproducibili.

## Com'è fatto

- **WebGL2 puro**, zero dipendenze, zero asset: nessuna texture, nessun modello, nessun suono, nessuna richiesta di rete. Tutta la geometria è generata in codice.
- **13 moduli ES** sotto `game/src` (3.455 righe), uno per responsabilità: `world` (volume, blocchi e sabbia che cade), `render` (un solo VBO, solo le facce visibili), `player` (corpo, gravità personale, coyote time e scalino), `weapons`, `enemies`, `pickups`, `hud`, `game` (regole e stato).
- **Un'idea visiva, tre colori**: facce piatte con shade fissa e spigolo nero — un diorama di carta sospeso nel buio — e il rosso riservato al pericolo, così colore e minaccia coincidono.
- **Luce a costo zero**: occlusione ambientale calcolata per vertice quando il mondo cambia, foschia di profondità verso il nero di fondo, bagliore additivo su ember, TNT e monete.
- **Determinismo**: `?seed=N` fissa mondo e ondate, quindi una partita si può rigiocare e condividere.

## Limiti noti

- Desktop, tastiera e mouse, Chrome/Edge/Firefox recenti. Nessun supporto touch.
- Nessun audio.

## Origine

Costruito con [Freebuff](https://freebuff.com/) — un agente AI — per la bounty make.fun *Make Minecraft (with a twist!)*. Design, scope, direzione artistica e revisione sono miei; il codice di gioco è scritto dall'agente sotto la mia guida.

## Licenza

MIT — © 2026 shadyMUI. Vedi [LICENSE](LICENSE).

# UPDRAFT

Un sandbox voxel in prima persona, in bianco, nero e rosso, dove **la gravità è solo tua**.

Due isole speculari sospese nel vuoto — una sopra, una sotto — separate da una fascia di nero. Tu sei l'unica cosa che può ribaltare il proprio verso: premi **Shift** e cadi verso l'alto, cammini sul soffitto dell'isola capovolta, mentre i nemici restano a terra, incapaci di seguirti. Da lassù li guardi, li conti e li colpisci.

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

Obiettivo: **1500 punti**, 100 per ogni shard abbattuto. Se la vita arriva a zero o cadi nel vuoto, hai perso — `Invio` per ricominciare.

## Giocare in locale

Serve un server HTTP: i moduli ES non si caricano aprendo il file direttamente.

```bash
node serve.mjs
# poi apri http://localhost:8080
```

Nessuna dipendenza, nessuna build, nessuna installazione: un solo Node 18+ e il file `serve.mjs` (40 righe) che serve la cartella `game/`.

## Pubblicarlo

È statico: **GitHub Pages** basta. Settings → Pages → *Deploy from a branch* → `main` / `/ (root)`. Il gioco finisce su `https://<utente>.github.io/<repo>/game/`.

Aggiungi `?seed=N` all'URL per fissare il mondo (es. `game/?seed=7`): entrambe le isole e la sequenza delle ondate diventano riproducibili.

## Com'è fatto

- **WebGL2 puro**, zero dipendenze, zero asset: nessuna texture, nessun modello, nessun suono, nessuna richiesta di rete. Tutta la geometria è generata in codice.
- **12 moduli ES** sotto `game/src` (2.795 righe), uno per responsabilità: `world` (volume e blocchi), `render` (un solo VBO, solo le facce visibili), `player` (corpo e gravità personale), `weapons`, `enemies`, `hud`, `game` (regole e stato).
- **Un'idea visiva, tre colori**: facce piatte con shade fissa e spigolo nero — un diorama di carta sospeso nel buio — e il rosso riservato al pericolo, così colore e minaccia coincidono.
- **Determinismo**: `?seed=N` fissa mondo e ondate, quindi una partita si può rigiocare e condividere.

## Limiti noti

- Desktop, tastiera e mouse, Chrome/Edge/Firefox recenti. Nessun supporto touch.
- Nessun audio.

## Origine

Costruito con [Freebuff](https://freebuff.com/) — un agente AI — per la bounty make.fun *Make Minecraft (with a twist!)*. Design, scope, direzione artistica e revisione sono miei; il codice di gioco è scritto dall'agente sotto la mia guida.

## Licenza

MIT — © 2026 shadyMUI. Vedi [LICENSE](LICENSE).

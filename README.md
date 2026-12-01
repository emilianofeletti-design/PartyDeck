# Tavolo Sociale — PartyDeck (Giochi di Società PWA)

**Gioca subito online o installa la PWA sul tuo smartphone:**

👉 **[Apri l'app: https://emilianofeletti-design.github.io/PartyDeck/](https://emilianofeletti-design.github.io/PartyDeck/)**

---

## Cos'è Tavolo Sociale (PartyDeck)

**Tavolo Sociale** è una **Progressive Web App (PWA)** gratuita e open-source progettata per permettere a gruppi di amici e famiglie di giocare insieme ai grandi giochi di società, **ciascuno dal proprio smartphone** — sia seduti nella stessa stanza sia collegati a distanza in paesi diversi — oppure in modalità **Tavolo Locale / Offline** sullo stesso dispositivo.

L'interfaccia richiama un vero tavolo da gioco da club con panno verde con cuciture dorate, cornici in legno di noce scuro, targhette in ottone satinato ed effetti sonori fisici generati localmente tramite Web Audio API.

---

## I 5 Giochi Inclusi

1. **Tombola Napoletana 90 · Smorfia Completa**
   - Tabellone tradizionale napoletano a 6 cartelle madre e **Libro della Smorfia (1–90)** ricercabile con voce in dialetto napoletano, traduzione in italiano e significato popolare.
   - Panariello di vimini animato, cipparielli 3D in legno di bosso e cartelle su carta avorio con segnaposto a scelta tra **fagioli borlotti** e **gettoni rossi**.
   - Gestione automatica o manuale dei premi (**Ambo, Terna, Quaterna, Cinquina, Tombola**) e croupier automatico opzionale.

2. **Risico · Conquista Globale**
   - Plancia cartografica illustrata con Rosa dei Venti, 16 territori, 4 continenti e miniature 3D dei carrarmatini.
   - 3 fasi ufficiali di turno (**Rinforzo, Attacco con dadi fisici 3 contro 2, Manovra**) e **Obiettivi Segreti** consultabili privatamente sul proprio telefono.

3. **Codice Segreto · Agenti**
   - Griglia 5×5 di parole italiane sotto forma di fascicoli top-secret con animazione flip 3D e timbri (*Agente Rosso, Agente Blu, Civile, Assassino*).
   - Chiave Capospia protetta da conferma privacy, registro degli indizi condiviso e calcolatore di indizi opzionale basato su algoritmo lessicale deterministico.

4. **Maschera Veneziana**
   - Gioco di deduzione sociale e bluff ambientato in 8 celebri luoghi della Serenissima.
   - Pergamene dorate con maschera veneziana in filigrana e sigillo del Doge distribuite privatamente su ogni smartphone: tutti conoscono luogo e ruolo tranne l'**Infiltrato Mascherato**.
   - Clessidra di discussione, domande rompi-ghiaccio, votazione segreta del Consiglio e possibilità per l'Infiltrato di indovinare il luogo.

5. **Carovana Trivia · Corsa all'Oasi**
   - Oltre 35 quesiti in italiano suddivisi in 5 materie (*Storia, Geografia, Scienze, Arte, Mitologia*) con clessidra da 20 secondi.
   - Pista illustrata tra le dune del deserto al tramonto con miniature a cammello lungo 12 tappe fino all'**Oasi d'Oro**.

---

## Caratteristiche Principali

- **Multiplayer Multi-Telefono in Tempo Reale**: crea una stanza con codice univoco e condividi il link via WhatsApp o Telegram. Ogni giocatore vede le proprie carte segrete (cartelle, obiettivi, ruoli) solo sul proprio schermo.
- **100% Gratuito · Motori Deterministici Locali (0 AI)**: nessuna API a pagamento e nessun servizio di intelligenza artificiale collegato. Tutti gli avversari automatici (**Automa CPU**) e il suggeritore di indizi funzionano tramite algoritmi matematici deterministici eseguiti direttamente nel browser.
- **PWA Installabile & Offline**: installabile su Android, iOS e Desktop come app nativa, con supporto offline per il gioco in locale.
- **Isolamento Multi-PWA su GitHub Pages**: manifest configurato con `id`, `start_url` e `scope` isolati sul sottoperorso `/PartyDeck/` per convivere senza conflitti con altre PWA pubblicate sullo stesso account GitHub Pages.

---

## Avvio Locale e Deploy

### Requisiti
- Node.js 20+

### Sviluppo in locale
```bash
npm install
npm run dev
```

### Build di produzione (GitHub Pages)
```bash
GITHUB_PAGES_BASE=/PartyDeck/ npm run build
```

Il workflow automatico in `.github/workflows/deploy.yml` pubblica automaticamente la build su GitHub Pages ad ogni push sul branch principale.

# Temple Barbershop Rivoli — modifiche Milk Studio a Pronto

## Cosa è stato aggiunto
1. **Ferie e chiusure** — Impostazioni → Generale → "Ferie e chiusure". I giorni bloccati spariscono dalla pagina di prenotazione e `/api/book` li rifiuta. Avviso se ci sono già appuntamenti in quei giorni.
2. **Riepilogo serale su Telegram** — all'orario di chiusura Kevin riceve gli appuntamenti del giorno (più quelli non segnati degli ultimi 7 giorni) con i pulsanti ✅ Passato / ❌ Non passato / ↩️ Annulla.
3. **Report mensile** — pagina `/report` (menu "Report") e messaggio Telegram il 1° del mese alle 9: passati, non passati, % assenze, incasso reale, incasso se fossero passati tutti, perso per assenze.
4. **Messaggio recensioni** — "Passato" → entro 15 min parte il WhatsApp di ringraziamento con il link Google (Impostazioni → Notifiche → Link recensioni Google).
5. **WhatsApp con modelli Meta** — prima Pronto mandava testo libero (Meta lo scarta). Ora usa i modelli approvati impostati in Impostazioni → Notifiche, lingua `it`.
6. **Numero WhatsApp del cliente** — le prenotazioni online ora salvano il telefono come numero WhatsApp (prima non lo faceva: nessun messaggio sarebbe mai partito).
7. **App per i clienti** — la pagina `/book/{slug}` ha un manifest suo: "Aggiungi a Home" crea l'icona Temple che apre direttamente la prenotazione.
8. Italiano predefinito (`DEFAULT_LOCALE`, `APP_LOCALE=it-IT`).

## Modelli WhatsApp da far approvare a Meta (sull'account WhatsApp di Kevin)
| Campo in Impostazioni | Nome modello | Categoria | Variabili |
| --- | --- | --- | --- |
| Conferma | conferma_appuntamento | Utility | {{1}} nome, {{2}} data, {{3}} ora |
| Promemoria (24h) | promemoria_appuntamento_24h | Utility | {{1}} nome, {{2}} ora |
| Promemoria 1 ora prima | promemoria_appuntamento_1h | Utility | {{1}} nome |
| Ringraziamento | richiesta_recensione | Marketing (probabile) | {{1}} nome, {{2}} link recensioni |

## Installazione
1. Supabase (progetto `temple-barber-pronto`): le migrazioni partono da sole con `docker compose up`. Su Netlify/Vercel: eseguire a mano nell'SQL Editor tutti i file `supabase/migrations/` in ordine, compreso `038_temple_closures_reviews_summary.sql`.
2. `.env` da `.env.example` + `APP_LOCALE=it-IT`.
3. Cron ogni 15 minuti su `/api/cron/notify` con `Authorization: Bearer CRON_SECRET`.
4. Telegram: bot di Kevin → Impostazioni → Notifiche → Connetti (il webhook ora riceve anche i pulsanti).
5. Dopo il deploy: Supabase → Advisors → Security Advisor.

## Ancora da fare
- Accesso cliente con numero di telefono + codice WhatsApp (serve un modello "Autenticazione" approvato da Meta).
- Collegare il numero 371 in coesistenza tramite Milk Connect (in attesa revisione Meta).

# BESHMY

Demo web online stile BeReal per gruppi privati.

## Cosa serve

- Un progetto Supabase.
- Un deploy statico su Vercel, Netlify o simile.

## Setup Supabase

1. Crea un nuovo progetto su Supabase.
2. Apri `SQL Editor`.
3. Incolla ed esegui tutto il file `supabase.sql`.
4. Vai in `Project Settings > API`.
5. Copia:
   - `Project URL`
   - `anon public key`
6. Apri BESHMY e incollali nel box `Cloud online`.

## Deploy online

Puoi pubblicare questi file come sito statico:

- `index.html`
- `styles.css`
- `app.js`

Su Vercel o Netlify basta trascinare la cartella, oppure collegare un repo GitHub.

## Deploy stabile con GitHub Pages

1. Vai su https://github.com/new.
2. Crea una repository pubblica chiamata `beshmy`.
3. Carica nella repository tutti i file di questa cartella.
4. Entra nella repository su GitHub.
5. Vai in `Settings > Pages`.
6. In `Build and deployment`, scegli:
   - `Source`: `Deploy from a branch`
   - `Branch`: `main`
   - `Folder`: `/ (root)`
7. Premi `Save`.
8. Dopo qualche minuto il sito sara online a un indirizzo tipo:
   `https://TUO-NOME.github.io/beshmy/`

Se aggiorni i file e fai un nuovo commit su `main`, GitHub Pages aggiorna automaticamente il sito.

## Nota sulle notifiche

In questa versione la notifica SHUMY arriva quando la pagina e aperta nel browser. Per notifiche push anche a pagina chiusa serve un passaggio backend in piu: service worker, salvataggio push subscription e funzione schedulata che invia il push quando scatta lo SHUMY del gruppo.

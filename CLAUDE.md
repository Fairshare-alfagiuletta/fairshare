# Fairshare – afspraken voor Claude

## Werkregels (van de gebruiker)
- Werk **alleen binnen deze projectmap**. Niet elders op de Mac kijken of schrijven.
- **Installeer nooit zelf software** (Node, Homebrew, packages, Xcode-tools, …). Vraag altijd eerst toestemming.
- Communiceer in het Nederlands; de UI-teksten zijn ook Nederlands.
- Weinig emoji's in de UI. Gebruik de lijn-iconen (`ICONS` / `icon()` in `js/app.js`, `data-icon` in HTML).

## Project
Webapp om met een paar vrienden één auto te delen: kilometerstand + parkeerlocatie na een rit,
tankbeurten met eerlijke kostenverdeling naar gereden km, en een gedeelde reserveringsagenda.
Gebruikers zijn vooral op hun telefoon: invoer moet snel zijn (grote knoppen, numeriek toetsenbord, weinig velden).

## Techniek
- Statische site zonder build-stap (gewone HTML/CSS/JS ES-modules), gehost op **GitHub Pages**.
  Geen Node/npm nodig; houd dat zo, zodat pushen naar GitHub genoeg is om te deployen.
- Backend: **Supabase** (Postgres + Auth + Realtime), via `supabase-js` van jsDelivr (vaste versie).
  Schema en beveiligingsregels (RLS) staan in `supabase/schema.sql`.
- Kaart: Leaflet 1.9.4 (cdnjs) + OpenStreetMap-tegels.
- Excel-export: SheetJS `xlsx@0.18.5/xlsx.mjs` van jsDelivr, pas geladen bij een klik (`exportExcel()`). Alleen schrijven, nooit bestanden inlezen (bekende kwetsbaarheden zitten in het parsen).
- `js/config.js` leeg → **demo-modus** met localStorage (`createDemo()` in `js/db.js`).
  Elke nieuwe datafunctie moet in beide backends van `js/db.js` werken.
- Lokaal testen: `python3 serve.py` in deze map → http://localhost:8000 (zelfde als `http.server`, maar zonder browsercache)

## Opbouw
- `js/app.js`: rendering van de drie tabbladen (Auto / Agenda met week- en maandweergave / Kosten), invoerschermen (`<dialog>` bottom sheets), ledenbeheer, kostenberekening (`computeCosts`, `settlements`).
- `js/db.js`: `createBackend()` → `{ getUserId, getEmail, signIn, signUp, signOut, join, invite, cancelInvite, setMemberActive, setAdmin, fetchAll, insert, update, remove, subscribe }`.
- Na elke wijziging wordt alles opnieuw opgehaald (`refresh()`); de groep is klein, dus dat is prima.
- Gebruikersinvoer altijd via `esc()` in HTML zetten.

## Leden
- Uitnodigen gaat via e-mail: een beheerder zet een adres in `invites`. Diegene maakt zelf een account aan, en de RPC `join()` maakt dan het profiel.
  De allereerste gebruiker wordt beheerder. Accounts aanmaken vanuit de browser kan niet zonder service-key, vandaar deze opzet.
- Verwijderen = `profiles.active = false` (via de RPC `set_member_active`), nooit echt wissen: hun ritten en tankbeurten moeten in de kosten blijven meetellen.
- RLS: alles wat gelezen of geschreven wordt vereist `is_member()`; ledenbeheer vereist `is_admin()`.

## Kilometerstand
- De vorige stand komt alleen uit `trips.end_km`. Bij tanken vragen we bewust géén km-stand: een stand halverwege een rit zou de volgende rit te kort maken.

## Kostenmodel
kosten per km = totaal getankt € / totaal gereden km. Aandeel = eigen km × kosten per km.
Saldo = zelf getankt − aandeel + betaald aan anderen − ontvangen van anderen.
Gedeelde ritten (`trips.shared`) worden verdeeld over `trips.shared_with`: de leden op het moment van invoeren, ingevuld door een database-trigger.

## Tankmeter
`tankLevel()` = laatste stand in `tank_readings` + getankt − km × `consumption()` van alles daarna. Heeft geen invloed op de kosten.

## Database wijzigen
Pas `supabase/schema.sql` aan én maak een `supabase/update-*.sql` die veilig op de bestaande database draait. De app moet ook werken zolang die nog niet is uitgevoerd.

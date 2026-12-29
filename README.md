# 🚗 Fairshare

Een webapp om met een paar vrienden één auto te delen.

- **Rit afgerond:** vul de kilometerstand in. De app zet automatisch een pin op je huidige locatie, zodat iedereen ziet waar de auto staat.
- **Getankt:** vul bedrag en liters in. Een kilometerstand is daarbij niet nodig; die vul je aan het eind van je rit in. De tankkosten worden eerlijk verdeeld naar gereden kilometers, en de app laat zien wie wie hoeveel moet betalen.
- **Reserveren:** een week- en maandoverzicht waarin iedereen ziet wie de auto wanneer heeft. Overlappende reserveringen zijn niet mogelijk. Tik op je eigen reservering om die te wijzigen of te annuleren.
- **Tankmeter:** onder de kaart staat hoeveel er naar schatting nog in de tank zit. Klopt het niet, tik er dan op en stel de stand bij; daarna rekent de app weer zelf verder.
- **Feitjes:** op de auto-pagina staan weetjes over wie hoe rijdt en over de Alfa Romeo Giulietta. Op een groot scherm staan ze rechts, op je telefoon onder *Recent*.
- **Leden:** beheerders nodigen vrienden uit via hun e-mailadres en kunnen leden ook weer verwijderen.

Er is geen build-stap: het zijn gewone HTML/CSS/JavaScript-bestanden. Daardoor kan GitHub Pages de site direct hosten.

---

## Zo werkt de kostenverdeling

1. Alle tankbeurten bij elkaar ÷ alle gereden km = **kosten per km**
2. Jouw **aandeel** = jouw gereden km × kosten per km
3. Jouw **saldo** = wat je getankt hebt − jouw aandeel (± onderlinge betalingen)

Op de pagina *Kosten* legt de knop **Zo rekenen we** dit uit met jullie eigen cijfers.

Positief saldo betekent dat je geld terugkrijgt. Onder *Afrekenen* staat het kleinste aantal betalingen om iedereen weer quitte te krijgen. Heb je betaald (bijvoorbeeld via een Tikkie)? Tik dan op **Betaald**, dan wordt het saldo bijgewerkt.

Met **Excel downloaden** krijgt elk lid een `.xlsx`-bestand met tabbladen voor het overzicht (saldo's en afrekenen), de ritten, de tankbeurten en de betalingen.

---

## 1. Lokaal uitproberen (demo-modus)

Zolang `js/config.js` leeg is, draait de app in **demo-modus** met voorbeelddata in je eigen browser. Start in deze map een lokale webserver:

```bash
python3 serve.py
```

(`serve.py` werkt net als `python3 -m http.server 8000`, maar zorgt dat je browser geen oude versie bewaart. Zie je toch een oude versie, druk dan op Cmd + Shift + R.)

Open daarna http://localhost:8000. (Een webserver is nodig omdat de app JavaScript-modules gebruikt; het `index.html`-bestand direct openen werkt niet.)

---

## 2. Gedeelde database koppelen (Supabase, gratis)

Supabase zorgt voor de database, het inloggen en de live updates.

1. Maak een account op https://supabase.com en klik op **New project**. Kies een regio in Europa, bijvoorbeeld Frankfurt.
2. Ga naar **SQL Editor → New query**, plak de hele inhoud van [`supabase/schema.sql`](supabase/schema.sql) en klik op **Run**.
3. Ga naar **Authentication → Sign In / Providers → Email**. Laat **Allow new users to sign up** aan staan. Zet **Confirm email** bij voorkeur uit; zie de toelichting hieronder.
4. Ga naar **Project Settings → API Keys** (of **Data API**) en kopieer:
   - de **Project URL**
   - de **publishable key** (bij oudere projecten heet die de *anon public* key)
5. Vul beide in `js/config.js` in:

   ```js
   export const SUPABASE_URL = 'https://jouwproject.supabase.co';
   export const SUPABASE_ANON_KEY = 'sb_publishable_...';
   ```

Deze sleutel mag gewoon openbaar op GitHub staan; daar is hij voor bedoeld. De beveiliging zit in de database-regels: alleen leden kunnen gegevens zien, en iedereen kan alleen zijn eigen invoer wijzigen of verwijderen.

### Database bijwerken

Gebruik je de app al van vóór de tankmeter? Plak dan één keer [`supabase/update-2026-12-tankmeter.sql`](supabase/update-2026-12-tankmeter.sql) in de **SQL Editor** en klik op **Run**. Bestaande gegevens en saldo's blijven gelijk. Tot die tijd werkt de rest van de app gewoon, alleen kun je de tankstand nog niet opslaan.

### Leden toevoegen en verwijderen

- **Jij bent de eerste.** Open de app, kies **Account maken** en log in. De eerste gebruiker wordt automatisch **beheerder**.
- **Vrienden toevoegen:** tik rechtsboven op het leden-icoon, vul hun e-mailadres in en kies **Uitnodigen**. Stuur ze de link naar de app. Ze kiezen daar **Account maken** met dat e-mailadres en zijn dan meteen lid.
- **Verwijderen:** een beheerder tikt in de ledenlijst op **Verwijderen**. Diegene kan daarna niets meer zien of invoeren. Ritten, tankbeurten en betalingen blijven bewaard, zodat de kostenverdeling blijft kloppen. Toekomstige reserveringen van die persoon worden geannuleerd. Met **Terugzetten** maak je het weer ongedaan.
- **Beheerder maken:** een beheerder kan andere leden ook beheerder maken. Er blijft altijd minstens één beheerder over.

Iemand die zonder uitnodiging een account maakt, ziet alleen de melding dat hij of zij nog geen lid is.

**Over "Confirm email":** staat dit aan, dan krijgt iedereen eerst een bevestigingsmail. De ingebouwde mailserver van Supabase verstuurt maar een paar mails per uur, en de link in die mail werkt pas goed als stap 5 van GitHub Pages hieronder is gedaan. Voor een kleine vriendengroep is het eenvoudiger om het uit te zetten. Wie geen uitnodiging heeft, komt er toch niet in.

> Let op: gratis Supabase-projecten worden gepauzeerd na een week zonder gebruik. Je zet ze met één klik weer aan in het Supabase-dashboard.

---

## 3. Online zetten met GitHub Pages

1. Maak op https://github.com een nieuwe repository, bijvoorbeeld `fairshare`.
2. Zet de bestanden erin. Dat kan zonder git: klik in de lege repo op **uploading an existing file** en sleep alle bestanden en mappen uit deze map erin. Je kunt ook GitHub Desktop of git gebruiken.
3. Ga naar **Settings → Pages**. Kies bij *Source* **Deploy from a branch**, met branch **main** en map **/ (root)**, en klik op **Save**.
4. Na een minuut staat de app op `https://<jouw-gebruikersnaam>.github.io/fairshare/`.
5. Ga in Supabase naar **Authentication → URL Configuration** en vul dat adres in bij **Site URL**.

Bij elke wijziging die je naar GitHub pusht, wordt de site automatisch bijgewerkt.

### Waar staan de gegevens?

GitHub Pages levert alleen de *bestanden* van de website. Alles wat jullie invullen (locatie van de auto, kilometerstanden, tankbeurten, reserveringen, leden) staat in de Supabase-database. Ieders telefoon praat daar rechtstreeks mee, en wijzigingen verschijnen live bij de anderen. Je kunt de website dus gerust opnieuw uploaden of aanpassen: de gegevens blijven bewaard.

### Op je telefoon als app

Open de site en kies **Deel → Zet op beginscherm** (iPhone) of **⋮ → Toevoegen aan startscherm** (Android). Je kunt ook direct naar een invoerscherm springen met een bladwijzer naar:

- `.../#rit`: rit afgerond
- `.../#tank`: getankt
- `.../#reserveren`: reserveren

---

## Bestanden

| Bestand | Wat |
|---|---|
| `index.html` | De pagina (alle schermen) |
| `css/style.css` | Opmaak (ook donkere modus) |
| `js/app.js` | Alle schermen, invoer en de kostenberekening |
| `js/db.js` | Data-laag: Supabase óf lokale demo-database |
| `js/config.js` | Supabase-sleutels (hier vul je de jouwe in) |
| `supabase/schema.sql` | Tabellen en beveiliging voor Supabase |
| `supabase/update-*.sql` | Eenmalige updates voor een bestaande database |

De kaart gebruikt [Leaflet](https://leafletjs.com) met kaartmateriaal van [OpenStreetMap](https://www.openstreetmap.org). Daar is geen API-sleutel voor nodig.

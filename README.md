# Kto jest lepszy? – ślepe porównanie piłkarzy

Dwóch zawodników z TOP 5 lig (Premier League, LaLiga, Bundesliga, Serie A, Ligue 1) z tej samej pozycji.
Widzisz tylko minuty i 7 statystyk dobranych do pozycji. Wybierasz lepszego, dopiero wtedy odsłaniają się
nazwiska, kluby i średnia ocena FotMob, która rozstrzyga, kto naprawdę był lepszy.

## Uruchomienie

Wymagany Node.js 18+ (bez dodatkowych pakietów):

    node server.js

Potem otwórz http://localhost:3000. Pierwsze pobranie danych z FotMob trwa ok. 30–60 s,
potem dane są w `cache.json` (odświeżane co 6 h albo przyciskiem „Odśwież dane”).

## Statystyki wg pozycji (zawsze + minuty w sezonie)

| Pozycja | 7 statystyk |
|---|---|
| Bramkarz | obrony, % obronionych strzałów, gole zapobiegnięte, czyste konta, stracone gole, wyłapane dośrodkowania, celne podania |
| Środkowy obrońca | odbiory, przechwyty, wybicia, zablokowane strzały, odzyskane piłki, celne podania, celne długie podania |
| Boczny obrońca / wahadłowy | odbiory, przechwyty, akcje defensywne, stworzone sytuacje, asysty, xA, udane dryblingi |
| Środkowy pomocnik | celne podania, celne długie podania, stworzone sytuacje, odbiory, przechwyty, odzyskane piłki, gole + asysty |
| Ofensywny pomocnik | gole, asysty, stworzone sytuacje, stworzone wielkie szanse, xG, xA, udane dryblingi |
| Skrzydłowy | gole, asysty, udane dryblingi, stworzone sytuacje, stworzone wielkie szanse, xG, xA |
| Napastnik | gole, xG, strzały celne, strzały, asysty, zmarnowane wielkie szanse, kontakty w polu karnym rywala |

Zestawy zmienisz w obiekcie `POSITIONS` w `server.js` (dostępne statystyki są w `STATS`).

## Jak to działa

- Serwer czyta stronę statystyk ligi na fotmob.com, żeby znaleźć ID bieżącego sezonu, a potem pobiera
  listy z `data.fotmob.com/stats/<liga>/season/<sezon>/<statystyka>.json`.
- Część list FotMob podaje wartości na 90 min; serwer sprowadza wszystko do sum sezonowych, a przełącznik
  „Na 90 minut” w aplikacji przelicza je z powrotem.
- W puli są zawodnicy z min. 450 minutami, oceną FotMob i kompletem danych dla swojej pozycji.
- Pary losowane są z tej samej grupy pozycji, z podobną liczbą minut.
- Skróty klawiszowe: A / ← , B / → , Enter = następna para.

FotMob nie ma oficjalnego publicznego API, więc jeśli zmieni format strony, pobieranie może przestać działać.

# Cambridge+

Ładniejsza nakładka na system Cambridge Warszawskiej Szkoły Filmowej: plan zajęć, indeks,
sale i plany innych kierunków. Logowanie do Microsoft/Azure robi automatycznie GitHub Actions
(prawdziwa przeglądarka), a gotowe dane trafiają jako statyczna strona na GitHub Pages — więc
na telefonie wystarczy wejść na stronę, bez instalowania czegokolwiek.

```
sync.py            # logowanie + pobranie danych -> public/data.json (+ plan_zajec.ics)
scrape_core.js     # parsery Cambridge, działają w zalogowanej przeglądarce
config.json        # ile tygodni i które kierunki pobierać
public/            # statyczny panel (to jest publikowane na GitHub Pages)
.github/workflows/sync.yml
```

## Pierwsze uruchomienie (raz)

1. Utwórz repozytorium na GitHubie (może być prywatne) i wgraj do niego całą tę zawartość.
2. **Settings → Secrets and variables → Actions → New repository secret** — dodaj trzy sekrety:
   - `AZURE_EMAIL` — szkolny adres e-mail
   - `AZURE_PASSWORD` — hasło do logowania uczelni
   - `PANEL_PASSPHRASE` — wymyślony kod dostępu do panelu (szyfruje dane; nim się logujesz)
   (Sekrety widzi tylko GitHub, nie są w kodzie ani na stronie.)
3. **Settings → Actions → General** → w „Workflow permissions” zaznacz **Read and write permissions**.
4. **Actions → Sync Cambridge → Run workflow** — poczekaj 2–3 min.
5. **Settings → Pages** → Branch: `gh-pages`, katalog `/ (root)` → Save.
6. Panel będzie pod `https://TWOJA-NAZWA.github.io/NAZWA-REPO/`.
   Kalendarz do subskrypcji: `.../plan_zajec.ics`.

Dane odświeżają się automatycznie kilka razy dziennie (harmonogram w `sync.yml`).

## Panel pod własną domeną (np. bikowski.media/cambridge)

Zawartość `public/` to zwykłe pliki statyczne. Można je wgrać na dowolny hosting
(FileZilla na OVH). Ustaw tylko w `public/config.js` adres do `data.json` z GitHub Pages
(domyślnie panel szuka `data.json` obok siebie).

## config.json — co pobierać

- `weeks_my` — ile tygodni mojego planu do przodu (domyślnie 8).
- `weeks_rooms` — na ile tygodni liczyć zajętość sal (2).
- `weeks_programs` — ile tygodni dla każdego pobieranego kierunku (4).
- `programs` — lista kierunków do pobrania (do zakładki „Kierunki”). Każdy wpis to filtry
  wyszukiwarki Cambridge: `course` (id kierunku), `mode` (tryb), `semester`, opcjonalnie
  `code` (fragment kodu planu) i `limit`. Identyfikatory podejrzysz w panelu (zakładka
  Kierunki pokazuje je z listy `options`) albo w źródle wyszukiwarki Cambridge.

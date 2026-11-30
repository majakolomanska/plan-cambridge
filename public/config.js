// Konta w panelu. Każde = osobne repozytorium na GitHubie publikujące swój zaszyfrowany data.enc.
// Dodając kolejną osobę: zakładasz jej repo z tego szablonu, ustawiasz jej sekret PANEL_PASSPHRASE,
// a tutaj dopisujesz wpis z jej nazwą i adresem data.enc. Kod dostępu przekazujesz jej osobno.
window.CAMBRIDGE_ACCOUNTS = [
  {
    id: "remi",
    name: "Remi",
    data: "https://remciokowski.github.io/plan-cambridge/data.enc"
  }
  // , { id: "kasia", name: "Kasia", data: "https://kasia.github.io/plan-cambridge/data.enc" }
];

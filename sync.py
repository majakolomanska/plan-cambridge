#!/usr/bin/env python3
"""
Cambridge+ — logowanie przez Azure (Playwright) i pobranie wszystkich danych do public/data.json.
Bazuje na pomyśle i przepływie logowania kolegi (schedule_sync.py), rozbudowane o indeks,
sale i kierunki. Uruchamiane na GitHub Actions. Dane logowania w sekretach: AZURE_EMAIL, AZURE_PASSWORD.
"""
import asyncio
import base64
import hashlib
import json
import os
import pathlib
import sys
from datetime import datetime, timedelta

import pytz
from icalendar import Calendar, Event
from playwright.async_api import async_playwright

CAMBRIDGE_URL = "https://student.szkolafilmowa.pl/palio/html.run?_Instance=cambridge"
HERE = pathlib.Path(__file__).parent
PUBLIC = HERE / "public"
TZ = pytz.timezone("Europe/Warsaw")

EMAIL = os.environ.get("AZURE_EMAIL")
PASSWORD = os.environ.get("AZURE_PASSWORD")
PANEL_PASSPHRASE = os.environ.get("PANEL_PASSPHRASE")  # kod dostępu do panelu (szyfruje dane)

PBKDF2_ITERS = 200000


def encrypt_blob(passphrase: str, data_bytes: bytes) -> str:
    """AES-256-GCM, klucz z PBKDF2-HMAC-SHA256. Format zgodny z WebCrypto: base64(salt|iv|ciphertext+tag)."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    salt = os.urandom(16)
    iv = os.urandom(12)
    key = hashlib.pbkdf2_hmac("sha256", passphrase.encode("utf-8"), salt, PBKDF2_ITERS, 32)
    ct = AESGCM(key).encrypt(iv, data_bytes, None)
    return base64.b64encode(salt + iv + ct).decode("ascii")


def ics_token(passphrase: str) -> str:
    return hashlib.sha256((passphrase + "ics").encode("utf-8")).hexdigest()[:16]


def load_config():
    cfg = {"weeks_my": 8, "weeks_rooms": 2, "weeks_programs": 4, "programs": []}
    p = HERE / "config.json"
    if p.exists():
        try:
            cfg.update(json.loads(p.read_text("utf-8")))
        except Exception as e:
            print(f"⚠️  config.json nieczytelny: {e}")
    return cfg


async def login(page):
    print("🌐 Otwieram Cambridge…")
    await page.goto(CAMBRIDGE_URL, wait_until="domcontentloaded")
    await page.wait_for_timeout(2500)

    print("🔐 Klikam logowanie przez Azure…")
    for sel in ['input[value="Zaloguj przez Azure"]', 'input[value*="Azure"]', 'a:has-text("Azure")']:
        if await page.locator(sel).count():
            await page.click(sel)
            break
    await page.wait_for_timeout(3000)

    print("📧 E-mail…")
    await page.wait_for_selector('input[type="email"]', timeout=20000)
    await page.fill('input[type="email"]', EMAIL)
    await page.click('input[type="submit"]')
    await page.wait_for_timeout(3000)

    print("🔑 Hasło…")
    await page.wait_for_selector('input[type="password"]', timeout=20000)
    await page.fill('input[type="password"]', PASSWORD)
    await page.click('input[type="submit"]')
    await page.wait_for_timeout(5000)

    # "Pozostać zalogowanym?" -> Nie
    for sel in ['input[value="No"]', 'input[value="Nie"]', '#idBtn_Back']:
        if await page.locator(sel).count():
            await page.click(sel)
            await page.wait_for_timeout(3000)
            break
    await page.wait_for_timeout(4000)
    # WAŻNE: Azure przekierowuje z powrotem do Cambridge z sesją zaszytą w adresie URL
    # (_SessionID/_SessionKey — nie w cookie). NIE wolno wchodzić na goły CAMBRIDGE_URL,
    # bo to gubi sesję i ląduje z powrotem na logowaniu. Zostajemy na stronie po zalogowaniu.
    try:
        await page.wait_for_url("**student.szkolafilmowa.pl/palio/**_SessionID=**", timeout=20000)
    except Exception:
        pass
    await page.wait_for_timeout(2500)
    if "student.szkolafilmowa.pl" not in page.url or "_SessionID" not in page.url:
        raise RuntimeError(f"Po logowaniu brak sesji w adresie (URL: {page.url}). "
                           "Sprawdź e-mail/hasło w sekretach albo czy nie pojawił się dodatkowy ekran Microsoft.")


def build_ics(data):
    cal = Calendar()
    cal.add("prodid", "-//Cambridge+//PL")
    cal.add("version", "2.0")
    cal.add("calscale", "GREGORIAN")
    cal.add("x-wr-calname", "Plan zajęć WSF")
    cal.add("x-wr-timezone", "Europe/Warsaw")
    seen = set()
    weeks = (data.get("myPlan") or {}).get("weeks") or {}
    for wk in weeks.values():
        for e in wk.get("events", []):
            if not e.get("date") or not e.get("start"):
                continue
            key = (e["date"], e["start"], e.get("subject"))
            if key in seen:
                continue
            seen.add(key)
            try:
                sd = TZ.localize(datetime.strptime(f'{e["date"]} {e["start"]}', "%Y-%m-%d %H:%M"))
                ed = TZ.localize(datetime.strptime(f'{e["date"]} {e["end"]}', "%Y-%m-%d %H:%M"))
            except Exception:
                continue
            ev = Event()
            ev.add("summary", e.get("subject") or "Zajęcia")
            ev.add("dtstart", sd)
            ev.add("dtend", ed)
            if e.get("room"):
                ev.add("location", "Sala " + e["room"])
            if e.get("teacher"):
                ev.add("description", e["teacher"])
            ev.add("uid", f'{sd.strftime("%Y%m%d%H%M")}-{abs(hash(key)) % 100000}@bikowski.media')
            cal.add_component(ev)
    return cal.to_ical()


async def main():
    if not EMAIL or not PASSWORD:
        print("❌ Brak AZURE_EMAIL / AZURE_PASSWORD w sekretach.")
        sys.exit(1)
    cfg = load_config()
    print(f"🚀 Start. Konto: {EMAIL}  (hasło: {'ustawione' if PASSWORD else 'BRAK'})")

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
        ctx = await browser.new_context(locale="pl-PL")
        page = await ctx.new_page()
        import traceback

        async def dump(tag):
            try:
                await page.screenshot(path=str(HERE / f"debug_{tag}.png"), full_page=False)
                html = await page.content()
                (HERE / f"debug_{tag}.html").write_text(html, "utf-8")
                print(f"🖼  Zapisano debug_{tag}.png + .html | URL: {page.url}")
            except Exception as ee:
                print(f"(nie udało się zrobić zrzutu: {ee})")

        try:
            await login(page)
            print(f"➡️  Po logowaniu jestem na: {page.url}")
        except Exception as e:
            print(f"❌ Logowanie nie powiodło się: {e}")
            await dump("login")
            await browser.close()
            sys.exit(1)

        print("📥 Pobieram dane (plan, indeks, sale, kierunki)…")
        try:
            await page.add_script_tag(path=str(HERE / "scrape_core.js"))
            data = await page.evaluate("(cfg) => window.CAMBRIDGE_BUILD(cfg)", cfg)
        except Exception as e:
            print(f"❌ Pobieranie danych nie powiodło się: {e}")
            traceback.print_exc()
            await dump("build")
            await browser.close()
            sys.exit(1)
        await browser.close()

    weeks = (data.get("myPlan") or {}).get("weeks") or {}
    nevents = sum(len(w.get("events", [])) for w in weeks.values())
    print(f"✅ Plan: {len(weeks)} tygodni / {nevents} zajęć | "
          f"indeks: {'tak' if data.get('index') else 'nie'} | "
          f"sale: {len((data.get('rooms') or {}).get('list', []))} | "
          f"kierunki: {len(data.get('programs', []))}")

    if nevents == 0 and not data.get("index"):
        print("⚠️  Pusto — nie nadpisuję danych (możliwy problem z sesją).")
        sys.exit(1)

    PUBLIC.mkdir(exist_ok=True)
    # usuń stare pliki, żeby nie zostały nieświeże/niezaszyfrowane kopie
    for old in PUBLIC.glob("data.*"):
        old.unlink()
    for old in PUBLIC.glob("plan*.ics"):
        old.unlink()

    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if PANEL_PASSPHRASE:
        (PUBLIC / "data.enc").write_text(encrypt_blob(PANEL_PASSPHRASE, blob), "utf-8")
        (PUBLIC / f"plan-{ics_token(PANEL_PASSPHRASE)}.ics").write_bytes(build_ics(data))
        print("🔒 Zapisano zaszyfrowane public/data.enc + kalendarz pod tajnym adresem")
    else:
        (PUBLIC / "data.json").write_text(blob.decode("utf-8"), "utf-8")
        (PUBLIC / "plan_zajec.ics").write_bytes(build_ics(data))
        print("⚠️  Brak sekretu PANEL_PASSPHRASE — zapisano NIESZYFROWANE dane (tylko do testów!)")


if __name__ == "__main__":
    asyncio.run(main())

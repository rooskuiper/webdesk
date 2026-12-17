from datetime import datetime, date, time, timedelta
from flask import redirect, session
from functools import wraps
from zoneinfo import ZoneInfo
import icalendar
import math
import re
import requests
import recurring_ical_events

from models import *


INDEX_LINES_PER_PAGE = 16

# --- Helperfuncties voor app.py ---
# Decorator om pagina's alleen bereikbaar te maken voor ingelogde gebruikers
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if session.get("user_id") is None:
            return redirect("/login")
        return f(*args, **kwargs)
    return decorated_function


# Synchroniseer gekoppelde agenda's
def sync_subscription(sub):
    url = sub.ics_url.strip()
    if url.startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]

    resp = requests.get(
        url,
        headers={"User-Agent": "Mozilla/5.0 (WebDesk Calendar Sync)"},
        timeout=10,
    )
    resp.raise_for_status()
    cal = icalendar.Calendar.from_ical(resp.content)

    nl_tz = ZoneInfo("Europe/Amsterdam")
    now = datetime.now(nl_tz)
    raw_events = recurring_ical_events.of(cal).between(
        now - timedelta(days=30),
        now + timedelta(days=365)
    )

    Event.query.filter_by(user_id=sub.user_id, source=sub.ics_source).delete()

    for item in raw_events:
        summary = str(item.get("SUMMARY") or "Geen titel").strip()
        location = str(item.get("LOCATION") or "").strip() or None
        ics_uid = str(item.get("UID") or "").strip() or None
        dtstart = item.get("DTSTART").dt
        dtend = item.get("DTEND").dt if item.get("DTEND") else None

        # Evenementen die de hele dag duren krijgen 00:00 als begintijd en 23:59 als eindtijd
        if isinstance(dtstart, date) and not isinstance(dtstart, datetime):
            ev_date = dtstart
            ev_start = time(0, 0)
            ev_end = time(23, 59)
        else:
            dtstart = dtstart.replace(tzinfo=nl_tz) if dtstart.tzinfo is None else dtstart.astimezone(nl_tz)
            if dtend:
                dtend = dtend.replace(tzinfo=nl_tz) if dtend.tzinfo is None else dtend.astimezone(nl_tz)
                is_deadline = (dtend - dtstart) == timedelta(seconds=1)
            else:
                is_deadline = False
                dtend = dtstart + timedelta(hours=1)

            ev_date = dtstart.date()
            ev_start = dtstart.time().replace(tzinfo=None)

            if is_deadline:
                ev_end = None
            else:
                ev_end = dtend.time().replace(tzinfo=None)
                if ev_end < ev_start:
                    ev_end = time(23, 59)


        db.session.add(Event(
            user_id=sub.user_id,
            date=ev_date,
            start=ev_start,
            end=ev_end,
            title=summary,
            location=location,
            source=sub.ics_source,
            ics_uid=ics_uid,
        ))

    sub.last_synced = datetime.utcnow()
    db.session.commit()


# Bereken aantal pagina's gereserveerd voor de index
def _get_reserved_index_pages(notes):
    ordered_notes = sorted(notes, key=lambda n: (n.page, n.id or 0))
    rows_count = 0
    seen_collections = set()
    seen_topics = set()
    current_col = ""

    for n in ordered_notes:
        col = (n.collection or "").strip()
        sub = (n.subject or "").strip()
        has_text = bool(re.sub(r"<[^>]+>", "", (n.note or "").replace("&nbsp;", " ")).strip())

        if not has_text and not col and not sub:
            continue

        if col:
            current_col = col
        eff_col = col or current_col

        key = (eff_col.lower(), sub.lower())
        if (eff_col or sub) and key not in seen_topics:
            seen_topics.add(key)
            if eff_col and eff_col.lower() not in seen_collections:
                seen_collections.add(eff_col.lower())
                rows_count += 1
            if sub:
                rows_count += 1

    index_pages_count = max(1, math.ceil(rows_count / INDEX_LINES_PER_PAGE)) if rows_count > 0 else 1
    return index_pages_count + 1 if index_pages_count % 2 == 1 else index_pages_count


# Bereken spreadnummer notitie
def _note_page_to_spread(note_page, reserved_pages):
    display_page = note_page + reserved_pages
    return math.ceil(display_page / 2)


# Haal paginanummer uit link
def get_link_page(link):
    if not link or "page=" not in link:
        return None
    m = re.search(r"[?&]page=(\d+)", link)
    return int(m.group(1)) if m else None


# Maak spread-URL met correct paginanummer
def _set_link_url(spread, page=None):
    base = f"/notitieboek/spread/{spread}"
    if page is not None:
        return f"{base}?page={int(page)}"
    return base


# Bereken nieuw paginanummer na invoegen of verwijderen van een pagina
def shifted_page_number(old_page, target_page, delta, delete_target=False):
    if old_page is None:
        return None
    if delete_target and old_page == target_page:
        return None
    if delta > 0 and old_page >= target_page:
        return old_page + delta
    if delta < 0 and old_page > target_page:
        return old_page + delta
    return old_page


# Haal collectie en notitie onderwerp uit link
def resolve_topic_from_link(user_id, link):
    if not link:
        return "", ""
    match = re.search(r"/notitieboek/spread/(\d+)", link)
    if not match:
        return "", ""

    spread = int(match.group(1))
    linked_page = get_link_page(link)

    notes = (
        Note.query.filter_by(user_id=user_id)
        .order_by(Note.page.asc(), Note.id.asc())
        .all()
    )
    reserved = _get_reserved_index_pages(notes)

    left_book_page = spread * 2 - 1
    right_book_page = spread * 2
    max_note_page = max(0, right_book_page - reserved)

    current_col = ""
    topics_by_page = {}
    for n in notes:
        col = (n.collection or "").strip()
        sub = (n.subject or "").strip()
        if col:
            current_col = col
        topics_by_page[n.page] = (col or current_col, sub)

    if linked_page is not None and (linked_page + reserved) in (left_book_page, right_book_page):
        col, sub = topics_by_page.get(linked_page, ("", ""))
        if col or sub:
            return col, sub

    collection = ""
    subject = ""
    for n in notes:
        eff_col, sub = topics_by_page.get(n.page, ("", ""))
        if n.page <= max_note_page:
            if eff_col:
                collection = eff_col
            if sub:
                subject = sub

        note_book_page = n.page + reserved
        if note_book_page in (left_book_page, right_book_page) and (eff_col or sub):
            return eff_col, sub or subject

    return collection, subject


# Verzamel collecties en onderwerpen met pagina en spread-URL voor gebruiker
def get_linked_topics_for_user(user_id):
    notes = (
        Note.query.filter_by(user_id=user_id)
        .order_by(Note.page.asc(), Note.id.asc())
        .all()
    )
    reserved = _get_reserved_index_pages(notes)

    seen_topics = set()
    linked_topics = []
    current_collection = ""

    for n in notes:
        col = (n.collection or "").strip()
        sub = (n.subject or "").strip()

        if col:
            current_collection = col
        effective_col = col or current_collection

        if not effective_col and not sub:
            continue

        key = (effective_col.lower(), sub.lower())
        if key in seen_topics:
            continue
        seen_topics.add(key)

        spread = _note_page_to_spread(n.page, reserved)
        linked_topics.append({
            "collection": effective_col,
            "subject": sub,
            "page": n.page,
            "url": f"/notitieboek/spread/{spread}",
        })

    return linked_topics


# Zoekt actuele spread-URL voor collectie/onderwerp (met fallback-link indien niet gevonden)
def get_current_note_url_for_topic(user_id, collection="", subject="", fallback_link=None, notes=None):
    col_target = (collection or "").strip().lower()
    sub_target = (subject or "").strip().lower()

    if col_target or sub_target:
        if notes is None:
            notes = (
                Note.query.filter_by(user_id=user_id)
                .order_by(Note.page.asc(), Note.id.asc())
                .all()
            )
        reserved = _get_reserved_index_pages(notes)
        current_col = ""
        for n in notes:
            n_col = (n.collection or "").strip()
            n_sub = (n.subject or "").strip()
            if n_col:
                current_col = n_col
            eff_col = (n_col or current_col).lower()
            eff_sub = n_sub.lower()

            matched = (
                (col_target and sub_target and eff_col == col_target and eff_sub == sub_target)
                or (sub_target and not col_target and eff_sub == sub_target)
                or (col_target and not sub_target and eff_col == col_target)
            )
            if matched:
                spread = _note_page_to_spread(n.page, reserved)
                return f"/notitieboek/spread/{spread}"

    return fallback_link


# Werk eventlinks bij na verschuiven notitiepagina's
def sync_event_links_after_page_shift(user_id, snapshots):
    if not snapshots:
        return
    notes = (
        Note.query.filter_by(user_id=user_id)
        .order_by(Note.page.asc(), Note.id.asc())
        .all()
    )
    reserved = _get_reserved_index_pages(notes)

    for snap in snapshots:
        if len(snap) == 4:
            ev, col_name, sub_name, shifted_page = snap
        else:
            ev, col_name, sub_name = snap
            shifted_page = None

        if shifted_page is not None:
            new_spread = _note_page_to_spread(shifted_page, reserved)
            updated_url = _set_link_url(new_spread, shifted_page)
        else:
            fallback_url = get_current_note_url_for_topic(
                user_id=user_id,
                collection=col_name,
                subject=sub_name,
                fallback_link=ev.link,
                notes=notes,
            )
            m = re.search(r"/notitieboek/spread/(\d+)", fallback_url or "")
            existing_page = get_link_page(ev.link)
            updated_url = _set_link_url(int(m.group(1)), existing_page) if m else fallback_url

        if updated_url and updated_url != ev.link:
            ev.link = updated_url


# Verschuif/verwijder notities en synchroniseer eventlinks (met sync_event_links_after_page_shift())
def shift_pages_and_sync(user_id, target_page, delta, delete_target=False):
    linked_events = Event.query.filter(
        Event.user_id == user_id,
        Event.link.isnot(None),
    ).all()
    snapshots = [
        (
            ev,
            *resolve_topic_from_link(user_id, ev.link),
            shifted_page_number(get_link_page(ev.link), target_page, delta, delete_target),
        )
        for ev in linked_events
    ]

    if delete_target:
        note = Note.query.filter_by(user_id=user_id, page=target_page).first()
        if note:
            db.session.delete(note)
            db.session.flush()

    if delta > 0:
        notes = (
            Note.query.filter_by(user_id=user_id)
            .filter(Note.page >= target_page)
            .order_by(Note.page.desc())
            .all()
        )
    else:
        notes = (
            Note.query.filter_by(user_id=user_id)
            .filter(Note.page > target_page)
            .order_by(Note.page.asc())
            .all()
        )

    for n in notes:
        n.page += delta

    db.session.flush()
    sync_event_links_after_page_shift(user_id, snapshots)
    db.session.commit()
    return len(notes)

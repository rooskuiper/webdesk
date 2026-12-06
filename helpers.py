from datetime import datetime, date, time, timedelta
from flask import redirect, session
from functools import wraps
from zoneinfo import ZoneInfo
import re
import requests
import icalendar
import recurring_ical_events

from models import *

def login_required(f):
    """
    Decorate routes to require login.

    https://flask.palletsprojects.com/en/1.1.x/patterns/viewdecorators/
    """
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if session.get("user_id") is None:
            return redirect("/login")
        return f(*args, **kwargs)
    return decorated_function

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

        if isinstance(dtstart, date) and not isinstance(dtstart, datetime):
            ev_date = dtstart
            ev_start = time(8, 0)
            ev_end = time(18, 0)
        else:
            dtstart = dtstart.replace(tzinfo=nl_tz) if dtstart.tzinfo is None else dtstart.astimezone(nl_tz)
            if dtend:
                dtend = dtend.replace(tzinfo=nl_tz) if dtend.tzinfo is None else dtend.astimezone(nl_tz)
            else:
                dtend = dtstart + timedelta(hours=1)

            ev_date = dtstart.date()
            ev_start = dtstart.time().replace(tzinfo=None)
            ev_end = dtend.time().replace(tzinfo=None)
            if ev_end <= ev_start:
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

def resolve_topic_from_link(user_id, link):
    if not link:
        return "", ""
    match = re.search(r"/notitieboek/spread/(\d+)", link)
    if not match:
        return "", ""

    spread = int(match.group(1))
    left_page = spread * 2 - 1
    right_page = spread * 2

    # Zoek eerst op de pagina's van deze spread, of val terug op de laatst ingevulde collectie/onderwerp vóór deze spread
    notes = (
        Note.query.filter(Note.user_id == user_id, Note.page <= right_page)
        .order_by(Note.page.asc())
        .all()
    )

    collection = ""
    subject = ""
    for n in notes:
        col = (n.collection or "").strip()
        sub = (n.subject or "").strip()
        if col:
            collection = col
        if sub:
            subject = sub
        if n.page in (left_page, right_page) and (col or sub):
            break

    return collection, subject

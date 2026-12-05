import os
from datetime import datetime, date, time, timedelta
from flask import Flask, session, render_template, request, redirect, jsonify
from flask_session import Session
from sqlalchemy import create_engine, func
from sqlalchemy.orm import scoped_session, sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash
from zoneinfo import ZoneInfo
import icalendar
import recurring_ical_events
import requests
import bleach

from helpers import *

from models import *

app = Flask(__name__)

# Check for environment variable
if not os.getenv("WEBDESK_URL"):
    raise RuntimeError("WEBDESK_URL is not set")

app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("WEBDESK_URL")
db.init_app(app)

# Configure session to use filesystem
app.config["SESSION_PERMANENT"] = False
app.config["SESSION_TYPE"] = "filesystem"

Session(app)

@app.after_request
def after_request(response):
    """Ensure responses aren't cached"""
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Expires"] = 0
    response.headers["Pragma"] = "no-cache"
    return response


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""
        confirm_password = request.form.get("confirm_password") or ""

        if not username or not password or not confirm_password:
            return render_template(
                "register.html",
                error="Vul alle velden in.",
                username=username,
            )

        if password != confirm_password:
            return render_template(
                "register.html",
                error="De wachtwoorden komen niet overeen.",
                username=username,
            )

        existing_user = User.query.filter_by(username=username).first()
        if existing_user:
            return render_template(
                "register.html",
                error="Deze gebruikersnaam is al in gebruik.",
                username=username,
            )

        new_user = User(
            hash = generate_password_hash(password,
                                          method='pbkdf2:sha1',
                                          salt_length=8),
            username = username,
        )
        db.session.add(new_user)
        db.session.commit()

        # rows = User.query.filter_by(username=username).all()
        # session["user_id"] = rows[0].id

        return redirect("/")

    else:
        return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():

    # Forget any user_id
    session.clear()

     # User reached route via POST (as by submitting a form via POST)
    if request.method == "POST":

        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""

        if not username or not password:
            return render_template(
                "login.html",
                error="Vul zowel je gebruikersnaam als wachtwoord in.",
                username=username,
            )

        user = User.query.filter_by(username=username).first()

        if not user or not check_password_hash(user.hash, password):
            return render_template(
                "login.html",
                error="Ongeldige gebruikersnaam of wachtwoord.",
                username=username,
            )

        # Remember which user has logged in
        session["user_id"] = user.id

        # Redirect user to home page
        return redirect("/")

    else:
        return render_template("login.html")


@app.route("/logout", methods=["GET", "POST"])
@login_required
def logout():
    """Log user out"""

    # Forget any user_id
    session.clear()

    # Redirect user to login form
    return redirect("/")


@app.route("/")
@login_required
def home():
    return render_template("home.html")

@app.route("/kalender")
@login_required
def kalender():
    return render_template("kalender.html")

@app.post("/api/import-ics")
@login_required
def import_ics():
    user_id = session["user_id"]
    data = request.get_json(silent=True) or {}
    ics_source = (data.get("source") or "").strip()
    ics_url = (data.get("ics_url") or "").strip()

    if not ics_source or not ics_url:
        return jsonify({"error": "Bron en ICS-URL zijn verplicht."}), 400

    sub = Subscription.query.filter_by(user_id=user_id, ics_source=ics_source).first()
    if sub:
        sub.ics_url = ics_url
    else:
        sub = Subscription(user_id=user_id, ics_source=ics_source, ics_url=ics_url)
        db.session.add(sub)

    db.session.commit()

    try:
        sync_subscription(sub)
    except Exception:
        return jsonify({"error": "Kon de ICS-link niet ophalen of verwerken."}), 400

    # try:
    #     sync_subscription(sub)
    # except Exception as e:
    #     print("ICS IMPORT FOUT:", repr(e))
    #     return jsonify({"error": f"Foutmelding: {str(e)}"}), 400

    return jsonify({"status": "ok"}), 201


@app.post("/api/sync-subscriptions")
@login_required
def sync_subscriptions():
    user_id = session["user_id"]
    force = bool((request.get_json(silent=True) or {}).get("force", False))
    subs = Subscription.query.filter_by(user_id=user_id).all()

    if not subs:
        return jsonify({"updated": False, "message": "Geen gekoppelde agenda's gevonden."}), 200

    cutoff = datetime.utcnow() - timedelta(hours=1)
    updated = False

    for sub in subs:
        if force or not sub.last_synced or sub.last_synced < cutoff:
            try:
                sync_subscription(sub)
                updated = True
            except Exception:
                db.session.rollback()
                if force:
                    return jsonify({"error": f"Verversen van {sub.ics_source} mislukt."}), 400

    return jsonify({"updated": updated}), 200


@app.get("/api/events")
@login_required
def get_events():
    user_id = session["user_id"]
    query = Event.query.filter_by(user_id=user_id)

    start_param = request.args.get("start")
    end_param = request.args.get("end")

    if start_param:
        start_dt = datetime.fromisoformat(start_param.replace("Z", "+00:00"))
        query = query.filter(Event.date >= start_dt.date())

    if end_param:
        end_dt = datetime.fromisoformat(end_param.replace("Z", "+00:00"))
        query = query.filter(Event.date <= end_dt.date())

    events = query.order_by(Event.date.asc(), Event.start.asc()).all()

    payload = []
    for ev in events:
        date_str = ev.date.isoformat()
        payload.append({
            "id": ev.id,
            "title": ev.title,
            "start": f"{date_str}T{ev.start.strftime('%H:%M:%S')}",
            "end": f"{date_str}T{ev.end.strftime('%H:%M:%S')}",
            "extendedProps": {
                "location": ev.location or "",
                "note_url": ev.link,
            },
        })

    return jsonify(payload), 200


@app.post("/api/events")
@login_required
def create_event():
    data = request.get_json(silent=True) or {}
    ext = data.get("extendedProps") or {}

    title = (data.get("title") or "").strip()
    start_str = data.get("start")
    end_str = data.get("end")

    if not title or not start_str or not end_str:
        return jsonify({"error": "Ongeldige gegevens."}), 400

    try:
        start_dt = datetime.fromisoformat(start_str)
        end_dt = datetime.fromisoformat(end_str)
    except ValueError:
        return jsonify({"error": "Ongeldige datum of tijd."}), 400

    if end_dt <= start_dt:
        return jsonify({"error": "Eindtijd moet na begintijd liggen."}), 400

    event = Event(
        user_id=session["user_id"],
        date=start_dt.date(),
        start=start_dt.time(),
        end=end_dt.time(),
        title=title,
        location=(ext.get("location") or "").strip() or None,
        link=ext.get("note_url") or None,
        source="WebDesk",
        ics_uid=None,
    )

    db.session.add(event)
    db.session.commit()

    return jsonify({
        "id": event.id,
        "title": event.title,
        "start": f"{event.date.isoformat()}T{event.start.strftime('%H:%M:%S')}",
        "end": f"{event.date.isoformat()}T{event.end.strftime('%H:%M:%S')}",
        "extendedProps": {
            "location": event.location or "",
            "note_url": event.link,
        },
    }), 201

@app.get("/api/calendar-week")
@login_required
def get_calendar_week():
    user_id = session["user_id"]
    year = request.args.get("year", type=int)
    week = request.args.get("week", type=int)

    if not year or not week:
        return jsonify({"error": "Jaar en week zijn verplicht."}), 400

    tasks = (
        Task.query.filter_by(user_id=user_id, year=year, week=week)
        .order_by(Task.number.asc(), Task.id.asc())
        .all()
    )
    sticky = Stickynote.query.filter_by(user_id=user_id, year=year, week=week).first()

    return jsonify({
        "year": year,
        "week": week,
        "tasks": [{"text": t.task, "done": t.checked} for t in tasks],
        "stickynote": sticky.text if sticky else "",
    }), 200


@app.post("/api/calendar-week/sync")
@login_required
def sync_calendar_week():
    user_id = session["user_id"]
    payload = request.get_json(silent=True) or {}

    year = payload.get("year")
    week = payload.get("week")
    if not isinstance(year, int) or not isinstance(week, int):
        return jsonify({"error": "Ongeldig jaar of weeknummer."}), 400

    if "tasks" in payload:
        raw_tasks = (payload.get("tasks") or [])[:7]
        Task.query.filter_by(user_id=user_id, year=year, week=week).delete()
        for idx, item in enumerate(raw_tasks, start=1):
            text = str((item or {}).get("text") or "").strip()
            checked = bool((item or {}).get("done"))
            if text or checked:
                db.session.add(Task(
                    user_id=user_id,
                    year=year,
                    week=week,
                    task=text,
                    number=idx,
                    checked=checked,
                ))

    if "stickynote" in payload:
        sticky_text = str(payload.get("stickynote") or "")
        sticky = Stickynote.query.filter_by(user_id=user_id, year=year, week=week).first()
        if sticky:
            sticky.text = sticky_text
        else:
            db.session.add(Stickynote(
                user_id=user_id,
                year=year,
                week=week,
                text=sticky_text,
            ))

    db.session.commit()
    return jsonify({"status": "ok"}), 200

@app.post("/api/tasks/sync")
@login_required
def sync_tasks():
    payload = request.get_json(silent=True) or {}
    tasks = (payload.get("tasks") or [])[:7]


#           NOTEBOOK
# ----------------------------

ALLOWED_TAGS = ["p", "br", "strong", "b", "em", "i", "s", "strike", "u", "ul", "ol", "li", "h1", "h2", "h3"]

@app.route("/notitieboek")
@app.route("/notitieboek/spread/<int:spread>")
@login_required
def notebook(spread=1):
    return render_template("notitieboek.html", spread=max(1, spread))

@app.get("/api/notebook")
@login_required
def get_notebook():
    user_id = session["user_id"]
    notes = Note.query.filter_by(user_id=user_id).order_by(Note.page.asc()).all()
    pages = {}
    for n in notes:
        pages[n.page] = {
            "page_number": n.page,
            "collection": n.collection or "",
            "subject": n.subject or "",
            "content": n.note or "",
        }
    return jsonify({"pages": pages}), 200

@app.post("/api/notebook/page")
@login_required
def save_notebook_page():
    user_id = session["user_id"]
    data = request.get_json(silent=True) or {}
    page = data.get("page_number")
    if not isinstance(page, int) or page < 1:
        return jsonify({"error": "Ongeldig paginanummer"}), 400

    clean_html = bleach.clean(data.get("content") or "", tags=ALLOWED_TAGS, strip=True)
    collection = (data.get("collection") or "").strip()
    subject = (data.get("subject") or "").strip()

    note = Note.query.filter_by(user_id=user_id, page=page).first()
    if note:
        note.collection = collection
        note.subject = subject
        note.note = clean_html
    else:
        note = Note(
            user_id=user_id,
            page=page,
            collection=collection,
            subject=subject,
            note=clean_html,
        )
        db.session.add(note)

    db.session.commit()
    return jsonify({"status": "ok"}), 200


@app.route("/api/notebook/insert-page", methods=["POST"])
@login_required
def insert_blank_page():
    data = request.get_json(silent=True) or {}
    target_page = max(1, int(data.get("page") or 1))
    collection = (data.get("collection") or "").strip()
    subject = (data.get("subject") or "").strip()

    # Schuif alle pagina's vanaf target_page één plek op (van hoog naar laag)
    notes_to_shift = (
        Note.query.filter_by(user_id=current_user.id)
        .filter(Note.page >= target_page)
        .order_by(Note.page.desc())
        .all()
    )

    for note in notes_to_shift:
        note.page += 1

    # Voeg de nieuwe lege pagina toe op target_page
    blank_note = Note(
        user_id=current_user.id,
        collection=collection,
        subject=subject,
        page=target_page,
        note="",
    )
    db.session.add(blank_note)
    db.session.commit()

    return jsonify({
        "ok": True,
        "inserted_page": target_page,
        "shifted_count": len(notes_to_shift),
    })


if __name__ == "__main__":
    app.run(debug=True)

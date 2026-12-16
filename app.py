import os
import re

from datetime import datetime, timedelta
from dotenv import load_dotenv
from flask import Flask, session, render_template, request, redirect, jsonify
from flask_session import Session
from werkzeug.security import check_password_hash, generate_password_hash
import bleach
import requests

from helpers import *
from models import *

load_dotenv()

app = Flask(__name__)

# Check for environment variable
if not os.getenv("WEBDESK_URL"):
    raise RuntimeError("WEBDESK_URL is not set")

app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("WEBDESK_URL")
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
    "connect_args": {
        "options": "-c client_encoding=utf8"
        }
}
db.init_app(app)

# Configure session to use filesystem
app.config["SESSION_PERMANENT"] = False
app.config["SESSION_TYPE"] = "filesystem"

Session(app)

# --- Bitmask bijhouden voor tutorials homepagina, kalender en notitieboek ---
TUTORIAL_BITS = {
    "home": 1 << 0,
    "kalender": 1 << 1,
    "notitieboek": 1 << 2,
    "notitieboek_spread": 1 << 3,
}

def should_show_tutorial(user, key: str) -> bool:
    bit = TUTORIAL_BITS.get(key)
    if not bit or not user:
        return False
    current_mask = getattr(user, "seen_tutorials_mask", 0) or 0
    return (current_mask & bit) == 0

@app.post("/api/tutorials/seen")
@login_required
def mark_tutorial_seen():
    data = request.get_json(silent=True) or {}
    key = (data.get("tutorial") or "").strip()
    bit = TUTORIAL_BITS.get(key)
    if not bit:
        return jsonify({"error": "Onbekende tutorial"}), 400

    user = db.session.get(User, session["user_id"])
    if not user:
        return jsonify({"error": "Gebruiker niet gevonden"}), 404

    current_mask = getattr(user, "seen_tutorials_mask", 0) or 0
    user.seen_tutorials_mask = current_mask | bit
    db.session.commit()
    return jsonify({"ok": True, "seen_tutorials_mask": user.seen_tutorials_mask}), 200


API_KEY = os.getenv("WEERLIVE_API_KEY")
CACHE_REFRESH = timedelta(minutes=10)

_cache = {
    "verloopt_op": datetime.min,
    "weer_filepath": "static/images/sunny.jpg",
    "weer_image": "zonnig",
}

@app.after_request
def after_request(response):
    # cache statische bestanden (zodat afbeeldingen sneller laden)
    if request.path.startswith("/static/"):
        response.headers["Cache-Control"] = "public, max-age=86400"
        response.headers.pop("Pragma", None)
        response.headers.pop("Expires", None)
        return response

    # cache dynamische bestanden niet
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

        return redirect("/homepagina")

    else:
        return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():

    # Forget any user_id
    session.clear()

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

        session["user_id"] = user.id
        return redirect("/homepagina")

    else:
        return render_template("login.html")


@app.route("/logout", methods=["GET", "POST"])
@login_required
def logout():
    """Log user out"""

    session.clear()
    return redirect("/login")


@app.route("/")
def about():
    return render_template("about.html")


@app.route("/homepagina")
@login_required
def home():
    huidige_tijd = datetime.now()

    if huidige_tijd >= _cache["verloopt_op"] and API_KEY:
        try:
            resp = requests.get(
                f"https://weerlive.nl/api/weerlive_api_v2.php?key={API_KEY}&locatie=Amsterdam",
                timeout=5,
            )
            resp.raise_for_status()
            liveweer = (resp.json().get("liveweer") or [{}])[0]
            weer_image = str(liveweer.get("image") or "").strip().lower()

            if "nacht" in weer_image:
                weer_filepath = "static/images/night.jpeg"
            elif "sneeuw" in weer_image or "hagel" in weer_image:
                weer_filepath = "static/images/snow.jpeg"
            elif "regen" in weer_image or "buien" in weer_image or "bliksem" in weer_image or "onweer" in weer_image:
                weer_filepath = "static/images/rain.jpeg"
            elif "bewolkt" in weer_image or "mist" in weer_image and "licht" not in weer_image:
                weer_filepath = "static/images/cloudy.jpeg"
            else:
                weer_filepath = "static/images/sunny.jpeg"

            _cache["weer_filepath"] = weer_filepath
            _cache["weer_image"] = weer_image or "sunny"
            _cache["verloopt_op"] = huidige_tijd + CACHE_REFRESH
        except requests.RequestException as exc:
            app.logger.warning("Weerlive API fout: %s", exc)
            _cache["verloopt_op"] = huidige_tijd + timedelta(seconds=60)

    user = db.session.get(User, session["user_id"])
    return render_template(
        "home.html",
        weer_filepath=_cache["weer_filepath"],
        weer_image=_cache["weer_image"],
        show_tutorial=should_show_tutorial(user, "home"),
    )

@app.route("/kalender")
@login_required
def kalender():
    user = db.session.get(User, session["user_id"])
    linked_topics = get_linked_topics_for_user(session["user_id"])
    return render_template("kalender.html",
                           linked_topics=linked_topics,
                           show_tutorial=should_show_tutorial(user, "kalender"))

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
        collection_name, subject_name = resolve_topic_from_link(user_id, ev.link)
        payload.append({
            "id": ev.id,
            "title": ev.title,
            "start": f"{date_str}T{ev.start.strftime('%H:%M:%S')}",
            "end": f"{date_str}T{ev.end.strftime('%H:%M:%S')}" if ev.end else None,
            "extendedProps": {
                "location": ev.location or "",
                "note_url": ev.link,
                "collection_name": collection_name,
                "subject_name": subject_name,
                "source": ev.source,
            },
        })

    return jsonify(payload), 200


@app.post("/api/events")
@login_required
def create_event():
    user_id = session["user_id"]
    data = request.get_json(silent=True) or {}
    ext = data.get("extendedProps") or {}

    title = (data.get("title") or "").strip()
    start_str = data.get("start")
    end_str = data.get("end")

    if not title or not start_str:
        return jsonify({"error": "Ongeldige gegevens."}), 400

    try:
        start_dt = datetime.fromisoformat(start_str)
        end_dt = datetime.fromisoformat(end_str) if end_str else None
    except ValueError:
        return jsonify({"error": "Ongeldige datum of tijd."}), 400

    if end_dt is not None and end_dt <= start_dt:
        return jsonify({"error": "Eindtijd moet na begintijd liggen."}), 400

    event = Event(
        user_id=user_id,
        date=start_dt.date(),
        start=start_dt.time(),
        end=end_dt.time() if end_dt else None,
        title=title,
        location=(ext.get("location") or "").strip() or None,
        link=(ext.get("note_url") or "").strip() or None,
        source="WebDesk",
        ics_uid=None,
    )

    db.session.add(event)
    db.session.commit()

    collection_name, subject_name = resolve_topic_from_link(user_id, event.link)

    return jsonify({
        "id": event.id,
        "title": event.title,
        "start": f"{event.date.isoformat()}T{event.start.strftime('%H:%M:%S')}",
        "end": f"{event.date.isoformat()}T{event.end.strftime('%H:%M:%S')}" if event.end else None,
        "extendedProps": {
            "location": event.location or "",
            "note_url": event.link,
            "collection_name": collection_name,
            "subject_name": subject_name,
            "source": event.source,
        },
    }), 201


@app.put("/api/events/<int:event_id>")
@app.patch("/api/events/<int:event_id>")
@login_required
def update_event(event_id):
    user_id = session["user_id"]
    event = Event.query.filter_by(id=event_id, user_id=user_id).first()
    if not event:
        return jsonify({"error": "Evenement niet gevonden."}), 404

    data = request.get_json(silent=True) or {}
    ext = data.get("extendedProps") or {}

    title = (data.get("title") or "").strip()
    start_str = data.get("start")
    end_str = data.get("end")

    if not title or not start_str:
        return jsonify({"error": "Ongeldige gegevens."}), 400

    try:
        start_dt = datetime.fromisoformat(start_str)
        end_dt = datetime.fromisoformat(end_str) if end_str else None
    except ValueError:
        return jsonify({"error": "Ongeldige datum of tijd."}), 400

    if end_dt is not None and end_dt <= start_dt:
        return jsonify({"error": "Eindtijd moet na begintijd liggen."}), 400

    raw_link = ext.get("note_url") if "note_url" in ext else data.get("link")
    clean_link = (raw_link or "").strip() or None

    event.date = start_dt.date()
    event.start = start_dt.time()
    event.end = end_dt.time() if end_dt else None
    event.title = title
    event.location = (ext.get("location") or "").strip() or None
    event.link = clean_link

    db.session.commit()

    collection_name, subject_name = resolve_topic_from_link(user_id, event.link)

    return jsonify({
        "id": event.id,
        "title": event.title,
        "start": f"{event.date.isoformat()}T{event.start.strftime('%H:%M:%S')}",
        "end": f"{event.date.isoformat()}T{event.end.strftime('%H:%M:%S')}" if event.end else None,
        "extendedProps": {
            "location": event.location or "",
            "note_url": event.link,
            "collection_name": collection_name,
            "subject_name": subject_name,
            "source": event.source,
        },
    }), 200


@app.delete("/api/events/<int:event_id>")
@login_required
def delete_event(event_id):
    user_id = session["user_id"]
    event = Event.query.filter_by(id=event_id, user_id=user_id).first()
    if not event:
        return jsonify({"error": "Evenement niet gevonden."}), 404

    db.session.delete(event)
    db.session.commit()
    return jsonify({"status": "deleted", "id": event_id}), 200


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
    if not isinstance(tasks, list):
        return jsonify({"error": "Ongeldige takenlijst."}), 400
    clean_tasks = tasks[:7]
    return jsonify({"status": "ok", "count": len(clean_tasks)}), 200


#           NOTEBOOK
# ----------------------------

ALLOWED_TAGS = ["p", "br", "strong", "b", "em", "i", "s", "strike", "u", "ul", "ol", "li", "h1", "h2", "h3"]

def is_empty_note_html(html: str) -> bool:
    if not html:
        return True
    cleaned = html.replace("&nbsp;", " ")
    cleaned = re.sub(r"<[^>]+>", "", cleaned).strip()
    return cleaned == ""


@app.route("/notitieboek")
@app.route("/notitieboek/spread/<int:spread>")
@login_required
def notebook(spread=1):
    user = db.session.get(User, session["user_id"])
    linked_topics = get_linked_topics_for_user(session["user_id"])
    is_main_notebook_route = request.path.rstrip("/") == "/notitieboek"
    return render_template(
        "notitieboek.html",
        spread=max(1, spread),
        linked_topics=linked_topics,
        show_tutorial=is_main_notebook_route and should_show_tutorial(user, "notitieboek"),
        show_spread_tutorial=should_show_tutorial(user, "notitieboek_spread"),
    )


@app.get("/api/notebook")
@login_required
def get_notebook():
    user_id = session["user_id"]
    notes = Note.query.filter_by(user_id=user_id).order_by(Note.page.asc()).all()
    pages = {}
    for n in notes:
        clean_note = (n.note or "").strip()
        clean_col = (n.collection or "").strip()
        clean_sub = (n.subject or "").strip()
        if not is_empty_note_html(clean_note) or clean_col or clean_sub:
            pages[n.page] = {
                "page_number": n.page,
                "collection": clean_col,
                "subject": clean_sub,
                "content": "" if is_empty_note_html(clean_note) else clean_note,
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
    has_content = not is_empty_note_html(clean_html)
    has_topic = bool(collection or subject)

    existing_note = Note.query.filter_by(user_id=user_id, page=page).first()

    # Volledig leeg (geen tekst én geen collectie/onderwerp): verwijderen en hernummeren indien aanwezig
    if not has_content and not has_topic:
        if existing_note:
            linked_events = Event.query.filter(
                Event.user_id == user_id,
                Event.link.isnot(None),
            ).all()
            event_snapshots = [
                (
                    ev,
                    *resolve_topic_from_link(user_id, ev.link),
                    shifted_page_number(get_link_page(ev.link), page, -1, delete_target=True),
                )
                for ev in linked_events
            ]

            db.session.delete(existing_note)
            db.session.flush()

            following_notes = (
                Note.query.filter(
                    Note.user_id == user_id,
                    Note.page > page,
                )
                .order_by(Note.page.asc())
                .all()
            )
            for n in following_notes:
                n.page -= 1

            db.session.flush()
            sync_event_links_after_page_shift(user_id, event_snapshots)
            db.session.commit()
            return jsonify({"status": "deleted_and_renumbered", "deleted_page": page}), 200

        return jsonify({"status": "skipped"}), 200

    normalized_html = clean_html if has_content else ""

    if existing_note:
        existing_note.collection = collection
        existing_note.subject = subject
        existing_note.note = normalized_html
    else:
        new_note = Note(
            user_id=user_id,
            page=page,
            collection=collection,
            subject=subject,
            note=normalized_html,
        )
        db.session.add(new_note)

    db.session.commit()
    return jsonify({"status": "ok"}), 200


@app.route("/api/notebook/insert-page", methods=["POST"])
@login_required
def insert_blank_page():
    target_page = max(1, int((request.get_json(silent=True) or {}).get("page") or 1))
    shifted = shift_pages_and_sync(session["user_id"], target_page, delta=1)
    return jsonify({
        "ok": True,
        "inserted_page": target_page,
        "shifted_count": shifted,
    })


@app.post("/api/notebook/delete-page")
@login_required
def delete_notebook_page():
    page = (request.get_json(silent=True) or {}).get("page")
    if not isinstance(page, int) or page < 1:
        return jsonify({"error": "Ongeldig paginanummer"}), 400

    shifted = shift_pages_and_sync(session["user_id"], page, delta=-1, delete_target=True)
    return jsonify({
        "ok": True,
        "deleted_page": page,
        "shifted_count": shifted,
    }), 200

if __name__ == "__main__":
    app.run(debug=True)

import os
from datetime import datetime
from flask import Flask, session, render_template, request, redirect, jsonify
from flask_session import Session
from sqlalchemy import create_engine, func
from sqlalchemy.orm import scoped_session, sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash
import requests

from helpers import login_required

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

@app.route("/notitieboek")
@login_required
def notebook():
    return render_template("notitieboek.html")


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
                "note_text": ev.note or "",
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
        note=ext.get("note_text") or None,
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
            "note_text": event.note or "",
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

if __name__ == "__main__":
    app.run(debug=True)

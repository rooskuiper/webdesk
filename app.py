import os

from flask import Flask, session, render_template, request, redirect
from flask_session import Session
from sqlalchemy import create_engine, func
from sqlalchemy.orm import scoped_session, sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash
import requests

# from helpers import login_required, apology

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

EVENTS = [
    {
        "id": "1",
        "title": "Morning Planning",
        "start": "2026-12-02T09:00:00",
        "end": "2026-12-02T10:00:00",
        "extendedProps": {
            "location": "Desk",
            "note_url": "/notes/1",
        },
    }
]


@app.route("/")
def index():
    return render_template("kalender.html")


@app.get("/api/events")
def get_events():
    return jsonify(EVENTS)


@app.post("/api/events")
def add_event():
    data = request.get_json(force=True)
    event = {
        "id": str(len(EVENTS) + 1),
        "title": data["title"],
        "start": data["start"],
        "end": data["end"],
        "extendedProps": {
            "location": data.get("location", ""),
            "note_url": data.get("note_url", ""),
        },
    }
    EVENTS.append(event)
    return jsonify(event), 201

@app.post("/api/tasks/sync")
def sync_tasks():
    payload = request.get_json(silent=True) or {}
    tasks = (payload.get("tasks") or [])[:7]

if __name__ == "__main__":
    app.run(debug=True)

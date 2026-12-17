from flask_sqlalchemy import SQLAlchemy

''' Bevat modellen voor de tabellen in de database '''

db = SQLAlchemy()

class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String, nullable=False)
    hash = db.Column(db.String, nullable=False)
    seen_tutorials_mask = db.Column(db.Integer, nullable=False, default=0) # check of user tutorials heeft gezien d.m.v. bitmask

class Subscription(db.Model):
    __tablename__ = "subscriptions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    ics_url = db.Column(db.String, nullable=False)
    ics_source = db.Column(db.String, nullable=False)
    last_synced = db.Column(db.DateTime, nullable=True)  # evt voor rate limiting

class Event(db.Model):
    __tablename__ = "events"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    date = db.Column(db.Date, nullable=False)
    start = db.Column(db.Time, nullable=False)
    end = db.Column(db.Time, nullable=True) # evt nullable=True voor deadlines
    title = db.Column(db.String, nullable=False)
    location = db.Column(db.String, nullable=True)
    link = db.Column(db.String, nullable=True)
    source = db.Column(db.String, nullable=False)
    ics_uid = db.Column(db.String, nullable=True)

class Task(db.Model):
    __tablename__ = "tasks"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    year = db.Column(db.Integer, nullable=False)
    week = db.Column(db.Integer, nullable=False)
    task = db.Column(db.String, nullable=False)
    number = db.Column(db.Integer, nullable=False)
    checked = db.Column(db.Boolean, nullable=False)

class Stickynote(db.Model):
    __tablename__ = "stickynotes"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    year = db.Column(db.Integer, nullable=False)
    week = db.Column(db.Integer, nullable=False)
    text = db.Column(db.String, nullable=False)

class Note(db.Model):
    __tablename__ = "notes"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    collection = db.Column(db.String, nullable=True)
    subject = db.Column(db.String, nullable=True)
    page = db.Column(db.Integer, nullable=False)
    note = db.Column(db.String, nullable=False)

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String, nullable=False)
    hash = db.Column(db.String, nullable=False)

class Event(db.Model):
    __tablename__ = "events"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    # year = db.Column(db.Integer, nullable=False)
    # week = db.Column(db.Integer, nullable=False)
    date = db.Column(db.Date, nullable=False)
    start = db.Column(db.Time, nullable=False)
    end = db.Column(db.Time, nullable=False)
    title = db.Column(db.String, nullable=False)
    location = db.Column(db.String, nullable=True)
    link = db.Column(db.String, nullable=True)
    note = db.Column(db.String, nullable=True)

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
    collection = db.Column(db.String, nullable=False)
    subject = db.Column(db.String, nullable=False)
    page = db.Column(db.Integer, nullable=False)
    note = db.Column(db.String, nullable=False)

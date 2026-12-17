import os

from flask import Flask
from models import *

''' run create.py in de terminal om de
tabellen in de database te creëren '''

# Check for environment variable
if not os.getenv("WEBDESK_URL"):
    raise RuntimeError("WEBDESK_URL is not set")

app = Flask(__name__)
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("WEBDESK_URL")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db.init_app(app)

def main():
    db.create_all()

if __name__ == "__main__":
    with app.app_context():
        main()

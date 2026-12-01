import os

from flask import Flask
from models import *

# Check for environment variable
print(repr(os.getenv("WEBDESK_URL")))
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

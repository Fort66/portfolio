import json
import sys
from pathlib import Path
from flask import Flask, jsonify, render_template, request

from database import db
from models.models import Stack, Project, Contact

app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///portfolio.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)

DATA_JSON_PATH = Path(__file__).resolve().parent / 'static' / 'data' / 'portfolio.json'


def load_json_data():
    if not DATA_JSON_PATH.exists():
        return {"stack": [], "projects": [], "contacts": []}
    return json.loads(DATA_JSON_PATH.read_text(encoding="utf-8"))


def export_db_to_json():
    with app.app_context():
        payload = {
            "stack": [s.to_dict() for s in Stack.query.all()],
            "projects": [p.to_dict() for p in Project.query.all()],
            "contacts": [c.to_dict() for c in Contact.query.all()],
        }
    DATA_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    DATA_JSON_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def seed_data():
    with app.app_context():
        db.create_all()
        if Stack.query.first() is not None:
            return

        data = load_json_data()
        for item in data.get("stack", []):
            item.pop("id", None)
            db.session.add(Stack(**item))

        for proj in data.get("projects", []):
            proj.pop("id", None)
            db.session.add(Project(**proj))

        for cont in data.get("contacts", []):
            cont.pop("id", None)
            db.session.add(Contact(**cont))

        db.session.commit()
        print("База SQLite заполнена из static/data/portfolio.json")


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/portfolio', methods=['GET'])
def get_portfolio():
    try:
        stack = [s.to_dict() for s in Stack.query.all()]
        projects = [p.to_dict() for p in Project.query.all()]
        contacts = [c.to_dict() for c in Contact.query.all()]
        if stack or projects or contacts:
            return jsonify({"stack": stack, "projects": projects, "contacts": contacts})
    except Exception:
        pass
    return jsonify(load_json_data())


@app.route('/api/export-json', methods=['POST'])
def api_export_json():
    if request.remote_addr not in ('127.0.0.1', '::1'):
        return jsonify({"error": "forbidden"}), 403
    payload = export_db_to_json()
    return jsonify({"status": "ok", "counts": {k: len(v) for k, v in payload.items()}})


if __name__ == '__main__':
    seed_data()
    if '--export' in sys.argv:
        export_db_to_json()
        print("Актуальные данные из SQLite выгружены в static/data/portfolio.json")
    else:
        app.run(debug=True, port=5000)


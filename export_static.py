import shutil
from pathlib import Path
from app import app, export_db_to_json

OUT_DIR = Path(__file__).resolve().parent / "docs"
STATIC_DIR = Path(__file__).resolve().parent / "static"

def build():
    # 1. Выгружаем актуальные данные из SQLite в static/data/portfolio.json
    payload = export_db_to_json()
    print(f"JSON обновлён: {len(payload['stack'])} скилов, {len(payload['projects'])} проектов, {len(payload['contacts'])} контактов")

    # 2. Пересобираем папку docs/ для GitHub Pages
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True)

    shutil.copytree(STATIC_DIR, OUT_DIR / "static")

    with app.test_client() as client:
        html = client.get("/").get_data(as_text=True)

    # Переводим все ссылки на относительные ./static/ для работы в подпапке репозитория
    html = html.replace('"/static/', '"./static/').replace("'/static/", "'./static/")
    (OUT_DIR / "index.html").write_text(html, encoding="utf-8")
    print(f"Статический сайт готов в {OUT_DIR}")

if __name__ == "__main__":
    build()

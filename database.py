"""
database.py — общий экземпляр расширения Flask-SQLAlchemy.

Зачем отдельный файл:
    SQLAlchemy-объект db нужен и в app.py (db.init_app(app)), и в models/models.py
    (наследование db.Model). Если импортировать app из models, получится циклический
    импорт, поэтому расширение вынесено в отдельный модуль.

Как используется:
    from database import db          # в app.py и models/models.py
    db.init_app(app)                 # привязка к Flask-приложению в app.py

Что даёт в итоге:
    Единый объект db для всех моделей; после db.init_app(app) появляются
    db.Column, db.Model, db.session и доступ к БД SQLite из конфигурации Flask.
"""

from flask_sqlalchemy import SQLAlchemy

# Создаётся без привязки к приложению — привязка происходит позже в app.py.
db = SQLAlchemy()
